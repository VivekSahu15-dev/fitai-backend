import { supabaseAdmin as db } from '../../config/supabase';
import { AppError } from '../../lib/errors';
import { ExerciseLite, PlanType, RecipeLite } from './plan.types';

export type PlanSource = 'rules' | 'ai' | 'chat' | 'manual';

export interface StoredPlan {
  id: string;
  type: PlanType;
  version: number;
  status: string;
  source: string;
  title: string | null;
  note: string | null;
  createdAt: string;
  data: unknown;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toStored = (row: any): StoredPlan => ({
  id: row.id,
  type: row.type,
  version: row.version,
  status: row.status,
  source: row.source,
  title: row.title,
  note: row.note,
  createdAt: row.created_at,
  data: row.data,
});

/** The one place plans are written: archives the old version and creates the next one atomically. */
export async function saveVersion(
  userId: string,
  type: PlanType,
  plan: { source: PlanSource; title: string; data: unknown; inputs?: unknown; note?: string }
): Promise<StoredPlan> {
  const { data, error } = await db.rpc('create_plan_version', {
    p_user: userId,
    p_type: type,
    p_source: plan.source,
    p_title: plan.title,
    p_data: plan.data,
    p_inputs: plan.inputs ?? null,
    p_note: plan.note ?? null,
  });
  if (error) throw error;
  return toStored(data);
}

export async function getCurrent(userId: string, type: PlanType): Promise<StoredPlan | null> {
  const { data, error } = await db
    .from('plans')
    .select('*')
    .eq('user_id', userId)
    .eq('type', type)
    .eq('status', 'active')
    .maybeSingle();
  if (error) throw error;
  return data ? toStored(data) : null;
}

export async function requireCurrent(userId: string, type: PlanType): Promise<StoredPlan> {
  const plan = await getCurrent(userId, type);
  if (!plan) throw new AppError(404, 'NO_PLAN', `You don't have a ${type} plan yet. Generate one first.`);
  return plan;
}

export async function getVersion(userId: string, type: PlanType, version: number): Promise<StoredPlan> {
  const { data, error } = await db
    .from('plans')
    .select('*')
    .eq('user_id', userId)
    .eq('type', type)
    .eq('version', version)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError(404, 'NOT_FOUND', 'That plan version does not exist');
  return toStored(data);
}

export async function listVersions(userId: string, type: PlanType, limit = 20) {
  const { data, error } = await db
    .from('plans')
    .select('id, version, status, source, title, note, created_at')
    .eq('user_id', userId)
    .eq('type', type)
    .order('version', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id as string,
    version: r.version as number,
    status: r.status as string,
    source: r.source as string,
    title: r.title as string | null,
    note: r.note as string | null,
    createdAt: r.created_at as string,
  }));
}

/* --------------------------- library snapshots -------------------------- */

export async function loadRecipes(): Promise<RecipeLite[]> {
  const { data, error } = await db
    .from('recipes')
    .select('id, slug, title, meal_type, diet_type, allergens, calories, protein_g, carbs_g, fat_g');
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    mealType: r.meal_type,
    dietType: r.diet_type,
    allergens: r.allergens,
    nutrition: { calories: Number(r.calories), proteinG: Number(r.protein_g), carbsG: Number(r.carbs_g), fatG: Number(r.fat_g) },
  }));
}

export async function loadExercises(): Promise<ExerciseLite[]> {
  const out: ExerciseLite[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('exercises')
      .select('id, slug, name, category, level, equipment, mechanic, primary_muscles, injury_flags')
      .eq('is_active', true)
      .order('slug')
      .range(from, from + 999);
    if (error) throw error;
    for (const e of data ?? []) {
      out.push({
        id: e.id, slug: e.slug, name: e.name, category: e.category, level: e.level, equipment: e.equipment,
        mechanic: e.mechanic, primaryMuscles: e.primary_muscles, injuryFlags: e.injury_flags,
      });
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}