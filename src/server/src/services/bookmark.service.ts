import { prisma } from '../lib/prisma';
import type { AuthUser } from '../middlewares/auth';
import { databaseNow, pollViewInclude, toSummary, type PollSummary } from './poll.service';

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
};
