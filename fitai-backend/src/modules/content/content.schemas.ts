import { z } from 'zod';
import { ALLERGENS, EQUIPMENT } from '../../lib/tags';
import { MEAL_TYPES } from './seed';

export const MUSCLES = [
  'abdominals', 'abductors', 'adductors', 'biceps', 'calves', 'chest', 'forearms', 'glutes', 'hamstrings',
  'lats', 'lower back', 'middle back', 'neck', 'quadriceps', 'shoulders', 'traps', 'triceps',
] as const;

const DIET_PREFERENCES = ['vegan', 'vegetarian', 'eggetarian', 'non_vegetarian', 'no_preference'] as const;

// "milk,egg" -> ["milk", "egg"]
const csv = <T extends z.ZodType>(item: T) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v),
    z.array(item).default([])
  );

const flag = z.enum(['true', 'false']).optional().transform((v) => v === 'true');

const pagination = {
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};

const search = z.string().trim().max(60).optional();

export const exerciseQuerySchema = z.object({
  q: search,
  muscle: z.enum(MUSCLES).optional(),
  equipment: z.enum(EQUIPMENT).optional(),
  level: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  category: z.string().trim().max(40).optional(),
  ...pagination,
});
export type ExerciseQuery = z.infer<typeof exerciseQuerySchema>;

export const recommendedQuerySchema = z.object({
  q: search,
  muscle: z.enum(MUSCLES).optional(),
  category: z.string().trim().max(40).optional(),
  ...pagination,
});

export const foodQuerySchema = z.object({
  q: search,
  category: z.string().trim().max(40).optional(),
  diet: z.enum(DIET_PREFERENCES).optional(),
  excludeAllergens: csv(z.enum(ALLERGENS)),
  ...pagination,
});
export type FoodQuery = z.infer<typeof foodQuerySchema>;

export const recipeQuerySchema = z.object({
  q: search,
  mealType: z.enum(MEAL_TYPES).optional(),
  diet: z.enum(DIET_PREFERENCES).optional(),
  excludeAllergens: csv(z.enum(ALLERGENS)),
  maxCalories: z.coerce.number().int().min(50).max(3000).optional(),
  minProtein: z.coerce.number().min(0).max(200).optional(),
  tag: z.string().trim().max(40).optional(),
  forMe: flag, // apply my diet preference and allergies
  ...pagination,
});
export type RecipeQuery = z.infer<typeof recipeQuerySchema>;