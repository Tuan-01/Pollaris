/**
 * NFR-06 evidence: concurrent requests must never create duplicate votes or lose tally updates.
 * Requests are fired in parallel through the real HTTP stack against PostgreSQL.
 */
import http from 'http';
import type { AddressInfo } from 'net';
import request from 'supertest';
import { app, auth, createPollViaApi, createUser, createUsers, prisma, resetDb } from './helpers';

let server: http.Server;
let baseUrl: string;

beforeAll((done) => {
  // One real listening server so parallel requests truly overlap.
  server = app.listen(0, () => {
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    done();
  });
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await prisma.$disconnect();
});
beforeEach(resetDb);

async function assertTalliesMatchVotes(pollId: string) {
  const options = await prisma.pollOption.findMany({ where: { pollId } });
  const grouped = await prisma.vote.groupBy({ by: ['optionId'], where: { pollId }, _count: { _all: true } });
  const counted = new Map(grouped.map((g) => [g.optionId, g._count._all]));
  for (const o of options) expect(o.voteCount).toBe(counted.get(o.id) ?? 0);
  return options.reduce((s, o) => s + o.voteCount, 0);
}

it('same user, 50 simultaneous votes -> exactly one accepted, 49 rejected with 409', async () => {
  const creator = await createUser();
  const voter = await createUser();
  const poll = await createPollViaApi(creator.id);

  const N = 50;
  const responses = await Promise.all(
    Array.from({ length: N }, (_, i) =>
      request(baseUrl)
        .post(`/api/polls/${poll.id}/vote`)
        .set(auth(voter.id))
        .send({ optionId: poll.options[i % poll.options.length].id }),
    ),
  );

  const statuses = responses.map((r) => r.status);
  expect(statuses.filter((s) => s === 201)).toHaveLength(1);
  expect(statuses.filter((s) => s === 409)).toHaveLength(N - 1);
  expect(responses.filter((r) => r.status === 409).every((r) => r.body.error.code === 'ALREADY_VOTED')).toBe(true);

  expect(await prisma.vote.count({ where: { pollId: poll.id } })).toBe(1);
  expect(await assertTalliesMatchVotes(poll.id)).toBe(1);
});

it('100 different users voting simultaneously -> no lost updates, SUM(vote_count) == COUNT(votes) == 100', async () => {
  const creator = await createUser();
  const poll = await createPollViaApi(creator.id, { options: ['Option A', 'Option B'] });
  const voters = await createUsers(100);

  const responses = await Promise.all(
    voters.map((v, i) =>
      request(baseUrl)
        .post(`/api/polls/${poll.id}/vote`)
        .set(auth(v.id))
        .send({ optionId: poll.options[i % 2].id }),
    ),
  );

  expect(responses.every((r) => r.status === 201)).toBe(true);
  expect(await prisma.vote.count({ where: { pollId: poll.id } })).toBe(100);
  expect(await assertTalliesMatchVotes(poll.id)).toBe(100);

  const [a, b] = await prisma.pollOption.findMany({ where: { pollId: poll.id }, orderBy: { order: 'asc' } });
  expect([a.voteCount, b.voteCount]).toEqual([50, 50]);
});

it('votes racing with poll closure are either fully counted or fully rejected', async () => {
  const creator = await createUser();
  const poll = await createPollViaApi(creator.id);
  const voters = await createUsers(40);

  const votes = voters.map((v, i) =>
    request(baseUrl)
      .post(`/api/polls/${poll.id}/vote`)
      .set(auth(v.id))
      .send({ optionId: poll.options[i % 3].id }),
  );
  // Close the poll mid-flight (simulates the creator's early close).
  const close = new Promise((r) => setTimeout(r, 5)).then(() =>
    prisma.poll.update({ where: { id: poll.id }, data: { status: 'CLOSED' } }),
  );

  const responses = await Promise.all(votes);
  await close;

  const accepted = responses.filter((r) => r.status === 201).length;
  const rejected = responses.filter((r) => r.status === 409 && r.body.error.code === 'POLL_CLOSED').length;
  expect(accepted + rejected).toBe(40);
  expect(await prisma.vote.count({ where: { pollId: poll.id } })).toBe(accepted);
  expect(await assertTalliesMatchVotes(poll.id)).toBe(accepted);
});
