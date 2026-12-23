import { describe, expect, it } from 'vitest';
import { calculateTargets } from '../src/modules/profile/fitness';

const base = { age: 24, gender: 'male', heightCm: 178, weightKg: 74.5, goal: 'lose_fat', activityLevel: 'moderate' } as const;

describe('calculateTargets', () => {
  it('calculates a fat-loss plan for an adult man', () => {
    const t = calculateTargets(base);
    expect(t).toMatchObject({
      bmi: 23.5, bmiCategory: 'Healthy', bmr: 1743, tdee: 2701,
      calorieTarget: 2160, proteinG: 149, carbsG: 256, fatG: 60, waterMl: 3100,
    });
    expect(t.notes).toEqual([]);
  });

  it('never gives under-18s a calorie deficit', () => {
    const t = calculateTargets({ ...base, age: 15, weightKg: 60 });
    expect(Math.abs(t.calorieTarget - t.tdee)).toBeLessThanOrEqual(5); // maintenance, rounded
    expect(t.notes[0]).toMatch(/under 18/);
  });

  it('raises targets that fall below the safe minimum', () => {
    const t = calculateTargets({ ...base, gender: 'female', age: 60, heightCm: 150, weightKg: 45, activityLevel: 'sedentary' });
    expect(t.calorieTarget).toBe(1200);
    expect(t.notes[0]).toMatch(/safe minimum/);
  });

  it('adds a calorie surplus for muscle gain', () => {
    const t = calculateTargets({ ...base, goal: 'build_muscle' });
    expect(t.calorieTarget).toBeGreaterThan(t.tdee);
    expect(t.proteinG).toBe(149);
  });
});