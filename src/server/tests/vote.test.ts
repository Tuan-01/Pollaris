import request from 'supertest';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { app, auth, createPollViaApi, createUser, prisma, resetDb } from './helpers';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

async function tallies(pollId: string) {
  const options = await prisma.pollOption.findMany({ where: { pollId }, orderBy: { order: 'asc' } });
  return options.map((o) => o.voteCount);
}

describe('POST /api/polls/:id/vote', () => {
  it('records the vote and increments the chosen option tally (201)', async () => {
    const creator = await createUser();
    const voter = await createUser();
    const poll = await createPollViaApi(creator.id);

    const res = await request(app)
      .post(`/api/polls/${poll.id}/vote`)
      .set(auth(voter.id))
      .send({ optionId: poll.options[1].id });

    expect(res.status).toBe(201);
    expect(res.body.data.optionId).toBe(poll.options[1].id);
    expect(res.body.data.poll.myVote).toBe(poll.options[1].id);
    expect(res.body.data.poll.results.totalVotes).toBe(1);
    expect(await tallies(poll.id)).toEqual([0, 1, 0]);
    expect(await prisma.vote.count({ where: { pollId: poll.id } })).toBe(1);
  });

  it('rejects a second vote by the same user with 409 and leaves tallies unchanged', async () => {
    const creator = await createUser();
    const voter = await createUser();
    const poll = await createPollViaApi(creator.id);

    await request(app).post(`/api/polls/${poll.id}/vote`).set(auth(voter.id)).send({ optionId: poll.options[0].id }).expect(201);
    const second = await request(app)
      .post(`/api/polls/${poll.id}/vote`)
      .set(auth(voter.id))
      .send({ optionId: poll.options[2].id });

    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('ALREADY_VOTED');
    expect(await tallies(poll.id)).toEqual([1, 0, 0]);
  });

  it('rejects an option that belongs to another poll (400 INVALID_OPTION)', async () => {
    const creator = await createUser();
    const voter = await createUser();
    const pollA = await createPollViaApi(creator.id);
    const pollB = await createPollViaApi(creator.id);

    const res = await request(app)
      .post(`/api/polls/${pollA.id}/vote`)
      .set(auth(voter.id))
      .send({ optionId: pollB.options[0].id });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_OPTION');
    expect(await prisma.vote.count()).toBe(0);
    expect(await tallies(pollB.id)).toEqual([0, 0, 0]);
  });

  it('rejects a non-existent option (400 INVALID_OPTION)', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const res = await request(app).post(`/api/polls/${poll.id}/vote`).set(auth(creator.id)).send({ optionId: randomUUID() });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_OPTION');
  });

  it('rejects votes after the deadline (409 POLL_CLOSED)', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    // castVote checks `deadline > now()` with the DATABASE clock, so the expired deadline is derived from that
    // same clock. Using the app clock (Date.now()) made the test depend on app/DB clock agreement.
    await prisma.$executeRaw`UPDATE polls SET deadline = now() - interval '1 second' WHERE id = ${poll.id}::uuid`;

    const res = await request(app).post(`/api/polls/${poll.id}/vote`).set(auth(creator.id)).send({ optionId: poll.options[0].id });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('POLL_CLOSED');
    expect(await prisma.vote.count()).toBe(0);
  });

  it('rejects votes on a CLOSED poll (409 POLL_CLOSED)', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    await prisma.poll.update({ where: { id: poll.id }, data: { status: 'CLOSED' } });

    const res = await request(app).post(`/api/polls/${poll.id}/vote`).set(auth(creator.id)).send({ optionId: poll.options[0].id });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('POLL_CLOSED');
  });

  it('returns 404 for an unknown poll, 401 without a token, 400 for a bad body', async () => {
    const user = await createUser();
    expect(
      (await request(app).post(`/api/polls/${randomUUID()}/vote`).set(auth(user.id)).send({ optionId: randomUUID() })).status,
    ).toBe(404);
    expect((await request(app).post(`/api/polls/${randomUUID()}/vote`).send({ optionId: randomUUID() })).status).toBe(401);
    const bad = await request(app).post(`/api/polls/${randomUUID()}/vote`).set(auth(user.id)).send({});
    expect(bad.status).toBe(400);
  });

  it('rejects a vote from a token whose user does not exist (401) without changing tallies', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const res = await request(app).post(`/api/polls/${poll.id}/vote`).set(auth(randomUUID())).send({ optionId: poll.options[0].id });
    expect(res.status).toBe(401);
    expect(await tallies(poll.id)).toEqual([0, 0, 0]);
  });
});

describe('database-level guarantees (bypassing the API)', () => {
  it('UNIQUE(poll_id, user_id) rejects a duplicate vote row', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    await prisma.vote.create({ data: { pollId: poll.id, userId: creator.id, optionId: poll.options[0].id } });

    await expect(
      prisma.vote.create({ data: { pollId: poll.id, userId: creator.id, optionId: poll.options[1].id } }),
    ).rejects.toMatchObject({ code: 'P2002' } satisfies Partial<Prisma.PrismaClientKnownRequestError>);
  });

  it('composite FK rejects a vote whose option belongs to another poll', async () => {
    const creator = await createUser();
    const pollA = await createPollViaApi(creator.id);
    const pollB = await createPollViaApi(creator.id);
    await expect(
      prisma.vote.create({ data: { pollId: pollA.id, userId: creator.id, optionId: pollB.options[0].id } }),
    ).rejects.toMatchObject({ code: 'P2003' });
  });

  it('CHECK constraint forbids negative tallies', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    await expect(
      prisma.pollOption.update({ where: { id: poll.options[0].id }, data: { voteCount: { decrement: 1 } } }),
    ).rejects.toThrow(/poll_options_vote_count_nonnegative/);
  });
});
