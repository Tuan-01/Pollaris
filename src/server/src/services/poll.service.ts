import { Prisma, PollStatus, PollVisibility, ResultPolicy } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { Errors } from '../utils/errors';
import type { AuthUser } from '../middlewares/auth';
import type {
  CreatePollInput,
  ListPollsQuery,
  MyPollsQuery,
  RecordDecisionInput,
  UpdatePollInput,
} from '../types/poll.schemas';
import { NotificationService } from './notification.service';

/** Comments that count as discussion: neither soft-deleted by their author nor hidden by a moderator. */
const VISIBLE_COMMENT = { isDeleted: false, isHidden: false } satisfies Prisma.CommentWhereInput;

/** Everything a summary or a detail needs for one viewer. Prisma batches each relation, so lists have no N+1. */
export function pollViewInclude(viewerId: string | undefined) {
  const byViewer = { userId: viewerId ?? { in: [] as string[] } }; // an empty IN matches nothing (guest)
  return {
    creator: { select: { id: true, username: true } },
    options: { orderBy: { order: 'asc' } },
    finalOption: { select: { id: true, text: true } },
    votes: { where: byViewer, select: { optionId: true } },
    bookmarks: { where: byViewer, select: { pollId: true } },
    _count: { select: { comments: { where: VISIBLE_COMMENT } } },
  } satisfies Prisma.PollInclude;
}

type PollView = Prisma.PollGetPayload<{ include: ReturnType<typeof pollViewInclude> }>;

export type ResultsHiddenReason = 'VOTE_TO_SEE_RESULTS' | 'RESULTS_AFTER_CLOSE';

export interface PollResults {
  totalVotes: number;
  options: { optionId: string; voteCount: number; percentage: number }[];
}

export interface PollDetail {
  id: string;
  title: string;
  description: string | null;
  category: string;
  visibility: string;
  resultPolicy: ResultPolicy;
  status: PollStatus;
  /** Derived: ACTIVE and deadline not yet reached. No scheduler is needed to "close" expired polls. */
  isOpen: boolean;
  deadline: Date;
  createdAt: Date;
  creator: { id: string; username: string };
  options: { id: string; text: string; order: number }[];
  /** The viewer's current choice (null for guests / non-voters). */
  myVote: string | null;
  /** Verified tallies from stored votes, or null when the result policy hides them from this viewer. */
  results: PollResults | null;
  resultsHiddenReason: ResultsHiddenReason | null;
  commentCount: number;
  isBookmarked: boolean;
  isCreator: boolean;
  finalDecision: { optionId: string; optionText: string; reason: string; decidedAt: Date } | null;
}

export interface PollSummary {
  id: string;
  title: string;
  description: string | null;
  category: string;
  visibility: string;
  status: PollStatus;
  isOpen: boolean;
  deadline: Date;
  createdAt: Date;
  creator: { id: string; username: string };
  options: { id: string; text: string; order: number }[];
  /** Number of voters. Shown even when `results` is hidden: it reveals participation, not preferences. */
  totalVotes: number;
  commentCount: number;
  results: PollResults | null;
  isBookmarked: boolean;
  hasFinalDecision: boolean;
}

/**
 * The database clock decides whether a poll is open, for reads as well as for votes, so that a poll shown as
 * open really accepts votes even when the API server's clock is wrong.
 */
export async function databaseNow(): Promise<Date> {
  const [row] = await prisma.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
  return row.now;
}

export function isPollOpen(poll: { status: PollStatus; deadline: Date }, now = new Date()): boolean {
  return poll.status === PollStatus.ACTIVE && poll.deadline.getTime() > now.getTime();
}

export interface LockedPoll {
  id: string;
  creatorId: string;
  title: string;
  isHidden: boolean;
  resultPolicy: ResultPolicy;
  deadline: Date;
  finalOptionId: string | null;
  isOpen: boolean;
  /** Database time, read after the lock was granted. */
  now: Date;
}

/**
 * Locks a poll row for the rest of the transaction. Lock order everywhere: poll, then vote or comment,
 * then options (by id).
 *   SHARE  — voting: voters do not block each other, but they exclude UPDATE.
 *   UPDATE — creator actions: wait for in-flight votes and keep new ones out until commit.
 * clock_timestamp() is evaluated outside the locking CTE, i.e. after any wait for the lock. now() would be the
 * start of the transaction and could accept a vote that waited past the deadline.
 * Throws 404 for a missing poll and for a hidden poll the user may not see.
 */
