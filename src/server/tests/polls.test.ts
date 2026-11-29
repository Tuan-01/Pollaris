import request from 'supertest';
import { randomUUID } from 'crypto';
import { app, auth, createPollViaApi, createUser, prisma, resetDb, validPollBody } from './helpers';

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

    await prisma.poll.update({ where: { id: poll.id }, data: { deadline: new Date(Date.now() - 1000) } });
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
