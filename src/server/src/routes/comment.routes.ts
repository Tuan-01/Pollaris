import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { CommentController } from '../controllers/comment.controller';
import { optionalAuth, requireAuth } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { CommentIdParamSchema, CreateCommentSchema } from '../types/comment.schemas';
import { PollIdParamSchema } from '../types/poll.schemas';
import { asyncHandler } from '../utils/asyncHandler';
import { Errors } from '../utils/errors';

/**
 * 10 comments or replies per minute and account. Runs after requireAuth (the key is the user, not the IP) and before
 * validation, so repeated invalid submissions are throttled too (UC09 A6). Counters live in this process.
 */
const commentRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.user!.id,
  handler: (_req, _res, next) =>
    next(Errors.tooManyRequests('You are commenting too fast. Please wait a minute and try again.')),
});

/** Mounted at /api, hence the full paths. */
export const commentRouter = Router();

commentRouter.get(
  '/polls/:id/comments',
  optionalAuth,
  validate(PollIdParamSchema, 'params'),
  asyncHandler(CommentController.list),
);

commentRouter.post(
  '/polls/:id/comments',
  requireAuth,
  commentRateLimiter,
  validate(PollIdParamSchema, 'params'),
  validate(CreateCommentSchema),
  asyncHandler(CommentController.create),
);

commentRouter.delete(
  '/comments/:id',
  requireAuth,
  validate(CommentIdParamSchema, 'params'),
  asyncHandler(CommentController.remove),
);

commentRouter.post(
  '/comments/:id/upvote',
  requireAuth,
  validate(CommentIdParamSchema, 'params'),
  asyncHandler(CommentController.toggleUpvote),
);
