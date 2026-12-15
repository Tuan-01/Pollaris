import type { NotificationFilter, NotificationListResponse } from '@/types/notification';
import { apiClient, authHeaders } from './client';

export async function listNotifications(
  params: { filter?: NotificationFilter; page?: number },
  token: string,
): Promise<NotificationListResponse> {
  const res = await apiClient.get<NotificationListResponse>('/api/notifications', {
    params,
    headers: authHeaders(token),
  });
  return res.data;
}

export async function getUnreadCount(token: string): Promise<number> {
  const res = await apiClient.get<{ data: { count: number } }>('/api/notifications/unread-count', {
    headers: authHeaders(token),
  });
  return res.data.data.count;
}

export async function markNotificationRead(id: string, token: string): Promise<void> {
  await apiClient.patch(`/api/notifications/${id}/read`, undefined, {
    headers: authHeaders(token),
  });
}

export async function markAllNotificationsRead(token: string): Promise<void> {
  await apiClient.patch('/api/notifications/read-all', undefined, {
    headers: authHeaders(token),
  });
}

export async function deleteNotification(id: string, token: string): Promise<void> {
  await apiClient.delete(`/api/notifications/${id}`, {
    headers: authHeaders(token),
  });
}
