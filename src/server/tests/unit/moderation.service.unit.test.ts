import { createMockPrisma, makePrismaError, resetMockPrisma } from './mocks/prisma.mock';

const mockPrisma = createMockPrisma();

jest.mock('../../src/lib/prisma', () => ({
  prisma: mockPrisma,
}));

jest.mock('../../src/services/notification.service', () => ({
  NotificationService: {
    notify: jest.fn().mockResolvedValue(undefined),
  },
}));

import { ModerationService } from '../../src/services/moderation.service';
import { NotificationService } from '../../src/services/notification.service';

const REPORTER_1 = '00000000-0000-4000-8000-000000000001';
const REPORTER_2 = '00000000-0000-4000-8000-000000000002';
const ADMIN_ID = '00000000-0000-4000-8000-000000000099';
const POLL_ID = '00000000-0000-4000-8000-0000000000a1';
const COMMENT_ID = '00000000-0000-4000-8000-000000000301';
const REPORT_ID = '00000000-0000-4000-8000-000000000701';

describe('ModerationService (Unit)', () => {
  beforeEach(() => {
    resetMockPrisma(mockPrisma);
    jest.clearAllMocks();
  });

  describe('report', () => {
    it('creates report for visible poll and visible comment (Normal)', async () => {
      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce(null);
      mockPrisma.poll.findUnique.mockResolvedValueOnce({ isHidden: false });
      mockPrisma.moderationReport.create.mockResolvedValueOnce({ id: REPORT_ID, targetType: 'POLL' });

      const pollReport = await ModerationService.report(REPORTER_1, {
        targetType: 'POLL',
        targetId: POLL_ID,
        reason: 'SPAM',
        details: 'Repeated ads',
      });
      expect(pollReport.id).toBe(REPORT_ID);

      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce(null);
      mockPrisma.comment.findUnique.mockResolvedValueOnce({
        isHidden: false,
        isDeleted: false,
        poll: { isHidden: false },
      });
      mockPrisma.moderationReport.create.mockResolvedValueOnce({ id: REPORT_ID, targetType: 'COMMENT' });

      const commentReport = await ModerationService.report(REPORTER_1, {
        targetType: 'COMMENT',
        targetId: COMMENT_ID,
        reason: 'HARASSMENT',
      });
      expect(commentReport.targetType).toBe('COMMENT');
    });

    it('rejects duplicate reports, missing/hidden targets, retries P2034, and maps P2002/P2003 (Error & BVA)', async () => {
      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce({ id: REPORT_ID });
      await expect(
        ModerationService.report(REPORTER_1, { targetType: 'POLL', targetId: POLL_ID, reason: 'SPAM' }),
      ).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_REPORT' });

      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce(null);
      mockPrisma.poll.findUnique.mockResolvedValueOnce({ isHidden: true });
      await expect(
        ModerationService.report(REPORTER_1, { targetType: 'POLL', targetId: POLL_ID, reason: 'SPAM' }),
      ).rejects.toMatchObject({ status: 404, code: 'TARGET_NOT_FOUND' });

      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce(null);
      mockPrisma.comment.findUnique.mockResolvedValueOnce({
        isHidden: false,
        isDeleted: true,
        poll: { isHidden: false },
      });
      await expect(
        ModerationService.report(REPORTER_1, { targetType: 'COMMENT', targetId: COMMENT_ID, reason: 'SPAM' }),
      ).rejects.toMatchObject({ status: 404, code: 'TARGET_NOT_FOUND' });

      // P2034 retry succeeds on second attempt
      mockPrisma.$transaction
        .mockRejectedValueOnce(makePrismaError('P2034'))
        .mockImplementationOnce(async (fn: (tx: typeof mockPrisma) => Promise<unknown>) => fn(mockPrisma));
      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce(null);
      mockPrisma.poll.findUnique.mockResolvedValueOnce({ isHidden: false });
      mockPrisma.moderationReport.create.mockResolvedValueOnce({ id: REPORT_ID });
      await expect(
        ModerationService.report(REPORTER_1, { targetType: 'POLL', targetId: POLL_ID, reason: 'OTHER' }),
      ).resolves.toMatchObject({ id: REPORT_ID });

      // P2002 & P2003 mapping
      mockPrisma.moderationReport.findUnique.mockResolvedValue(null);
      mockPrisma.poll.findUnique.mockResolvedValue({ isHidden: false });
      mockPrisma.moderationReport.create.mockRejectedValueOnce(makePrismaError('P2002'));
      await expect(
        ModerationService.report(REPORTER_1, { targetType: 'POLL', targetId: POLL_ID, reason: 'SPAM' }),
      ).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_REPORT' });

      mockPrisma.moderationReport.create.mockRejectedValueOnce(makePrismaError('P2003'));
      await expect(
        ModerationService.report(REPORTER_1, { targetType: 'POLL', targetId: POLL_ID, reason: 'SPAM' }),
      ).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    });
  });

  describe('list & stats', () => {
    it('enforces admin role and builds poll/comment previews and stats', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({ role: 'USER' });
      await expect(
        ModerationService.list(REPORTER_1, { page: 1, pageSize: 20 }),
      ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });

      mockPrisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
      mockPrisma.moderationReport.findMany.mockResolvedValueOnce([
        { id: 'r1', targetType: 'POLL', targetId: POLL_ID },
        { id: 'r2', targetType: 'COMMENT', targetId: COMMENT_ID },
      ]);
      mockPrisma.moderationReport.count.mockResolvedValueOnce(2);
      mockPrisma.poll.findMany.mockResolvedValueOnce([
        { id: POLL_ID, title: 'Spam poll', description: 'Buy now', isHidden: false },
      ]);
      mockPrisma.comment.findMany.mockResolvedValueOnce([
        { id: COMMENT_ID, content: 'Bad comment', isHidden: false, isDeleted: false, pollId: POLL_ID },
      ]);

      const listed = await ModerationService.list(ADMIN_ID, { status: 'PENDING', page: 1, pageSize: 20 });
      expect(listed.data[0].preview?.text).toBe('Spam poll — Buy now');
      expect(listed.data[1].preview?.text).toBe('Bad comment');
      expect(listed.meta.totalPages).toBe(1);

      mockPrisma.moderationReport.count.mockResolvedValueOnce(4).mockResolvedValueOnce(9);
      const stats = await ModerationService.stats(ADMIN_ID);
      expect(stats).toEqual({ pending: 4, resolvedToday: 9 });
    });
  });

  describe('resolve', () => {
    beforeEach(() => {
      mockPrisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
    });

    it('resolves DISMISS, HIDE poll, REMOVE poll, and HIDE/REMOVE comment (clearing AI cache) and notifies reporters', async () => {
      // DISMISS
      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce({
        id: REPORT_ID,
        targetType: 'POLL',
        targetId: POLL_ID,
        status: 'PENDING',
      });
      mockPrisma.moderationReport.findMany.mockResolvedValueOnce([
        { reporterId: REPORTER_1 },
        { reporterId: REPORTER_2 },
      ]);
      mockPrisma.moderationReport.updateMany.mockResolvedValueOnce({ count: 2 });

      const dismissed = await ModerationService.resolve(ADMIN_ID, REPORT_ID, 'DISMISS');
      expect(dismissed).toEqual({ resolvedCount: 2, action: 'DISMISS' });
      expect(NotificationService.notify).toHaveBeenCalledTimes(2);

      // HIDE POLL
      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce({
        id: REPORT_ID,
        targetType: 'POLL',
        targetId: POLL_ID,
        status: 'PENDING',
      });
      mockPrisma.moderationReport.findMany.mockResolvedValueOnce([{ reporterId: REPORTER_1 }]);
      mockPrisma.moderationReport.updateMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.poll.findUnique.mockResolvedValueOnce({ isHidden: false });
      mockPrisma.poll.update.mockResolvedValueOnce({});
      await ModerationService.resolve(ADMIN_ID, REPORT_ID, 'HIDE');
      expect(mockPrisma.poll.update).toHaveBeenCalledWith({
        where: { id: POLL_ID },
        data: { isHidden: true },
      });

      // REMOVE POLL
      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce({
        id: REPORT_ID,
        targetType: 'POLL',
        targetId: POLL_ID,
        status: 'PENDING',
      });
      mockPrisma.moderationReport.findMany.mockResolvedValueOnce([]);
      mockPrisma.moderationReport.updateMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.poll.findUnique.mockResolvedValueOnce({ isHidden: false });
      mockPrisma.poll.delete.mockResolvedValueOnce({});
      await ModerationService.resolve(ADMIN_ID, REPORT_ID, 'REMOVE');
      expect(mockPrisma.poll.delete).toHaveBeenCalledWith({ where: { id: POLL_ID } });

      // REMOVE COMMENT -> marks hidden + deleted + deletes AIAnalysis cache
      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce({
        id: REPORT_ID,
        targetType: 'COMMENT',
        targetId: COMMENT_ID,
        status: 'PENDING',
      });
      mockPrisma.moderationReport.findMany.mockResolvedValueOnce([{ reporterId: REPORTER_1 }]);
      mockPrisma.moderationReport.updateMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.comment.findUnique.mockResolvedValueOnce({
        isHidden: false,
        isDeleted: false,
        pollId: POLL_ID,
      });
      mockPrisma.comment.update.mockResolvedValueOnce({});
      mockPrisma.aIAnalysis.deleteMany.mockResolvedValueOnce({ count: 1 });
      await ModerationService.resolve(ADMIN_ID, REPORT_ID, 'REMOVE');
      expect(mockPrisma.comment.update).toHaveBeenCalledWith({
        where: { id: COMMENT_ID },
        data: { isHidden: true, isDeleted: true },
      });
      expect(mockPrisma.aIAnalysis.deleteMany).toHaveBeenCalledWith({ where: { pollId: POLL_ID } });
    });

    it('rejects missing report, already resolved report, or already hidden content (Error)', async () => {
      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce(null);
      await expect(ModerationService.resolve(ADMIN_ID, REPORT_ID, 'DISMISS')).rejects.toMatchObject({
        status: 404,
        code: 'REPORT_NOT_FOUND',
      });

      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce({
        id: REPORT_ID,
        status: 'RESOLVED',
      });
      await expect(ModerationService.resolve(ADMIN_ID, REPORT_ID, 'DISMISS')).rejects.toMatchObject({
        status: 409,
        code: 'ALREADY_RESOLVED',
      });

      mockPrisma.moderationReport.findUnique.mockResolvedValueOnce({
        id: REPORT_ID,
        targetType: 'COMMENT',
        targetId: COMMENT_ID,
        status: 'PENDING',
      });
      mockPrisma.moderationReport.findMany.mockResolvedValueOnce([]);
      mockPrisma.moderationReport.updateMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.comment.findUnique.mockResolvedValueOnce({
        isHidden: true,
        isDeleted: false,
        pollId: POLL_ID,
      });
      await expect(ModerationService.resolve(ADMIN_ID, REPORT_ID, 'HIDE')).rejects.toMatchObject({
        status: 409,
        code: 'ALREADY_RESOLVED',
      });
    });
  });
});
