import { AppError } from '../../lib/errors';
import { hashSeed } from '../../lib/rng';
import { normalizeAllergens } from '../../lib/tags';
import { exerciseConstraints } from '../content/constraints';
import { CALORIE_FLOOR } from '../profile/fitness';
import { getDetails } from '../profile/profile.service';
import { chooseReplacementMeal, generateDietPlan, isRecipeAllowed, makeMeal, servingsFor, sumNutrition } from './diet.generator';
import { DietPlan, WorkoutPlan, PlanType, dietPlanSchema, workoutPlanSchema } from './plan.types';
import * as repo from './plans.repo';
import { PlanSource, StoredPlan } from './plans.repo';
import { validateDietPlan, validateWorkoutPlan } from './validators';
import { chooseReplacementExercise, generateWorkoutPlan } from './workout.generator';

export async function loadContext(userId: string) {
  const { details, targets } = await getDetails(userId);
  if (!details || !targets) throw new AppError(409, 'ONBOARDING_REQUIRED', 'Complete your details first.');
  return {
    details,
    targets,
    allergens: normalizeAllergens(details.allergies),
    constraints: exerciseConstraints({
      experience: details.experience,
      workoutLocation: details.workoutLocation,
      equipment: details.equipment,
      injuries: details.injuries,
    }),
  };
}
type Context = Awaited<ReturnType<typeof loadContext>>;

const dietValidation = (plan: DietPlan, ctx: Context, recipes: Awaited<ReturnType<typeof repo.loadRecipes>>) =>
  validateDietPlan(plan, {
    dietPreference: ctx.details.dietPreference,
    allergens: ctx.allergens,
    calorieFloor: CALORIE_FLOOR[ctx.details.gender as keyof typeof CALORIE_FLOOR],
    recipes: new Map(recipes.map((r) => [r.id, r])),
  });

const workoutValidation = (plan: WorkoutPlan, ctx: Context, exercises: Awaited<ReturnType<typeof repo.loadExercises>>) =>
  validateWorkoutPlan(plan, { constraints: ctx.constraints, exercises: new Map(exercises.map((e) => [e.id, e])) });

/* ------------------------------- generate ------------------------------ */

async function generateDiet(userId: string, ctx: Context) {
  const recipes = await repo.loadRecipes();
  const t = ctx.targets;
  const plan = generateDietPlan(
    {
      targets: { calories: t.calorieTarget, proteinG: t.proteinG, carbsG: t.carbsG, fatG: t.fatG, waterMl: t.waterMl },
      mealsPerDay: ctx.details.mealsPerDay ?? 4,
      dietPreference: ctx.details.dietPreference,
      allergens: ctx.allergens,
      seed: hashSeed(`${userId}:diet:${Date.now()}`),
    },
    recipes
  );
  if (plan.days.some((d) => !d.meals.length)) {
    throw new AppError(409, 'NO_RECIPES', "We don't have recipes that fit your diet and allergies yet.");
  }
  plan.warnings.push(...dietValidation(plan, ctx, recipes));

  return repo.saveVersion(userId, 'diet', {
    source: 'rules',
    title: 'Weekly diet plan',
    data: dietPlanSchema.parse(plan),
    inputs: { goal: ctx.details.goal, dietPreference: ctx.details.dietPreference, allergies: ctx.details.allergies, targets: ctx.targets },
  });
}

async function generateWorkout(userId: string, ctx: Context) {
  const exercises = await repo.loadExercises();
  const d = ctx.details;
  const plan = generateWorkoutPlan(
    {
      goal: d.goal,
      experience: d.experience,
      daysPerWeek: d.daysPerWeek,
      constraints: ctx.constraints,
      gym: d.workoutLocation === 'gym',
      seed: hashSeed(`${userId}:workout:${Date.now()}`),
    },
    exercises
  );
  plan.warnings.push(...workoutValidation(plan, ctx, exercises));

  return repo.saveVersion(userId, 'workout', {
    source: 'rules',
    title: `Weekly workout plan (${plan.split})`,
    data: workoutPlanSchema.parse(plan),
    inputs: { goal: d.goal, experience: d.experience, daysPerWeek: d.daysPerWeek, location: d.workoutLocation, equipment: d.equipment, injuries: d.injuries },
  });
}

export async function generatePlans(userId: string, types: PlanType[]) {
  const ctx = await loadContext(userId);
  const result: Partial<Record<PlanType, StoredPlan>> = {};
  if (types.includes('diet')) result.diet = await generateDiet(userId, ctx);
  if (types.includes('workout')) result.workout = await generateWorkout(userId, ctx);
  return result;
}

/* -------------------------------- edits -------------------------------- */
// These are the only ways a plan changes after it is generated. The chatbot will call the same functions.

