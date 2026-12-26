import { z } from 'zod';

export const planTypeParam = z.enum(['diet', 'workout']);

export const generateSchema = z.object({
  types: z.array(planTypeParam).min(1).default(['diet', 'workout']),
});

export const swapMealSchema = z.object({ recipeId: z.string().uuid().optional() });
export const swapExerciseSchema = z.object({ exerciseId: z.string().uuid().optional() });