import { z } from 'zod';
import { DAYS } from '../../lib/dates';

export const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type Slot = (typeof SLOTS)[number];

export const nutritionSchema = z.object({
  calories: z.number(),
  proteinG: z.number(),
  carbsG: z.number(),
  fatG: z.number(),
});
export type Nutrition = z.infer<typeof nutritionSchema>;

/* ------------------------------ diet plan ----------------------------- */

export const dietMealSchema = z.object({
  id: z.string().min(1),
  slot: z.enum(SLOTS),
  recipeId: z.string().uuid(),
  title: z.string(),
  servings: z.number().min(0.5).max(3),
  nutrition: nutritionSchema, // for the servings in this plan, not per serving
});
export type DietMeal = z.infer<typeof dietMealSchema>;

export const dietPlanSchema = z.object({
  targets: nutritionSchema.extend({ waterMl: z.number() }),
  days: z
    .array(z.object({ day: z.enum(DAYS), meals: z.array(dietMealSchema).min(1).max(8), totals: nutritionSchema }))
    .length(7),
  warnings: z.array(z.string()).default([]),
});
export type DietPlan = z.infer<typeof dietPlanSchema>;

/* ----------------------------- workout plan --------------------------- */

export const workoutItemSchema = z.object({
  id: z.string().min(1),
  exerciseId: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  kind: z.enum(['strength', 'cardio', 'mobility']),
  equipment: z.string(),
  primaryMuscles: z.array(z.string()),
  sets: z.number().int().min(1).max(8).optional(),
  reps: z.string().regex(/^\d{1,2}(-\d{1,2})?$/).optional(),
  restSeconds: z.number().int().min(0).max(300).optional(),
  durationMinutes: z.number().int().min(1).max(90).optional(),
  holdSeconds: z.number().int().min(10).max(120).optional(),
});
export type WorkoutItem = z.infer<typeof workoutItemSchema>;

export const workoutPlanSchema = z.object({
  split: z.string(),
  daysPerWeek: z.number().int().min(1).max(7),
  days: z
    .array(
      z.object({
        day: z.enum(DAYS),
        type: z.enum(['workout', 'rest', 'mobility']),
        focus: z.string(),
        estMinutes: z.number().int().min(0),
        items: z.array(workoutItemSchema).max(14),
      })
    )
    .length(7),
  warnings: z.array(z.string()).default([]),
});
export type WorkoutPlan = z.infer<typeof workoutPlanSchema>;

/* --------------------------- library snapshots ------------------------ */

export interface RecipeLite {
  id: string;
  slug: string;
  title: string;
  mealType: string[];
  dietType: string;
  allergens: string[];
  nutrition: Nutrition; // per serving
}

export interface ExerciseLite {
  id: string;
  slug: string;
  name: string;
  category: string;
  level: string;
  equipment: string;
  mechanic: string | null;
  primaryMuscles: string[];
  injuryFlags: string[];
}

export type PlanType = 'diet' | 'workout';