import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env';
import { Errors } from '../utils/errors';

/**
 * Minimal JWT verification. Token issuance (register/login) belongs to the Auth module (UC07);
 * it must sign HS256 tokens with JWT_SECRET and this payload shape: { sub: <user uuid>, role }.
 */
const TokenPayload = z.object({
  sub: z.string().uuid(),
  role: z.enum(['USER', 'ADMIN']).default('USER'),
});

export interface AuthUser {
  id: string;
  role: 'USER' | 'ADMIN';
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function readUser(req: Request): AuthUser | undefined {
  const header = req.headers.authorization;
  if (!header) return undefined;
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw Errors.unauthorized('Malformed Authorization header');
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    const payload = TokenPayload.parse(decoded);
    return { id: payload.sub, role: payload.role };
  } catch {
    throw Errors.unauthorized('Invalid or expired token');
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const user = readUser(req);
    if (!user) throw Errors.unauthorized();
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** Attaches req.user when a valid token is present; anonymous requests pass through. An invalid token is still rejected. */
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    req.user = readUser(req);
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, (err?: unknown) => {
    if (err) {
      next(err);
      return;
    }
    if (req.user?.role !== 'ADMIN') {
      next(Errors.forbidden('Admin access required'));
      return;
    }
    next();
  });
}
