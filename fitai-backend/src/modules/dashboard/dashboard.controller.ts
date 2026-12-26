import { Request, Response } from 'express';
import { parseQuery } from '../../middleware/validate';
import { dateQuerySchema } from '../tracking/tracking.schemas';
import * as dashboard from './dashboard.service';

export const today = async (req: Request, res: Response) => {
  res.json(await dashboard.getToday(req.user!.id, parseQuery(dateQuerySchema, req.query).date));
};