export async function lockPoll(
  tx: Prisma.TransactionClient,
  pollId: string,
  user: AuthUser,
  mode: 'SHARE' | 'UPDATE',
): Promise<LockedPoll> {
  const lock = mode === 'SHARE' ? Prisma.sql`FOR SHARE` : Prisma.sql`FOR UPDATE`;
  const [poll] = await tx.$queryRaw<LockedPoll[]>`
    WITH locked AS MATERIALIZED (
      SELECT id, creator_id, title, is_hidden, result_policy, status, deadline, final_option_id
      FROM polls WHERE id = ${pollId}::uuid ${lock}
    )
    SELECT id, creator_id AS "creatorId", title, is_hidden AS "isHidden",
           result_policy AS "resultPolicy", deadline,
           final_option_id AS "finalOptionId",
           (status = 'ACTIVE' AND deadline > clock_timestamp()) AS "isOpen",
           clock_timestamp() AS now
    FROM locked`;
  if (!poll || !canViewPoll(poll, user)) throw Errors.pollNotFound();
  return poll;
}

async function lockOwnPoll(tx: Prisma.TransactionClient, pollId: string, user: AuthUser): Promise<LockedPoll> {
  const poll = await lockPoll(tx, pollId, user, 'UPDATE');
  if (poll.creatorId !== user.id) throw Errors.forbidden('Only the creator of this poll can do this');
  return poll;
}

/** Explicit limits for transactions that may queue behind other writers of the same poll. */
export const TRANSACTION_OPTIONS = {
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
  maxWait: 5_000, // max time waiting for a pooled connection
  timeout: 10_000, // max duration of the transaction itself
};

/** Keeps notification texts within 255 characters without cutting off the end of the sentence. */
export const shortTitle = (title: string) => (title.length > 120 ? `${title.slice(0, 119)}…` : title);

/** Notifications sent at once; more would only queue for a pooled connection and could time out. */
const NOTIFY_BATCH = 5;

const openPolls = (now: Date) =>
  ({ status: PollStatus.ACTIVE, deadline: { gt: now } }) satisfies Prisma.PollWhereInput;

const endedPolls = (now: Date) =>
  ({ OR: [{ status: PollStatus.CLOSED }, { deadline: { lte: now } }] }) satisfies Prisma.PollWhereInput;

const PUBLIC_POLL = { visibility: PollVisibility.PUBLIC, isHidden: false } satisfies Prisma.PollWhereInput;

/** A poll hidden by a moderator exists only for its creator and administrators. */
export function canViewPoll(poll: { isHidden: boolean; creatorId: string }, viewer: AuthUser | undefined): boolean {
  return !poll.isHidden || viewer?.role === 'ADMIN' || viewer?.id === poll.creatorId;
}

/** Prisma passes LIKE wildcards through unescaped; make "100%" search for a literal percent sign. */
const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');

/** Percentages are computed from one snapshot of the cached tallies, rounded to 1 decimal. */
export function computeResults(options: { id: string; voteCount: number }[]): PollResults {
  const totalVotes = options.reduce((sum, o) => sum + o.voteCount, 0);
  return {
    totalVotes,
    options: options.map((o) => ({
      optionId: o.id,
      voteCount: o.voteCount,
      percentage: totalVotes === 0 ? 0 : Math.round((o.voteCount / totalVotes) * 1000) / 10,
    })),
  };
}

/** Why the viewer may not see how people voted, or null when they may. Also governs voter badges on comments. */
export function resultsVisibility(
  poll: { creatorId: string; resultPolicy: ResultPolicy },
  viewerId: string | undefined,
  hasVoted: boolean,
  open: boolean,
): ResultsHiddenReason | null {
  if (viewerId && viewerId === poll.creatorId) return null; // the creator always sees their own results
  switch (poll.resultPolicy) {
    case ResultPolicy.ALWAYS:
      return null;
    case ResultPolicy.AFTER_VOTE:
      return hasVoted || !open ? null : 'VOTE_TO_SEE_RESULTS';
    case ResultPolicy.AFTER_CLOSE:
      return open ? 'RESULTS_AFTER_CLOSE' : null;
  }
}

/** Fields shared by the summary and the detail representation. */
function toCommon(poll: PollView, viewerId: string | undefined, now: Date) {
  const isOpen = isPollOpen(poll, now);
  const hiddenReason = resultsVisibility(poll, viewerId, poll.votes.length > 0, isOpen);
  const results = computeResults(poll.options);
  return {
    common: {
      id: poll.id,
      title: poll.title,
      description: poll.description,
      category: poll.category,
      visibility: poll.visibility,
      status: poll.status,
      isOpen,
      deadline: poll.deadline,
      createdAt: poll.createdAt,
      creator: poll.creator,
      options: poll.options.map(({ id, text, order }) => ({ id, text, order })),
      results: hiddenReason ? null : results,
      commentCount: poll._count.comments,
      isBookmarked: poll.bookmarks.length > 0,
    },
    hiddenReason,
    totalVotes: results.totalVotes,
  };
}

