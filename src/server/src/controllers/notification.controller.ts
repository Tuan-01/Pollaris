import type { Request, Response } from 'express';
import { NotificationService } from '../services/notification.service';
import type { ListNotificationsQuery } from '../types/notification.schemas';

export const NotificationController = {
  /** GET /api/notifications */
  async list(req: Request, res: Response) {
    const { filter, page } = req.query as unknown as ListNotificationsQuery;
    const result = await NotificationService.list(req.user!.id, filter, page);
    res.json(result);
  },

  /** GET /api/notifications/unread-count */
  async unreadCount(req: Request, res: Response) {
    const data = await NotificationService.unreadCount(req.user!.id);
    res.json({ data });
  },

  /** PATCH /api/notifications/read-all */
  async markAllRead(req: Request, res: Response) {
    await NotificationService.markAllRead(req.user!.id);
    res.status(204).send();
  },

  /** PATCH /api/notifications/:id/read */
  async markRead(req: Request, res: Response) {
    await NotificationService.markRead(req.user!.id, req.params.id);
    res.status(204).send();
  },

  /** DELETE /api/notifications/:id */
  async remove(req: Request, res: Response) {
    await NotificationService.remove(req.user!.id, req.params.id);
    res.status(204).send();
  },
};
