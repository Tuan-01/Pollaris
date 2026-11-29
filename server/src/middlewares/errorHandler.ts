import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors';

function send(res: Response, status: number, code: string, message: string, details?: unknown) {
  res.status(status).json({ error: { code, message, ...(details !== undefined && { details }) } });
}

// Express recognises error handlers by their 4-argument signature.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) return send(res, err.status, err.code, err.message, err.details);

  if (err instanceof ZodError) {
    return send(res, 400, 'VALIDATION_ERROR', 'Request validation failed', err.flatten());
  }

  // Malformed JSON body from express.json()
  if (err instanceof SyntaxError && 'body' in err) {
    return send(res, 400, 'INVALID_JSON', 'Request body is not valid JSON');
  }
  if (typeof err === 'object' && err !== null && (err as { type?: string }).type === 'entity.too.large') {
    return send(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }

  // Safety net for constraint errors that escaped a service-level mapping.
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') return send(res, 409, 'CONFLICT', 'Unique constraint violated');
    if (err.code === 'P2003') return send(res, 400, 'INVALID_REFERENCE', 'Referenced record does not exist');
    if (err.code === 'P2025') return send(res, 404, 'NOT_FOUND', 'Record not found');
    // Transaction could not start/finish in time (pool exhausted) or a write conflict: safe to retry.
    if (err.code === 'P2024' || err.code === 'P2028' || err.code === 'P2034') {
      return send(res, 503, 'TRY_AGAIN', 'The server is busy, please retry');
    }
  }

  console.error(err);
  return send(res, 500, 'INTERNAL_ERROR', 'Unexpected server error');
}
