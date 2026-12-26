import { supabaseAdmin as db } from '../../config/supabase';
import { DayKey, dayKeyOf, resolveDate } from '../../lib/dates';
import { AppError } from '../../lib/errors';
import { sumNutrition } from '../plans/diet.generator';
import { dietPlanSchema, workoutPlanSchema } from '../plans/plan.types';
import { getCurrent } from '../plans/plans.repo';
import { getDetails } from '../profile/profile.service';

/* -------------------------------- water -------------------------------- */

export async function getWater(userId: string, date: string) {
  const { data, error } = await db
    .from('water_logs')
    .select('id, amount_ml, created_at')
    .eq('user_id', userId)
    .eq('log_date', date)
    .order('created_at');
  if (error) throw error;

  const entries = (data ?? []).map((r) => ({ id: r.id as string, amountMl: r.amount_ml as number, at: r.created_at as string }));
  const { targets } = await getDetails(userId);
  return { date, totalMl: entries.reduce((sum, e) => sum + e.amountMl, 0), targetMl: targets?.waterMl ?? null, entries };
}

export async function addWater(userId: string, amountMl: number, dateInput?: string) {
  const date = resolveDate(dateInput);
  const { error } = await db.from('water_logs').insert({ user_id: userId, log_date: date, amount_ml: amountMl });
  if (error) throw error;
  return getWater(userId, date);
}

export async function removeWater(userId: string, id: string) {
  const { data, error } = await db.from('water_logs').delete().eq('id', id).eq('user_id', userId).select('log_date');
  if (error) throw error;
  if (!data?.length) throw new AppError(404, 'NOT_FOUND', 'Water entry not found');
  return getWater(userId, data[0].log_date as string);
}

/* -------------------------------- meals -------------------------------- */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toMealEntry = (r: any) => ({
  id: r.id as string,
  slot: r.slot as string,
  title: r.title as string,
  quantity: Number(r.quantity),
  unit: r.unit as string,
  planItemId: r.plan_item_id as string | null,
  nutrition: { calories: Number(r.calories), proteinG: Number(r.protein_g), carbsG: Number(r.carbs_g), fatG: Number(r.fat_g) },
});

export async function getMeals(userId: string, date: string) {
  const { data, error } = await db
    .from('meal_logs')
    .select('id, slot, title, quantity, unit, plan_item_id, calories, protein_g, carbs_g, fat_g')
    .eq('user_id', userId)
    .eq('log_date', date)
    .order('created_at');
  if (error) throw error;
  const entries = (data ?? []).map(toMealEntry);
  return { date, entries, totals: sumNutrition(entries.map((e) => e.nutrition)) };
}

export async function logMeal(
  userId: string,
  input: { date?: string; slot?: string; planItemId?: string; recipeId?: string; foodId?: string; servings?: number; grams?: number }
) {
  const date = resolveDate(input.date);
  let row: Record<string, unknown>;

  if (input.planItemId) {
    // Nutrition always comes from the plan, never from the client
    const plan = await getCurrent(userId, 'diet');
    const meal = plan && dietPlanSchema.parse(plan.data).days.flatMap((d) => d.meals).find((m) => m.id === input.planItemId);
    if (!meal) throw new AppError(404, 'PLAN_ITEM_NOT_FOUND', 'That meal is not in your current plan');
    row = {
      slot: meal.slot, plan_item_id: meal.id, recipe_id: meal.recipeId, title: meal.title,
      quantity: meal.servings, unit: 'serving',
      calories: meal.nutrition.calories, protein_g: meal.nutrition.proteinG, carbs_g: meal.nutrition.carbsG, fat_g: meal.nutrition.fatG,
    };
  } else if (input.recipeId) {
    const { data, error } = await db.from('recipes').select('id, title, calories, protein_g, carbs_g, fat_g').eq('id', input.recipeId).maybeSingle();
    if (error) throw error;
    if (!data) throw new AppError(404, 'NOT_FOUND', 'Recipe not found');
    const servings = input.servings ?? 1;
    row = {
      slot: input.slot, recipe_id: data.id, title: data.title, quantity: servings, unit: 'serving',
      calories: Number(data.calories) * servings, protein_g: Number(data.protein_g) * servings,
      carbs_g: Number(data.carbs_g) * servings, fat_g: Number(data.fat_g) * servings,
    };
  } else {
    const { data, error } = await db.from('foods').select('id, name, calories, protein_g, carbs_g, fat_g').eq('id', input.foodId!).maybeSingle();
    if (error) throw error;
    if (!data) throw new AppError(404, 'NOT_FOUND', 'Food not found');
    const factor = input.grams! / 100;
    row = {
      slot: input.slot, food_id: data.id, title: data.name, quantity: input.grams, unit: 'gram',
      calories: Number(data.calories) * factor, protein_g: Number(data.protein_g) * factor,
      carbs_g: Number(data.carbs_g) * factor, fat_g: Number(data.fat_g) * factor,
    };
  }

  const { error } = await db.from('meal_logs').insert({ ...row, user_id: userId, log_date: date });
  if (error) {
    if (error.code === '23505') throw new AppError(409, 'ALREADY_LOGGED', 'You already logged this meal today.');
    throw error;
  }
  return getMeals(userId, date);
}

export async function removeMeal(userId: string, id: string) {
  const { data, error } = await db.from('meal_logs').delete().eq('id', id).eq('user_id', userId).select('log_date');
  if (error) throw error;
  if (!data?.length) throw new AppError(404, 'NOT_FOUND', 'Meal entry not found');
  return getMeals(userId, data[0].log_date as string);
}

