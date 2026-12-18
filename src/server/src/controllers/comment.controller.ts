import type { Request, Response } from 'express';
import { CommentService } from '../services/comment.service';

export const CommentController = {
  /** GET /api/polls/:id/comments */
  async list(req: Request, res: Response) {
    res.json({ data: await CommentService.listComments(req.params.id, req.user) });
  },
};
