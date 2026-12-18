/**
 * UC09 — threaded comments. Requests go through a real listening server so that parallel ones truly overlap.
 */
import { randomUUID } from 'crypto';
import http from 'http';
import type { AddressInfo } from 'net';
import request from 'supertest';
import { CreateCommentSchema } from '../src/types/comment.schemas';
import { containsProfanity } from '../src/utils/profanity';
import {
  app,
  auth,
  createPollViaApi,
  createUser,
  createUsers,
  expirePoll,
  hidePoll,
  prisma,
  resetDb,
} from './helpers';

interface Node {
  id: string;
  content: string;
  isDeleted: boolean;
  author: { id: string; username: string; displayName: string | null };
  optionTag: { id: string; text: string } | null;
  voterBadge: { optionId: string; optionText: string } | null;
  upvoteCount: number;
  upvotedByMe: boolean;
  replies: Node[];
}

let server: http.Server;
let baseUrl: string;

beforeAll((done) => {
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

const as = (userId?: string, role: 'USER' | 'ADMIN' = 'USER') => (userId ? auth(userId, role) : {});

async function getTree(pollId: string, userId?: string, role: 'USER' | 'ADMIN' = 'USER'): Promise<Node[]> {
  const res = await request(baseUrl).get(`/api/polls/${pollId}/comments`).set(as(userId, role));
  expect(res.status).toBe(200);
  return res.body.data;
}

const vote = (pollId: string, userId: string, optionId: string) =>
  request(baseUrl).post(`/api/polls/${pollId}/vote`).set(auth(userId)).send({ optionId }).expect(201);

const post = (pollId: string, userId: string | undefined, body: object) =>
  request(baseUrl).post(`/api/polls/${pollId}/comments`).set(as(userId)).send(body);

const remove = (commentId: string, userId?: string, role: 'USER' | 'ADMIN' = 'USER') =>
  request(baseUrl).delete(`/api/comments/${commentId}`).set(as(userId, role));

const toggle = (commentId: string, userId?: string) =>
  request(baseUrl).post(`/api/comments/${commentId}/upvote`).set(as(userId));

/** Fails unless the cached counter equals the stored upvotes; returns it. */
async function assertUpvotesConsistent(commentId: string) {
  const row = await prisma.comment.findUniqueOrThrow({
    where: { id: commentId },
    include: { _count: { select: { upvotes: true } } },
  });
  expect(row.upvoteCount).toBe(row._count.upvotes);
  return row.upvoteCount;
}

/** "root(reply(nested),reply)" — makes the expected structure readable. */
const outline = (nodes: Node[]): string =>
  nodes.map((n) => n.content + (n.replies.length ? `(${outline(n.replies)})` : '')).join(',');

const flatten = (nodes: Node[]): Node[] => nodes.flatMap((n) => [n, ...flatten(n.replies)]);

let clock = Date.parse('2026-01-01T00:00:00Z');
/** Inserts a comment directly, one second after the previous one, so that the order is deterministic. */
async function insert(pollId: string, userId: string, content: string, data: Record<string, unknown> = {}) {
  clock += 1000;
  return prisma.comment.create({ data: { pollId, userId, content, createdAt: new Date(clock), ...data } });
}

describe('containsProfanity', () => {
  it.each([
    'What the FUCK', 'this is bullshit.', 'fuuuuck', 'f.u.c.k', 'f u c k you', 'ｆｕｃｋ', 'fu\u200bck',
    'Đồ chó đẻ', 'ĐỊT', 'địt'.normalize('NFD'), 'con   đĩ', 'ngon vcl', 'đm!', 'l-ồ-n',
  ])('flags %j', (text) => expect(containsProfanity(text)).toBe(true));

  it.each([
    'Scunthorpe cocktail recipes', 'Please push it to main', 'Dick Smith wrote this', 'fire retardant',
    'Mua hai lon bia', 'Óc chó rất bổ dưỡng', 'Giá 50 đ, m nghĩ sao?', 'Buổi tối các bạn đi du lịch Đà Lạt',
    'This laptop is terrible, overpriced and I hate the keyboard', 'Máy này tệ, pin yếu và rất đáng thất vọng',
  ])('accepts %j', (text) => expect(containsProfanity(text)).toBe(false));
});

describe('CreateCommentSchema', () => {
  const content = (value: unknown) => CreateCommentSchema.safeParse({ content: value });

  it('trims the ends but keeps Vietnamese text, punctuation, emoji and line breaks', () => {
    expect(CreateCommentSchema.parse({ content: '  Pin rất tốt!\n\nNhưng   hơi đắt… 👍🏽  ' }).content).toBe(
      'Pin rất tốt!\n\nNhưng   hơi đắt… 👍🏽',
    );
  });

  it('accepts 1 to 1000 characters', () => {
    expect(content('x').success).toBe(true);
    expect(content(` ${'ệ'.repeat(1000)} `).success).toBe(true);
    expect(content('x'.repeat(1001)).success).toBe(false);
  });

  it.each([undefined, null, 5, '', ' \n\t ', '\u200b\u200b', 'a\0b'])('rejects the content %j', (value) => {
    expect(content(value).success).toBe(false);
  });

  it.each(['userId', 'upvoteCount', 'isDeleted', 'isHidden', 'voterBadge'])('rejects a client-supplied %s', (key) => {
    expect(CreateCommentSchema.safeParse({ content: 'ok', [key]: 1 }).success).toBe(false);
  });
});

describe('GET /api/polls/:id/comments', () => {
  it('returns an empty list, 404 for unknown polls and 400 for malformed ids', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    expect(await getTree(poll.id)).toEqual([]);
    expect((await request(baseUrl).get(`/api/polls/${randomUUID()}/comments`)).body.error.code).toBe('POLL_NOT_FOUND');
    expect((await request(baseUrl).get('/api/polls/nope/comments')).status).toBe(400);
  });

  it('follows poll visibility: UNLISTED by link, hidden only for creator and admin', async () => {
    const creator = await createUser();
    const other = await createUser();
    const poll = await createPollViaApi(creator.id, { visibility: 'UNLISTED' });
    await insert(poll.id, other.id, 'hello');
    expect(outline(await getTree(poll.id))).toBe('hello');

    await hidePoll(poll.id);
    const url = `/api/polls/${poll.id}/comments`;
    expect((await request(baseUrl).get(url)).status).toBe(404);
    expect((await request(baseUrl).get(url).set(auth(other.id))).status).toBe(404); // even the comment author
    expect(outline(await getTree(poll.id, creator.id))).toBe('hello');
    expect(outline(await getTree(poll.id, other.id, 'ADMIN'))).toBe('hello');
  });

  it('builds the tree: newest thread first, replies oldest first, any depth', async () => {
    const { id: userId } = await createUser();
    const poll = await createPollViaApi(userId);
    const a = await insert(poll.id, userId, 'a');
    await insert(poll.id, userId, 'b');
    const a1 = await insert(poll.id, userId, 'a1', { parentId: a.id });
    await insert(poll.id, userId, 'a2', { parentId: a.id });
    let parentId = (await insert(poll.id, userId, 'a1x', { parentId: a1.id })).id;
    for (const content of ['d4', 'd5', 'd6']) parentId = (await insert(poll.id, userId, content, { parentId })).id;
    expect(outline(await getTree(poll.id))).toBe('b,a(a1(a1x(d4(d5(d6)))),a2)');
  });

  it('keeps a stable order for comments created at the same instant', async () => {
    const { id: userId } = await createUser();
    const poll = await createPollViaApi(userId);
    const createdAt = new Date();
    for (let i = 0; i < 6; i++) await insert(poll.id, userId, `c${i}`, { createdAt });
    const ids = (await getTree(poll.id)).map((n) => n.id);
    expect(ids).toEqual([...ids].sort().reverse());
  });

  it('returns exactly the CommentNode contract and nothing private', async () => {
    const creator = await createUser();
    const author = await createUser();
    const poll = await createPollViaApi(creator.id);
    await insert(poll.id, author.id, 'hi', { optionId: poll.options[0].id });
    const res = await request(baseUrl).get(`/api/polls/${poll.id}/comments`);
    expect(res.body.data).toEqual([
      {
        id: expect.any(String),
        content: 'hi',
        createdAt: expect.stringMatching(/Z$/),
        isDeleted: false,
        author: { id: author.id, username: author.username, displayName: null },
        optionTag: { id: poll.options[0].id, text: poll.options[0].text },
        voterBadge: null,
        upvoteCount: 0,
        upvotedByMe: false,
        replies: [],
      },
    ]);
    expect(res.text).not.toContain(author.email);
  });

  it('shows deleted comments as empty placeholders that keep their replies', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    await vote(poll.id, creator.id, poll.options[0].id);
    const parent = await insert(poll.id, creator.id, 'secret text', {
      isDeleted: true, optionId: poll.options[1].id, upvoteCount: 3,
    });
    await insert(poll.id, creator.id, 'reply', { parentId: parent.id });

    const tree = await getTree(poll.id, creator.id);
    expect(outline(tree)).toBe('[deleted](reply)');
    expect(tree[0]).toMatchObject({ isDeleted: true, optionTag: null, voterBadge: null, upvoteCount: 0 });
    expect(JSON.stringify(tree)).not.toContain('secret');
  });

  it('drops hidden comments but moves their replies up to the nearest visible ancestor', async () => {
    const { id: userId } = await createUser();
    const poll = await createPollViaApi(userId);
    const hidden = { isHidden: true };
    const root = await insert(poll.id, userId, 'root');
    const h1 = await insert(poll.id, userId, 'BAD1', { parentId: root.id, ...hidden });
    const h2 = await insert(poll.id, userId, 'BAD2', { parentId: h1.id, ...hidden });
    await insert(poll.id, userId, 'kept', { parentId: h2.id });
    const hiddenRoot = await insert(poll.id, userId, 'BAD3', { ...hidden, isDeleted: true });
    await insert(poll.id, userId, 'promoted', { parentId: hiddenRoot.id });

    for (const role of ['USER', 'ADMIN'] as const) {
      const tree = await getTree(poll.id, userId, role);
      expect(outline(tree)).toBe('promoted,root(kept)');
      expect(JSON.stringify(tree)).not.toContain('BAD');
    }
  });

  it('survives an abusively long reply chain without losing a comment', async () => {
    const { id: userId } = await createUser();
    const poll = await createPollViaApi(userId);
    const ids = Array.from({ length: 5000 }, () => randomUUID());
    for (let start = 0; start < ids.length; start += 1000) {
      await prisma.comment.createMany({
        data: ids.slice(start, start + 1000).map((id, i) => ({
          id,
          pollId: poll.id,
          userId,
          content: `${start + i}`,
          parentId: ids[start + i - 1] ?? null,
          createdAt: new Date(Date.parse('2026-01-01T00:00:00Z') + (start + i) * 1000),
        })),
      });
    }
    const tree = await getTree(poll.id);
    // Chain order is preserved: first down the nested levels, then through the flat list.
    expect(flatten(tree).map((n) => n.content)).toEqual(ids.map((_, i) => String(i)));
    let depth = 0;
    for (let level = tree; level.length; level = level.flatMap((n) => n.replies)) depth++;
    expect(depth).toBe(101);
  });

  it('survives circular parents in corrupt data', async () => {
    const { id: userId } = await createUser();
    const poll = await createPollViaApi(userId);
    const a = await insert(poll.id, userId, 'x', { isHidden: true });
    const b = await insert(poll.id, userId, 'y', { isHidden: true, parentId: a.id });
    await prisma.comment.update({ where: { id: a.id }, data: { parentId: b.id } });
    await insert(poll.id, userId, 'ok', { parentId: b.id });
    expect(outline(await getTree(poll.id))).toBe('ok');
  });

  it('agrees with commentCount: placeholders and hidden comments are not counted', async () => {
    const { id: userId } = await createUser();
    const poll = await createPollViaApi(userId);
    const parent = await insert(poll.id, userId, 'deleted', { isDeleted: true });
    await insert(poll.id, userId, 'reply', { parentId: parent.id });
    await insert(poll.id, userId, 'hidden', { isHidden: true });
    await insert(poll.id, userId, 'plain');

    const nodes = flatten(await getTree(poll.id));
    expect(nodes).toHaveLength(3);
    const visible = nodes.filter((n) => !n.isDeleted).length;
    const detail = await request(baseUrl).get(`/api/polls/${poll.id}`);
    const feed = await request(baseUrl).get('/api/polls');
    expect([visible, detail.body.data.commentCount, feed.body.data[0].commentCount]).toEqual([2, 2, 2]);
  });
});

