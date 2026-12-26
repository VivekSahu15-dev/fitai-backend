import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { exerciseConstraints } from '../src/modules/content/constraints';
import { computeRecipe, foodSeedSchema, recipeSeedSchema } from '../src/modules/content/seed';
import { chooseReplacementMeal, generateDietPlan, isRecipeAllowed } from '../src/modules/plans/diet.generator';
import { dietPlanSchema, ExerciseLite, RecipeLite, workoutPlanSchema } from '../src/modules/plans/plan.types';
import { validateDietPlan, validateWorkoutPlan } from '../src/modules/plans/validators';
import { chooseReplacementExercise, generateWorkoutPlan, prescription, splitFor } from '../src/modules/plans/workout.generator';

/* ------------------------------ fixtures ------------------------------ */

const load = (file: string) => JSON.parse(readFileSync(`data/${file}`, 'utf8')) as unknown[];
const foods = new Map(load('foods.json').map((f) => foodSeedSchema.parse(f)).map((f) => [f.slug, f]));
const recipes: RecipeLite[] = load('recipes.json').map((r) => {
  const recipe = recipeSeedSchema.parse(r);
  const c = computeRecipe(recipe, foods);
  return { id: randomUUID(), slug: recipe.slug, title: recipe.title, mealType: recipe.mealType, dietType: c.dietType, allergens: c.allergens, nutrition: c.nutrition };
});
const recipeMap = new Map(recipes.map((r) => [r.id, r]));

function makeLibrary(): ExerciseLite[] {
  const muscles = ['quadriceps', 'hamstrings', 'glutes', 'chest', 'lats', 'middle back', 'shoulders', 'biceps', 'triceps', 'abdominals', 'calves'];
  const equipment = ['barbell', 'dumbbell', 'machine', 'cable', 'body only', 'bands'];
  const library: ExerciseLite[] = [];
  for (const muscle of muscles) {
    for (const eq of equipment) {
      for (const level of ['beginner', 'intermediate', 'advanced']) {
        for (let i = 0; i < 2; i++) {
          library.push({
            id: randomUUID(), slug: `${muscle}-${eq}-${level}-${i}`.replace(/ /g, '_'), name: `${muscle} ${eq} ${level} ${i}`,
            category: 'strength', level, equipment: eq, mechanic: i === 0 ? 'compound' : 'isolation',
            primaryMuscles: [muscle], injuryFlags: muscle === 'quadriceps' ? ['knee'] : [],
          });
        }
      }
    }
  }
  const extra = (name: string, category: string, muscle: string, equipment = 'body only', level = 'beginner'): ExerciseLite => ({
    id: randomUUID(), slug: name.toLowerCase().replace(/\W+/g, '_'), name, category, level, equipment, mechanic: 'compound', primaryMuscles: [muscle], injuryFlags: [],
  });
  library.push(
    extra('Power Clean', 'strength', 'hamstrings', 'barbell', 'intermediate'),
    extra('Pull-Up', 'strength', 'lats'),
    extra('Jogging', 'cardio', 'quadriceps'),
    extra('Walking', 'cardio', 'quadriceps'),
    extra('Hamstring Stretch', 'stretching', 'hamstrings'),
    extra('Chest Stretch', 'stretching', 'chest'),
    extra('Calf Stretch', 'stretching', 'calves'),
    extra('Shoulder Stretch', 'stretching', 'shoulders'),
    extra('Back Stretch', 'stretching', 'lats')
  );
  return library;
}
const library = makeLibrary();
const exerciseMap = new Map(library.map((e) => [e.id, e]));

/* ----------------------------- diet plans ----------------------------- */

const targets = { calories: 2200, proteinG: 130, carbsG: 250, fatG: 65, waterMl: 3000 };
const diet = (overrides: Partial<Parameters<typeof generateDietPlan>[0]> = {}) =>
  generateDietPlan({ targets, mealsPerDay: 4, dietPreference: 'non_vegetarian', allergens: [], seed: 11, ...overrides }, recipes);

