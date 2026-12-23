import { readFileSync } from 'node:fs';
import { supabaseAdmin as db } from '../src/config/supabase';
import { computeRecipe, foodSeedSchema, recipeSeedSchema } from '../src/modules/content/seed';

const dryRun = process.argv.includes('--dry-run');
const load = (file: string) => JSON.parse(readFileSync(`data/${file}`, 'utf8')) as unknown[];

async function main() {
  const foods = load('foods.json').map((f) => foodSeedSchema.parse(f));
  const recipes = load('recipes.json').map((r) => recipeSeedSchema.parse(r));
  const foodsBySlug = new Map(foods.map((f) => [f.slug, f]));

  const computed = recipes.map((r) => ({ recipe: r, ...computeRecipe(r, foodsBySlug) })); // throws on unknown foods
  console.log(`${foods.length} foods, ${recipes.length} recipes`);
  for (const { recipe, nutrition, dietType } of computed) {
    console.log(`  ${recipe.slug.padEnd(30)} ${String(nutrition.calories).padStart(4)} kcal  P${nutrition.proteinG}  ${dietType}`);
  }
  if (dryRun) return console.log('Dry run: nothing written.');

  // Foods
  const foodRows = foods.map((f) => ({
    slug: f.slug,
    name: f.name,
    aliases: f.aliases,
    search_text: [f.name, ...f.aliases].join(' ').toLowerCase(),
    category: f.category,
    diet_type: f.dietType,
    allergens: f.allergens,
    calories: f.calories,
    protein_g: f.proteinG,
    carbs_g: f.carbsG,
    fat_g: f.fatG,
    fiber_g: f.fiberG,
    servings: f.servings,
  }));
  const { data: savedFoods, error: foodError } = await db
    .from('foods')
    .upsert(foodRows, { onConflict: 'slug' })
    .select('id, slug');
  if (foodError) throw foodError;
  const foodIds = new Map(savedFoods.map((f) => [f.slug as string, f.id as string]));

  // Recipes
  const recipeRows = computed.map(({ recipe: r, nutrition, dietType, allergens, tags }) => ({
    slug: r.slug,
    title: r.title,
    description: r.description,
    meal_type: r.mealType,
    diet_type: dietType,
    allergens,
    tags,
    prep_minutes: r.prepMinutes,
    cook_minutes: r.cookMinutes,
    servings: r.servings,
    steps: r.steps,
    calories: nutrition.calories,
    protein_g: nutrition.proteinG,
    carbs_g: nutrition.carbsG,
    fat_g: nutrition.fatG,
  }));
  const { data: savedRecipes, error: recipeError } = await db
    .from('recipes')
    .upsert(recipeRows, { onConflict: 'slug' })
    .select('id, slug');
  if (recipeError) throw recipeError;
  const recipeIds = new Map(savedRecipes.map((r) => [r.slug as string, r.id as string]));

  // Ingredients: replace each recipe's list
  const { error: deleteError } = await db.from('recipe_ingredients').delete().in('recipe_id', [...recipeIds.values()]);
  if (deleteError) throw deleteError;

  const ingredientRows = recipes.flatMap((r) =>
    r.ingredients.map((item, position) => ({
      recipe_id: recipeIds.get(r.slug)!,
      food_id: foodIds.get(item.food)!,
      grams: item.grams,
      note: item.note ?? null,
      position,
    }))
  );
  const { error: ingredientError } = await db.from('recipe_ingredients').insert(ingredientRows);
  if (ingredientError) throw ingredientError;

  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});