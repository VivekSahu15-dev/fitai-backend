import { Request, Response } from 'express';
import { AppError } from '../../lib/errors';
import { planTypeParam } from './plans.schemas';
import * as repo from './plans.repo';
import * as service from './plans.service';

const typeOf = (req: Request) => {
  const parsed = planTypeParam.safeParse(req.params.type);
  if (!parsed.success) throw new AppError(404, 'NOT_FOUND', 'Plan type must be "diet" or "workout"');
  return parsed.data;
};

export const current = async (req: Request, res: Response) => {
  res.json({ plan: await repo.getCurrent(req.user!.id, typeOf(req)) });
};

export const history = async (req: Request, res: Response) => {
  res.json({ items: await repo.listVersions(req.user!.id, typeOf(req)) });
};

export const generate = async (req: Request, res: Response) => {
  res.status(201).json(await service.generatePlans(req.user!.id, req.body.types));
};

export const restore = async (req: Request, res: Response) => {
  const version = Number(req.params.version);
  if (!Number.isInteger(version) || version < 1) throw new AppError(400, 'VALIDATION_ERROR', 'Version must be a positive number');
  res.status(201).json({ plan: await service.restorePlan(req.user!.id, typeOf(req), version) });
};

export const swapMeal = async (req: Request, res: Response) => {
  res.json(await service.swapMeal(req.user!.id, String(req.params.mealId), req.body.recipeId));
};

export const swapExercise = async (req: Request, res: Response) => {
  res.json(await service.swapExercise(req.user!.id, String(req.params.itemId), req.body.exerciseId));
};