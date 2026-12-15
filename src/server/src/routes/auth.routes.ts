import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AuthController } from '../controllers/auth.controller';
import { requireAuth } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  ChangePasswordSchema,
  LoginSchema,
  RegisterSchema,
  UpdateProfileSchema,
} from '../types/auth.schemas';
import { asyncHandler } from '../utils/asyncHandler';

const loginRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket.remoteAddress || 'unknown';
  },
  validate: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many login attempts, please try again later.',
      },
    });
  },
});

export const authRouter = Router();

authRouter.post('/register', validate(RegisterSchema), asyncHandler(AuthController.register));
authRouter.post('/login', loginRateLimiter, validate(LoginSchema), asyncHandler(AuthController.login));
authRouter.get('/me', requireAuth, asyncHandler(AuthController.getMe));
authRouter.patch('/me', requireAuth, validate(UpdateProfileSchema), asyncHandler(AuthController.updateProfile));
authRouter.put('/password', requireAuth, validate(ChangePasswordSchema), asyncHandler(AuthController.changePassword));
