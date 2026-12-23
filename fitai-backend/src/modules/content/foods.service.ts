import { supabaseAdmin as db } from '../../config/supabase';
import { AppError } from '../../lib/errors';
import { allowedDietTypes } from '../../lib/tags';
import { FoodQuery } from './content.schemas';
import { cleanSearch } from './exercises.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMNS = 'id, slug, name, aliases, category, diet_type, allergens, calories, protein_g, carbs_g, fat_g, fiber_g, servings';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toFood = (row: any) => ({
  id: row.id as string,
  slug: row.slug as string,
  name: row.name as string,
  aliases: row.aliases as string[],
  category: row.category as string,
  dietType: row.diet_type as string,
  allergens: row.allergens as string[],
  per100g: {
    calories: Number(row.calories),
    proteinG: Number(row.protein_g),
    carbsG: Number(row.carbs_g),
    fatG: Number(row.fat_g),
    fiberG: Number(row.fiber_g),
  },
  servings: row.servings as { label: string; grams: number }[],
});

export async function listFoods(f: FoodQuery) {
  let query = db.from('foods').select(COLUMNS, { count: 'exact' });

  if (f.q && cleanSearch(f.q)) query = query.ilike('search_text', `%${cleanSearch(f.q).toLowerCase()}%`);
  if (f.category) query = query.eq('category', f.category);
  if (f.diet) query = query.in('diet_type', allowedDietTypes(f.diet));
  if (f.excludeAllergens.length) query = query.not('allergens', 'ov', `{${f.excludeAllergens.join(',')}}`);

  const { data, count, error } = await query.order('name').range(f.offset, f.offset + f.limit - 1);
  if (error) throw error;
  return { items: (data ?? []).map(toFood), total: count ?? 0, limit: f.limit, offset: f.offset };
}

export async function getFood(idOrSlug: string) {
  const { data, error } = await db
    .from('foods')
    .select(COLUMNS)
    .eq(UUID.test(idOrSlug) ? 'id' : 'slug', idOrSlug)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError(404, 'NOT_FOUND', 'Food not found');
  return toFood(data);
}