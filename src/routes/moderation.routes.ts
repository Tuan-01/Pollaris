import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ModerationController } from '../controllers/moderation.controller';
import { requireAuth, requireAdmin } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { ReportSchema, ReportQuerySchema, ResolveSchema, ReportIdSchema } from '../types/moderation.schemas';
import { Errors } from '../utils/errors';
import { asyncHandler } from '../utils/asyncHandler';

export const moderationRouter = Router();
const reportLimit = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => req.user!.id,
  handler: (_req, _res, next) => next(Errors.tooManyRequests('Report limit: 5 per 10 minutes.')),
});
moderationRouter.post('/reports', requireAuth, reportLimit, validate(ReportSchema), asyncHandler(ModerationController.report));
moderationRouter.get('/admin/reports', requireAdmin, validate(ReportQuerySchema, 'query'), asyncHandler(ModerationController.list));
moderationRouter.get('/admin/stats', requireAdmin, asyncHandler(ModerationController.stats));
moderationRouter.post('/admin/reports/:id/resolve', requireAdmin, validate(ReportIdSchema, 'params'), validate(ResolveSchema), asyncHandler(ModerationController.resolve));
