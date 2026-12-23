import { createMockPrisma, resetMockPrisma } from './mocks/prisma.mock';

const mockPrisma = createMockPrisma();

jest.mock('../../src/lib/prisma', () => ({
  prisma: mockPrisma,
}));

import { NotificationService } from '../../src/services/notification.service';

const USER_1 = '00000000-0000-4000-8000-000000000001';
const USER_2 = '00000000-0000-4000-8000-000000000002';
const POLL_ID = '00000000-0000-4000-8000-0000000000a1';
const NOTIF_ID = '00000000-0000-4000-8000-000000000501';

describe('NotificationService (Unit)', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    resetMockPrisma(mockPrisma);
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  describe('notify', () => {
    it('creates notification, truncates content to 255 chars, skips self-notification and blank content (Normal & BVA)', async () => {
      await NotificationService.notify({
        recipientId: USER_1,
        actorId: USER_1,
        type: 'NEW_VOTE',
        content: 'Self vote should be ignored',
      });
      expect(mockPrisma.notification.create).not.toHaveBeenCalled();

      await NotificationService.notify({
        recipientId: USER_1,
        actorId: USER_2,
        type: 'NEW_VOTE',
        content: '   ',
      });
      expect(mockPrisma.notification.create).not.toHaveBeenCalled();

      mockPrisma.notification.create.mockResolvedValueOnce({});
      const longText = 'x'.repeat(300);
      await NotificationService.notify({
        recipientId: USER_1,
        actorId: USER_2,
        pollId: POLL_ID,
        type: 'AI_READY',
        content: `  ${longText}  `,
      });
      expect(mockPrisma.notification.create).toHaveBeenCalledWith({
        data: {
          recipientId: USER_1,
          actorId: USER_2,
          pollId: POLL_ID,
          type: 'AI_READY',
          content: 'x'.repeat(255),
        },
      });
    });

    it('swallows DB errors without throwing (Error)', async () => {
      mockPrisma.notification.create.mockRejectedValueOnce(new Error('DB write failed'));
      await expect(
        NotificationService.notify({
          recipientId: USER_1,
          type: 'AI_READY',
          content: 'Summary ready',
        }),
      ).resolves.toBeUndefined();
      expect(consoleErrorSpy).toHaveBeenCalled();
    });
  });

  describe('list & unreadCount', () => {
    it.each([
      ['all', { recipientId: USER_1 }],
      ['unread', { recipientId: USER_1, isRead: false }],
      ['polls', { recipientId: USER_1, type: { in: ['NEW_VOTE', 'POLL_CLOSED'] } }],
      ['comments', { recipientId: USER_1, type: { in: ['NEW_COMMENT', 'COMMENT_REPLY'] } }],
      ['system', { recipientId: USER_1, type: { in: ['AI_READY', 'REPORT_RESOLVED'] } }],
    ] as const)('filters list correctly for "%s" filter', async (filter, expectedWhere) => {
      mockPrisma.notification.findMany.mockResolvedValueOnce([{ id: NOTIF_ID }]);
      mockPrisma.notification.count.mockResolvedValueOnce(1).mockResolvedValueOnce(3);

      const res = await NotificationService.list(USER_1, filter, 2);

      expect(mockPrisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expectedWhere, skip: 20, take: 20 }),
      );
      expect(res).toEqual({
        data: [{ id: NOTIF_ID }],
        meta: { page: 2, total: 1, unreadCount: 3 },
      });
    });

    it('returns unread count', async () => {
      mockPrisma.notification.count.mockResolvedValueOnce(7);
      await expect(NotificationService.unreadCount(USER_1)).resolves.toEqual({ count: 7 });
    });
  });

  describe('markRead, markAllRead, remove', () => {
    it('marks unread notification as read, skips update if already read, enforces ownership (Normal & Error)', async () => {
      mockPrisma.notification.findUnique.mockResolvedValueOnce(null);
      await expect(NotificationService.markRead(USER_1, NOTIF_ID)).rejects.toMatchObject({
        status: 404,
        code: 'NOTIFICATION_NOT_FOUND',
      });

      mockPrisma.notification.findUnique.mockResolvedValueOnce({
        id: NOTIF_ID,
        recipientId: USER_2,
        isRead: false,
      });
      await expect(NotificationService.markRead(USER_1, NOTIF_ID)).rejects.toMatchObject({
        status: 403,
        code: 'FORBIDDEN',
      });

      mockPrisma.notification.findUnique.mockResolvedValueOnce({
        id: NOTIF_ID,
        recipientId: USER_1,
        isRead: true,
      });
      await NotificationService.markRead(USER_1, NOTIF_ID);
      expect(mockPrisma.notification.update).not.toHaveBeenCalled();

      mockPrisma.notification.findUnique.mockResolvedValueOnce({
        id: NOTIF_ID,
        recipientId: USER_1,
        isRead: false,
      });
      mockPrisma.notification.update.mockResolvedValueOnce({});
      await NotificationService.markRead(USER_1, NOTIF_ID);
      expect(mockPrisma.notification.update).toHaveBeenCalledWith({
        where: { id: NOTIF_ID },
        data: { isRead: true },
      });
    });

    it('marks all notifications read and removes owned notification (Normal & Error)', async () => {
      mockPrisma.notification.updateMany.mockResolvedValueOnce({ count: 4 });
      await NotificationService.markAllRead(USER_1);
      expect(mockPrisma.notification.updateMany).toHaveBeenCalledWith({
        where: { recipientId: USER_1, isRead: false },
        data: { isRead: true },
      });

      mockPrisma.notification.findUnique.mockResolvedValueOnce(null);
      await expect(NotificationService.remove(USER_1, NOTIF_ID)).rejects.toMatchObject({
        status: 404,
        code: 'NOTIFICATION_NOT_FOUND',
      });

      mockPrisma.notification.findUnique.mockResolvedValueOnce({
        id: NOTIF_ID,
        recipientId: USER_2,
      });
      await expect(NotificationService.remove(USER_1, NOTIF_ID)).rejects.toMatchObject({
        status: 403,
        code: 'FORBIDDEN',
      });

      mockPrisma.notification.findUnique.mockResolvedValueOnce({
        id: NOTIF_ID,
        recipientId: USER_1,
      });
      mockPrisma.notification.delete.mockResolvedValueOnce({});
      await NotificationService.remove(USER_1, NOTIF_ID);
      expect(mockPrisma.notification.delete).toHaveBeenCalledWith({ where: { id: NOTIF_ID } });
    });
  });
});