export function toSummary(poll: PollView, viewerId: string | undefined, now: Date): PollSummary {
  const { common, totalVotes } = toCommon(poll, viewerId, now);
  return { ...common, totalVotes, hasFinalDecision: poll.finalOptionId !== null };
}

function toDetail(poll: PollView, viewerId: string | undefined, now: Date): PollDetail {
  const { common, hiddenReason } = toCommon(poll, viewerId, now);
  return {
    ...common,
    resultPolicy: poll.resultPolicy,
    myVote: poll.votes[0]?.optionId ?? null,
    resultsHiddenReason: hiddenReason,
    isCreator: viewerId === poll.creatorId,
    finalDecision: poll.finalOption && {
      optionId: poll.finalOption.id,
      optionText: poll.finalOption.text,
      reason: poll.finalReason ?? '',
      decidedAt: poll.decidedAt ?? poll.updatedAt,
    },
  };
}

export const PollService = {
  /**
   * UC02 step 10: the poll and all of its options are written by ONE nested create,
   * which Prisma executes in a single transaction — no partially published poll can exist.
   */
  async createPoll(creatorId: string, input: CreatePollInput): Promise<PollDetail> {
    try {
      const poll = await prisma.poll.create({
        data: {
          creatorId,
          title: input.title,
          description: input.description,
          category: input.category,
          visibility: input.visibility,
          resultPolicy: input.resultPolicy,
          deadline: input.deadline,
          options: {
            create: input.options.map((text, index) => ({ text, order: index + 1 })),
          },
        },
        include: pollViewInclude(creatorId),
      });
      return toDetail(poll, creatorId, await databaseNow());
    } catch (err) {
      // Token refers to a user that does not exist (deleted account / foreign token).
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        throw Errors.userNotFound();
      }
      throw err;
    }
  },

  async getPollDetail(pollId: string, viewer?: AuthUser): Promise<PollDetail> {
    const [poll, now] = await Promise.all([
      prisma.poll.findUnique({ where: { id: pollId }, include: pollViewInclude(viewer?.id) }),
      databaseNow(),
    ]);
    if (!poll || !canViewPoll(poll, viewer)) throw Errors.pollNotFound();
    return toDetail(poll, viewer?.id, now);
  },

  /** UC01 / UC03 — public feed. Filtering, sorting and paging all happen in PostgreSQL. */
  async listPublicPolls(query: ListPollsQuery, viewerId?: string) {
    const { q, category, status, sort, page, pageSize } = query;
    const now = await databaseNow();

    const filters: Prisma.PollWhereInput[] = [PUBLIC_POLL];
    if (category) filters.push({ category });
    // "Trending" only makes sense for polls people can still join.
    if (status === 'active' || sort === 'trending') filters.push(openPolls(now));
    if (status === 'closed') filters.push(endedPolls(now));
    if (q) {
      const contains = { contains: escapeLike(q), mode: 'insensitive' as const };
      filters.push({ OR: [{ title: contains }, { description: contains }] });
    }
    const where: Prisma.PollWhereInput = { AND: filters };

    // The id makes the order total, so no poll is repeated or skipped between pages.
    const newestFirst: Prisma.PollOrderByWithRelationInput[] = [{ createdAt: 'desc' }, { id: 'desc' }];
    const [total, polls] = await Promise.all([
      prisma.poll.count({ where }),
      prisma.poll.findMany({
        where,
        orderBy: sort === 'new' ? newestFirst : [{ votes: { _count: 'desc' } }, ...newestFirst],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: pollViewInclude(viewerId),
      }),
    ]);

    return {
      data: polls.map((poll) => toSummary(poll, viewerId, now)),
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    };
  },

  /** Public statistics cover exactly the polls of the public feed, so they leak nothing hidden or unlisted. */
  async getStats() {
    const now = await databaseNow();
    const [activePolls, totalPolls, votesLast24h] = await Promise.all([
      prisma.poll.count({ where: { ...PUBLIC_POLL, ...openPolls(now) } }),
      prisma.poll.count({ where: PUBLIC_POLL }),
      // created_at, not updated_at: changing a vote is not a new vote.
      prisma.vote.count({ where: { createdAt: { gte: new Date(now.getTime() - 86_400_000) }, poll: PUBLIC_POLL } }),
    ]);
    return { activePolls, totalPolls, votesLast24h };
  },

  /** UC04 — the caller's own polls, including UNLISTED ones. */
  async listMyPolls(userId: string, status: MyPollsQuery['status']): Promise<PollSummary[]> {
    const now = await databaseNow();
    const byStatus = {
      all: {},
      active: openPolls(now),
      closed: endedPolls(now),
      needs_decision: { ...endedPolls(now), finalOptionId: null },
    } satisfies Record<MyPollsQuery['status'], Prisma.PollWhereInput>;

    const polls = await prisma.poll.findMany({
      where: { creatorId: userId, ...byStatus[status] },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: pollViewInclude(userId),
    });
    return polls.map((poll) => toSummary(poll, userId, now));
  },

  /**
   * UC04 A2. The row lock keeps votes out while the rules are checked, so a vote cannot slip in between
   * "this poll has no votes" and the new title.
   */
  async updatePoll(pollId: string, user: AuthUser, input: UpdatePollInput): Promise<PollDetail> {
    await prisma.$transaction(async (tx) => {
      const poll = await lockOwnPoll(tx, pollId, user);
      // Also prevents a later deadline from reopening an expired poll.
      if (!poll.isOpen) throw Errors.conflict('POLL_CLOSED', 'This poll is closed and can no longer be edited.');

      const changesTitle = input.title !== undefined && input.title !== poll.title;
      const shortens = input.deadline !== undefined && input.deadline < poll.deadline;
      if (changesTitle || shortens) {
        const vote = await tx.vote.findFirst({ where: { pollId }, select: { id: true } });
        if (vote && changesTitle) {
          throw Errors.conflict('POLL_HAS_VOTES', 'The title cannot be changed after voting has started.');
        }
        if (vote) {
          throw Errors.conflict('POLL_HAS_VOTES', 'The deadline can only be extended after voting has started.');
        }
      }

      const { description, ...rest } = input;
      await tx.poll.update({
        where: { id: pollId },
        data: { ...rest, ...(description !== undefined && { description: description || null }) },
      });
    }, TRANSACTION_OPTIONS);
    return PollService.getPollDetail(pollId, user);
  },

  /** UC04 A3. Waits for votes in progress, then freezes the tallies; voters are told after the commit. */
  async closePoll(pollId: string, user: AuthUser): Promise<PollDetail> {
    const { title, voters } = await prisma.$transaction(async (tx) => {
      const poll = await lockOwnPoll(tx, pollId, user);
      // A repeated or concurrent close ends here, so voters are notified exactly once.
      if (!poll.isOpen) throw Errors.conflict('POLL_CLOSED', 'This poll is already closed.');
      await tx.poll.update({ where: { id: pollId }, data: { status: PollStatus.CLOSED, closedAt: poll.now } });
      const voters = await tx.vote.findMany({
        where: { pollId, userId: { not: user.id } },
        select: { userId: true },
      });
      return { title: poll.title, voters };
    }, TRANSACTION_OPTIONS);

    const content = `The poll "${shortTitle(title)}" has closed. See the final results.`;
    for (let i = 0; i < voters.length; i += NOTIFY_BATCH) {
      await Promise.all(
        voters.slice(i, i + NOTIFY_BATCH).map(({ userId }) =>
          NotificationService.notify({ recipientId: userId, actorId: user.id, pollId, type: 'POLL_CLOSED', content }),
        ),
      );
    }
    return PollService.getPollDetail(pollId, user);
  },

  /**
   * UC11. The decision may differ from the vote leader and never touches votes or tallies. It is recorded once:
   * the specification defines no way to replace it, so a later request must not silently rewrite it.
   */
  async recordDecision(pollId: string, user: AuthUser, input: RecordDecisionInput): Promise<PollDetail> {
    await prisma.$transaction(async (tx) => {
      const poll = await lockOwnPoll(tx, pollId, user);
      if (poll.isOpen) {
        throw Errors.conflict('POLL_STILL_OPEN', 'A final decision can only be recorded after voting has ended.');
      }
      if (poll.finalOptionId) {
        throw Errors.conflict('DECISION_ALREADY_RECORDED', 'A final decision has already been recorded for this poll.');
      }
      const option = await tx.pollOption.findFirst({ where: { id: input.optionId, pollId }, select: { id: true } });
      if (!option) throw Errors.invalidOption();
      await tx.poll.update({
        where: { id: pollId },
        data: { finalOptionId: option.id, finalReason: input.reason, decidedAt: poll.now },
      });
    }, TRANSACTION_OPTIONS);
    return PollService.getPollDetail(pollId, user);
  },

  /** UC04 A4. Children go with the poll (ON DELETE CASCADE); moderation reports are kept as history. */
  async deletePoll(pollId: string, user: AuthUser): Promise<void> {
    const poll = await prisma.poll.findUnique({
      where: { id: pollId },
      select: { creatorId: true, isHidden: true },
    });
    if (!poll || !canViewPoll(poll, user)) throw Errors.pollNotFound();
    if (poll.creatorId !== user.id && user.role !== 'ADMIN') {
      throw Errors.forbidden('Only the creator of this poll or an administrator can delete it');
    }
    const { count } = await prisma.poll.deleteMany({ where: { id: pollId } });
    if (count === 0) throw Errors.pollNotFound(); // deleted by a concurrent request
  },
};
