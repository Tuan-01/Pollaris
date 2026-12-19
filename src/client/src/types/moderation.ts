export type ReportTargetType = 'POLL' | 'COMMENT';
export type ReportReason = 'SPAM' | 'HARASSMENT' | 'MISINFORMATION' | 'OFF_TOPIC' | 'OTHER';
export type ReportStatus = 'PENDING' | 'RESOLVED' | 'DISMISSED';
export type ModerationAction = 'DISMISS' | 'HIDE' | 'REMOVE';
export interface ReportInput { targetType: ReportTargetType; targetId: string; reason: ReportReason; details?: string }
export interface ModerationReport extends ReportInput {
  id: string; status: ReportStatus; action: ModerationAction | null; createdAt: string; resolvedAt: string | null;
  reporter: { id: string; username: string; displayName: string | null } | null;
  preview: { text: string; pollId: string; hidden: boolean } | null;
}
export interface ReportQuery { status?: ReportStatus; type?: ReportTargetType; page?: number; pageSize?: number }
export interface ModerationStats { pending: number; resolvedToday: number }
