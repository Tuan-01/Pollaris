import { Router, type NextFunction, type Request, type Response } from 'express';
import { optionalAuth, requireAuth } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { PollController } from '../controllers/poll.controller';
import { VoteController } from '../controllers/vote.controller';
import { CastVoteSchema, CreatePollSchema, PollIdParamSchema } from '../types/poll.schemas';

/** Express 4 does not forward rejected promises to the error handler — do it explicitly. */
const asyncHandler =
  (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

export const pollRouter = Router();

pollRouter.post('/', requireAuth, validate(CreatePollSchema), asyncHandler(PollController.create));

pollRouter.get('/:id', optionalAuth, validate(PollIdParamSchema, 'params'), asyncHandler(PollController.getById));

pollRouter.post(
  '/:id/vote',
  requireAuth,
  validate(PollIdParamSchema, 'params'),
  validate(CastVoteSchema),
  asyncHandler(VoteController.cast),
);
