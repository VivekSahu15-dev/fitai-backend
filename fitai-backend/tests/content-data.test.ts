import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeRecipe, foodSeedSchema, recipeSeedSchema } from '../src/modules/content/seed';

const load = (file: string) => JSON.parse(readFileSync(`data/${file}`, 'utf8'));
const foods = (load('foods.json') as unknown[]).map((f) => foodSeedSchema.parse(f));
const recipes = (load('recipes.json') as unknown[]).map((r) => recipeSeedSchema.parse(r));
const foodsBySlug = new Map(foods.map((f) => [f.slug, f]));

describe('food data', () => {
  it('has unique slugs', () => {
    expect(new Set(foods.map((f) => f.slug)).size).toBe(foods.length);
  });

  it.each(foods.map((f) => [f.slug, f] as const))('%s: calories roughly match macros', (_slug, f) => {
    const estimated = 4 * f.proteinG + 4 * f.carbsG + 9 * f.fatG;
    // Allow for fibre and rounding in low-calorie foods
    expect(Math.abs(estimated - f.calories)).toBeLessThanOrEqual(Math.max(12, 0.2 * f.calories));
  });

  it('only labels animal foods as eggetarian or non-vegetarian', () => {
    for (const f of foods.filter((x) => x.allergens.includes('egg'))) expect(f.dietType).toBe('eggetarian');
    for (const f of foods.filter((x) => x.allergens.includes('milk'))) expect(f.dietType).not.toBe('vegan');
  });
});

describe('recipe data', () => {
  it('has unique slugs', () => {
    expect(new Set(recipes.map((r) => r.slug)).size).toBe(recipes.length);
  });

  it.each(recipes.map((r) => [r.slug, r] as const))('%s: ingredients exist and macros are plausible', (_slug, r) => {
    const { nutrition } = computeRecipe(r, foodsBySlug);
    expect(nutrition.calories).toBeGreaterThan(30);
    expect(nutrition.calories).toBeLessThan(900);
    expect(nutrition.proteinG).toBeGreaterThanOrEqual(3);
  });

  it('calculates diet type, allergens and tags from ingredients', () => {
    const bhurji = recipes.find((r) => r.slug === 'paneer_bhurji_with_roti')!;
    const result = computeRecipe(bhurji, foodsBySlug);
    expect(result.dietType).toBe('vegetarian');
    expect(result.allergens).toEqual(['gluten', 'milk']);
    expect(result.tags).toContain('high_protein');

    const omelette = computeRecipe(recipes.find((r) => r.slug === 'egg_white_veg_omelette')!, foodsBySlug);
    expect(omelette.dietType).toBe('eggetarian');

    const chicken = computeRecipe(recipes.find((r) => r.slug === 'chicken_veg_rice_bowl')!, foodsBySlug);
    expect(chicken.dietType).toBe('non_vegetarian');

    const rajma = computeRecipe(recipes.find((r) => r.slug === 'rajma_chawal')!, foodsBySlug);
    expect(rajma.dietType).toBe('vegan');
  });

  it('rejects unknown foods', () => {
    const broken = { ...recipes[0], ingredients: [{ food: 'unicorn_meat', grams: 100 }] };
    expect(() => computeRecipe(broken, foodsBySlug)).toThrow(/unknown food/);
  });
});