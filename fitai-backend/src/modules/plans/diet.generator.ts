import { randomUUID } from 'node:crypto';
import { DAYS } from '../../lib/dates';
import { createRng } from '../../lib/rng';
import { allowedDietTypes } from '../../lib/tags';
import { DietMeal, DietPlan, Nutrition, RecipeLite, Slot } from './plan.types';

export interface DietInput {
  targets: Nutrition & { waterMl: number };
  mealsPerDay: number;
  dietPreference: string;
  allergens: string[]; // already normalised
  seed: number;
}

const SLOT_LAYOUT: Record<number, Slot[]> = {
  2: ['lunch', 'dinner'],
  3: ['breakfast', 'lunch', 'dinner'],
  4: ['breakfast', 'lunch', 'snack', 'dinner'],
  5: ['breakfast', 'snack', 'lunch', 'snack', 'dinner'],
  6: ['breakfast', 'snack', 'lunch', 'snack', 'dinner', 'snack'],
};

// Share of the day's calories each meal gets (normalised over the meals present)
const SLOT_WEIGHT: Record<Slot, number> = { breakfast: 0.25, lunch: 0.33, dinner: 0.3, snack: 0.12 };

// Recipes of a "neighbouring" meal type can fill a slot when the library is thin
const FALLBACK: Record<Slot, Slot[]> = {
  breakfast: ['snack'],
  lunch: ['dinner'],
  dinner: ['lunch'],
  snack: ['breakfast'],
};

const MIN_SERVINGS = 0.5;
const MAX_SERVINGS = 2;

const clampServings = (n: number) => Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, Math.round(n * 2) / 2));
const round1 = (n: number) => Math.round(n * 10) / 10;

export function isRecipeAllowed(r: RecipeLite, dietPreference: string, allergens: string[]) {
  return allowedDietTypes(dietPreference).includes(r.dietType as never) && !r.allergens.some((a) => allergens.includes(a));
}

export const scaleNutrition = (n: Nutrition, servings: number): Nutrition => ({
  calories: Math.round(n.calories * servings),
  proteinG: round1(n.proteinG * servings),
  carbsG: round1(n.carbsG * servings),
  fatG: round1(n.fatG * servings),
});

export function sumNutrition(items: Nutrition[]): Nutrition {
  const total = items.reduce(
    (t, n) => ({ calories: t.calories + n.calories, proteinG: t.proteinG + n.proteinG, carbsG: t.carbsG + n.carbsG, fatG: t.fatG + n.fatG }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }
  );
  return { calories: Math.round(total.calories), proteinG: round1(total.proteinG), carbsG: round1(total.carbsG), fatG: round1(total.fatG) };
}

export const makeMeal = (slot: Slot, recipe: RecipeLite, servings: number): DietMeal => ({
  id: randomUUID(),
  slot,
  recipeId: recipe.id,
  title: recipe.title,
  servings,
  nutrition: scaleNutrition(recipe.nutrition, servings),
});

/** The servings that bring a recipe closest to a calorie target. */
export const servingsFor = (recipe: RecipeLite, calories: number) => clampServings(calories / recipe.nutrition.calories);

