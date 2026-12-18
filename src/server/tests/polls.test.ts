import request from 'supertest';
import { randomUUID } from 'crypto';
import {
  app,
  auth,
  createPollViaApi,
  createUser,
  expirePoll,
  prisma,
  resetDb,
  validPollBody,
  voteAs,
} from './helpers';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe('POST /api/polls', () => {
  it('creates a poll with ordered options (201 + Location)', async () => {
    const creator = await createUser();
    const res = await request(app).post('/api/polls').set(auth(creator.id)).send(validPollBody());

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/polls/${res.body.data.id}`);
    expect(res.body.data).toMatchObject({
      title: 'Which laptop should I buy for university?',
      category: 'TECHNOLOGY',
      status: 'ACTIVE',
      isOpen: true,
      creator: { id: creator.id },
      myVote: null,
      results: { totalVotes: 0 },
    });
    expect(res.body.data.options.map((o: { text: string; order: number }) => [o.order, o.text])).toEqual([
      [1, 'MacBook Air M2'],
      [2, 'ThinkPad X1'],
      [3, 'Dell XPS 13'],
    ]);

    expect(await prisma.pollOption.count({ where: { pollId: res.body.data.id } })).toBe(3);
  });

  it('requires authentication (401)', async () => {
    const res = await request(app).post('/api/polls').send(validPollBody());
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects an invalid / forged token (401)', async () => {
    const res = await request(app)
      .post('/api/polls')
      .set('Authorization', 'Bearer not.a.jwt')
      .send(validPollBody());
    expect(res.status).toBe(401);
  });

  it('rejects a token for a user that does not exist (401) and writes nothing', async () => {
    const res = await request(app).post('/api/polls').set(auth(randomUUID())).send(validPollBody());
    expect(res.status).toBe(401);
    expect(await prisma.poll.count()).toBe(0);
  });

  it.each([
    ['missing title', { title: undefined }],
    ['one option', { options: ['Only'] }],
    ['duplicate options', { options: ['Same', 'same'] }],
    ['past deadline', { deadline: '2020-01-01T00:00:00Z' }],
  ])('returns 400 VALIDATION_ERROR for %s and writes nothing', async (_l, overrides) => {
    const creator = await createUser();
    const res = await request(app).post('/api/polls').set(auth(creator.id)).send(validPollBody(overrides));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await prisma.poll.count()).toBe(0);
  });

  it('returns 400 for malformed JSON', async () => {
    const creator = await createUser();
    const res = await request(app)
      .post('/api/polls')
      .set(auth(creator.id))
      .set('Content-Type', 'application/json')
      .send('{"title":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});

describe('GET /api/polls/:id', () => {
  it('returns poll details to guests', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);

    const res = await request(app).get(`/api/polls/${poll.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(poll.id);
    expect(res.body.data.myVote).toBeNull();
    expect(res.body.data.results.totalVotes).toBe(0);
  });

  it('serves UNLISTED polls by direct id', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id, { visibility: 'UNLISTED' });
    const res = await request(app).get(`/api/polls/${poll.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.visibility).toBe('UNLISTED');
  });

  it('hides results under AFTER_VOTE until the viewer votes; creator always sees them', async () => {
    const creator = await createUser();
    const voter = await createUser();
    const poll = await createPollViaApi(creator.id, { resultPolicy: 'AFTER_VOTE' });

    const guest = await request(app).get(`/api/polls/${poll.id}`);
    expect(guest.body.data.results).toBeNull();
    expect(guest.body.data.resultsHiddenReason).toBe('VOTE_TO_SEE_RESULTS');

    const owner = await request(app).get(`/api/polls/${poll.id}`).set(auth(creator.id));
    expect(owner.body.data.results).not.toBeNull();

    await request(app)
      .post(`/api/polls/${poll.id}/vote`)
      .set(auth(voter.id))
      .send({ optionId: poll.options[0].id })
      .expect(201);

    const after = await request(app).get(`/api/polls/${poll.id}`).set(auth(voter.id));
    expect(after.body.data.myVote).toBe(poll.options[0].id);
    expect(after.body.data.results.totalVotes).toBe(1);
  });

  it('hides results under AFTER_CLOSE while open, shows them once the deadline passes', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id, { resultPolicy: 'AFTER_CLOSE' });

    const open = await request(app).get(`/api/polls/${poll.id}`);
    expect(open.body.data.resultsHiddenReason).toBe('RESULTS_AFTER_CLOSE');

    await expirePoll(poll.id);
    const closed = await request(app).get(`/api/polls/${poll.id}`);
    expect(closed.body.data.isOpen).toBe(false);
    expect(closed.body.data.results).not.toBeNull();
  });

  it('returns 404 for an unknown id and 400 for a non-UUID id', async () => {
    expect((await request(app).get(`/api/polls/${randomUUID()}`)).status).toBe(404);
    const bad = await request(app).get('/api/polls/not-a-uuid');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
  });
});

const PUBLIC_SUMMARY_KEYS = [
  'category', 'commentCount', 'createdAt', 'creator', 'deadline', 'description', 'hasFinalDecision', 'id',
  'isBookmarked', 'isOpen', 'options', 'results', 'status', 'title', 'totalVotes', 'visibility',
];

describe('GET /api/polls', () => {
  const list = async (query: Record<string, unknown> = {}, userId?: string) => {
    const req = request(app).get('/api/polls').query(query);
    const res = await (userId ? req.set(auth(userId)) : req);
    expect(res.status).toBe(200);
    return res.body as { data: Record<string, any>[]; meta: Record<string, number> };
  };
  const titles = async (query: Record<string, unknown> = {}, userId?: string) =>
    (await list(query, userId)).data.map((p) => p.title);

  /** Creates a poll whose age is fixed, so that createdAt ordering is deterministic. */
  const make = async (creatorId: string, title: string, hoursOld: number, overrides: Record<string, unknown> = {}) => {
    const poll = await createPollViaApi(creatorId, { title, ...overrides });
    await prisma.poll.update({ where: { id: poll.id }, data: { createdAt: new Date(Date.now() - hoursOld * 3_600_000) } });
    return poll;
  };

  it('returns exactly the PollSummary contract to guests, with ordered options', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const { data, meta } = await list();

    expect(Object.keys(data[0]).sort()).toEqual(PUBLIC_SUMMARY_KEYS);
    expect(data[0]).toMatchObject({
      id: poll.id,
      creator: { id: creator.id, username: creator.username },
      isOpen: true,
      totalVotes: 0,
      commentCount: 0,
      isBookmarked: false,
      hasFinalDecision: false,
    });
    expect(data[0].options).toEqual(poll.options);
    expect(meta).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
  });

  it('never lists UNLISTED or hidden polls, not even to their creator', async () => {
    const creator = await createUser();
    await make(creator.id, 'A perfectly public poll', 1);
    await make(creator.id, 'An unlisted private poll', 2, { visibility: 'UNLISTED' });
    const hidden = await make(creator.id, 'A moderated hidden poll', 3);
    await prisma.poll.update({ where: { id: hidden.id }, data: { isHidden: true } });

    expect(await titles()).toEqual(['A perfectly public poll']);
    expect(await titles({}, creator.id)).toEqual(['A perfectly public poll']);
    expect(await titles({ q: 'poll' }, creator.id)).toEqual(['A perfectly public poll']);
  });

  it('searches title and description, ignoring case, and treats % and _ literally', async () => {
    const { id } = await createUser();
    await make(id, 'Best PHO restaurant in town', 1, { description: 'Cheap and tasty' });
    await make(id, 'Where to eat this evening', 2, { description: 'Maybe some pho again' });
    await make(id, 'Is a 100% discount realistic', 3, { description: 'snake_case or not' });

    expect(await titles({ q: '  pho ' })).toEqual(['Best PHO restaurant in town', 'Where to eat this evening']);
    expect(await titles({ q: '%' })).toEqual(['Is a 100% discount realistic']);
    expect(await titles({ q: '_' })).toEqual(['Is a 100% discount realistic']);
    expect(await titles({ q: "'; DROP TABLE polls; --" })).toEqual([]);
    expect(await titles({ q: '   ' })).toHaveLength(3);
  });

  it('filters by category and combines filters', async () => {
    const { id } = await createUser();
    await make(id, 'Pizza or sushi tonight', 1, { category: 'FOOD' });
    await make(id, 'Pizza stone or steel', 2, { category: 'LIFESTYLE' });
    expect(await titles({ category: 'FOOD' })).toEqual(['Pizza or sushi tonight']);
    expect(await titles({ category: 'LIFESTYLE', q: 'pizza' })).toEqual(['Pizza stone or steel']);
    expect(await list({ category: 'SPORTS' })).toEqual({
      data: [],
      meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    });
  });

  it('treats an expired poll as closed although its status is still ACTIVE', async () => {
    const { id } = await createUser();
    await make(id, 'This poll is open', 1);
    const expired = await make(id, 'This poll has expired', 2);
    const closed = await make(id, 'This poll was closed', 3);
    await expirePoll(expired.id);
    await prisma.poll.update({ where: { id: closed.id }, data: { status: 'CLOSED' } });

    expect(await titles({ status: 'active' })).toEqual(['This poll is open']);
    expect(await titles({ status: 'closed' })).toEqual(['This poll has expired', 'This poll was closed']);
    expect(await titles({ status: 'all' })).toHaveLength(3);
    const { data } = await list({ status: 'closed' });
    expect(data.map((p) => [p.status, p.isOpen])).toEqual([['ACTIVE', false], ['CLOSED', false]]);
  });

  it('sorts by new, top and trending (open polls only)', async () => {
    const { id } = await createUser();
    const a = await make(id, 'Oldest with two votes', 30);
    const b = await make(id, 'Closed with three votes', 20);
    await make(id, 'Newest without votes', 10);
    await voteAs(a, [0, 1]);
    await voteAs(b, [0, 0, 1]);
    await expirePoll(b.id);

    expect(await titles({ sort: 'new' })).toEqual(['Newest without votes', 'Closed with three votes', 'Oldest with two votes']);
    expect(await titles({ sort: 'top' })).toEqual(['Closed with three votes', 'Oldest with two votes', 'Newest without votes']);
    expect(await titles({ sort: 'trending' })).toEqual(['Oldest with two votes', 'Newest without votes']);
    expect((await list({ sort: 'top' })).data.map((p) => p.totalVotes)).toEqual([3, 2, 0]);
  });

  it.each(['new', 'top', 'trending'])('pages through ties without gaps or repeats (sort=%s)', async (sort) => {
    const { id } = await createUser();
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) ids.push((await createPollViaApi(id, { title: `Tied poll number ${i}` })).id);
    await prisma.poll.updateMany({ data: { createdAt: new Date('2026-01-01T00:00:00Z') } });

    const seen: string[] = [];
    for (const page of [1, 2, 3]) {
      const { data, meta } = await list({ sort, page, pageSize: 3 });
      expect(meta).toEqual({ page, pageSize: 3, total: 7, totalPages: 3 });
      seen.push(...data.map((p) => p.id));
    }
    expect([...seen].sort()).toEqual([...ids].sort());
    expect((await list({ sort, page: 4, pageSize: 3 })).data).toEqual([]);
  });

  it.each([
    { page: 0 }, { page: -1 }, { page: 1.5 }, { page: 'x' }, { page: 999999999 },
    { pageSize: 0 }, { pageSize: 21 },
    { category: 'POLITICS' }, { status: 'open' }, { sort: 'random' },
    { q: 'x'.repeat(101) }, { q: ['a', 'b'] }, { q: '\0' },
  ])('rejects the invalid query %j (400)', async (query) => {
    const res = await request(app).get('/api/polls').query(query);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('applies the result policy per viewer and only ever reveals the number of voters', async () => {
    const creator = await createUser();
    const poll = await make(creator.id, 'Vote first, then look', 1, { resultPolicy: 'AFTER_VOTE' });
    const [voter] = await voteAs(poll, [1]);

    const [guestView] = (await list()).data;
    expect(guestView).toMatchObject({ results: null, totalVotes: 1 });
    expect(JSON.stringify(guestView)).not.toMatch(/voteCount|percentage/);
    expect((await list({}, voter.id)).data[0].results.options[1]).toMatchObject({ voteCount: 1, percentage: 100 });
    expect((await list({}, creator.id)).data[0].results).not.toBeNull();

    await expirePoll(poll.id);
    expect((await list()).data[0].results).not.toBeNull();
  });

  it('reports bookmarks of the viewer only and counts only visible comments', async () => {
    const creator = await createUser();
    const other = await createUser();
    const poll = await createPollViaApi(creator.id);
    await prisma.bookmark.create({ data: { userId: creator.id, pollId: poll.id } });
    const comment = { pollId: poll.id, userId: other.id };
    await prisma.comment.createMany({
      data: [
        { ...comment, content: 'visible' },
        { ...comment, content: 'deleted', isDeleted: true },
        { ...comment, content: 'hidden', isHidden: true },
      ],
    });

    expect((await list({}, creator.id)).data[0]).toMatchObject({ isBookmarked: true, commentCount: 1 });
    expect((await list({}, other.id)).data[0].isBookmarked).toBe(false);
    expect((await list()).data[0].isBookmarked).toBe(false);
  });
});

describe('GET /api/polls/stats', () => {
  it('counts public polls and the votes cast in the last 24 hours only', async () => {
    const { id } = await createUser();
    const open = await createPollViaApi(id);
    const expired = await createPollViaApi(id);
    const unlisted = await createPollViaApi(id, { visibility: 'UNLISTED' });
    const hidden = await createPollViaApi(id);
    await voteAs(open, [0, 1]);
    await voteAs(expired, [0]);
    await voteAs(unlisted, [0]);
    await voteAs(hidden, [0]);
    await expirePoll(expired.id);
    await prisma.poll.update({ where: { id: hidden.id }, data: { isHidden: true } });
    // An old vote changed today is not a new vote.
    const old = await prisma.vote.findFirstOrThrow({ where: { pollId: open.id } });
    await prisma.vote.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 3 * 86_400_000) } });

    const res = await request(app).get('/api/polls/stats');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { activePolls: 1, totalPolls: 2, votesLast24h: 2 } });
  });
});

describe('GET /api/polls/mine', () => {
  it('returns only the caller\'s polls, including UNLISTED, for every status filter', async () => {
    const me = await createUser();
    const other = await createUser();
    await createPollViaApi(other.id, { title: 'Somebody else owns this' });
    const open = await createPollViaApi(me.id, { title: 'Mine and still open', visibility: 'UNLISTED' });
    const expired = await createPollViaApi(me.id, { title: 'Mine and expired' });
    const decided = await createPollViaApi(me.id, { title: 'Mine and decided' });
    await expirePoll(expired.id);
    await prisma.poll.update({
      where: { id: decided.id },
      data: { status: 'CLOSED', finalOptionId: decided.options[0].id, finalReason: 'r', decidedAt: new Date() },
    });

    const mine = async (query: Record<string, string>) => {
      const res = await request(app).get('/api/polls/mine').query(query).set(auth(me.id));
      expect(res.status).toBe(200);
      return (res.body.data as { id: string }[]).map((p) => p.id).sort();
    };
    expect(await mine({})).toEqual([open.id, expired.id, decided.id].sort());
    expect(await mine({ status: 'all', userId: other.id })).toHaveLength(3);
    expect(await mine({ status: 'active' })).toEqual([open.id]);
    expect(await mine({ status: 'closed' })).toEqual([expired.id, decided.id].sort());
    expect(await mine({ status: 'needs_decision' })).toEqual([expired.id]);
  });

  it('requires authentication (401) and a valid status (400)', async () => {
    const me = await createUser();
    expect((await request(app).get('/api/polls/mine')).status).toBe(401);
    expect((await request(app).get('/api/polls/mine?status=open').set(auth(me.id))).status).toBe(400);
  });
});