describe('voter badges', () => {
  it('come from the current vote of the author, not from the option tag or the viewer', async () => {
    const creator = await createUser();
    const voter = await createUser();
    const nonVoter = await createUser();
    const poll = await createPollViaApi(creator.id);
    const [a, b, c] = poll.options;
    await vote(poll.id, voter.id, a.id);
    await vote(poll.id, creator.id, c.id);
    await insert(poll.id, nonVoter.id, 'no vote', { optionId: b.id });
    const comment = await insert(poll.id, voter.id, 'about B', { optionId: b.id });
    await insert(poll.id, voter.id, 'same badge in replies', { parentId: comment.id });

    const [first, second] = await getTree(poll.id, creator.id);
    expect(first.optionTag).toEqual({ id: b.id, text: b.text });
    expect(first.voterBadge).toEqual({ optionId: a.id, optionText: a.text });
    expect(first.replies[0].voterBadge).toEqual(first.voterBadge);
    expect(second.voterBadge).toBeNull();

    await request(baseUrl).put(`/api/polls/${poll.id}/vote`).set(auth(voter.id)).send({ optionId: c.id }).expect(200);
    expect((await getTree(poll.id))[0].voterBadge).toEqual({ optionId: c.id, optionText: c.text });
  });

  it.each([
    // policy, then who sees badges while the poll is open
    ['ALWAYS', { guest: true, outsider: true, admin: true, voter: true, creator: true }],
    ['AFTER_VOTE', { guest: false, outsider: false, admin: false, voter: true, creator: true }],
    ['AFTER_CLOSE', { guest: false, outsider: false, admin: false, voter: false, creator: true }],
  ])('follow the result policy %s exactly as the results do', async (resultPolicy, whileOpen) => {
    const [creator, voter, outsider] = [await createUser(), await createUser(), await createUser()];
    const poll = await createPollViaApi(creator.id, { resultPolicy });
    await vote(poll.id, voter.id, poll.options[1].id);
    await insert(poll.id, voter.id, 'comment');

    const look = async () => {
      const seen: Record<string, boolean> = {};
      for (const [name, id, role] of [
        ['guest', undefined, 'USER'], ['outsider', outsider.id, 'USER'], ['admin', outsider.id, 'ADMIN'],
        ['voter', voter.id, 'USER'], ['creator', creator.id, 'USER'],
      ] as const) {
        const [node] = await getTree(poll.id, id, role);
        seen[name] = node.voterBadge !== null;
        const detail = await request(baseUrl).get(`/api/polls/${poll.id}`).set(as(id, role));
        expect(seen[name]).toBe(detail.body.data.results !== null);
        if (!seen[name]) expect(JSON.stringify(node)).not.toContain(poll.options[1].id);
      }
      return seen;
    };
    expect(await look()).toEqual(whileOpen);
    await expirePoll(poll.id); // status stays ACTIVE
    expect(Object.values(await look())).toEqual(Array(5).fill(true));
  });
});

