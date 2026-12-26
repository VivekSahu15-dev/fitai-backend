import { Request, Response } from 'express';
import { resolveDate } from '../../lib/dates';
import { parseQuery } from '../../middleware/validate';
import { dateQuerySchema, historyQuerySchema } from './tracking.schemas';
import * as tracking from './tracking.service';

const dateOf = (req: Request) => resolveDate(parseQuery(dateQuerySchema, req.query).date);
const idOf = (req: Request) => String(req.params.id);

export const getWater = async (req: Request, res: Response) => res.json(await tracking.getWater(req.user!.id, dateOf(req)));
export const addWater = async (req: Request, res: Response) =>
  res.status(201).json(await tracking.addWater(req.user!.id, req.body.amountMl, req.body.date));
export const removeWater = async (req: Request, res: Response) => res.json(await tracking.removeWater(req.user!.id, idOf(req)));

export const getMeals = async (req: Request, res: Response) => res.json(await tracking.getMeals(req.user!.id, dateOf(req)));
export const logMeal = async (req: Request, res: Response) => res.status(201).json(await tracking.logMeal(req.user!.id, req.body));
export const removeMeal = async (req: Request, res: Response) => res.json(await tracking.removeMeal(req.user!.id, idOf(req)));

export const startWorkout = async (req: Request, res: Response) => res.status(201).json(await tracking.startWorkout(req.user!.id, req.body));
export const logSet = async (req: Request, res: Response) => res.json(await tracking.logSet(req.user!.id, idOf(req), req.body));
export const finishWorkout = async (req: Request, res: Response) => res.json(await tracking.finishWorkout(req.user!.id, idOf(req), req.body.notes));
export const getWorkout = async (req: Request, res: Response) => res.json(await tracking.getWorkout(req.user!.id, idOf(req)));
export const listWorkouts = async (req: Request, res: Response) => {
  const { limit, offset } = parseQuery(historyQuerySchema, req.query);
  res.json(await tracking.listWorkouts(req.user!.id, limit, offset));
};