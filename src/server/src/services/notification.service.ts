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

export const NotificationService = {
  /**
   * Sends a notification without ever throwing; skips self-notifications (recipientId === actorId).
   * Temporarily a no-op stub in Step 0 (full implementation in Task 3).
   */
  async notify(_input: NotifyInput): Promise<void> {
    return;
  },
};
