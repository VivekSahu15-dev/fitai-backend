import { Request, Response } from 'express';
import { parseQuery } from '../../middleware/validate';
import { exerciseQuerySchema, foodQuerySchema, recipeQuerySchema, recommendedQuerySchema } from './content.schemas';
import * as exercises from './exercises.service';
import * as foods from './foods.service';
import * as recipes from './recipes.service';

export const listExercises = async (req: Request, res: Response) => {
  res.json(await exercises.listExercises(parseQuery(exerciseQuerySchema, req.query)));
};

export const recommendedExercises = async (req: Request, res: Response) => {
  res.json(await exercises.recommendedExercises(req.user!.id, parseQuery(recommendedQuerySchema, req.query)));
};

export const getExercise = async (req: Request, res: Response) => {
  res.json(await exercises.getExercise(String(req.params.id)));
};

export const listFoods = async (req: Request, res: Response) => {
  res.json(await foods.listFoods(parseQuery(foodQuerySchema, req.query)));
};

export const getFood = async (req: Request, res: Response) => {
  res.json(await foods.getFood(String(req.params.id)));
};

export const listRecipes = async (req: Request, res: Response) => {
  res.json(await recipes.listRecipes(req.user!.id, parseQuery(recipeQuerySchema, req.query)));
};

export const getRecipe = async (req: Request, res: Response) => {
  res.json(await recipes.getRecipe(String(req.params.id)));
};