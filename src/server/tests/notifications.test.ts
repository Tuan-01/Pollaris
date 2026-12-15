import { randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { NotificationService, type NotificationType } from '../src/services/notification.service';

const app = createApp();

async function resetNotificationTables() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE notifications, polls, users RESTART IDENTITY CASCADE');
}

async function createTestUser(prefix = 'user') {
  const suffix = randomUUID().slice(0, 8);
  return prisma.user.create({
    data: {
      username: `${prefix}_${suffix}`,
      email: `${prefix}_${suffix}@test.local`,
      passwordHash: 'hashed_placeholder',
    },
  });
}

function authHeaderFor(userId: string, role: 'USER' | 'ADMIN' = 'USER') {
  const token = jwt.sign({ sub: userId, role }, process.env.JWT_SECRET!, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });
  return { Authorization: `Bearer ${token}` };
}

async function seedNotification(
  recipientId: string,
  overrides: {
    actorId?: string | null;
    pollId?: string | null;
    type?: NotificationType;
    content?: string;
    isRead?: boolean;
    createdAt?: Date;
  } = {},
) {
  return prisma.notification.create({
    data: {
      recipientId,
      actorId: overrides.actorId ?? null,
      pollId: overrides.pollId ?? null,
      type: overrides.type ?? 'NEW_VOTE',
      content: overrides.content ?? 'Someone voted on your poll',
      isRead: overrides.isRead ?? false,
      ...(overrides.createdAt ? { createdAt: overrides.createdAt } : {}),
    },
  });
}

beforeEach(resetNotificationTables);
afterAll(() => prisma.$disconnect());

