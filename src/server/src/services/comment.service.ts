import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import type { AuthUser } from '../middlewares/auth';
import type { CreateCommentInput } from '../types/comment.schemas';
import { Errors } from '../utils/errors';
import { containsProfanity } from '../utils/profanity';
import { NotificationService } from './notification.service';
import {
  canViewPoll,
  databaseNow,
  isPollOpen,
  lockPoll,
  resultsVisibility,
  shortTitle,
  TRANSACTION_OPTIONS,
} from './poll.service';

const DELETED_CONTENT = '[deleted]';

/** Far beyond any real conversation, far below the depth at which JSON.stringify overflows the stack. */
const MAX_DEPTH = 100;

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

/** Lists replies nested deeper than MAX_DEPTH flat, oldest first, under their ancestor on the last level. */
function limitDepth(roots: CommentNode[]): void {
  let level = roots;
  for (let depth = 1; depth < MAX_DEPTH; depth++) level = level.flatMap((node) => node.replies);
  for (const node of level) {
    const descendants = [...node.replies];
    for (const reply of descendants) {
      for (const nested of reply.replies) descendants.push(nested); // also visited by the loop above
      reply.replies = [];
    }
    node.replies = descendants.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }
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
  limitDepth(roots);
  return roots.reverse();
}

const commentNotFound = () => Errors.notFound('COMMENT_NOT_FOUND', 'Comment not found');

const isForeignKeyViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003';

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

  /**
   * UC09 — post a comment or a reply. Closed polls still accept discussion, and no vote is required.
   *
   * Lock order: poll FOR SHARE, then the parent FOR SHARE. The parent lock makes "reply" and "delete parent"
   * take turns: a reply is either stored before the deletion or rejected after it.
   */
  async createComment(pollId: string, author: AuthUser, input: CreateCommentInput): Promise<CommentNode> {
    if (containsProfanity(input.content)) {
      throw Errors.badRequest('INAPPROPRIATE_CONTENT', 'Your comment contains inappropriate language. Please rephrase it.');
    }

    const { node, poll, parentAuthorId } = await prisma.$transaction(async (tx) => {
      const poll = await lockPoll(tx, pollId, author, 'SHARE');

      if (input.optionId) {
        const option = await tx.pollOption.findFirst({ where: { id: input.optionId, pollId }, select: { id: true } });
        if (!option) throw Errors.invalidOption();
      }

      let parentAuthorId: string | undefined;
      if (input.parentId) {
        const [parent] = await tx.$queryRaw<{ userId: string; available: boolean }[]>`
          SELECT user_id AS "userId", NOT (is_deleted OR is_hidden) AS available
          FROM comments WHERE id = ${input.parentId}::uuid AND poll_id = ${pollId}::uuid
          FOR SHARE`;
        if (!parent?.available) {
          throw Errors.badRequest('INVALID_PARENT', 'The comment you are replying to is not available in this poll.');
        }
        parentAuthorId = parent.userId;
      }

      const row = await tx.comment
        .create({
          data: {
            pollId,
            userId: author.id,
            content: input.content,
            optionId: input.optionId,
            parentId: input.parentId,
          },
          select: commentSelect(author.id),
        })
        .catch((err: unknown) => {
          // Poll, option and parent were checked above; only the account itself can be missing.
          if (isForeignKeyViolation(err)) throw Errors.userNotFound();
          throw err;
        });

      const vote = await tx.vote.findUnique({
        where: { pollId_userId: { pollId, userId: author.id } },
        select: { option: { select: { id: true, text: true } } },
      });
      const badgeAllowed = resultsVisibility(poll, author.id, vote !== null, poll.isOpen) === null;
      const badge = vote && badgeAllowed ? { optionId: vote.option.id, optionText: vote.option.text } : null;
      return { node: toNode(row, badge), poll, parentAuthorId };
    }, TRANSACTION_OPTIONS);

    // After the commit; notify() never throws and skips the author themselves.
    const common = { actorId: author.id, pollId };
    const { username } = node.author;
    const title = shortTitle(poll.title);
    if (parentAuthorId) {
      await NotificationService.notify({
        ...common,
        recipientId: parentAuthorId,
        type: 'COMMENT_REPLY',
        content: `${username} replied to your comment in "${title}".`,
      });
    }
    // A creator who is being replied to already got the more specific message above.
    if (parentAuthorId !== poll.creatorId) {
      await NotificationService.notify({
        ...common,
        recipientId: poll.creatorId,
        type: 'NEW_COMMENT',
        content: `${username} commented on your poll "${title}".`,
      });
    }
    return node;
  },

  /** UC09 step 8 — soft delete by the author or an admin. Idempotent; replies and moderation evidence are kept. */
  async deleteComment(commentId: string, user: AuthUser): Promise<void> {
    const comment = await prisma.comment.findUnique({
      where: { id: commentId },
      select: { userId: true, isHidden: true, poll: { select: { isHidden: true, creatorId: true } } },
    });
    if (!comment) throw commentNotFound();
    if (comment.userId !== user.id && user.role !== 'ADMIN') {
      // Do not confirm the existence of content the user cannot see.
      if (comment.isHidden || !canViewPoll(comment.poll, user)) throw commentNotFound();
      throw Errors.forbidden('Only the author of this comment or an administrator can delete it');
    }
    await prisma.comment.updateMany({ where: { id: commentId, isDeleted: false }, data: { isDeleted: true } });
  },

  /**
   * Toggles the caller's upvote. The comment row lock serialises toggles, so N parallel requests of one user behave
   * like N consecutive clicks, and the cached counter always equals the number of comment_upvotes rows.
   * NO KEY UPDATE excludes other toggles and deletion, but not inserts that merely reference the comment.
   */
  async toggleUpvote(commentId: string, user: AuthUser): Promise<{ upvoteCount: number; upvotedByMe: boolean }> {
    try {
      return await prisma.$transaction(async (tx) => {
        const [comment] = await tx.$queryRaw<{ available: boolean; isHidden: boolean; creatorId: string }[]>`
          SELECT NOT (c.is_deleted OR c.is_hidden) AS available, p.is_hidden AS "isHidden", p.creator_id AS "creatorId"
          FROM comments c JOIN polls p ON p.id = c.poll_id
          WHERE c.id = ${commentId}::uuid
          FOR NO KEY UPDATE OF c`;
        if (!comment?.available || !canViewPoll(comment, user)) throw commentNotFound();

        const key = { commentId, userId: user.id };
        const { count: removed } = await tx.commentUpvote.deleteMany({ where: key });
        if (removed === 0) await tx.commentUpvote.create({ data: key });

        const { upvoteCount } = await tx.comment.update({
          where: { id: commentId },
          data: { upvoteCount: removed === 0 ? { increment: 1 } : { decrement: 1 } },
          select: { upvoteCount: true },
        });
        return { upvoteCount, upvotedByMe: removed === 0 };
      }, TRANSACTION_OPTIONS);
    } catch (err) {
      if (isForeignKeyViolation(err)) throw Errors.userNotFound();
      throw err;
    }
  },
};