/* ------------------------------- workouts ------------------------------ */

interface SetRow { session_id: string; exercise_id: string; reps: number | null; weight_kg: number | null }

function summarize(sets: SetRow[]) {
  return {
    exercises: new Set(sets.map((s) => s.exercise_id)).size,
    sets: sets.length,
    totalReps: sets.reduce((sum, s) => sum + (s.reps ?? 0), 0),
    volumeKg: Math.round(sets.reduce((sum, s) => sum + (s.reps ?? 0) * Number(s.weight_kg ?? 0), 0)),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toSession = (r: any) => ({
  id: r.id as string,
  planDay: r.plan_day as string | null,
  date: r.log_date as string,
  title: r.title as string,
  status: r.finished_at ? 'completed' : 'in_progress',
  startedAt: r.started_at as string,
  finishedAt: r.finished_at as string | null,
  durationMinutes: r.finished_at ? Math.max(1, Math.round((new Date(r.finished_at).getTime() - new Date(r.started_at).getTime()) / 60000)) : null,
  notes: r.notes as string | null,
});

async function ownedSession(userId: string, id: string) {
  const { data, error } = await db.from('workout_sessions').select('*').eq('id', id).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError(404, 'NOT_FOUND', 'Workout not found');
  return data;
}

export async function startWorkout(userId: string, input: { date?: string; day?: DayKey; force: boolean }) {
  const date = resolveDate(input.date);
  const dayKey = input.day ?? dayKeyOf(date);

  const current = await getCurrent(userId, 'workout');
  if (!current) throw new AppError(404, 'NO_PLAN', "You don't have a workout plan yet. Generate one first.");
  const planDay = workoutPlanSchema.parse(current.data).days.find((d) => d.day === dayKey)!;
  if (planDay.type === 'rest' && !input.force) {
    throw new AppError(409, 'REST_DAY', 'Today is a rest day in your plan. Send force: true to train anyway.');
  }

  const { data: open, error: openError } = await db
    .from('workout_sessions')
    .select('*')
    .eq('user_id', userId)
    .eq('log_date', date)
    .eq('plan_day', dayKey)
    .is('finished_at', null)
    .maybeSingle();
  if (openError) throw openError;

  let session = open;
  if (!session) {
    const { data, error } = await db
      .from('workout_sessions')
      .insert({ user_id: userId, plan_id: current.id, plan_day: dayKey, log_date: date, title: planDay.focus })
      .select('*')
      .single();
    if (error) throw error;
    session = data;
  }
  return { session: toSession(session), day: planDay };
}

export async function logSet(
  userId: string,
  sessionId: string,
  input: { exerciseId: string; planItemId?: string; setNumber: number; reps?: number; weightKg?: number; durationSeconds?: number }
) {
  const session = await ownedSession(userId, sessionId);
  if (session.finished_at) throw new AppError(409, 'WORKOUT_FINISHED', 'This workout is already finished.');

  const { error } = await db.from('workout_sets').upsert(
    {
      session_id: sessionId,
      exercise_id: input.exerciseId,
      plan_item_id: input.planItemId ?? null,
      set_number: input.setNumber,
      reps: input.reps ?? null,
      weight_kg: input.weightKg ?? null,
      duration_seconds: input.durationSeconds ?? null,
    },
    { onConflict: 'session_id,exercise_id,set_number' }
  );
  if (error) {
    if (error.code === '23503') throw new AppError(404, 'NOT_FOUND', 'Exercise not found');
    throw error;
  }
  return getWorkout(userId, sessionId);
}

export async function getWorkout(userId: string, id: string) {
  const session = await ownedSession(userId, id);
  const { data, error } = await db
    .from('workout_sets')
    .select('exercise_id, plan_item_id, set_number, reps, weight_kg, duration_seconds, session_id')
    .eq('session_id', id)
    .order('set_number');
  if (error) throw error;
  const sets = data ?? [];
  return {
    session: toSession(session),
    sets: sets.map((s) => ({
      exerciseId: s.exercise_id as string,
      planItemId: s.plan_item_id as string | null,
      setNumber: s.set_number as number,
      reps: s.reps as number | null,
      weightKg: s.weight_kg === null ? null : Number(s.weight_kg),
      durationSeconds: s.duration_seconds as number | null,
    })),
    summary: summarize(sets as SetRow[]),
  };
}

export async function finishWorkout(userId: string, id: string, notes?: string) {
  const session = await ownedSession(userId, id);
  if (!session.finished_at) {
    const { error } = await db
      .from('workout_sessions')
      .update({ finished_at: new Date().toISOString(), notes: notes ?? null })
      .eq('id', id);
    if (error) throw error;
  }
  return getWorkout(userId, id);
}

export async function listWorkouts(userId: string, limit: number, offset: number) {
  const { data, error, count } = await db
    .from('workout_sessions')
    .select('*', { count: 'exact' })
    .eq('user_id', userId)
    .order('started_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;

  const ids = (data ?? []).map((s) => s.id as string);
  const { data: sets, error: setsError } = ids.length
    ? await db.from('workout_sets').select('session_id, exercise_id, reps, weight_kg').in('session_id', ids)
    : { data: [], error: null };
  if (setsError) throw setsError;

  const items = (data ?? []).map((s) => ({
    ...toSession(s),
    summary: summarize(((sets ?? []) as SetRow[]).filter((x) => x.session_id === s.id)),
  }));
  return { items, total: count ?? 0, limit, offset };
}