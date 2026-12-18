/**
 * NFR-06 evidence: concurrent requests must never create duplicate votes or lose tally updates.
 * Requests are fired in parallel through the real HTTP stack against PostgreSQL.
 */
import http from 'http';
import type { AddressInfo } from 'net';
import request from 'supertest';
import {
  app,
  assertTalliesMatchVotes,
  auth,
  createPollViaApi,
  createUser,
  createUsers,
  prisma,
  resetDb,
  steadyDatabaseNow,
  voteAs,
} from './helpers';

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

describe('changing votes (UC08)', () => {
  const change = (pollId: string, userId: string, optionId: string) =>
    request(baseUrl).put(`/api/polls/${pollId}/vote`).set(auth(userId)).send({ optionId });

  it('one user, 40 parallel changes -> one vote, tallies follow the stored option', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const [voter] = await voteAs(poll, [0, 0, 1, 2]);
    const before = await prisma.vote.findFirstOrThrow({ where: { userId: voter.id } });

    const responses = await Promise.all(
      Array.from({ length: 40 }, (_, i) => change(poll.id, voter.id, poll.options[[1, 2, 0, 1][i % 4]].id)),
    );
    expect(responses.map((r) => r.status)).toEqual(Array(40).fill(200));
    expect(await prisma.vote.count({ where: { userId: voter.id } })).toBe(1);
    expect((await prisma.vote.findFirstOrThrow({ where: { userId: voter.id } })).id).toBe(before.id);
    expect(await assertTalliesMatchVotes(poll.id)).toBe(4);
  });

  it('60 users crossing A -> B and B -> A at once -> no deadlock, no lost update', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id, { options: ['Option A', 'Option B'] });
    const from = Array.from({ length: 60 }, (_, i) => (i % 3 === 0 ? 1 : 0)); // 40 on A, 20 on B
    const voters = await voteAs(poll, from);

    const responses = await Promise.all(voters.map((v, i) => change(poll.id, v.id, poll.options[1 - from[i]].id)));
    expect(responses.map((r) => r.status)).toEqual(Array(60).fill(200));
    const options = await prisma.pollOption.findMany({ where: { pollId: poll.id }, orderBy: { order: 'asc' } });
    expect(options.map((o) => o.voteCount)).toEqual([20, 40]);
    expect(await assertTalliesMatchVotes(poll.id)).toBe(60);
  });

  it('changes racing with the real close endpoint are fully applied or fully rejected', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const voters = await voteAs(poll, Array(30).fill(0));

    const changes = voters.map((v) => change(poll.id, v.id, poll.options[1].id));
    const close = new Promise((r) => setTimeout(r, 15)).then(() =>
      request(baseUrl).patch(`/api/polls/${poll.id}/close`).set(auth(creator.id)),
    );
    const responses = await Promise.all(changes);
    expect((await close).status).toBe(200);

    const moved = responses.filter((r) => r.status === 200).length;
    expect(responses.filter((r) => r.status === 409 && r.body.error.code === 'POLL_CLOSED')).toHaveLength(30 - moved);
    const options = await prisma.pollOption.findMany({ where: { pollId: poll.id }, orderBy: { order: 'asc' } });
    expect(options.map((o) => o.voteCount)).toEqual([30 - moved, moved, 0]);
    expect(await assertTalliesMatchVotes(poll.id)).toBe(30);
    // What close() returned is final: nothing was written after it.
    expect((await close).body.data.results.options[1].voteCount).toBe(moved);
  });

  it('first votes racing with changes by the same users keep one vote each', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const voters = await createUsers(20);
    const results = await Promise.all(
      voters.map((v) =>
        Promise.all([
          request(baseUrl).post(`/api/polls/${poll.id}/vote`).set(auth(v.id)).send({ optionId: poll.options[0].id }),
          change(poll.id, v.id, poll.options[1].id),
        ]),
      ),
    );
    let changed = 0;
    for (const [cast, changeRes] of results) {
      expect(cast.status).toBe(201);
      if (changeRes.status === 200) changed++;
      else expect([changeRes.status, changeRes.body.error.code]).toEqual([404, 'NO_EXISTING_VOTE']);
    }
    const options = await prisma.pollOption.findMany({ where: { pollId: poll.id }, orderBy: { order: 'asc' } });
    expect(options.map((o) => o.voteCount)).toEqual([20 - changed, changed, 0]);
    expect(await assertTalliesMatchVotes(poll.id)).toBe(20);
  });

  it('a vote that waits for a lock until after the deadline is rejected', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const [voter] = await voteAs(poll, [0]);
    const late = await createUser();
    const deadline = new Date((await steadyDatabaseNow()).getTime() + 1000);
    await prisma.poll.update({ where: { id: poll.id }, data: { deadline } });

    let pending: Promise<request.Response[]> | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM polls WHERE id = ${poll.id}::uuid FOR UPDATE`;
      pending = Promise.all([
        change(poll.id, voter.id, poll.options[1].id),
        request(baseUrl).post(`/api/polls/${poll.id}/vote`).set(auth(late.id)).send({ optionId: poll.options[1].id }),
      ]);
      // Wait until both requests are really queued behind this lock, then let the deadline pass on the DB clock.
      let waiting = 0;
      for (let i = 0; i < 80 && waiting < 2; i++) {
        await new Promise((r) => setTimeout(r, 10));
        const [row] = await prisma.$queryRaw<{ n: number }[]>`
          SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE wait_event_type = 'Lock' AND datname = current_database()`;
        waiting = row.n;
      }
      expect(waiting).toBe(2);
      await tx.$queryRaw`SELECT pg_sleep(1.2)::text`;
    }, { timeout: 10_000 });

    for (const res of await pending!) expect([res.status, res.body.error?.code]).toEqual([409, 'POLL_CLOSED']);
    expect(await assertTalliesMatchVotes(poll.id)).toBe(1);
  });
});
