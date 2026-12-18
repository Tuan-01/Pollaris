/**
 * UC09 — threaded comments. Requests go through a real listening server so that parallel ones truly overlap.
 */
import { randomUUID } from 'crypto';
import http from 'http';
import type { AddressInfo } from 'net';
import request from 'supertest';
import { CreateCommentSchema } from '../src/types/comment.schemas';
import { containsProfanity } from '../src/utils/profanity';
import { app, auth, createPollViaApi, createUser, expirePoll, hidePoll, prisma, resetDb } from './helpers';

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