export async function swapMeal(userId: string, mealId: string, recipeId?: string, source: PlanSource = 'manual') {
  const current = await repo.requireCurrent(userId, 'diet');
  const plan = dietPlanSchema.parse(current.data);
  const day = plan.days.find((d) => d.meals.some((m) => m.id === mealId));
  const meal = day?.meals.find((m) => m.id === mealId);
  if (!day || !meal) throw new AppError(404, 'NOT_FOUND', 'That meal is not in your current plan');

  const ctx = await loadContext(userId);
  const recipes = await repo.loadRecipes();

  let replacement: { recipe: (typeof recipes)[number]; servings: number } | null;
  if (recipeId) {
    const recipe = recipes.find((r) => r.id === recipeId);
    if (!recipe) throw new AppError(404, 'NOT_FOUND', 'Recipe not found');
    if (!isRecipeAllowed(recipe, ctx.details.dietPreference, ctx.allergens)) {
      throw new AppError(422, 'NOT_ALLOWED', "That recipe doesn't fit your diet or allergies.");
    }
    replacement = { recipe, servings: servingsFor(recipe, meal.nutrition.calories) };
  } else {
    replacement = chooseReplacementMeal(meal, recipes, {
      dietPreference: ctx.details.dietPreference,
      allergens: ctx.allergens,
      avoidRecipeIds: plan.days.flatMap((d) => d.meals.map((m) => m.recipeId)),
      seed: hashSeed(`${userId}:${mealId}:${Date.now()}`),
    });
  }
  if (!replacement) throw new AppError(409, 'NO_ALTERNATIVE', 'There is no other recipe that fits right now.');

  const before = dietValidation(plan, ctx, recipes).length;
  const newMeal = makeMeal(meal.slot, replacement.recipe, replacement.servings);
  day.meals = day.meals.map((m) => (m.id === mealId ? newMeal : m));
  day.totals = sumNutrition(day.meals.map((m) => m.nutrition));

  const issues = dietValidation(plan, ctx, recipes);
  if (issues.length > before) throw new AppError(422, 'PLAN_INVALID', issues[0], issues);

  const saved = await repo.saveVersion(userId, 'diet', {
    source,
    title: current.title ?? 'Weekly diet plan',
    data: dietPlanSchema.parse(plan),
    note: `Swapped ${meal.title} for ${newMeal.title} on ${day.day}`,
  });
  return { plan: saved, replaced: { from: meal.title, to: newMeal.title, day: day.day } };
}

export async function swapExercise(userId: string, itemId: string, exerciseId?: string, source: PlanSource = 'manual') {
  const current = await repo.requireCurrent(userId, 'workout');
  const plan = workoutPlanSchema.parse(current.data);
  const day = plan.days.find((d) => d.items.some((i) => i.id === itemId));
  const item = day?.items.find((i) => i.id === itemId);
  if (!day || !item) throw new AppError(404, 'NOT_FOUND', 'That exercise is not in your current plan');

  const ctx = await loadContext(userId);
  const exercises = await repo.loadExercises();
  const inDay = day.items.map((i) => i.exerciseId);

  const replacement = exerciseId
    ? exercises.find((e) => e.id === exerciseId)
    : chooseReplacementExercise(item, exercises, ctx.constraints, inDay, hashSeed(`${userId}:${itemId}:${Date.now()}`));
  if (!replacement) throw new AppError(exerciseId ? 404 : 409, exerciseId ? 'NOT_FOUND' : 'NO_ALTERNATIVE', exerciseId ? 'Exercise not found' : 'There is no similar exercise that fits right now.');

  const before = workoutValidation(plan, ctx, exercises).length;
  day.items = day.items.map((i) =>
    i.id === itemId
      ? { ...i, id: crypto.randomUUID(), exerciseId: replacement.id, slug: replacement.slug, name: replacement.name, equipment: replacement.equipment, primaryMuscles: replacement.primaryMuscles }
      : i
  );

  const issues = workoutValidation(plan, ctx, exercises);
  if (issues.length > before) throw new AppError(422, 'PLAN_INVALID', issues[0], issues);

  const saved = await repo.saveVersion(userId, 'workout', {
    source,
    title: current.title ?? 'Weekly workout plan',
    data: workoutPlanSchema.parse(plan),
    note: `Swapped ${item.name} for ${replacement.name} on ${day.day}`,
  });
  return { plan: saved, replaced: { from: item.name, to: replacement.name, day: day.day } };
}

export async function restorePlan(userId: string, type: PlanType, version: number) {
  const old = await repo.getVersion(userId, type, version);
  return repo.saveVersion(userId, type, {
    source: 'manual',
    title: old.title ?? `Weekly ${type} plan`,
    data: old.data,
    note: `Restored version ${version}`,
  });
}