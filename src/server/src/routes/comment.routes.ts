import { Router } from 'express';
import { CommentController } from '../controllers/comment.controller';
import { optionalAuth } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { PollIdParamSchema } from '../types/poll.schemas';
import { asyncHandler } from '../utils/asyncHandler';

/** Mounted at /api, hence the full paths. */
export const commentRouter = Router();

commentRouter.get(
  '/polls/:id/comments',
  optionalAuth,
  validate(PollIdParamSchema, 'params'),
  asyncHandler(CommentController.list),
);
