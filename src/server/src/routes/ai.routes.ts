import { Router } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { AIController } from '../controllers/ai.controller';
import { optionalAuth, requireAuth } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { CriteriaSchema, PollIdSchema, SuggestSchema } from '../types/ai.schemas';
import { asyncHandler } from '../utils/asyncHandler';
import { Errors } from '../utils/errors';

export const aiRouter = Router();
const limit = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => req.user?.id ?? ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? 'unknown'),
  handler: (_req, _res, next) => next(Errors.tooManyRequests('AI request limit: 10 per hour.')),
});
aiRouter.post('/polls/:id/ai-summary', optionalAuth, limit, validate(PollIdSchema, 'params'), asyncHandler(AIController.summary));
aiRouter.post('/polls/:id/ai-compare', requireAuth, limit, validate(PollIdSchema, 'params'), validate(CriteriaSchema), asyncHandler(AIController.compare));
aiRouter.post('/ai/suggest', requireAuth, limit, validate(SuggestSchema), asyncHandler(AIController.suggest));
