import { Prisma, PollStatus, ResultPolicy } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { Errors } from '../utils/errors';
import type { CreatePollInput } from '../types/poll.schemas';

const pollDetailInclude = {
  creator: { select: { id: true, username: true } },
  options: { orderBy: { order: 'asc' } },
} satisfies Prisma.PollInclude;

type PollWithOptions = Prisma.PollGetPayload<{ include: typeof pollDetailInclude }>;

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
}

export function isPollOpen(poll: { status: PollStatus; deadline: Date }, now = new Date()): boolean {
  return poll.status === PollStatus.ACTIVE && poll.deadline.getTime() > now.getTime();
}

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

function resultsVisibility(
  poll: PollWithOptions,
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

function toDetail(poll: PollWithOptions, viewerId: string | undefined, myVote: string | null): PollDetail {
  const open = isPollOpen(poll);
  const hiddenReason = resultsVisibility(poll, viewerId, myVote !== null, open);
  return {
    id: poll.id,
    title: poll.title,
    description: poll.description,
    category: poll.category,
    visibility: poll.visibility,
    resultPolicy: poll.resultPolicy,
    status: poll.status,
    isOpen: open,
    deadline: poll.deadline,
    createdAt: poll.createdAt,
    creator: poll.creator,
    options: poll.options.map(({ id, text, order }) => ({ id, text, order })),
    myVote,
    results: hiddenReason ? null : computeResults(poll.options),
    resultsHiddenReason: hiddenReason,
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
        include: pollDetailInclude,
      });
      return toDetail(poll, creatorId, null);
    } catch (err) {
      // Token refers to a user that does not exist (deleted account / foreign token).
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        throw Errors.userNotFound();
      }
      throw err;
    }
  },

  async getPollDetail(pollId: string, viewerId?: string): Promise<PollDetail> {
    const poll = await prisma.poll.findUnique({ where: { id: pollId }, include: pollDetailInclude });
    if (!poll) throw Errors.pollNotFound();

    let myVote: string | null = null;
    if (viewerId) {
      const vote = await prisma.vote.findUnique({
        where: { pollId_userId: { pollId, userId: viewerId } },
        select: { optionId: true },
      });
      myVote = vote?.optionId ?? null;
    }
    return toDetail(poll, viewerId, myVote);
  },
};
