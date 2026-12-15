import { Router } from 'express';
import { NotificationController } from '../controllers/notification.controller';
import { requireAuth } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  ListNotificationsQuerySchema,
  NotificationIdParamSchema,
} from '../types/notification.schemas';
import { asyncHandler } from '../utils/asyncHandler';

export const notificationRouter = Router();

notificationRouter.get(
  '/',
  requireAuth,
  validate(ListNotificationsQuerySchema, 'query'),
  asyncHandler(NotificationController.list),
);

notificationRouter.get(
  '/unread-count',
  requireAuth,
  asyncHandler(NotificationController.unreadCount),
);

// Must be declared before /:id/read so "read-all" is never matched as :id
notificationRouter.patch(
  '/read-all',
  requireAuth,
  asyncHandler(NotificationController.markAllRead),
);

notificationRouter.patch(
  '/:id/read',
  requireAuth,
  validate(NotificationIdParamSchema, 'params'),
  asyncHandler(NotificationController.markRead),
);

notificationRouter.delete(
  '/:id',
  requireAuth,
  validate(NotificationIdParamSchema, 'params'),
  asyncHandler(NotificationController.remove),
);
