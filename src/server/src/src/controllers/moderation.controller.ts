import type { Request, Response } from 'express';
import { ModerationService } from '../services/moderation.service';
import type { ReportQuery } from '../types/moderation.schemas';

export const ModerationController = {
  async report(req: Request, res: Response) {
    res.status(201).json({ data: await ModerationService.report(req.user!.id, req.body) });
  },
  async list(req: Request, res: Response) {
    res.json(await ModerationService.list(req.user!.id, req.query as unknown as ReportQuery));
  },
  async stats(req: Request, res: Response) {
    res.json({ data: await ModerationService.stats(req.user!.id) });
  },
  async resolve(req: Request, res: Response) {
    res.json({ data: await ModerationService.resolve(req.user!.id, req.params.id, req.body.action) });
  },
};