describe('POST /api/polls/:id/comments', () => {
  it('stores the comment and returns the same node that GET shows afterwards', async () => {
    const creator = await createUser();
    const author = await createUser();
    const poll = await createPollViaApi(creator.id);
    await vote(poll.id, author.id, poll.options[0].id);

    const content = '<script>alert(1)</script>\nPin tốt, nhưng đắt!';
    const res = await post(poll.id, author.id, { content: `  ${content} `, optionId: poll.options[1].id });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      content, // stored as typed: the JSON API never renders HTML, and React escapes it
      isDeleted: false,
      author: { id: author.id, username: author.username, displayName: null },
      optionTag: { id: poll.options[1].id, text: poll.options[1].text },
      voterBadge: { optionId: poll.options[0].id, optionText: poll.options[0].text },
      upvoteCount: 0,
      upvotedByMe: false,
      replies: [],
    });
    expect(await getTree(poll.id, author.id)).toEqual([res.body.data]);
  });

  it('nests replies, with or without their own option tag', async () => {
    const { id: userId } = await createUser();
    const poll = await createPollViaApi(userId);
    const root = (await post(poll.id, userId, { content: 'root', optionId: poll.options[0].id })).body.data;
    const reply = (await post(poll.id, userId, { content: 'reply', parentId: root.id })).body.data;
    expect(reply.optionTag).toBeNull(); // not inherited
    const nested = await post(poll.id, userId, { content: 'nested', parentId: reply.id, optionId: poll.options[2].id });
    expect(nested.body.data.optionTag.id).toBe(poll.options[2].id);
    expect(outline(await getTree(poll.id))).toBe('root(reply(nested))');
  });

  it('hides the badge while the author may not see results, and accepts comments after closing', async () => {
    const creator = await createUser();
    const author = await createUser();
    const poll = await createPollViaApi(creator.id, { resultPolicy: 'AFTER_CLOSE' });
    await vote(poll.id, author.id, poll.options[0].id);
    expect((await post(poll.id, author.id, { content: 'open' })).body.data.voterBadge).toBeNull();
    await expirePoll(poll.id);
    const res = await post(poll.id, author.id, { content: 'closed' });
    expect([res.status, res.body.data.voterBadge.optionId]).toEqual([201, poll.options[0].id]);
  });

  it('rejects missing, forged and orphaned tokens (401)', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    expect((await post(poll.id, undefined, { content: 'hi' })).status).toBe(401);
    const forged = await request(baseUrl)
      .post(`/api/polls/${poll.id}/comments`)
      .set('Authorization', 'Bearer a.b.c')
      .send({ content: 'hi' });
    expect(forged.status).toBe(401);
    expect((await post(poll.id, randomUUID(), { content: 'hi' })).status).toBe(401);
    expect(await prisma.comment.count()).toBe(0);
  });

  it('rejects invalid input, foreign options and unavailable parents, writing nothing', async () => {
    const { id: userId } = await createUser();
    const poll = await createPollViaApi(userId);
    const other = await createPollViaApi(userId);
    const foreign = await insert(other.id, userId, 'elsewhere');
    const deleted = await insert(poll.id, userId, 'gone', { isDeleted: true });
    const hidden = await insert(poll.id, userId, 'moderated', { isHidden: true });
    const before = await prisma.comment.count();

    const cases: [object, string][] = [
      [{ content: '   ' }, 'VALIDATION_ERROR'],
      [{ content: 'ok', userId: randomUUID() }, 'VALIDATION_ERROR'],
      [{ content: 'ok', optionId: 'nope' }, 'VALIDATION_ERROR'],
      [{ content: 'Đồ chó đẻ' }, 'INAPPROPRIATE_CONTENT'],
      [{ content: 'ok', optionId: other.options[0].id }, 'INVALID_OPTION'],
      [{ content: 'ok', optionId: randomUUID() }, 'INVALID_OPTION'],
      ...[foreign.id, deleted.id, hidden.id, randomUUID()].map((parentId): [object, string] => [
        { content: 'ok', parentId },
        'INVALID_PARENT',
      ]),
    ];
    for (const [body, code] of cases) {
      const me = await createUser(); // separate quota
      const res = await post(poll.id, me.id, body);
      expect([res.status, res.body.error.code]).toEqual([400, code]);
    }
    expect((await post(randomUUID(), userId, { content: 'ok' })).status).toBe(404);
    await hidePoll(poll.id);
    expect((await post(poll.id, (await createUser()).id, { content: 'ok' })).status).toBe(404);
    expect(await prisma.comment.count()).toBe(before);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('allows 10 comments and replies per minute and user, then answers 429', async () => {
    const me = await createUser();
    const other = await createUser();
    const poll = await createPollViaApi(me.id);
    const root = (await post(poll.id, me.id, { content: 'first' })).body.data;
    for (let i = 2; i <= 9; i++) await post(poll.id, me.id, { content: `n${i}`, parentId: root.id }).expect(201);
    await post(poll.id, me.id, { content: '' }).expect(400); // counts as the 10th attempt

    const blocked = await post(poll.id, me.id, { content: 'too fast' });
    expect([blocked.status, blocked.body.error.code]).toEqual([429, 'TOO_MANY_REQUESTS']);
    expect(blocked.headers['retry-after']).toBeDefined();
    expect(await prisma.comment.count()).toBe(9);

    // Same IP, other account; and the limit covers nothing but posting.
    await post(poll.id, other.id, { content: 'hello' }).expect(201);
    expect(await getTree(poll.id, me.id)).toHaveLength(2);
    await toggle(root.id, me.id).expect(200);
    await vote(poll.id, me.id, poll.options[0].id);
    await remove(root.id, me.id).expect(204);
  });
});

