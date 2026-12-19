import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { Errors } from '../utils/errors';
import { NotificationService } from './notification.service';
import type { ReportInput, ReportQuery, ResolveAction } from '../types/moderation.schemas';

const dbCode = (e: unknown, code: string) => typeof e === 'object' && e !== null && 'code' in e && e.code === code;
async function serializable<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await prisma.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }); }
    catch (err) { if (attempt >= 2 || !dbCode(err, 'P2034')) throw err; }
  }
}
async function adminOnly(db: Prisma.TransactionClient, id: string) {
  const user = await db.user.findUnique({ where: { id }, select: { role: true } });
  if (user?.role !== 'ADMIN') throw Errors.forbidden('Admin access required');
}
const resolved = () => Errors.conflict('ALREADY_RESOLVED', 'This report or content has already been resolved.');

export const ModerationService = {
  async report(reporterId: string, input: ReportInput) {
    try {
      return await serializable(async tx => {
        const duplicate = await tx.moderationReport.findUnique({ where: { reporterId_targetType_targetId: {
          reporterId, targetType: input.targetType, targetId: input.targetId,
        } } });
        if (duplicate) throw Errors.conflict('DUPLICATE_REPORT', 'You have already reported this content.');
        if (input.targetType === 'POLL') {
          const target = await tx.poll.findUnique({ where: { id: input.targetId }, select: { isHidden: true } });
          if (!target || target.isHidden) throw Errors.notFound('TARGET_NOT_FOUND', 'Content not found.');
        } else {
          const target = await tx.comment.findUnique({ where: { id: input.targetId }, select: { isHidden: true, isDeleted: true, poll: { select: { isHidden: true } } } });
          if (!target || target.isHidden || target.isDeleted || target.poll.isHidden)
            throw Errors.notFound('TARGET_NOT_FOUND', 'Content not found.');
        }
        return tx.moderationReport.create({ data: { reporterId, ...input, details: input.details || null } });
      });
    } catch (err) {
      if (dbCode(err, 'P2002')) throw Errors.conflict('DUPLICATE_REPORT', 'You have already reported this content.');
      if (dbCode(err, 'P2003')) throw Errors.userNotFound();
      throw err;
    }
  },
  async list(adminId: string, query: ReportQuery) {
    await adminOnly(prisma, adminId);
    const where: Prisma.ModerationReportWhereInput = { status: query.status, targetType: query.type };
    const [items, total] = await Promise.all([
      prisma.moderationReport.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize, take: query.pageSize,
        include: { reporter: { select: { id: true, username: true, displayName: true } } } }),
      prisma.moderationReport.count({ where }),
    ]);
    const pollIds = items.filter(i => i.targetType === 'POLL').map(i => i.targetId);
    const commentIds = items.filter(i => i.targetType === 'COMMENT').map(i => i.targetId);
    const [polls, comments] = await Promise.all([
      prisma.poll.findMany({ where: { id: { in: pollIds } }, select: { id: true, title: true, description: true, isHidden: true } }),
      prisma.comment.findMany({ where: { id: { in: commentIds } }, select: { id: true, content: true, isHidden: true, isDeleted: true, pollId: true } }),
    ]);
    const data = items.map(i => {
      const p = polls.find(p => p.id === i.targetId), c = comments.find(c => c.id === i.targetId);
      const preview = i.targetType === 'POLL' ? (p ? { text: [p.title, p.description].filter(Boolean).join(' — ').slice(0, 500), pollId: p.id, hidden: p.isHidden } : null)
        : (c ? { text: c.isDeleted ? '[deleted]' : c.content.slice(0, 500), pollId: c.pollId, hidden: c.isHidden } : null);
      return { ...i, preview };
    });
    return { data, meta: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.ceil(total / query.pageSize) } };
  },
  async stats(adminId: string) {
    await adminOnly(prisma, adminId);
    const midnight = new Date(); midnight.setUTCHours(0, 0, 0, 0);
    const [pending, resolvedToday] = await Promise.all([
      prisma.moderationReport.count({ where: { status: 'PENDING' } }),
      prisma.moderationReport.count({ where: { status: { in: ['RESOLVED', 'DISMISSED'] }, resolvedAt: { gte: midnight } } }),
    ]);
    return { pending, resolvedToday };
  },
  async resolve(adminId: string, reportId: string, action: ResolveAction) {
    const result = await serializable(async tx => {
      await adminOnly(tx, adminId);
      const report = await tx.moderationReport.findUnique({ where: { id: reportId } });
      if (!report) throw Errors.notFound('REPORT_NOT_FOUND', 'Report not found.');
      if (report.status !== 'PENDING') throw resolved();
      const where = { targetType: report.targetType, targetId: report.targetId, status: 'PENDING' as const };
      const pending = await tx.moderationReport.findMany({ where, select: { reporterId: true } });
      // One transaction closes every open report about the same target and updates content.
      const updated = await tx.moderationReport.updateMany({ where, data: {
        status: action === 'DISMISS' ? 'DISMISSED' : 'RESOLVED', action, resolvedById: adminId, resolvedAt: new Date(),
      } });
      if (!updated.count) throw resolved();
      if (action !== 'DISMISS') {
        if (report.targetType === 'POLL') {
          const poll = await tx.poll.findUnique({ where: { id: report.targetId }, select: { isHidden: true } });
          if (!poll || poll.isHidden) throw resolved();
          if (action === 'REMOVE') await tx.poll.delete({ where: { id: report.targetId } });
          else await tx.poll.update({ where: { id: report.targetId }, data: { isHidden: true } });
        } else {
          const comment = await tx.comment.findUnique({ where: { id: report.targetId }, select: { isHidden: true, isDeleted: true, pollId: true } });
          if (!comment || comment.isHidden || comment.isDeleted) throw resolved();
          await tx.comment.update({ where: { id: report.targetId }, data: { isHidden: true, ...(action === 'REMOVE' ? { isDeleted: true } : {}) } });
          await tx.aIAnalysis.deleteMany({ where: { pollId: comment.pollId } });
        }
      }
      return { count: updated.count, reporters: pending.map(p => p.reporterId).filter((id): id is string => id !== null) };
    });
    await Promise.all([...new Set(result.reporters)].map(recipientId => NotificationService.notify({
      recipientId, actorId: adminId, type: 'REPORT_RESOLVED', content: 'Your content report has been reviewed by a moderator.',
    })));
    return { resolvedCount: result.count, action };
  },
};