describe('NotificationService.notify', () => {
  it('creates a notification for another user', async () => {
    const recipient = await createTestUser('rec');
    const actor = await createTestUser('act');

    await NotificationService.notify({
      recipientId: recipient.id,
      actorId: actor.id,
      type: 'NEW_VOTE',
      content: 'actor voted on your poll',
    });

    const rows = await prisma.notification.findMany({ where: { recipientId: recipient.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipientId: recipient.id,
      actorId: actor.id,
      type: 'NEW_VOTE',
      content: 'actor voted on your poll',
      isRead: false,
    });
  });

  it('skips self-notifications when recipientId === actorId', async () => {
    const user = await createTestUser('self');

    await NotificationService.notify({
      recipientId: user.id,
      actorId: user.id,
      type: 'NEW_COMMENT',
      content: 'Self comment should be skipped',
    });

    expect(await prisma.notification.count()).toBe(0);
  });

  it('trims and truncates content to 255 characters and ignores blank content', async () => {
    const recipient = await createTestUser('trunc');
    const longContent = `   ${'a'.repeat(300)}   `;

    await NotificationService.notify({
      recipientId: recipient.id,
      type: 'AI_READY',
      content: longContent,
    });

    await NotificationService.notify({
      recipientId: recipient.id,
      type: 'AI_READY',
      content: '    ',
    });

    const rows = await prisma.notification.findMany({ where: { recipientId: recipient.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0].content).toHaveLength(255);
    expect(rows[0].content).toBe('a'.repeat(255));
  });

  it('never throws when recipientId does not exist (catches FK error safely)', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(
        NotificationService.notify({
          recipientId: randomUUID(),
          type: 'REPORT_RESOLVED',
          content: 'Your report has been resolved',
        }),
      ).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe('Authentication required for notification endpoints', () => {
  it('returns 401 UNAUTHORIZED when unauthenticated', async () => {
    const fakeId = randomUUID();
    const responses = await Promise.all([
      request(app).get('/api/notifications'),
      request(app).get('/api/notifications/unread-count'),
      request(app).patch('/api/notifications/read-all'),
      request(app).patch(`/api/notifications/${fakeId}/read`),
      request(app).delete(`/api/notifications/${fakeId}`),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }
  });
});

describe('GET /api/notifications', () => {
  it('filters by all, unread, polls, comments, and system with accurate meta.unreadCount', async () => {
    const alice = await createTestUser('alice');
    const bob = await createTestUser('bob');

    await seedNotification(alice.id, { type: 'NEW_VOTE', content: 'vote 1', isRead: false });
    await seedNotification(alice.id, { type: 'POLL_CLOSED', content: 'closed 1', isRead: true });
    await seedNotification(alice.id, { type: 'NEW_COMMENT', content: 'comment 1', isRead: false });
    await seedNotification(alice.id, { type: 'COMMENT_REPLY', content: 'reply 1', isRead: true });
    await seedNotification(alice.id, { type: 'AI_READY', content: 'ai 1', isRead: false });
    await seedNotification(alice.id, { type: 'REPORT_RESOLVED', content: 'report 1', isRead: false });
    // Bob's notification must never leak into Alice's results
    await seedNotification(bob.id, { type: 'NEW_VOTE', content: 'bob vote', isRead: false });

    const allRes = await request(app).get('/api/notifications').set(authHeaderFor(alice.id));
    expect(allRes.status).toBe(200);
    expect(allRes.body.data).toHaveLength(6);
    expect(allRes.body.meta).toEqual({ page: 1, total: 6, unreadCount: 4 });

    const unreadRes = await request(app)
      .get('/api/notifications?filter=unread')
      .set(authHeaderFor(alice.id));
    expect(unreadRes.status).toBe(200);
    expect(unreadRes.body.data).toHaveLength(4);
    expect(unreadRes.body.data.every((n: { isRead: boolean }) => !n.isRead)).toBe(true);
    expect(unreadRes.body.meta).toEqual({ page: 1, total: 4, unreadCount: 4 });

    const pollsRes = await request(app)
      .get('/api/notifications?filter=polls')
      .set(authHeaderFor(alice.id));
    expect(pollsRes.status).toBe(200);
    expect(pollsRes.body.data.map((n: { type: string }) => n.type).sort()).toEqual([
      'NEW_VOTE',
      'POLL_CLOSED',
    ]);
    expect(pollsRes.body.meta).toEqual({ page: 1, total: 2, unreadCount: 4 });

    const commentsRes = await request(app)
      .get('/api/notifications?filter=comments')
      .set(authHeaderFor(alice.id));
    expect(commentsRes.status).toBe(200);
    expect(commentsRes.body.data.map((n: { type: string }) => n.type).sort()).toEqual([
      'COMMENT_REPLY',
      'NEW_COMMENT',
    ]);
    expect(commentsRes.body.meta).toEqual({ page: 1, total: 2, unreadCount: 4 });

    const systemRes = await request(app)
      .get('/api/notifications?filter=system')
      .set(authHeaderFor(alice.id));
    expect(systemRes.status).toBe(200);
    expect(systemRes.body.data.map((n: { type: string }) => n.type).sort()).toEqual([
      'AI_READY',
      'REPORT_RESOLVED',
    ]);
    expect(systemRes.body.meta).toEqual({ page: 1, total: 2, unreadCount: 4 });
  });

  it('paginates at 20 items per page in newest-first order', async () => {
    const alice = await createTestUser('pager');
    const baseTime = Date.now();

    for (let i = 1; i <= 25; i++) {
      await seedNotification(alice.id, {
        type: 'NEW_VOTE',
        content: `Notification #${i}`,
        createdAt: new Date(baseTime + i * 1000),
      });
    }

    const page1 = await request(app)
      .get('/api/notifications?page=1')
      .set(authHeaderFor(alice.id));
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(20);
    expect(page1.body.data[0].content).toBe('Notification #25');
    expect(page1.body.data[19].content).toBe('Notification #6');
    expect(page1.body.meta).toEqual({ page: 1, total: 25, unreadCount: 25 });

    const page2 = await request(app)
      .get('/api/notifications?page=2')
      .set(authHeaderFor(alice.id));
    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(5);
    expect(page2.body.data[0].content).toBe('Notification #5');
    expect(page2.body.data[4].content).toBe('Notification #1');
    expect(page2.body.meta).toEqual({ page: 2, total: 25, unreadCount: 25 });
  });
});

describe('GET /api/notifications/unread-count', () => {
  it('returns the unread notification count for the authenticated user', async () => {
    const alice = await createTestUser('unread');
    const bob = await createTestUser('other');

    await seedNotification(alice.id, { isRead: false });
    await seedNotification(alice.id, { isRead: false });
    await seedNotification(alice.id, { isRead: true });
    await seedNotification(bob.id, { isRead: false });

    const res = await request(app)
      .get('/api/notifications/unread-count')
      .set(authHeaderFor(alice.id));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { count: 2 } });
  });
});

describe('PATCH /api/notifications/:id/read and /read-all', () => {
  it('marks a single notification as read (204) and blocks non-owners (403) / missing (404)', async () => {
    const alice = await createTestUser('owner');
    const bob = await createTestUser('intruder');
    const notif = await seedNotification(alice.id, { isRead: false });

    const forbiddenRes = await request(app)
      .patch(`/api/notifications/${notif.id}/read`)
      .set(authHeaderFor(bob.id));
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.error.code).toBe('FORBIDDEN');

    const notFoundRes = await request(app)
      .patch(`/api/notifications/${randomUUID()}/read`)
      .set(authHeaderFor(alice.id));
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('NOTIFICATION_NOT_FOUND');

    const okRes = await request(app)
      .patch(`/api/notifications/${notif.id}/read`)
      .set(authHeaderFor(alice.id));
    expect(okRes.status).toBe(204);

    const updated = await prisma.notification.findUnique({ where: { id: notif.id } });
    expect(updated?.isRead).toBe(true);
  });

  it('marks all unread notifications as read for the current user only (204)', async () => {
    const alice = await createTestUser('allread');
    const bob = await createTestUser('keepunread');

    await seedNotification(alice.id, { isRead: false });
    await seedNotification(alice.id, { isRead: false });
    await seedNotification(bob.id, { isRead: false });

    const res = await request(app)
      .patch('/api/notifications/read-all')
      .set(authHeaderFor(alice.id));
    expect(res.status).toBe(204);

    const aliceCount = await request(app)
      .get('/api/notifications/unread-count')
      .set(authHeaderFor(alice.id));
    expect(aliceCount.body.data.count).toBe(0);

    const bobCount = await request(app)
      .get('/api/notifications/unread-count')
      .set(authHeaderFor(bob.id));
    expect(bobCount.body.data.count).toBe(1);
  });
});

describe('DELETE /api/notifications/:id', () => {
  it('allows owner to delete (204), rejects non-owner (403), and returns 404 when missing', async () => {
    const alice = await createTestUser('delowner');
    const bob = await createTestUser('delother');
    const notif = await seedNotification(alice.id);

    const forbidden = await request(app)
      .delete(`/api/notifications/${notif.id}`)
      .set(authHeaderFor(bob.id));
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
    expect(await prisma.notification.findUnique({ where: { id: notif.id } })).not.toBeNull();

    const notFound = await request(app)
      .delete(`/api/notifications/${randomUUID()}`)
      .set(authHeaderFor(alice.id));
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('NOTIFICATION_NOT_FOUND');

    const ok = await request(app)
      .delete(`/api/notifications/${notif.id}`)
      .set(authHeaderFor(alice.id));
    expect(ok.status).toBe(204);
    expect(await prisma.notification.findUnique({ where: { id: notif.id } })).toBeNull();
  });
});
