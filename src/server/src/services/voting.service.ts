import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { Errors } from '../utils/errors';
import type { AuthUser } from '../middlewares/auth';
import { PollService, type PollDetail } from './poll.service';

export interface CastVoteResult {
  voteId: string;
  optionId: string;
  poll: PollDetail;
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

function isForeignKeyViolation(err: unknown): err is Prisma.PrismaClientKnownRequestError {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003';
}

export const VotingService = {
  /**
   * UC06 — cast an initial single-choice vote (NFR-06).
   *
   * Everything happens in ONE interactive ACID transaction:
   *   1. Lock the poll row FOR SHARE and check it is open using the DATABASE clock.
   *      The shared lock lets many voters proceed in parallel, but a future "close poll"
   *      (SELECT ... FOR UPDATE / UPDATE polls) must wait for in-flight votes, and vice versa.
   *   2. INSERT the vote. UNIQUE(poll_id, user_id) rejects a second vote by the same user
   *      even when both requests race; the composite FK (option_id, poll_id) rejects an option
   *      from another poll.
   *   3. Atomically increment the tally: UPDATE poll_options SET vote_count = vote_count + 1.
   *      Row-level locking on the option row means concurrent increments never lose updates.
   * If any step throws, the whole transaction rolls back, so SUM(vote_count) == COUNT(votes) always holds.
   */
  async castVote(pollId: string, voter: AuthUser, optionId: string): Promise<CastVoteResult> {
    let voteId: string;
    try {
      voteId = await prisma.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<{ is_open: boolean }[]>`
            SELECT (status = 'ACTIVE' AND deadline > now()) AS is_open
            FROM polls
            WHERE id = ${pollId}::uuid
            FOR SHARE`;
          if (rows.length === 0) throw Errors.pollNotFound();
          if (!rows[0].is_open) throw Errors.pollClosed();

          const vote = await tx.vote.create({
            data: { pollId, userId: voter.id, optionId },
            select: { id: true },
          });

          await tx.pollOption.update({
            where: { id_pollId: { id: optionId, pollId } },
            data: { voteCount: { increment: 1 } },
            select: { id: true },
          });

          return vote.id;
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          maxWait: 5_000, // max time waiting for a pooled connection
          timeout: 10_000, // max duration of the transaction itself
        },
      );
    } catch (err) {
      if (isUniqueViolation(err)) throw Errors.alreadyVoted();
      if (isForeignKeyViolation(err)) {
        const field = String(err.meta?.field_name ?? '');
        if (field.includes('user_id')) throw Errors.userNotFound();
        throw Errors.invalidOption();
      }
      throw err;
    }

    // Read back after commit so the response reflects every committed vote, including others'.
    const poll = await PollService.getPollDetail(pollId, voter);
    return { voteId, optionId, poll };
  },
};
