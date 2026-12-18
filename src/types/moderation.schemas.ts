import { z } from 'zod';
export const TargetType = z.enum(['POLL', 'COMMENT']);
export const ReportReason = z.enum(['SPAM', 'HARASSMENT', 'MISINFORMATION', 'OFF_TOPIC', 'OTHER']);
export const ReportStatus = z.enum(['PENDING', 'RESOLVED', 'DISMISSED']);
export const Action = z.enum(['DISMISS', 'HIDE', 'REMOVE']);
export const ReportSchema = z.object({ targetType: TargetType, targetId: z.string().uuid(), reason: ReportReason,
  details: z.string().trim().max(500).optional() });
export const ReportQuerySchema = z.object({ status: ReportStatus.optional(), type: TargetType.optional(),
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
export const ResolveSchema = z.object({ action: Action });
export const ReportIdSchema = z.object({ id: z.string().uuid() });
export type ReportInput = z.infer<typeof ReportSchema>;
export type ReportQuery = z.infer<typeof ReportQuerySchema>;
export type ResolveAction = z.infer<typeof Action>;
