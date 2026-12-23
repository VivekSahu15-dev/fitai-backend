import { supabaseAdmin as db } from '../../config/supabase';
import { calculateTargets } from './fitness';
import { UserDetailsInput } from './profile.schemas';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toDetails = (row: any) => ({
  fullName: row.full_name as string,
  age: new Date().getFullYear() - (row.birth_year as number),
  gender: row.gender,
  heightCm: Number(row.height_cm),
  weightKg: Number(row.weight_kg),
  goal: row.goal,
  targetWeightKg: row.target_weight_kg === null ? null : Number(row.target_weight_kg),
  activityLevel: row.activity_level,
  wakeTime: row.wake_time ? String(row.wake_time).slice(0, 5) : null,
  sleepTime: row.sleep_time ? String(row.sleep_time).slice(0, 5) : null,
  preferredWorkoutTime: row.preferred_workout_time,
  mealsPerDay: row.meals_per_day,
  experience: row.experience,
  daysPerWeek: row.days_per_week,
  workoutLocation: row.workout_location,
  equipment: row.equipment as string[],
  dietPreference: row.diet_preference,
  allergies: row.allergies as string[],
  injuries: row.injuries as string[],
});

const withTargets = (row: unknown) => {
  const details = toDetails(row);
  return { details, targets: calculateTargets(details), onboardingCompleted: true };
};

export async function getDetails(userId: string) {
  const { data, error } = await db.from('user_details').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (!data) return { details: null, targets: null, onboardingCompleted: false };
  return withTargets(data);
}

// Full replacement: fields left out are cleared (optional ones) or reset to empty lists.
export async function saveDetails(userId: string, input: UserDetailsInput) {
  const { data, error } = await db
    .from('user_details')
    .upsert(
      {
        user_id: userId,
        full_name: input.fullName,
        birth_year: new Date().getFullYear() - input.age,
        gender: input.gender,
        height_cm: input.heightCm,
        weight_kg: input.weightKg,
        goal: input.goal,
        target_weight_kg: input.targetWeightKg ?? null,
        activity_level: input.activityLevel,
        wake_time: input.wakeTime ?? null,
        sleep_time: input.sleepTime ?? null,
        preferred_workout_time: input.preferredWorkoutTime ?? null,
        meals_per_day: input.mealsPerDay ?? null,
        experience: input.experience,
        days_per_week: input.daysPerWeek,
        workout_location: input.workoutLocation ?? null,
        equipment: input.equipment,
        diet_preference: input.dietPreference,
        allergies: input.allergies,
        injuries: input.injuries,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    )
    .select('*')
    .single();
  if (error) throw error;
  return withTargets(data);
}