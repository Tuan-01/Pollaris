export type NotificationType =
  | 'NEW_VOTE'
  | 'NEW_COMMENT'
  | 'COMMENT_REPLY'
  | 'POLL_CLOSED'
  | 'AI_READY'
  | 'REPORT_RESOLVED';

export type NotificationFilter = 'all' | 'unread' | 'polls' | 'comments' | 'system';

export interface NotificationItem {
  id: string;
  recipientId: string;
  actorId: string | null;
  pollId: string | null;
  type: NotificationType;
  content: string;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationListResponse {
  data: NotificationItem[];
  meta: {
    page: number;
    total: number;
    unreadCount: number;
  };
}
