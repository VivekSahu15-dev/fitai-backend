import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../lib/errors';

export const validate =
  (schema: z.ZodType) => (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const fields = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
      return next(new AppError(400, 'VALIDATION_ERROR', fields[0]?.message ?? 'Invalid request', fields));
    }
    req.body = result.data;
    next();
  };