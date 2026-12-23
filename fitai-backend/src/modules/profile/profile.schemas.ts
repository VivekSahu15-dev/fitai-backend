import { z } from 'zod';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)');
const tags = z.array(z.string().trim().min(1).max(40)).max(20).default([]);

export const GENDERS = ['male', 'female', 'other'] as const;
export const GOALS = ['lose_fat', 'build_muscle', 'maintain', 'get_fitter'] as const;
export const ACTIVITY_LEVELS = ['sedentary', 'light', 'moderate', 'very_active'] as const;

export const userDetailsSchema = z.object({
  // About you
  fullName: z.string().trim().min(2, 'Enter your name').max(60),
  age: z.number().int().min(13, 'You must be at least 13').max(100),
  gender: z.enum(GENDERS),
  heightCm: z.number().min(100).max(250),
  weightKg: z.number().min(30).max(300),

  // The body you want
  goal: z.enum(GOALS),
  targetWeightKg: z.number().min(30).max(300).optional(),

  // Daily routine
  activityLevel: z.enum(ACTIVITY_LEVELS),
  wakeTime: time.optional(),
  sleepTime: time.optional(),
  preferredWorkoutTime: z.enum(['morning', 'afternoon', 'evening', 'flexible']).optional(),
  mealsPerDay: z.number().int().min(2).max(6).optional(),

  // Training
  experience: z.enum(['beginner', 'intermediate', 'advanced']),
  daysPerWeek: z.number().int().min(1).max(7),
  workoutLocation: z.enum(['gym', 'home', 'outdoor']).optional(),
  equipment: tags,

  // Food and health
  dietPreference: z.enum(['vegetarian', 'eggetarian', 'non_vegetarian', 'vegan', 'no_preference']),
  allergies: tags,
  injuries: tags,
});

export type UserDetailsInput = z.infer<typeof userDetailsSchema>;