import { supabaseAdmin as db } from '../../config/supabase';
import { addDays, computeStreak, dayKeyOf, resolveDate, weekDates } from '../../lib/dates';
import { AppError } from '../../lib/errors';
import { dietPlanSchema, workoutPlanSchema } from '../plans/plan.types';
import { getCurrent } from '../plans/plans.repo';
import { getDetails } from '../profile/profile.service';
import { getMeals, getWater } from '../tracking/tracking.service';

async function activityDates(userId: string, from: string, to: string): Promise<Set<string>> {
  const range = (table: string, extra?: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => {
    const q = base(table);
    return (extra ? extra(q) : q).then(({ data, error }) => {
      if (error) throw error;
      return (data ?? []).map((r: { log_date: string }) => r.log_date);
    });
  };
  const base = (table: string) =>
    db.from(table).select('log_date').eq('user_id', userId).gte('log_date', from).lte('log_date', to);

  const [meals, water, workouts] = await Promise.all([
    range('meal_logs'),
    range('water_logs'),
    range('workout_sessions', (q) => q.not('finished_at', 'is', null)),
  ]);
  return new Set([...meals, ...water, ...workouts]);
}

export async function getToday(userId: string, dateInput?: string) {
  const date = resolveDate(dateInput);
  const dayKey = dayKeyOf(date);
  const week = weekDates(date);

  const { details, targets } = await getDetails(userId);
  if (!details || !targets) throw new AppError(409, 'ONBOARDING_REQUIRED', 'Complete your details first.');

  const [dietRow, workoutRow, meals, water, sessions, active] = await Promise.all([
    getCurrent(userId, 'diet'),
    getCurrent(userId, 'workout'),
    getMeals(userId, date),
    getWater(userId, date),
    db.from('workout_sessions').select('id, log_date, finished_at').eq('user_id', userId).gte('log_date', week[0]).lte('log_date', week[6]),
    activityDates(userId, addDays(date, -120), date),
  ]);
  if (sessions.error) throw sessions.error;

  const dietPlan = dietRow ? dietPlanSchema.parse(dietRow.data) : null;
  const workoutPlan = workoutRow ? workoutPlanSchema.parse(workoutRow.data) : null;

  const plannedMeals = (dietPlan?.days.find((d) => d.day === dayKey)?.meals ?? []).map((m) => {
    const log = meals.entries.find((e) => e.planItemId === m.id);
    return { ...m, logged: !!log, logId: log?.id ?? null };
  });

  const planDay = workoutPlan?.days.find((d) => d.day === dayKey) ?? null;
  const todaySessions = (sessions.data ?? []).filter((s) => s.log_date === date);
  const finishedToday = todaySessions.find((s) => s.finished_at);
  const openToday = todaySessions.find((s) => !s.finished_at);

  const finishedDates = new Set((sessions.data ?? []).filter((s) => s.finished_at).map((s) => s.log_date as string));
  const calories = targets.calorieTarget;

  return {
    date,
    day: dayKey,
    plans: { diet: !!dietRow, workout: !!workoutRow },
    targets,
    nutrition: {
      consumed: meals.totals,
      remaining: {
        calories: Math.max(0, calories - meals.totals.calories),
        proteinG: Math.max(0, Math.round(targets.proteinG - meals.totals.proteinG)),
      },
      meals: plannedMeals,
      extras: meals.entries.filter((e) => !e.planItemId),
    },
    water: { totalMl: water.totalMl, targetMl: targets.waterMl },
    workout: {
      planned: planDay && { type: planDay.type, focus: planDay.focus, estMinutes: planDay.estMinutes, exerciseCount: planDay.items.length },
      session: finishedToday
        ? { id: finishedToday.id as string, status: 'completed' }
        : openToday
          ? { id: openToday.id as string, status: 'in_progress' }
          : null,
    },
    week: week.map((d, i) => {
      const planned = workoutPlan?.days[i];
      return { day: planned?.day ?? dayKeyOf(d), date: d, plannedType: planned?.type ?? null, completed: finishedDates.has(d) };
    }),
    streak: computeStreak(active, date),
  };
}