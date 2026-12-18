import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import type { AuthUser } from '../middlewares/auth';
import { Errors } from '../utils/errors';
import { canViewPoll, databaseNow, pollViewInclude, toSummary, type PollSummary } from './poll.service';

export const BookmarkService = {
  /** Most recently saved first. Polls hidden by a moderator drop out unless the caller may still view them. */
  async list(user: AuthUser): Promise<PollSummary[]> {
    const [bookmarks, now] = await Promise.all([
      prisma.bookmark.findMany({
        where: {
          userId: user.id,
          ...(user.role !== 'ADMIN' && { poll: { OR: [{ isHidden: false }, { creatorId: user.id }] } }),
        },
        orderBy: [{ createdAt: 'desc' }, { pollId: 'desc' }],
        select: { poll: { include: pollViewInclude(user.id) } },
      }),
      databaseNow(),
    ]);
    return bookmarks.map(({ poll }) => toSummary(poll, user.id, now));
  },

  /** Idempotent: saving twice, even concurrently, leaves one bookmark (INSERT ... ON CONFLICT DO NOTHING). */
  async add(pollId: string, user: AuthUser): Promise<void> {
    const poll = await prisma.poll.findUnique({ where: { id: pollId }, select: { isHidden: true, creatorId: true } });
    if (!poll || !canViewPoll(poll, user)) throw Errors.pollNotFound();
    try {
      await prisma.bookmark.createMany({ data: [{ userId: user.id, pollId }], skipDuplicates: true });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        // The poll was deleted after the check above, or the token belongs to a deleted account.
        throw String(err.meta?.field_name ?? '').includes('user_id') ? Errors.userNotFound() : Errors.pollNotFound();
      }
      throw err;
    }
  },

  /** Idempotent, and allowed for polls that were hidden after being saved. */
  async remove(pollId: string, userId: string): Promise<void> {
    await prisma.bookmark.deleteMany({ where: { pollId, userId } });
  },
};
