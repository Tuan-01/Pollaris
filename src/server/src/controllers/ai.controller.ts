import type { Request, Response } from 'express';
import { AIService } from '../services/ai.service';
import { prisma } from '../lib/prisma';

async function isAdmin(req: Request) {
  return req.user?.role === 'ADMIN' && (await prisma.user.findUnique({ where: { id: req.user.id }, select: { role: true } }))?.role === 'ADMIN';
}
export const AIController = {
  async summary(req: Request, res: Response) {
    res.json({ data: await AIService.summarize(req.params.id, req.user?.id, await isAdmin(req)) });
  },
  async compare(req: Request, res: Response) {
    res.json({ data: await AIService.compare(req.params.id, req.body, req.user!.id, await isAdmin(req)) });
  },
  async suggest(req: Request, res: Response) {
    res.json({ data: await AIService.suggest(req.body) });
  },
};