export function generateDietPlan(input: DietInput, library: RecipeLite[]): DietPlan {
  const rng = createRng(input.seed);
  const eligible = library.filter((r) => isRecipeAllowed(r, input.dietPreference, input.allergens));
  const slots = SLOT_LAYOUT[Math.min(6, Math.max(2, input.mealsPerDay))];
  const weightTotal = slots.reduce((sum, s) => sum + SLOT_WEIGHT[s], 0);

  const usage = new Map<string, number>();
  const lastBySlot = new Map<Slot, string>();
  const warnings: string[] = [];
  let missed = false;

  const candidatesFor = (slot: Slot) => {
    const primary = eligible.filter((r) => r.mealType.includes(slot));
    if (primary.length >= 2) return primary;
    const extra = eligible.filter((r) => FALLBACK[slot].some((s) => r.mealType.includes(s)) && !primary.includes(r));
    return [...primary, ...extra];
  };

  const days = DAYS.map((day) => {
    const picks: { slot: Slot; recipe: RecipeLite; servings: number; target: number }[] = [];
    const usedToday = new Set<string>();

    for (const slot of slots) {
      const target = input.targets.calories * (SLOT_WEIGHT[slot] / weightTotal);
      const proteinTarget = input.targets.proteinG * (SLOT_WEIGHT[slot] / weightTotal);
      const pool = candidatesFor(slot);
      if (!pool.length) continue;

      let best: { recipe: RecipeLite; servings: number; cost: number } | null = null;
      for (const recipe of pool) {
        const servings = servingsFor(recipe, target);
        const nutrition = scaleNutrition(recipe.nutrition, servings);
        const calorieMiss = Math.abs(nutrition.calories - target) / target;
        const proteinBonus = Math.min(1, nutrition.proteinG / Math.max(proteinTarget, 1)) * 0.2;
        const variety =
          0.12 * (usage.get(recipe.id) ?? 0) + (lastBySlot.get(slot) === recipe.id ? 0.5 : 0) + (usedToday.has(recipe.id) ? 0.6 : 0);
        const cost = calorieMiss + variety - proteinBonus + rng() * 0.05;
        if (!best || cost < best.cost) best = { recipe, servings, cost };
      }
      if (best) {
        picks.push({ slot, recipe: best.recipe, servings: best.servings, target });
        usedToday.add(best.recipe.id);
        usage.set(best.recipe.id, (usage.get(best.recipe.id) ?? 0) + 1);
        lastBySlot.set(slot, best.recipe.id);
      }
    }

    // Nudge the whole day towards the calorie target if it is still off
    const totalOf = (list: typeof picks) =>
      sumNutrition(list.map((p) => scaleNutrition(p.recipe.nutrition, p.servings))).calories;
    let total = totalOf(picks);
    if (picks.length && Math.abs(total - input.targets.calories) / input.targets.calories > 0.08) {
      const factor = input.targets.calories / total;
      const scaled = picks.map((p) => ({ ...p, servings: clampServings(p.servings * factor) }));
      if (Math.abs(totalOf(scaled) - input.targets.calories) < Math.abs(total - input.targets.calories)) {
        picks.splice(0, picks.length, ...scaled);
        total = totalOf(picks);
      }
    }
    if (!picks.length || Math.abs(total - input.targets.calories) / input.targets.calories > 0.15) missed = true;

    const meals = picks.map((p) => makeMeal(p.slot, p.recipe, p.servings));
    return { day, meals, totals: sumNutrition(meals.map((m) => m.nutrition)) };
  });

  if (!eligible.length) warnings.push('No recipes in the library fit this diet and these allergies yet.');
  else if (missed) warnings.push('Some days are more than 15% away from the calorie target because the recipe library is still small.');

  return { targets: input.targets, days, warnings };
}

/** A different recipe for the same slot, with servings adjusted to keep the meal's calories. */
export function chooseReplacementMeal(
  meal: DietMeal,
  library: RecipeLite[],
  opts: { dietPreference: string; allergens: string[]; avoidRecipeIds: string[]; seed: number }
): { recipe: RecipeLite; servings: number } | null {
  const rng = createRng(opts.seed);
  const pool = library.filter(
    (r) => isRecipeAllowed(r, opts.dietPreference, opts.allergens) && r.id !== meal.recipeId && r.mealType.includes(meal.slot)
  );
  const options = (pool.length ? pool : library.filter((r) => isRecipeAllowed(r, opts.dietPreference, opts.allergens) && r.id !== meal.recipeId));
  let best: { recipe: RecipeLite; servings: number; cost: number } | null = null;
  for (const recipe of options) {
    const servings = servingsFor(recipe, meal.nutrition.calories);
    const miss = Math.abs(recipe.nutrition.calories * servings - meal.nutrition.calories) / meal.nutrition.calories;
    const cost = miss + (opts.avoidRecipeIds.includes(recipe.id) ? 0.4 : 0) + rng() * 0.05;
    if (!best || cost < best.cost) best = { recipe, servings, cost };
  }
  return best && { recipe: best.recipe, servings: best.servings };
}