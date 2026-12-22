import { NextFunction, Request, Response } from 'express';
import { newAnonClient } from '../config/supabase';
import { AppError } from '../lib/errors';

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
    if (!token) throw new AppError(401, 'UNAUTHENTICATED', 'Missing access token');

    const { data, error } = await newAnonClient().auth.getUser(token);
    if (error || !data.user?.email) throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired access token');

    req.user = { id: data.user.id, email: data.user.email };
    req.token = token;
    next();
  } catch (err) {
    next(err);
  }
}