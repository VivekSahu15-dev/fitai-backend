import { describe, expect, it } from 'vitest';
import { logSetSchema, mealLogSchema, startWorkoutSchema, waterSchema } from '../src/modules/tracking/tracking.schemas';

const uuid = '3f2b8c64-5d1e-4c5a-9a53-0d6f8c0b7e11';

describe('tracking inputs', () => {
  it('validates water entries', () => {
    expect(waterSchema.safeParse({ amountMl: 250, date: '2026-12-24' }).success).toBe(true);
    expect(waterSchema.safeParse({ amountMl: 10 }).success).toBe(false);
    expect(waterSchema.safeParse({ amountMl: 250, date: 'today' }).success).toBe(false);
  });

  it('needs exactly one way to identify a meal', () => {
    expect(mealLogSchema.safeParse({ planItemId: 'abc' }).success).toBe(true);
    expect(mealLogSchema.safeParse({ recipeId: uuid, slot: 'lunch', servings: 1.5 }).success).toBe(true);
    expect(mealLogSchema.safeParse({ foodId: uuid, slot: 'snack', grams: 120 }).success).toBe(true);
    expect(mealLogSchema.safeParse({}).success).toBe(false);
    expect(mealLogSchema.safeParse({ planItemId: 'abc', recipeId: uuid, slot: 'lunch' }).success).toBe(false);
    expect(mealLogSchema.safeParse({ recipeId: uuid }).success).toBe(false); // needs a slot
    expect(mealLogSchema.safeParse({ foodId: uuid, slot: 'snack' }).success).toBe(false); // needs grams
  });

  it('validates workout input', () => {
    expect(startWorkoutSchema.parse({}).force).toBe(false);
    expect(startWorkoutSchema.safeParse({ day: 'funday' }).success).toBe(false);
    expect(logSetSchema.safeParse({ exerciseId: uuid, setNumber: 1, reps: 10, weightKg: 40 }).success).toBe(true);
    expect(logSetSchema.safeParse({ exerciseId: uuid, setNumber: 1 }).success).toBe(false);
    expect(logSetSchema.safeParse({ exerciseId: uuid, setNumber: 0, reps: 5 }).success).toBe(false);
  });
});