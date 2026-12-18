import { Router } from 'express';
import { optionalAuth, requireAuth } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { PollController } from '../controllers/poll.controller';
import { VoteController } from '../controllers/vote.controller';
import {
  CastVoteSchema,
  CreatePollSchema,
  ListPollsQuerySchema,
  MyPollsQuerySchema,
  PollIdParamSchema,
  RecordDecisionSchema,
  UpdatePollSchema,
} from '../types/poll.schemas';
import { asyncHandler } from '../utils/asyncHandler';

export const pollRouter = Router();

pollRouter.get('/', optionalAuth, validate(ListPollsQuerySchema, 'query'), asyncHandler(PollController.list));

pollRouter.post('/', requireAuth, validate(CreatePollSchema), asyncHandler(PollController.create));

// Static paths must be declared before /:id, otherwise they are parsed as poll ids.
pollRouter.get('/stats', asyncHandler(PollController.stats));
pollRouter.get('/mine', requireAuth, validate(MyPollsQuerySchema, 'query'), asyncHandler(PollController.mine));
pollRouter.get('/bookmarks', requireAuth, asyncHandler(PollController.bookmarks));

pollRouter.get('/:id', optionalAuth, validate(PollIdParamSchema, 'params'), asyncHandler(PollController.getById));

pollRouter.patch(
  '/:id',
  requireAuth,
  validate(PollIdParamSchema, 'params'),
  validate(UpdatePollSchema),
  asyncHandler(PollController.update),
);

pollRouter.patch(
  '/:id/close',
  requireAuth,
  validate(PollIdParamSchema, 'params'),
  asyncHandler(PollController.close),
);

pollRouter.delete('/:id', requireAuth, validate(PollIdParamSchema, 'params'), asyncHandler(PollController.remove));

pollRouter.post(
  '/:id/decision',
  requireAuth,
  validate(PollIdParamSchema, 'params'),
  validate(RecordDecisionSchema),
  asyncHandler(PollController.decide),
);

pollRouter
  .route('/:id/bookmark')
  .all(requireAuth, validate(PollIdParamSchema, 'params'))
  .post(asyncHandler(PollController.addBookmark))
  .delete(asyncHandler(PollController.removeBookmark));

pollRouter.post(
  '/:id/vote',
  requireAuth,
  validate(PollIdParamSchema, 'params'),
  validate(CastVoteSchema),
  asyncHandler(VoteController.cast),
);

pollRouter.put(
  '/:id/vote',
  requireAuth,
  validate(PollIdParamSchema, 'params'),
  validate(CastVoteSchema),
  asyncHandler(VoteController.change),
);
