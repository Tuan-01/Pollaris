import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { Errors } from '../utils/errors';
import type { AuthUser } from '../middlewares/auth';
import { NotificationService } from './notification.service';
import { lockPoll, PollService, shortTitle, TRANSACTION_OPTIONS, type PollDetail } from './poll.service';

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
   *      The shared lock lets many voters proceed in parallel, but closing the poll
   *      (SELECT ... FOR UPDATE) must wait for in-flight votes, and vice versa.
   *   2. INSERT the vote. UNIQUE(poll_id, user_id) rejects a second vote by the same user
   *      even when both requests race; the composite FK (option_id, poll_id) rejects an option
   *      from another poll.
   *   3. Atomically increment the tally: UPDATE poll_options SET vote_count = vote_count + 1.
   *      Row-level locking on the option row means concurrent increments never lose updates.
   * If any step throws, the whole transaction rolls back, so SUM(vote_count) == COUNT(votes) always holds.
   */
  async castVote(pollId: string, voter: AuthUser, optionId: string): Promise<CastVoteResult> {
    let cast: { voteId: string; username: string; creatorId: string; title: string };
    try {
      cast = await prisma.$transaction(
        async (tx) => {
          const poll = await lockPoll(tx, pollId, voter, 'SHARE');
          if (!poll.isOpen) throw Errors.pollClosed();

          const vote = await tx.vote.create({
            data: { pollId, userId: voter.id, optionId },
            select: { id: true, user: { select: { username: true } } },
          });

          await tx.pollOption.update({
            where: { id_pollId: { id: optionId, pollId } },
            data: { voteCount: { increment: 1 } },
            select: { id: true },
          });

          return { voteId: vote.id, username: vote.user.username, creatorId: poll.creatorId, title: poll.title };
        },
        TRANSACTION_OPTIONS,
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

    // Only after the commit: notify() never throws, so a failed notification cannot undo or hide a stored vote.
    await NotificationService.notify({
      recipientId: cast.creatorId,
      actorId: voter.id,
      pollId,
      type: 'NEW_VOTE',
      content: `${cast.username} voted in your poll "${shortTitle(cast.title)}".`,
    });

    // Read back after commit so the response reflects every committed vote, including others'.
    const poll = await PollService.getPollDetail(pollId, voter);
    return { voteId: cast.voteId, optionId, poll };
  },

  /**
   * UC08 — replace an existing vote while the poll is open.
   *
   * One ACID transaction, locking in the global order poll -> vote -> options (by id):
   *   1. Poll FOR SHARE: the poll cannot close halfway; other voters are not blocked.
   *   2. The voter's own vote FOR UPDATE: parallel changes by the same user run one after another, and each one
   *      reads the option that is really stored, so the right tally is decremented.
   *   3. Both option rows, sorted by id: users switching A -> B and B -> A at the same time cannot deadlock.
   *   4. Update the vote in place and move one unit between the tallies with atomic increments.
   * The vote row keeps its id and created_at, so the number of voters and "votes in the last 24 hours" do not change.
   */
  async changeVote(pollId: string, voter: AuthUser, optionId: string): Promise<CastVoteResult> {
    const voteId = await prisma.$transaction(async (tx) => {
      const poll = await lockPoll(tx, pollId, voter, 'SHARE');
      if (!poll.isOpen) throw Errors.pollClosed();

      const [vote] = await tx.$queryRaw<{ id: string; optionId: string }[]>`
        SELECT id, option_id AS "optionId" FROM votes
        WHERE poll_id = ${pollId}::uuid AND user_id = ${voter.id}::uuid
        FOR UPDATE`;
      if (!vote) throw Errors.notFound('NO_EXISTING_VOTE', 'You have not voted in this poll yet.');
      if (vote.optionId === optionId) return vote.id; // unchanged (UC08 A4)

      const options = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM poll_options
        WHERE poll_id = ${pollId}::uuid AND id IN (${vote.optionId}::uuid, ${optionId}::uuid)
        ORDER BY id
        FOR NO KEY UPDATE`;
      if (!options.some((option) => option.id === optionId)) throw Errors.invalidOption();

      await tx.vote.update({ where: { id: vote.id }, data: { optionId }, select: { id: true } });
      await tx.pollOption.update({
        where: { id: vote.optionId },
        data: { voteCount: { decrement: 1 } },
        select: { id: true },
      });
      await tx.pollOption.update({
        where: { id: optionId },
        data: { voteCount: { increment: 1 } },
        select: { id: true },
      });
      return vote.id;
    }, TRANSACTION_OPTIONS);

    return { voteId, optionId, poll: await PollService.getPollDetail(pollId, voter) };
  },
};
