import { describe, expect, it } from 'vitest';
import {
  allowedDietTypes, normalizeAllergens, normalizeEquipment, normalizeInjuries, strictestDiet,
} from '../src/lib/tags';
import { deriveInjuryFlags, mapExercise } from '../src/modules/content/exerciseImport';

describe('diet rules', () => {
  it('picks the strictest diet', () => {
    expect(strictestDiet(['vegan', 'vegetarian'])).toBe('vegetarian');
    expect(strictestDiet(['vegan', 'eggetarian', 'vegetarian'])).toBe('eggetarian');
    expect(strictestDiet(['vegan', 'non_vegetarian'])).toBe('non_vegetarian');
  });

  it('maps a preference to allowed food types', () => {
    expect(allowedDietTypes('vegan')).toEqual(['vegan']);
    expect(allowedDietTypes('vegetarian')).toEqual(['vegan', 'vegetarian']);
    expect(allowedDietTypes('eggetarian')).toEqual(['vegan', 'vegetarian', 'eggetarian']);
    expect(allowedDietTypes('no_preference')).toHaveLength(4);
  });
});

describe('free-text normalisation', () => {
  it('understands allergies', () => {
    expect(normalizeAllergens(['Lactose intolerant', 'tree nuts']).sort()).toEqual(['milk', 'nuts']);
    expect(normalizeAllergens(['peanuts'])).toEqual(['peanuts']); // not also "nuts"
    expect(normalizeAllergens(['wheat allergy', 'Eggs']).sort()).toEqual(['egg', 'gluten']);
    expect(normalizeAllergens(['none'])).toEqual([]);
  });

  it('understands injuries', () => {
    expect(normalizeInjuries(['knee pain', 'Lower back']).sort()).toEqual(['knee', 'lower_back']);
    expect(normalizeInjuries(['torn rotator cuff'])).toEqual(['shoulder']);
    expect(normalizeInjuries([])).toEqual([]);
  });

  it('understands equipment', () => {
    expect(normalizeEquipment(['Dumbbells', 'resistance bands', 'pull-up bar']).sort()).toEqual(['bands', 'dumbbell']);
    expect(normalizeEquipment(['none'])).toEqual([]);
  });
});

const base = { secondaryMuscles: [], category: 'strength' };

describe('exercise import', () => {
  it('flags the body areas an exercise loads', () => {
    expect(deriveInjuryFlags({ ...base, name: 'Barbell Squat', primaryMuscles: ['quadriceps'] })).toEqual(
      expect.arrayContaining(['knee', 'lower_back'])
    );
    expect(deriveInjuryFlags({ ...base, name: 'Pushups', primaryMuscles: ['chest'] })).toEqual(
      expect.arrayContaining(['shoulder', 'wrist'])
    );
    expect(deriveInjuryFlags({ ...base, name: 'Barbell Curl', primaryMuscles: ['biceps'] })).toContain('elbow');
  });

  it('does not flag stretches', () => {
    expect(deriveInjuryFlags({ name: 'Hamstring Stretch', primaryMuscles: ['hamstrings'], secondaryMuscles: [], category: 'stretching' })).toEqual([]);
  });

  it('maps a source exercise to our shape', () => {
    const row = mapExercise({
      id: 'Barbell_Squat', name: 'Barbell Squat', force: 'push', level: 'expert', mechanic: 'compound',
      equipment: 'barbell', primaryMuscles: ['quadriceps'], secondaryMuscles: ['glutes'],
      instructions: ['Stand with the bar on your upper back.'], category: 'powerlifting', images: ['Barbell_Squat/0.jpg'],
    });
    expect(row.slug).toBe('barbell_squat');
    expect(row.level).toBe('advanced');
    expect(row.images[0]).toMatch(/^https:\/\/raw\.githubusercontent\.com\/.+\/Barbell_Squat\/0\.jpg$/);
    expect(row.is_active).toBe(true);

    const stretch = mapExercise({
      id: 'Chair_Lower_Back_Stretch', name: 'Chair Lower Back Stretch', force: 'static', level: 'beginner', mechanic: null,
      equipment: 'other', primaryMuscles: ['lower back'], secondaryMuscles: [], instructions: ['Sit down.'], category: 'stretching', images: [],
    });
    expect(stretch.equipment).toBe('body only');
    expect(stretch.injury_flags).toEqual([]);

    const stones = mapExercise({
      id: 'Atlas_Stones', name: 'Atlas Stones', force: 'pull', level: 'expert', mechanic: 'compound',
      equipment: 'other', primaryMuscles: ['lower back'], secondaryMuscles: [], instructions: ['Lift.'], category: 'strongman', images: [],
    });
    expect(stones.is_active).toBe(false); // specialist disciplines are hidden
  });
});