import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';

type Part = 'body' | 'params' | 'query';

/** Validates and replaces req[part] with the parsed (trimmed/coerced) value. ZodErrors go to the error handler. */
export const validate =
  (schema: ZodTypeAny, part: Part = 'body') =>
  (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[part]);
    if (!result.success) return next(result.error);
    (req as unknown as Record<Part, unknown>)[part] = result.data;
    return next();
  };
