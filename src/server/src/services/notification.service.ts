import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { Errors } from '../utils/errors';
import type { NotificationFilter } from '../types/notification.schemas';

export type NotificationType =
  | 'NEW_VOTE'
  | 'NEW_COMMENT'
  | 'COMMENT_REPLY'
  | 'POLL_CLOSED'
  | 'AI_READY'
  | 'REPORT_RESOLVED';

export interface NotifyInput {
  recipientId: string;
  actorId?: string;
  pollId?: string;
  type: NotificationType;
  content: string; // max 255 characters
}

const PAGE_SIZE = 20;

function buildFilterWhere(userId: string, filter: NotificationFilter): Prisma.NotificationWhereInput {
  switch (filter) {
    case 'unread':
      return { recipientId: userId, isRead: false };
    case 'polls':
      return { recipientId: userId, type: { in: ['NEW_VOTE', 'POLL_CLOSED'] } };
    case 'comments':
      return { recipientId: userId, type: { in: ['NEW_COMMENT', 'COMMENT_REPLY'] } };
    case 'system':
      return { recipientId: userId, type: { in: ['AI_READY', 'REPORT_RESOLVED'] } };
    case 'all':
    default:
      return { recipientId: userId };
  }
}

export const NotificationService = {
  /**
   * Sends a notification without ever throwing; skips self-notifications (recipientId === actorId).
   */
  async notify(input: NotifyInput): Promise<void> {
    if (input.actorId && input.recipientId === input.actorId) {
      return;
    }

    const content = input.content.trim().slice(0, 255);
    if (!content) {
      return;
    }

    try {
      await prisma.notification.create({
        data: {
          recipientId: input.recipientId,
          actorId: input.actorId ?? null,
          pollId: input.pollId ?? null,
          type: input.type,
          content,
        },
      });
    } catch (err) {
      console.error('[NotificationService.notify]', err);
    }
  },

  async list(userId: string, filter: NotificationFilter, page: number) {
    const where = buildFilterWhere(userId, filter);
    const skip = (page - 1) * PAGE_SIZE;

    const [items, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: PAGE_SIZE,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({
        where: { recipientId: userId, isRead: false },
      }),
    ]);

    return {
      data: items,
      meta: {
        page,
        total,
        unreadCount,
      },
    };
  },

  async unreadCount(userId: string): Promise<{ count: number }> {
    const count = await prisma.notification.count({
      where: { recipientId: userId, isRead: false },
    });
    return { count };
  },

  async markRead(userId: string, notificationId: string): Promise<void> {
    const notification = await prisma.notification.findUnique({
      where: { id: notificationId },
      select: { id: true, recipientId: true, isRead: true },
    });

    if (!notification) {
      throw Errors.notFound('NOTIFICATION_NOT_FOUND', 'Notification not found');
    }

    if (notification.recipientId !== userId) {
      throw Errors.forbidden('You do not have permission to modify this notification');
    }

    if (!notification.isRead) {
      await prisma.notification.update({
        where: { id: notificationId },
        data: { isRead: true },
      });
    }
  },

  async markAllRead(userId: string): Promise<void> {
    await prisma.notification.updateMany({
      where: { recipientId: userId, isRead: false },
      data: { isRead: true },
    });
  },

  async remove(userId: string, notificationId: string): Promise<void> {
    const notification = await prisma.notification.findUnique({
      where: { id: notificationId },
      select: { id: true, recipientId: true },
    });

    if (!notification) {
      throw Errors.notFound('NOTIFICATION_NOT_FOUND', 'Notification not found');
    }

    if (notification.recipientId !== userId) {
      throw Errors.forbidden('You do not have permission to delete this notification');
    }

    await prisma.notification.delete({
      where: { id: notificationId },
    });
  },
};
