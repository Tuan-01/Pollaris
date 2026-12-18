import request from 'supertest';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import {
  app,
  assertTalliesMatchVotes,
  auth,
  createPollViaApi,
  createUser,
  expirePoll,
  hidePoll,
  prisma,
  resetDb,
  voteAs,
} from './helpers';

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
    await expirePoll(poll.id);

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

describe('NEW_VOTE notifications', () => {
  const cast = (pollId: string, userId: string, optionId: string) =>
    request(app).post(`/api/polls/${pollId}/vote`).set(auth(userId)).send({ optionId });

  afterEach(() => jest.restoreAllMocks());

  it('tells the creator about a new vote once, without revealing the chosen option', async () => {
    const creator = await createUser();
    const voter = await createUser();
    const poll = await createPollViaApi(creator.id, { title: `Long title ${'x'.repeat(230)}` });
    await cast(poll.id, voter.id, poll.options[1].id).expect(201);

    const sent = await prisma.notification.findMany();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ recipientId: creator.id, actorId: voter.id, pollId: poll.id, type: 'NEW_VOTE' });
    expect(sent[0].content.startsWith(`${voter.username} voted in your poll "Long title`)).toBe(true);
    expect(sent[0].content.endsWith('…".')).toBe(true);
    expect(sent[0].content).not.toContain(poll.options[1].text);
  });

  it('sends nothing for rejected votes, vote changes or the creator voting in their own poll', async () => {
    const creator = await createUser();
    const voter = await createUser();
    const poll = await createPollViaApi(creator.id);
    await cast(poll.id, creator.id, poll.options[0].id).expect(201);
    await cast(poll.id, voter.id, randomUUID()).expect(400);
    expect(await prisma.notification.count()).toBe(0);

    await cast(poll.id, voter.id, poll.options[0].id).expect(201);
    await cast(poll.id, voter.id, poll.options[0].id).expect(409);
    await request(app).put(`/api/polls/${poll.id}/vote`).set(auth(voter.id)).send({ optionId: poll.options[1].id }).expect(200);
    await expirePoll(poll.id);
    await cast(poll.id, (await createUser()).id, poll.options[0].id).expect(409);
    expect(await prisma.notification.count()).toBe(1);
  });

  it('keeps the vote and answers 201 when the notification cannot be stored', async () => {
    const creator = await createUser();
    const voter = await createUser();
    const poll = await createPollViaApi(creator.id);
    const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await prisma.$executeRawUnsafe('ALTER TABLE notifications RENAME TO notifications_off');
    try {
      await cast(poll.id, voter.id, poll.options[0].id).expect(201);
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE notifications_off RENAME TO notifications');
    }
    expect(logged).toHaveBeenCalled();
    expect(await assertTalliesMatchVotes(poll.id)).toBe(1);
  });
});

describe('PUT /api/polls/:id/vote', () => {
  const change = (pollId: string, userId: string, optionId: string) =>
    request(app).put(`/api/polls/${pollId}/vote`).set(auth(userId)).send({ optionId });

  it('moves the vote: same vote id and creation time, same number of voters, tallies follow', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id, { resultPolicy: 'AFTER_VOTE' });
    const [voter] = await voteAs(poll, [0, 0, 1]);
    const before = await prisma.vote.findFirstOrThrow({ where: { userId: voter.id } });

    const res = await change(poll.id, voter.id, poll.options[2].id);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      voteId: before.id,
      optionId: poll.options[2].id,
      poll: { id: poll.id, myVote: poll.options[2].id, results: { totalVotes: 3 } },
    });
    expect(await tallies(poll.id)).toEqual([1, 1, 1]);
    expect(await assertTalliesMatchVotes(poll.id)).toBe(3);
    const after = await prisma.vote.findFirstOrThrow({ where: { userId: voter.id } });
    expect(after).toMatchObject({ id: before.id, createdAt: before.createdAt, optionId: poll.options[2].id });
  });

  it('treats the same option as a successful no-op', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const [voter] = await voteAs(poll, [1]);
    const before = await prisma.vote.findFirstOrThrow({ where: { userId: voter.id } });
    const res = await change(poll.id, voter.id, poll.options[1].id);
    expect([res.status, res.body.data.voteId]).toEqual([200, before.id]);
    expect(await tallies(poll.id)).toEqual([0, 1, 0]);
    expect(await prisma.vote.findFirstOrThrow({ where: { userId: voter.id } })).toEqual(before);
  });

  it('returns 404 NO_EXISTING_VOTE when the user has not voted, and creates nothing', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const res = await change(poll.id, creator.id, poll.options[0].id);
    expect([res.status, res.body.error.code]).toEqual([404, 'NO_EXISTING_VOTE']);
    expect(await prisma.vote.count()).toBe(0);
  });

  it('rejects options of another poll and unknown options, keeping the original vote', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const foreign = await createPollViaApi(creator.id);
    const [voter] = await voteAs(poll, [0]);
    for (const optionId of [foreign.options[0].id, randomUUID()]) {
      const res = await change(poll.id, voter.id, optionId);
      expect([res.status, res.body.error.code]).toEqual([400, 'INVALID_OPTION']);
    }
    expect(await tallies(poll.id)).toEqual([1, 0, 0]);
    expect(await tallies(foreign.id)).toEqual([0, 0, 0]);
    expect((await prisma.vote.findFirstOrThrow({ where: { userId: voter.id } })).optionId).toBe(poll.options[0].id);
  });

  it('rejects changes on closed, expired and hidden polls', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const [voter] = await voteAs(poll, [0]);
    await hidePoll(poll.id);
    expect((await change(poll.id, voter.id, poll.options[1].id)).body.error.code).toBe('POLL_NOT_FOUND');
    await prisma.poll.update({ where: { id: poll.id }, data: { isHidden: false } });
    await expirePoll(poll.id);
    const expired = await change(poll.id, voter.id, poll.options[1].id);
    expect([expired.status, expired.body.error.code]).toEqual([409, 'POLL_CLOSED']);
    await prisma.poll.update({ where: { id: poll.id }, data: { status: 'CLOSED', deadline: new Date(Date.now() + 1e8) } });
    expect((await change(poll.id, voter.id, poll.options[1].id)).body.error.code).toBe('POLL_CLOSED');
    expect(await tallies(poll.id)).toEqual([1, 0, 0]);
  });

  it('rejects guests (401), unknown polls (404) and malformed input (400)', async () => {
    const user = await createUser();
    const id = randomUUID();
    expect((await request(app).put(`/api/polls/${id}/vote`).send({ optionId: id })).status).toBe(401);
    expect((await change(id, user.id, id)).status).toBe(404);
    expect((await change(id, user.id, 'nope')).status).toBe(400);
    expect((await change('nope', user.id, id)).status).toBe(400);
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
