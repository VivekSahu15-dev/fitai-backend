import { describe, expect, it } from 'vitest';
import { exerciseQuerySchema, foodQuerySchema, recipeQuerySchema } from '../src/modules/content/content.schemas';

describe('content query parsing', () => {
  it('applies pagination defaults', () => {
    expect(exerciseQuerySchema.parse({})).toMatchObject({ limit: 20, offset: 0 });
  });

  it('turns query strings into numbers and lists', () => {
    const q = recipeQuerySchema.parse({ limit: '5', maxCalories: '400', excludeAllergens: 'milk, egg', forMe: 'true', mealType: 'breakfast' });
    expect(q).toMatchObject({ limit: 5, maxCalories: 400, excludeAllergens: ['milk', 'egg'], forMe: true, mealType: 'breakfast' });
  });

  it('defaults optional flags and lists', () => {
    const q = recipeQuerySchema.parse({});
    expect(q.forMe).toBe(false);
    expect(q.excludeAllergens).toEqual([]);
    expect(foodQuerySchema.parse({}).excludeAllergens).toEqual([]);
  });

  it('rejects unknown values', () => {
    expect(exerciseQuerySchema.safeParse({ muscle: 'wings' }).success).toBe(false);
    expect(exerciseQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
    expect(recipeQuerySchema.safeParse({ excludeAllergens: 'pollen' }).success).toBe(false);
    expect(recipeQuerySchema.safeParse({ mealType: 'brunch' }).success).toBe(false);
  });
});