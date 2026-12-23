import { z } from 'zod';
import { ALLERGENS, DIET_TYPES, DietType, strictestDiet } from '../../lib/tags';

/* ----------------------- food and recipe data files ----------------------- */

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

export const foodSeedSchema = z.object({
  slug: z.string().regex(/^[a-z0-9_]+$/),
  name: z.string().min(2),
  aliases: z.array(z.string()).default([]),
  category: z.string().min(2),
  dietType: z.enum(DIET_TYPES),
  allergens: z.array(z.enum(ALLERGENS)).default([]),
  // per 100 g, as eaten
  calories: z.number().min(0).max(900),
  proteinG: z.number().min(0).max(100),
  carbsG: z.number().min(0).max(100),
  fatG: z.number().min(0).max(100),
  fiberG: z.number().min(0).max(100).default(0),
  servings: z.array(z.object({ label: z.string(), grams: z.number().positive() })).min(1),
});
export type FoodSeed = z.infer<typeof foodSeedSchema>;

export const recipeSeedSchema = z.object({
  slug: z.string().regex(/^[a-z0-9_]+$/),
  title: z.string().min(3),
  description: z.string().min(5),
  mealType: z.array(z.enum(MEAL_TYPES)).min(1),
  prepMinutes: z.number().int().min(0),
  cookMinutes: z.number().int().min(0),
  servings: z.number().int().min(1),
  tags: z.array(z.string()).default([]),
  ingredients: z
    .array(z.object({ food: z.string(), grams: z.number().positive(), note: z.string().optional() }))
    .min(1),
  steps: z.array(z.string().min(3)).min(1),
});
export type RecipeSeed = z.infer<typeof recipeSeedSchema>;

/**
 * Nutrition, diet type and allergens of a recipe are always calculated from its
 * ingredients, never typed by hand.
 */
export function computeRecipe(recipe: RecipeSeed, foodsBySlug: Map<string, FoodSeed>) {
  let calories = 0, proteinG = 0, carbsG = 0, fatG = 0;
  const allergens = new Set<string>();
  const diets: DietType[] = [];

  for (const item of recipe.ingredients) {
    const food = foodsBySlug.get(item.food);
    if (!food) throw new Error(`Recipe "${recipe.slug}" uses unknown food "${item.food}"`);
    const factor = item.grams / 100;
    calories += food.calories * factor;
    proteinG += food.proteinG * factor;
    carbsG += food.carbsG * factor;
    fatG += food.fatG * factor;
    food.allergens.forEach((a) => allergens.add(a));
    diets.push(food.dietType);
  }

  const per = (n: number) => Math.round((n / recipe.servings) * 10) / 10;
  const nutrition = {
    calories: Math.round(calories / recipe.servings),
    proteinG: per(proteinG),
    carbsG: per(carbsG),
    fatG: per(fatG),
  };

  const tags = new Set(recipe.tags);
  if (nutrition.proteinG >= 20) tags.add('high_protein');
  if (recipe.prepMinutes + recipe.cookMinutes <= 20) tags.add('quick');

  return {
    nutrition,
    dietType: strictestDiet(diets),
    allergens: [...allergens].sort(),
    tags: [...tags].sort(),
  };
}