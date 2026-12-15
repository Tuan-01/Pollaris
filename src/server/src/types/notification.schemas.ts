import { z } from 'zod';

export const NotificationFilterSchema = z.enum(['all', 'unread', 'polls', 'comments', 'system']);

export const ListNotificationsQuerySchema = z.object({
  filter: NotificationFilterSchema.default('all'),
  page: z.coerce.number().int().min(1).default(1),
});

export const NotificationIdParamSchema = z.object({
  id: z.string().uuid('Invalid notification ID'),
});

export type NotificationFilter = z.infer<typeof NotificationFilterSchema>;
export type ListNotificationsQuery = z.infer<typeof ListNotificationsQuerySchema>;