describe('diet plan generator', () => {
  it('builds a valid seven-day plan close to the calorie target', () => {
    const plan = diet();
    expect(() => dietPlanSchema.parse(plan)).not.toThrow();
    expect(plan.days).toHaveLength(7);
    for (const day of plan.days) {
      expect(day.meals).toHaveLength(4);
      expect(Math.abs(day.totals.calories - targets.calories) / targets.calories).toBeLessThan(0.15);
      for (const meal of day.meals) expect(meal.servings).toBeGreaterThanOrEqual(0.5);
      for (const meal of day.meals) expect(meal.servings).toBeLessThanOrEqual(2);
    }
  });

  it('respects the number of meals per day', () => {
    expect(diet({ mealsPerDay: 3 }).days[0].meals.map((m) => m.slot)).toEqual(['breakfast', 'lunch', 'dinner']);
    expect(diet({ mealsPerDay: 6 }).days[0].meals).toHaveLength(6);
  });

  it.each([
    ['vegan', []],
    ['vegetarian', ['milk']],
    ['eggetarian', ['peanuts']],
    ['non_vegetarian', ['gluten', 'milk']],
  ])('never uses a recipe that breaks a %s diet with allergies %j', (dietPreference, allergens) => {
    const plan = diet({ dietPreference, allergens });
    const issues = validateDietPlan(plan, { dietPreference, allergens, calorieFloor: 1200, recipes: recipeMap });
    expect(issues).toEqual([]);
    for (const meal of plan.days.flatMap((d) => d.meals)) {
      expect(isRecipeAllowed(recipeMap.get(meal.recipeId)!, dietPreference, allergens)).toBe(true);
    }
  });

  it('avoids serving the same recipe twice in one day', () => {
    for (const day of diet().days) expect(new Set(day.meals.map((m) => m.recipeId)).size).toBe(day.meals.length);
  });

  it('is repeatable for the same seed and varies with another', () => {
    const ids = (p: ReturnType<typeof diet>) => p.days.flatMap((d) => d.meals.map((m) => m.recipeId)).join();
    expect(ids(diet({ seed: 5 }))).toBe(ids(diet({ seed: 5 })));
    expect(new Set([1, 2, 3, 4, 5, 6].map((seed) => ids(diet({ seed })))).size).toBeGreaterThan(1);
  });

  it('warns instead of failing when nothing fits', () => {
    const plan = diet({ dietPreference: 'vegan', allergens: ['soy', 'peanuts', 'nuts', 'gluten', 'milk', 'egg', 'fish'] });
    expect(plan.warnings.length).toBeGreaterThan(0);
  });

  it('suggests a different, allowed recipe for the same slot', () => {
    const plan = diet({ dietPreference: 'vegetarian', allergens: ['milk'] });
    const meal = plan.days[0].meals[1];
    const replacement = chooseReplacementMeal(meal, recipes, { dietPreference: 'vegetarian', allergens: ['milk'], avoidRecipeIds: [], seed: 3 })!;
    expect(replacement.recipe.id).not.toBe(meal.recipeId);
    expect(isRecipeAllowed(replacement.recipe, 'vegetarian', ['milk'])).toBe(true);
  });
});

describe('diet plan safety checks', () => {
  it('catches a recipe that breaks the diet or the allergies', () => {
    const plan = diet({ dietPreference: 'non_vegetarian' });
    const issues = validateDietPlan(plan, { dietPreference: 'vegan', allergens: ['milk'], calorieFloor: 1200, recipes: recipeMap });
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]).toMatch(/doesn't fit your diet or allergies/);
  });

  it('catches days below the calorie floor and unknown recipes', () => {
    const plan = diet();
    plan.days[0].totals.calories = 900;
    plan.days[1].meals[0].recipeId = randomUUID();
    const issues = validateDietPlan(plan, { dietPreference: 'non_vegetarian', allergens: [], calorieFloor: 1500, recipes: recipeMap });
    expect(issues.some((i) => i.includes('below the safe minimum'))).toBe(true);
    expect(issues.some((i) => i.includes('not in the recipe library'))).toBe(true);
  });
});

/* ---------------------------- workout plans ---------------------------- */

const workout = (o: { goal?: string; experience?: string; daysPerWeek?: number; location?: string; equipment?: string[]; injuries?: string[]; seed?: number } = {}) => {
  const { goal = 'build_muscle', experience = 'intermediate', daysPerWeek = 4, location = 'gym', equipment = [], injuries = [], seed = 1 } = o;
  const constraints = exerciseConstraints({ experience, workoutLocation: location, equipment, injuries });
  const plan = generateWorkoutPlan({ goal, experience, daysPerWeek, constraints, gym: location === 'gym', seed }, library);
  return { plan, constraints };
};

