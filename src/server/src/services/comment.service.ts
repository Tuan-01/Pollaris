import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import type { AuthUser } from '../middlewares/auth';
import { Errors } from '../utils/errors';
import { canViewPoll, databaseNow, isPollOpen, resultsVisibility } from './poll.service';

const DELETED_CONTENT = '[deleted]';

interface VoterBadge {
  optionId: string;
  optionText: string;
}

/** Same shape as CommentNode in the client (src/client/src/types/comment.ts). */
export interface CommentNode {
  id: string;
  content: string;
  createdAt: Date;
  isDeleted: boolean;
  author: { id: string; username: string; displayName: string | null };
  /** Option the author chose to write about. */
  optionTag: { id: string; text: string } | null;
  /** Option the author currently votes for; null when they have not voted or the viewer may not see results. */
  voterBadge: VoterBadge | null;
  upvoteCount: number;
  upvotedByMe: boolean;
  replies: CommentNode[];
}

function commentSelect(viewerId: string | undefined) {
  return {
    id: true,
    userId: true,
    parentId: true,
    content: true,
    upvoteCount: true,
    isDeleted: true,
    isHidden: true,
    createdAt: true,
    user: { select: { id: true, username: true, displayName: true } },
    option: { select: { id: true, text: true } },
    upvotes: { where: { userId: viewerId ?? { in: [] as string[] } }, select: { userId: true } },
  } satisfies Prisma.CommentSelect;
}

type CommentRow = Prisma.CommentGetPayload<{ select: ReturnType<typeof commentSelect> }>;

function toNode(row: CommentRow, voterBadge: VoterBadge | null): CommentNode {
  const { id, createdAt, isDeleted, user: author } = row;
  if (isDeleted) {
    // A placeholder that only keeps the thread together.
    return {
      id, content: DELETED_CONTENT, createdAt, isDeleted, author,
      optionTag: null, voterBadge: null, upvoteCount: 0, upvotedByMe: false, replies: [],
    };
  }
  return {
    id, content: row.content, createdAt, isDeleted, author,
    optionTag: row.option, voterBadge, upvoteCount: row.upvoteCount, upvotedByMe: row.upvotes.length > 0, replies: [],
  };
}

/**
 * Links the rows (oldest first) into a tree: newest threads first, replies in conversation order.
 * Comments hidden by a moderator are left out, but not the replies below them: those move up to the nearest
 * visible ancestor, or become threads of their own.
 */
function buildTree(rows: CommentRow[], badges: Map<string, VoterBadge>): CommentNode[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const nodes = new Map(
    rows.filter((row) => !row.isHidden).map((row) => [row.id, toNode(row, badges.get(row.userId) ?? null)]),
  );

  const visibleParent = (row: CommentRow): CommentNode | undefined => {
    const visited = new Set<string>(); // corrupt, circular data must not hang the request
    let id = row.parentId;
    while (id && !visited.has(id)) {
      const node = nodes.get(id);
      if (node) return node;
      visited.add(id);
      id = byId.get(id)?.parentId ?? null;
    }
    return undefined;
  };

  const roots: CommentNode[] = [];
  for (const row of rows) {
    const node = nodes.get(row.id);
    if (node) (visibleParent(row)?.replies ?? roots).push(node);
  }
  return roots.reverse();
}

export const CommentService = {
  /** UC09 — the whole discussion of a poll in a fixed number of queries, whatever its size or depth. */
  async listComments(pollId: string, viewer?: AuthUser): Promise<CommentNode[]> {
    const [poll, now] = await Promise.all([
      prisma.poll.findUnique({
        where: { id: pollId },
        select: {
          creatorId: true,
          isHidden: true,
          resultPolicy: true,
          status: true,
          deadline: true,
          votes: { where: { userId: viewer?.id ?? { in: [] } }, select: { id: true } },
        },
      }),
      databaseNow(),
    ]);
    if (!poll || !canViewPoll(poll, viewer)) throw Errors.pollNotFound();

    // A badge is somebody's vote, so it follows the result policy: otherwise counting badges would reveal results.
    const badgesAllowed = resultsVisibility(poll, viewer?.id, poll.votes.length > 0, isPollOpen(poll, now)) === null;
    const [rows, votes] = await Promise.all([
      prisma.comment.findMany({
        where: { pollId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: commentSelect(viewer?.id),
      }),
      badgesAllowed
        ? prisma.vote.findMany({
            where: { pollId, user: { comments: { some: { pollId } } } },
            select: { userId: true, option: { select: { id: true, text: true } } },
          })
        : [],
    ]);
    const badges = new Map(
      votes.map(({ userId, option }) => [userId, { optionId: option.id, optionText: option.text }]),
    );
    return buildTree(rows, badges);
  },
};
