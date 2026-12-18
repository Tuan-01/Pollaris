import type { Request, Response } from 'express';
import { CommentService } from '../services/comment.service';
import type { CreateCommentInput } from '../types/comment.schemas';

export const CommentController = {
  /** GET /api/polls/:id/comments */
  async list(req: Request, res: Response) {
    res.json({ data: await CommentService.listComments(req.params.id, req.user) });
  },

  /** POST /api/polls/:id/comments */
  async create(req: Request, res: Response) {
    const comment = await CommentService.createComment(req.params.id, req.user!, req.body as CreateCommentInput);
    res.status(201).json({ data: comment });
  },

  /** DELETE /api/comments/:id */
  async remove(req: Request, res: Response) {
    await CommentService.deleteComment(req.params.id, req.user!);
    res.status(204).end();
  },

  /** POST /api/comments/:id/upvote */
  async toggleUpvote(req: Request, res: Response) {
    res.json({ data: await CommentService.toggleUpvote(req.params.id, req.user!) });
  },
};
