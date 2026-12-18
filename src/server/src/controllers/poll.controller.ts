import type { Request, Response } from 'express';
import { BookmarkService } from '../services/bookmark.service';
import { PollService } from '../services/poll.service';
import type { CreatePollInput, ListPollsQuery, MyPollsQuery } from '../types/poll.schemas';

export const PollController = {
  /** POST /api/polls */
  async create(req: Request, res: Response) {
    const poll = await PollService.createPoll(req.user!.id, req.body as CreatePollInput);
    res.status(201).location(`/api/polls/${poll.id}`).json({ data: poll });
  },

  /** GET /api/polls/:id */
  async getById(req: Request, res: Response) {
    const poll = await PollService.getPollDetail(req.params.id, req.user);
    res.json({ data: poll });
  },

  /** GET /api/polls */
  async list(req: Request, res: Response) {
    res.json(await PollService.listPublicPolls(req.query as unknown as ListPollsQuery, req.user?.id));
  },

  /** GET /api/polls/stats */
  async stats(_req: Request, res: Response) {
    res.json({ data: await PollService.getStats() });
  },

  /** GET /api/polls/mine */
  async mine(req: Request, res: Response) {
    const { status } = req.query as unknown as MyPollsQuery;
    res.json({ data: await PollService.listMyPolls(req.user!.id, status) });
  },

  /** GET /api/polls/bookmarks */
  async bookmarks(req: Request, res: Response) {
    res.json({ data: await BookmarkService.list(req.user!) });
  },
};
