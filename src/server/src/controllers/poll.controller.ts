import type { Request, Response } from 'express';
import { PollService } from '../services/poll.service';
import type { CreatePollInput } from '../types/poll.schemas';

export const PollController = {
  /** POST /api/polls */
  async create(req: Request, res: Response) {
    const poll = await PollService.createPoll(req.user!.id, req.body as CreatePollInput);
    res.status(201).location(`/api/polls/${poll.id}`).json({ data: poll });
  },

  /** GET /api/polls/:id */
  async getById(req: Request, res: Response) {
    const poll = await PollService.getPollDetail(req.params.id, req.user?.id);
    res.json({ data: poll });
  },
};
