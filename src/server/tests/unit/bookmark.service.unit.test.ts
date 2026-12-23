import { PollCategory, PollStatus, PollVisibility, ResultPolicy } from '@prisma/client';
import { createMockPrisma, makePrismaError, resetMockPrisma } from './mocks/prisma.mock';

const mockPrisma = createMockPrisma();

jest.mock('../../src/lib/prisma', () => ({
  prisma: mockPrisma,
}));

import { BookmarkService } from '../../src/services/bookmark.service';

const NOW = new Date('2026-06-01T12:00:00.000Z');
const FUTURE = new Date('2026-06-10T12:00:00.000Z');
const USER = { id: '00000000-0000-4000-8000-000000000001', role: 'USER' as const };
const ADMIN = { id: '00000000-0000-4000-8000-000000000099', role: 'ADMIN' as const };
const POLL_ID = '00000000-0000-4000-8000-0000000000a1';

describe('BookmarkService (Unit)', () => {
  beforeEach(() => {
    resetMockPrisma(mockPrisma);
    jest.clearAllMocks();
    mockPrisma.$queryRaw.mockResolvedValue([{ now: NOW }]);
  });

  it('lists bookmarked polls for regular users and admins (Normal)', async () => {
    mockPrisma.bookmark.findMany.mockResolvedValue([
      {
        poll: {
          id: POLL_ID,
          creatorId: USER.id,
          title: 'Saved poll',
          description: null,
          category: PollCategory.GENERAL,
          visibility: PollVisibility.PUBLIC,
          resultPolicy: ResultPolicy.ALWAYS,
          status: PollStatus.ACTIVE,
          deadline: FUTURE,
          finalOptionId: null,
          createdAt: NOW,
          creator: { id: USER.id, username: 'alice' },
          options: [{ id: 'o1', text: 'Yes', order: 1, voteCount: 2 }],
          finalOption: null,
          votes: [],
          bookmarks: [{ pollId: POLL_ID }],
          _count: { comments: 1 },
        },
      },
    ]);

    const list = await BookmarkService.list(USER);
    expect(list).toHaveLength(1);
    expect(list[0].isBookmarked).toBe(true);

    await BookmarkService.list(ADMIN);
    expect(mockPrisma.bookmark.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { userId: ADMIN.id } }),
    );
  });

  it('adds bookmark idempotently and rejects missing or hidden polls (Normal & Error)', async () => {
    mockPrisma.poll.findUnique.mockResolvedValueOnce({ isHidden: false, creatorId: 'other' });
    mockPrisma.bookmark.createMany.mockResolvedValueOnce({ count: 1 });
    await BookmarkService.add(POLL_ID, USER);
    expect(mockPrisma.bookmark.createMany).toHaveBeenCalledWith({
      data: [{ userId: USER.id, pollId: POLL_ID }],
      skipDuplicates: true,
    });

    mockPrisma.poll.findUnique.mockResolvedValueOnce(null);
    await expect(BookmarkService.add(POLL_ID, USER)).rejects.toMatchObject({
      status: 404,
      code: 'POLL_NOT_FOUND',
    });

    mockPrisma.poll.findUnique.mockResolvedValueOnce({ isHidden: true, creatorId: 'other' });
    await expect(BookmarkService.add(POLL_ID, USER)).rejects.toMatchObject({
      status: 404,
      code: 'POLL_NOT_FOUND',
    });
  });

  it('maps P2003 foreign key errors on add and rethrows unexpected errors (Error)', async () => {
    mockPrisma.poll.findUnique.mockResolvedValue({ isHidden: false, creatorId: 'other' });

    mockPrisma.bookmark.createMany.mockRejectedValueOnce(
      makePrismaError('P2003', { field_name: 'bookmarks_user_id_fkey' }),
    );
    await expect(BookmarkService.add(POLL_ID, USER)).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });

    mockPrisma.bookmark.createMany.mockRejectedValueOnce(
      makePrismaError('P2003', { field_name: 'bookmarks_poll_id_fkey' }),
    );
    await expect(BookmarkService.add(POLL_ID, USER)).rejects.toMatchObject({
      status: 404,
      code: 'POLL_NOT_FOUND',
    });

    mockPrisma.bookmark.createMany.mockRejectedValueOnce(new Error('unexpected'));
    await expect(BookmarkService.add(POLL_ID, USER)).rejects.toThrow('unexpected');
  });

  it('removes bookmark idempotently (Normal)', async () => {
    mockPrisma.bookmark.deleteMany.mockResolvedValue({ count: 0 });
    await BookmarkService.remove(POLL_ID, USER.id);
    expect(mockPrisma.bookmark.deleteMany).toHaveBeenCalledWith({
      where: { pollId: POLL_ID, userId: USER.id },
    });
  });
});
