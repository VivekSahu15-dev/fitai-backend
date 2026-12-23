import { supabaseAdmin as db } from '../../config/supabase';
import { AppError } from '../../lib/errors';
import { normalizeEquipment, normalizeInjuries } from '../../lib/tags';
import { ExerciseQuery } from './content.schemas';

const LIST_COLUMNS =
  'id, slug, name, category, level, equipment, force, mechanic, primary_muscles, secondary_muscles, images, video_url, injury_flags';
const DETAIL_COLUMNS = `${LIST_COLUMNS}, instructions, posture_supported`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Keeps user text from breaking the filter syntax
export const cleanSearch = (q: string) => q.replace(/[%_,()\\]/g, ' ').trim();

interface Constraints {
  equipmentIn?: string[];
  levelsIn?: string[];
  excludeInjuries?: string[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toExercise = (row: any, detail = false) => ({
  id: row.id as string,
  slug: row.slug as string,
  name: row.name as string,
  category: row.category as string,
  level: row.level as string,
  equipment: row.equipment as string,
  force: row.force as string | null,
  mechanic: row.mechanic as string | null,
  primaryMuscles: row.primary_muscles as string[],
  secondaryMuscles: row.secondary_muscles as string[],
  images: row.images as string[],
  videoUrl: row.video_url as string | null,
  injuryFlags: row.injury_flags as string[],
  ...(detail ? { instructions: row.instructions as string[], postureSupported: row.posture_supported as boolean } : {}),
});

async function queryExercises(f: Pick<ExerciseQuery, 'q' | 'muscle' | 'category' | 'limit' | 'offset'> & Partial<ExerciseQuery>, c: Constraints = {}) {
  let query = db.from('exercises').select(LIST_COLUMNS, { count: 'exact' }).eq('is_active', true);

  if (f.q && cleanSearch(f.q)) query = query.ilike('name', `%${cleanSearch(f.q)}%`);
  if (f.muscle) query = query.contains('primary_muscles', [f.muscle]);
  if (f.equipment) query = query.eq('equipment', f.equipment);
  if (f.level) query = query.eq('level', f.level);
  if (f.category) query = query.eq('category', f.category);

  if (c.equipmentIn) query = query.in('equipment', c.equipmentIn);
  if (c.levelsIn) query = query.in('level', c.levelsIn);
  if (c.excludeInjuries?.length) query = query.not('injury_flags', 'ov', `{${c.excludeInjuries.join(',')}}`);

  const { data, count, error } = await query.order('name').range(f.offset, f.offset + f.limit - 1);
  if (error) throw error;
  return { items: (data ?? []).map((r) => toExercise(r)), total: count ?? 0, limit: f.limit, offset: f.offset };
}

export const listExercises = (f: ExerciseQuery) => queryExercises(f);

/** Exercises that suit this user's equipment, experience and injuries. */
export async function recommendedExercises(userId: string, f: Pick<ExerciseQuery, 'q' | 'muscle' | 'category' | 'limit' | 'offset'>) {
  const { data: d, error } = await db
    .from('user_details')
    .select('experience, workout_location, equipment, injuries')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!d) throw new AppError(409, 'ONBOARDING_REQUIRED', 'Complete your details first.');

  // Gym users can use everything; others get bodyweight plus what they own
  const equipmentIn = d.workout_location === 'gym' ? undefined : ['body only', ...normalizeEquipment(d.equipment ?? [])];
  const levelsIn =
    d.experience === 'beginner' ? ['beginner'] : d.experience === 'intermediate' ? ['beginner', 'intermediate'] : undefined;
  const excludeInjuries = normalizeInjuries(d.injuries ?? []);

  const result = await queryExercises(f, { equipmentIn, levelsIn, excludeInjuries });
  return {
    ...result,
    applied: {
      equipment: equipmentIn ?? 'all',
      levels: levelsIn ?? 'all',
      excludedInjuryAreas: excludeInjuries,
    },
  };
}

export async function getExercise(idOrSlug: string) {
  const { data, error } = await db
    .from('exercises')
    .select(DETAIL_COLUMNS)
    .eq(UUID.test(idOrSlug) ? 'id' : 'slug', idOrSlug)
    .eq('is_active', true)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError(404, 'NOT_FOUND', 'Exercise not found');
  return toExercise(data, true);
}