describe('DELETE /api/comments/:id', () => {
  it('soft-deletes for the author, idempotently, keeping replies and the stored text', async () => {
    const creator = await createUser();
    const author = await createUser();
    const poll = await createPollViaApi(creator.id);
    const comment = await insert(poll.id, author.id, 'my opinion');
    await insert(poll.id, creator.id, 'reply', { parentId: comment.id });
    const count = async () => (await request(baseUrl).get(`/api/polls/${poll.id}`)).body.data.commentCount;
    expect(await count()).toBe(2);

    const res = await remove(comment.id, author.id);
    expect([res.status, res.text]).toEqual([204, '']);
    await remove(comment.id, author.id).expect(204);
    expect(outline(await getTree(poll.id, author.id))).toBe('[deleted](reply)');
    expect(await count()).toBe(1);
    expect(await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } })).toMatchObject({
      isDeleted: true,
      content: 'my opinion',
    });
    expect(await prisma.notification.count()).toBe(0);
  });

  it('allows admins, but neither guests, other members nor the poll creator', async () => {
    const creator = await createUser();
    const author = await createUser();
    const poll = await createPollViaApi(creator.id);
    const { id } = await insert(poll.id, author.id, 'mine');
    expect((await remove(id)).status).toBe(401);
    expect((await remove(id, creator.id)).status).toBe(403);
    expect((await remove(randomUUID(), author.id)).body.error.code).toBe('COMMENT_NOT_FOUND');
    expect((await remove('nope', author.id)).status).toBe(400);
    expect(outline(await getTree(poll.id))).toBe('mine');

    await prisma.comment.update({ where: { id }, data: { isHidden: true } });
    expect((await remove(id, creator.id)).status).toBe(404); // moderated content is not confirmed to exist
    await remove(id, creator.id, 'ADMIN').expect(204);
    expect((await prisma.comment.findUniqueOrThrow({ where: { id } })).isDeleted).toBe(true);
  });
});

