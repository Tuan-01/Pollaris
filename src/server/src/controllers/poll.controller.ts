import type { Request, Response } from 'express';
import { BookmarkService } from '../services/bookmark.service';
import { PollService } from '../services/poll.service';
import type {
  CreatePollInput,
  ListPollsQuery,
  MyPollsQuery,
  RecordDecisionInput,
  UpdatePollInput,
} from '../types/poll.schemas';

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

  /** PATCH /api/polls/:id */
  async update(req: Request, res: Response) {
    res.json({ data: await PollService.updatePoll(req.params.id, req.user!, req.body as UpdatePollInput) });
  },

  /** PATCH /api/polls/:id/close */
  async close(req: Request, res: Response) {
    res.json({ data: await PollService.closePoll(req.params.id, req.user!) });
  },

  /** DELETE /api/polls/:id */
  async remove(req: Request, res: Response) {
    await PollService.deletePoll(req.params.id, req.user!);
    res.status(204).end();
  },

  /** POST /api/polls/:id/decision */
  async decide(req: Request, res: Response) {
    res.json({ data: await PollService.recordDecision(req.params.id, req.user!, req.body as RecordDecisionInput) });
  },

  /** POST /api/polls/:id/bookmark */
  async addBookmark(req: Request, res: Response) {
    await BookmarkService.add(req.params.id, req.user!);
    res.status(204).end();
  },

  /** DELETE /api/polls/:id/bookmark */
  async removeBookmark(req: Request, res: Response) {
    await BookmarkService.remove(req.params.id, req.user!.id);
    res.status(204).end();
  },
};
