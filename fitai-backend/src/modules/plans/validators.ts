import { ExerciseConstraints } from '../content/constraints';
import { isRecipeAllowed } from './diet.generator';
import { DietPlan, ExerciseLite, RecipeLite, WorkoutPlan } from './plan.types';

/**
 * Safety checks. Every plan, whether built by rules, edited by the user or (later) written by the AI,
 * has to pass these before it is saved. Returns a list of problems; empty means the plan is fine.
 */
export function validateDietPlan(
  plan: DietPlan,
  ctx: { dietPreference: string; allergens: string[]; calorieFloor: number; recipes: Map<string, RecipeLite> }
): string[] {
  const issues: string[] = [];
  for (const day of plan.days) {
    for (const meal of day.meals) {
      const recipe = ctx.recipes.get(meal.recipeId);
      if (!recipe) issues.push(`${day.day}: "${meal.title}" is not in the recipe library.`);
      else if (!isRecipeAllowed(recipe, ctx.dietPreference, ctx.allergens)) {
        issues.push(`${day.day}: "${meal.title}" doesn't fit your diet or allergies.`);
      }
    }
    if (day.totals.calories < ctx.calorieFloor) {
      issues.push(`${day.day}: ${day.totals.calories} kcal is below the safe minimum of ${ctx.calorieFloor}.`);
    }
  }
  return issues;
}

export function validateWorkoutPlan(
  plan: WorkoutPlan,
  ctx: { constraints: ExerciseConstraints; exercises: Map<string, ExerciseLite> }
): string[] {
  const issues: string[] = [];
  const { equipmentIn, levelsIn, excludeInjuries } = ctx.constraints;

  for (const day of plan.days) {
    for (const item of day.items) {
      const ex = ctx.exercises.get(item.exerciseId);
      if (!ex) {
        issues.push(`${day.day}: "${item.name}" is not in the exercise library.`);
        continue;
      }
      if (equipmentIn && !equipmentIn.includes(ex.equipment)) issues.push(`${day.day}: "${ex.name}" needs equipment you don't have.`);
      if (levelsIn && !levelsIn.includes(ex.level)) issues.push(`${day.day}: "${ex.name}" is above your experience level.`);
      if (ex.injuryFlags.some((f) => excludeInjuries.includes(f))) issues.push(`${day.day}: "${ex.name}" loads an area you reported an injury in.`);
    }
  }

  const trainingDays = plan.days.filter((d) => d.type === 'workout').length;
  if (trainingDays > Math.min(6, plan.daysPerWeek)) issues.push(`The plan has ${trainingDays} training days, more than the ${plan.daysPerWeek} requested.`);
  return issues;
}