describe('POST /api/comments/:id/upvote', () => {
  it("toggles per user and reports the viewer's own state", async () => {
    const author = await createUser();
    const fan = await createUser();
    const poll = await createPollViaApi(author.id);
    const { id } = await insert(poll.id, author.id, 'good point');

    expect((await toggle(id, fan.id)).body).toEqual({ data: { upvoteCount: 1, upvotedByMe: true } });
    expect((await toggle(id, author.id)).body).toEqual({ data: { upvoteCount: 2, upvotedByMe: true } });
    expect((await toggle(id, fan.id)).body).toEqual({ data: { upvoteCount: 1, upvotedByMe: false } });
    const state = async (userId?: string) => {
      const [node] = await getTree(poll.id, userId);
      return [node.upvoteCount, node.upvotedByMe];
    };
    expect(await state(author.id)).toEqual([1, true]);
    expect(await state(fan.id)).toEqual([1, false]);
    expect(await state()).toEqual([1, false]);
    expect((await toggle(id, fan.id)).body.data.upvoteCount).toBe(2);
    expect(await assertUpvotesConsistent(id)).toBe(2);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('rejects guests, unknown, deleted, hidden and inaccessible comments, changing nothing', async () => {
    const creator = await createUser();
    const user = await createUser();
    const poll = await createPollViaApi(creator.id);
    const ok = await insert(poll.id, creator.id, 'ok');
    const deleted = await insert(poll.id, creator.id, 'd', { isDeleted: true });
    const hidden = await insert(poll.id, creator.id, 'h', { isHidden: true });

    expect((await toggle(ok.id)).status).toBe(401);
    expect((await toggle(ok.id, randomUUID())).status).toBe(401); // deleted account
    expect((await toggle('nope', user.id)).status).toBe(400);
    for (const id of [randomUUID(), deleted.id, hidden.id]) {
      expect((await toggle(id, user.id)).body.error.code).toBe('COMMENT_NOT_FOUND');
    }
    await hidePoll(poll.id);
    expect((await toggle(ok.id, user.id)).status).toBe(404);
    expect((await toggle(ok.id, creator.id)).status).toBe(200);
    expect(await assertUpvotesConsistent(ok.id)).toBe(1);
    expect(await prisma.commentUpvote.count()).toBe(1);
  });
});

describe('comment notifications', () => {
  const sent = async () =>
    (await prisma.notification.findMany({ orderBy: { createdAt: 'asc' } })).map((n) => [n.type, n.recipientId, n.actorId]);

  it('sends NEW_COMMENT to the creator and COMMENT_REPLY to the parent author, never to the actor', async () => {
    const [creator, bob, carol] = [await createUser(), await createUser(), await createUser()];
    const poll = await createPollViaApi(creator.id, { title: `Long ${'x'.repeat(240)}` });
    const root = (await post(poll.id, bob.id, { content: 'private words' })).body.data;
    await post(poll.id, carol.id, { content: 'reply', parentId: root.id }).expect(201);
    await post(poll.id, bob.id, { content: 'answering myself', parentId: root.id }).expect(201);
    await post(poll.id, creator.id, { content: 'my own poll' }).expect(201);

    expect(await sent()).toEqual([
      ['NEW_COMMENT', creator.id, bob.id],
      ['COMMENT_REPLY', bob.id, carol.id],
      ['NEW_COMMENT', creator.id, carol.id],
      ['NEW_COMMENT', creator.id, bob.id],
    ]);
    for (const { content, pollId } of await prisma.notification.findMany()) {
      expect(pollId).toBe(poll.id);
      expect(content).toMatch(/^u_\w+ (commented on your poll|replied to your comment in) "Long x+…"\.$/);
    }
  });

  it('sends one notification when the creator is also the parent author', async () => {
    const [creator, bob] = [await createUser(), await createUser()];
    const poll = await createPollViaApi(creator.id);
    const root = await insert(poll.id, creator.id, 'any advice?');
    await post(poll.id, bob.id, { content: 'yes', parentId: root.id }).expect(201);
    expect(await sent()).toEqual([['COMMENT_REPLY', creator.id, bob.id]]);
  });

  it('keeps the comment when the notification cannot be stored', async () => {
    const [creator, bob] = [await createUser(), await createUser()];
    const poll = await createPollViaApi(creator.id);
    const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await prisma.$executeRawUnsafe('ALTER TABLE notifications RENAME TO notifications_off');
    try {
      await post(poll.id, bob.id, { content: 'still here' }).expect(201);
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE notifications_off RENAME TO notifications');
    }
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
    expect(outline(await getTree(poll.id))).toBe('still here');
  });
});

describe('concurrency', () => {
  it.each([
    [20, 0],
    [21, 1],
  ])('%i parallel toggles by one user behave like consecutive clicks', async (n, expected) => {
    const { id: userId } = await createUser();
    const poll = await createPollViaApi(userId);
    const { id } = await insert(poll.id, userId, 'c');
    const responses = await Promise.all(Array.from({ length: n }, () => toggle(id, userId)));
    expect(responses.map((r) => r.status)).toEqual(Array(n).fill(200));
    expect(responses.filter((r) => r.body.data.upvotedByMe)).toHaveLength(Math.ceil(n / 2));
    expect(await assertUpvotesConsistent(id)).toBe(expected);
  });

  it('50 users upvoting at once lose no update', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const { id } = await insert(poll.id, creator.id, 'c');
    const users = await createUsers(50);
    const responses = await Promise.all(users.map((u) => toggle(id, u.id)));
    expect(responses.map((r) => r.status)).toEqual(Array(50).fill(200));
    // Every intermediate total was handed out exactly once.
    expect(responses.map((r) => r.body.data.upvoteCount).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 50 }, (_, i) => i + 1),
    );
    expect(await assertUpvotesConsistent(id)).toBe(50);
  });

  it('mixed adds and removes across two comments stay consistent', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const [a, b] = [await insert(poll.id, creator.id, 'a'), await insert(poll.id, creator.id, 'b')];
    const users = await createUsers(30);
    const upvoted = users.slice(0, 12);
    await prisma.commentUpvote.createMany({ data: upvoted.map((u) => ({ commentId: a.id, userId: u.id })) });
    await prisma.comment.update({ where: { id: a.id }, data: { upvoteCount: 12 } });

    const responses = await Promise.all(users.flatMap((u) => [toggle(a.id, u.id), toggle(b.id, u.id)]));
    expect(responses.every((r) => r.status === 200)).toBe(true);
    expect(await assertUpvotesConsistent(a.id)).toBe(18);
    expect(await assertUpvotesConsistent(b.id)).toBe(30);
  });

  it('upvotes racing with deletion are fully applied or fully rejected', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const { id } = await insert(poll.id, creator.id, 'c');
    const users = await createUsers(30);
    const upvotes = Promise.all(users.map((u) => toggle(id, u.id)));
    const deletion = new Promise((r) => setTimeout(r, 15)).then(() => remove(id, creator.id));
    const responses = await upvotes;
    expect((await deletion).status).toBe(204);
    const accepted = responses.filter((r) => r.status === 200).length;
    expect(responses.filter((r) => r.body.error?.code === 'COMMENT_NOT_FOUND')).toHaveLength(30 - accepted);
    expect(await assertUpvotesConsistent(id)).toBe(accepted);
  });

  it('a reply waiting for the parent lock is rejected once the parent is deleted', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const parent = await insert(poll.id, creator.id, 'parent');
    let reply: Promise<request.Response> | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.comment.update({ where: { id: parent.id }, data: { isDeleted: true } });
      reply = Promise.resolve(post(poll.id, creator.id, { content: 'reply', parentId: parent.id }));
      let waiting = 0;
      for (let i = 0; i < 100 && waiting < 1; i++) {
        await new Promise((r) => setTimeout(r, 10));
        const [row] = await prisma.$queryRaw<{ n: number }[]>`
          SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE wait_event_type = 'Lock' AND datname = current_database()`;
        waiting = row.n;
      }
      expect(waiting).toBe(1);
    });
    expect((await reply!).body.error.code).toBe('INVALID_PARENT');
    expect(await prisma.comment.count()).toBe(1);
  });

  it('replies racing with deletion of the parent: accepted ones stay visible, the rest are rejected', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const parent = await insert(poll.id, creator.id, 'parent');
    const users = await createUsers(20);
    const replies = Promise.all(users.map((u, i) => post(poll.id, u.id, { content: `r${i}`, parentId: parent.id })));
    const deletion = new Promise((r) => setTimeout(r, 15)).then(() => remove(parent.id, creator.id));
    const responses = await replies;
    expect((await deletion).status).toBe(204);
    const accepted = responses.filter((r) => r.status === 201).length;
    expect(responses.filter((r) => r.body.error?.code === 'INVALID_PARENT')).toHaveLength(20 - accepted);
    const [root] = await getTree(poll.id);
    expect([root.content, root.replies.length]).toEqual(['[deleted]', accepted]);
  });

  it('deleting the poll while it is discussed causes no deadlock and leaves no orphans', async () => {
    const creator = await createUser();
    const poll = await createPollViaApi(creator.id);
    const parent = await insert(poll.id, creator.id, 'parent');
    const users = await createUsers(20);
    const traffic = Promise.all(
      users.flatMap((u) => [toggle(parent.id, u.id), post(poll.id, u.id, { content: 'hi', parentId: parent.id })]),
    );
    const deletion = new Promise((r) => setTimeout(r, 15)).then(() =>
      request(baseUrl).delete(`/api/polls/${poll.id}`).set(auth(creator.id)),
    );
    for (const res of await traffic) expect([200, 201, 404]).toContain(res.status);
    expect((await deletion).status).toBe(204);
    expect([await prisma.comment.count(), await prisma.commentUpvote.count()]).toEqual([0, 0]);
  });
});
