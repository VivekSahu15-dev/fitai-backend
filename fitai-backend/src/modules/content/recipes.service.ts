import { supabaseAdmin as db } from '../../config/supabase';
import { AppError } from '../../lib/errors';
import { allowedDietTypes, normalizeAllergens } from '../../lib/tags';
import { RecipeQuery } from './content.schemas';
import { cleanSearch } from './exercises.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_COLUMNS =
  'id, slug, title, description, meal_type, diet_type, allergens, tags, prep_minutes, cook_minutes, servings, image_url, calories, protein_g, carbs_g, fat_g';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toRecipe = (row: any) => ({
  id: row.id as string,
  slug: row.slug as string,
  title: row.title as string,
  description: row.description as string,
  mealType: row.meal_type as string[],
  dietType: row.diet_type as string,
  allergens: row.allergens as string[],
  tags: row.tags as string[],
  prepMinutes: row.prep_minutes as number,
  cookMinutes: row.cook_minutes as number,
  servings: row.servings as number,
  imageUrl: row.image_url as string | null,
  nutritionPerServing: {
    calories: Number(row.calories),
    proteinG: Number(row.protein_g),
    carbsG: Number(row.carbs_g),
    fatG: Number(row.fat_g),
  },
});

export async function listRecipes(userId: string, f: RecipeQuery) {
  let diet = f.diet;
  const excludeAllergens = new Set<string>(f.excludeAllergens);

  if (f.forMe) {
    const { data: d, error } = await db
      .from('user_details')
      .select('diet_preference, allergies')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (!d) throw new AppError(409, 'ONBOARDING_REQUIRED', 'Complete your details first.');
    diet = d.diet_preference;
    normalizeAllergens(d.allergies ?? []).forEach((a) => excludeAllergens.add(a));
  }

  let query = db.from('recipes').select(LIST_COLUMNS, { count: 'exact' });
  if (f.q && cleanSearch(f.q)) query = query.ilike('title', `%${cleanSearch(f.q)}%`);
  if (f.mealType) query = query.contains('meal_type', [f.mealType]);
  if (diet) query = query.in('diet_type', allowedDietTypes(diet));
  if (excludeAllergens.size) query = query.not('allergens', 'ov', `{${[...excludeAllergens].join(',')}}`);
  if (f.maxCalories) query = query.lte('calories', f.maxCalories);
  if (f.minProtein) query = query.gte('protein_g', f.minProtein);
  if (f.tag) query = query.contains('tags', [f.tag]);

  const { data, count, error } = await query.order('title').range(f.offset, f.offset + f.limit - 1);
  if (error) throw error;
  return { items: (data ?? []).map(toRecipe), total: count ?? 0, limit: f.limit, offset: f.offset };
}

export async function getRecipe(idOrSlug: string) {
  const { data, error } = await db
    .from('recipes')
    .select(`${LIST_COLUMNS}, steps, recipe_ingredients ( grams, note, position, foods ( id, slug, name ) )`)
    .eq(UUID.test(idOrSlug) ? 'id' : 'slug', idOrSlug)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new AppError(404, 'NOT_FOUND', 'Recipe not found');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ingredients = ((data as any).recipe_ingredients as any[])
    .sort((a, b) => a.position - b.position)
    .map((i) => ({ food: i.foods as { id: string; slug: string; name: string }, grams: Number(i.grams), note: i.note as string | null }));

  return { ...toRecipe(data), steps: (data as { steps: string[] }).steps, ingredients };
}