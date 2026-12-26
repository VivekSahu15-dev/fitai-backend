import { z } from 'zod';
import { DAYS, dateString } from '../../lib/dates';
import { SLOTS } from '../plans/plan.types';

const date = dateString.optional();

export const dateQuerySchema = z.object({ date });

export const waterSchema = z.object({
  amountMl: z.number().int().min(50).max(2000),
  date,
});

export const mealLogSchema = z
  .object({
    date,
    slot: z.enum(SLOTS).optional(),
    planItemId: z.string().min(1).optional(), // check off a meal from the current plan
    recipeId: z.string().uuid().optional(),
    foodId: z.string().uuid().optional(),
    servings: z.number().min(0.25).max(5).optional(), // for recipes
    grams: z.number().min(5).max(2000).optional(), // for single foods
  })
  .refine((v) => [v.planItemId, v.recipeId, v.foodId].filter(Boolean).length === 1, {
    message: 'Provide exactly one of planItemId, recipeId or foodId',
  })
  .refine((v) => !!v.planItemId || !!v.slot, { path: ['slot'], message: 'slot is required for meals outside your plan' })
  .refine((v) => !v.foodId || v.grams !== undefined, { path: ['grams'], message: 'grams is required when logging a food' });

export const startWorkoutSchema = z.object({
  date,
  day: z.enum(DAYS).optional(),
  force: z.boolean().default(false), // allow a workout on a planned rest day
});

export const logSetSchema = z
  .object({
    exerciseId: z.string().uuid(),
    planItemId: z.string().min(1).optional(),
    setNumber: z.number().int().min(1).max(20),
    reps: z.number().int().min(0).max(200).optional(),
    weightKg: z.number().min(0).max(1000).optional(),
    durationSeconds: z.number().int().min(0).max(7200).optional(),
  })
  .refine((v) => v.reps !== undefined || v.durationSeconds !== undefined, { message: 'Provide reps or durationSeconds' });

export const finishWorkoutSchema = z.object({ notes: z.string().trim().max(500).optional() });

export const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});