describe('workout plan generator', () => {
  it.each([1, 2, 3, 4, 5, 6, 7])('plans the requested number of training days (%i)', (daysPerWeek) => {
    const { plan, constraints } = workout({ daysPerWeek });
    expect(() => workoutPlanSchema.parse(plan)).not.toThrow();
    expect(plan.days.filter((d) => d.type === 'workout')).toHaveLength(Math.min(6, daysPerWeek));
    expect(plan.days.some((d) => d.type === 'mobility')).toBe(daysPerWeek === 7);
    expect(validateWorkoutPlan(plan, { constraints, exercises: exerciseMap })).toEqual([]);
  });

  it('uses sensible splits', () => {
    expect(splitFor(3, 'beginner').name).toBe('Full body');
    expect(splitFor(3, 'intermediate').name).toBe('Push / Pull / Legs');
    expect(splitFor(4, 'advanced').name).toBe('Upper / Lower');
    expect(splitFor(6, 'advanced').sessions).toHaveLength(6);
  });

  it('keeps technical lifts out of beginner and intermediate plans', () => {
    for (const experience of ['beginner', 'intermediate']) {
      const names = workout({ experience, daysPerWeek: 6 }).plan.days.flatMap((d) => d.items.map((i) => i.name));
      expect(names).not.toContain('Power Clean');
    }
  });

  it('keeps barbell and gym equipment out of home plans', () => {
    const { plan } = workout({ location: 'home', equipment: ['dumbbells'], experience: 'advanced', daysPerWeek: 5 });
    const equipment = new Set(plan.days.flatMap((d) => d.items.filter((i) => i.kind === 'strength').map((i) => i.equipment)));
    expect([...equipment].every((e) => ['body only', 'dumbbell'].includes(e))).toBe(true);
  });

  it('only plans pull-ups when the user has a bar or a gym', () => {
    const names = (o: Parameters<typeof workout>[0]) => workout(o).plan.days.flatMap((d) => d.items.map((i) => i.name));
    const home = { location: 'home', experience: 'beginner', daysPerWeek: 6 } as const;
    expect(names({ ...home, equipment: [] })).not.toContain('Pull-Up');
    expect(exerciseConstraints({ experience: 'beginner', workoutLocation: 'home', equipment: ['pull-up bar'], injuries: [] }).allowBarExercises).toBe(true);
    expect(exerciseConstraints({ experience: 'beginner', workoutLocation: 'home', equipment: ['dumbbells'], injuries: [] }).allowBarExercises).toBe(false);
    expect(exerciseConstraints({ experience: 'beginner', workoutLocation: 'home', equipment: ['barbell'], injuries: [] }).allowBarExercises).toBe(false);
    expect(exerciseConstraints({ experience: 'beginner', workoutLocation: 'gym', equipment: [], injuries: [] }).allowBarExercises).toBe(true);
  });

  it('leaves out exercises that load an injured area', () => {
    const { plan, constraints } = workout({ injuries: ['knee pain'], daysPerWeek: 5 });
    const used = plan.days.flatMap((d) => d.items).map((i) => exerciseMap.get(i.exerciseId)!);
    expect(used.some((e) => e.injuryFlags.includes('knee'))).toBe(false);
    expect(plan.warnings.some((w) => w.includes('quads'))).toBe(true);
    expect(validateWorkoutPlan(plan, { constraints, exercises: exerciseMap })).toEqual([]);
  });

  it('adds cardio for fat loss and fitness goals only', () => {
    const cardioDays = (goal: string) => workout({ goal }).plan.days.filter((d) => d.items.some((i) => i.kind === 'cardio')).length;
    expect(cardioDays('lose_fat')).toBe(4);
    expect(cardioDays('get_fitter')).toBe(4);
    expect(cardioDays('build_muscle')).toBe(0);
  });

  it('never repeats an exercise within one day', () => {
    for (const day of workout({ daysPerWeek: 6, seed: 9 }).plan.days) {
      expect(new Set(day.items.map((i) => i.exerciseId)).size).toBe(day.items.length);
    }
  });

  it('prescribes sets and reps by goal', () => {
    expect(prescription('build_muscle', 'beginner', 'compound')).toMatchObject({ sets: 3, reps: '8-12' });
    expect(prescription('build_muscle', 'advanced', 'compound')).toMatchObject({ sets: 4, reps: '6-10', restSeconds: 120 });
    expect(prescription('lose_fat', 'intermediate', 'isolation')).toMatchObject({ sets: 3, reps: '12-15', restSeconds: 45 });
    expect(prescription('maintain', 'intermediate', null)).toMatchObject({ sets: 3, reps: '10-12' });
  });

  it('suggests a similar exercise for the same muscle', () => {
    const { plan, constraints } = workout();
    const item = plan.days.find((d) => d.type === 'workout')!.items[0];
    const replacement = chooseReplacementExercise(item, library, constraints, [item.exerciseId], 4)!;
    expect(replacement.id).not.toBe(item.exerciseId);
    expect(replacement.primaryMuscles.some((m) => item.primaryMuscles.includes(m))).toBe(true);
  });
});

describe('workout plan safety checks', () => {
  it('catches exercises that break equipment, level or injury limits', () => {
    const { plan } = workout({ location: 'gym', daysPerWeek: 4 });
    const strict = exerciseConstraints({ experience: 'beginner', workoutLocation: 'home', equipment: [], injuries: ['knee'] });
    const issues = validateWorkoutPlan(plan, { constraints: strict, exercises: exerciseMap });
    expect(issues.some((i) => i.includes('needs equipment'))).toBe(true);
    expect(issues.some((i) => i.includes('experience level'))).toBe(true);
  });
});