import { randomUUID } from 'node:crypto';
import { DAYS, DayKey } from '../../lib/dates';
import { createRng } from '../../lib/rng';
import { ExerciseConstraints } from '../content/constraints';
import { ExerciseLite, WorkoutItem, WorkoutPlan } from './plan.types';

export interface WorkoutInput {
  goal: string;
  experience: string;
  daysPerWeek: number;
  constraints: ExerciseConstraints;
  gym: boolean;
  seed: number;
}

const MUSCLE_GROUPS = {
  quads: ['quadriceps'],
  posterior: ['hamstrings', 'glutes'],
  chest: ['chest'],
  back: ['lats', 'middle back'],
  shoulders: ['shoulders'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  core: ['abdominals'],
  calves: ['calves'],
} as const;
type Group = keyof typeof MUSCLE_GROUPS;

const TEMPLATES = {
  push: { focus: 'Push (chest, shoulders, triceps)', slots: [['chest', 2], ['shoulders', 2], ['triceps', 1]] },
  pull: { focus: 'Pull (back, biceps)', slots: [['back', 3], ['biceps', 2], ['core', 1]] },
  legs: { focus: 'Legs', slots: [['quads', 2], ['posterior', 2], ['calves', 1], ['core', 1]] },
  upper: { focus: 'Upper body', slots: [['chest', 1], ['back', 2], ['shoulders', 1], ['biceps', 1], ['triceps', 1]] },
  lower: { focus: 'Lower body', slots: [['quads', 2], ['posterior', 2], ['calves', 1], ['core', 1]] },
  full: { focus: 'Full body', slots: [['quads', 1], ['posterior', 1], ['chest', 1], ['back', 1], ['shoulders', 1], ['core', 1]] },
} as const satisfies Record<string, { focus: string; slots: readonly (readonly [Group, number])[] }>;
type TemplateKey = keyof typeof TEMPLATES;

/** Which sessions to do, and on which weekdays. */
export function splitFor(daysPerWeek: number, experience: string): { name: string; sessions: TemplateKey[]; weekdays: DayKey[] } {
  const n = Math.min(6, Math.max(1, daysPerWeek));
  switch (n) {
    case 1: return { name: 'Full body', sessions: ['full'], weekdays: ['wed'] };
    case 2: return { name: 'Full body', sessions: ['full', 'full'], weekdays: ['mon', 'thu'] };
    case 3:
      return experience === 'beginner'
        ? { name: 'Full body', sessions: ['full', 'full', 'full'], weekdays: ['mon', 'wed', 'fri'] }
        : { name: 'Push / Pull / Legs', sessions: ['push', 'pull', 'legs'], weekdays: ['mon', 'wed', 'fri'] };
    case 4: return { name: 'Upper / Lower', sessions: ['upper', 'lower', 'upper', 'lower'], weekdays: ['mon', 'tue', 'thu', 'fri'] };
    case 5: return { name: 'Push / Pull / Legs + Upper / Lower', sessions: ['push', 'pull', 'legs', 'upper', 'lower'], weekdays: ['mon', 'tue', 'wed', 'fri', 'sat'] };
    default: return { name: 'Push / Pull / Legs', sessions: ['push', 'pull', 'legs', 'push', 'pull', 'legs'], weekdays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] };
  }
}

export function prescription(goal: string, experience: string, mechanic: string | null) {
  const compound = mechanic === 'compound';
  switch (goal) {
    case 'build_muscle':
      return {
        sets: experience === 'beginner' ? 3 : 4,
        reps: experience === 'beginner' ? '8-12' : compound ? '6-10' : '10-12',
        restSeconds: compound ? 120 : 75,
      };
    case 'lose_fat':
      return { sets: 3, reps: '12-15', restSeconds: compound ? 60 : 45 };
    case 'get_fitter':
      return { sets: 3, reps: '12-15', restSeconds: compound ? 60 : 45 };
    default:
      return { sets: 3, reps: '10-12', restSeconds: compound ? 75 : 60 };
  }
}

// Isolation work even when the data lists the movement as compound
const ISOLATION_GROUPS = new Set<Group>(['biceps', 'triceps', 'calves', 'core']);
// Technical lifts need coaching, so they stay out of beginner and intermediate plans
const TECHNICAL_LIFT = /clean|snatch|jerk|atlas|log lift|axle/i;
const NEEDS_BAR = /pull.?up|pullup|chin.?up|chinup|muscle.?up|\bdips?\b/i;
const HIGH_IMPACT = /jump|hop|sprint|skip|high knees|butt kicks|burpee|box|plyo|run|jog|bound|skat/i;
const GYM_EQUIPMENT = new Set(['barbell', 'dumbbell', 'machine', 'cable']);
const HOME_EQUIPMENT = new Set(['body only', 'dumbbell', 'bands', 'kettlebells']);

/** Exercises this user can actually do (equipment, level and injuries all respected). */
export function usableExercises(library: ExerciseLite[], c: ExerciseConstraints) {
  return library.filter(
    (e) =>
      (!c.equipmentIn || c.equipmentIn.includes(e.equipment)) &&
      (!c.levelsIn || c.levelsIn.includes(e.level)) &&
      !e.injuryFlags.some((f) => c.excludeInjuries.includes(f)) &&
      (c.allowBarExercises || !NEEDS_BAR.test(e.name))
  );
}

const toItem = (e: ExerciseLite, extra: Partial<WorkoutItem>): WorkoutItem => ({
  id: randomUUID(),
  exerciseId: e.id,
  slug: e.slug,
  name: e.name,
  kind: 'strength',
  equipment: e.equipment,
  primaryMuscles: e.primaryMuscles,
  ...extra,
});

export function generateWorkoutPlan(input: WorkoutInput, library: ExerciseLite[]): WorkoutPlan {
  const rng = createRng(input.seed);
  const usable = usableExercises(library, input.constraints);
  const advanced = input.experience === 'advanced';
  const strength = usable.filter(
    (e) =>
      (e.category === 'strength' || e.category === 'powerlifting') &&
      !['other', 'foam roll'].includes(e.equipment) &&
      (advanced || !TECHNICAL_LIFT.test(e.name))
  );
  const sensitiveJoints = input.constraints.excludeInjuries.some((a) => ['knee', 'ankle', 'hip'].includes(a));
  const cardio = usable.filter((e) => e.category === 'cardio' && !(sensitiveJoints && HIGH_IMPACT.test(e.name)));
  const stretches = usable.filter((e) => e.category === 'stretching');

  const split = splitFor(input.daysPerWeek, input.experience);
  const usedThisWeek = new Map<string, number>();
  const warnings: string[] = [];
  const preferred = input.gym ? GYM_EQUIPMENT : HOME_EQUIPMENT;

  const pick = (muscles: readonly string[], usedToday: Set<string>, first: boolean): ExerciseLite | null => {
    const pool = strength.filter((e) => e.primaryMuscles.some((m) => muscles.includes(m)) && !usedToday.has(e.id));
    if (!pool.length) return null;
    const scored = pool.map((e) => ({
      e,
      score:
        (e.mechanic === 'compound' ? (first ? 2 : 0.5) : first ? 0 : 1) +
        (preferred.has(e.equipment) ? 0.5 : 0) -
        1.5 * (usedThisWeek.get(e.id) ?? 0) +
        rng(),
    }));
    return scored.sort((a, b) => b.score - a.score)[0].e;
  };

  const days = DAYS.map((day) => {
    const sessionIndex = split.weekdays.indexOf(day);

    if (sessionIndex >= 0) {
      const template = TEMPLATES[split.sessions[sessionIndex]];
      const usedToday = new Set<string>();
      const items: WorkoutItem[] = [];

      for (const [group, count] of template.slots) {
        for (let i = 0; i < count; i++) {
          const exercise = pick(MUSCLE_GROUPS[group], usedToday, i === 0);
          if (!exercise) {
            warnings.push(`No suitable ${group} exercise found for your equipment, level and injuries.`);
            break;
          }
          usedToday.add(exercise.id);
          usedThisWeek.set(exercise.id, (usedThisWeek.get(exercise.id) ?? 0) + 1);
          const mechanic = ISOLATION_GROUPS.has(group) ? 'isolation' : exercise.mechanic;
          items.push(toItem(exercise, prescription(input.goal, input.experience, mechanic)));
        }
      }

      if ((input.goal === 'lose_fat' || input.goal === 'get_fitter') && cardio.length) {
        const finisher = [...cardio].sort(() => rng() - 0.5)[0];
        const minutes = input.experience === 'beginner' ? 10 : input.goal === 'get_fitter' ? 20 : 15;
        items.push(toItem(finisher, { kind: 'cardio', durationMinutes: minutes }));
      }

      const strengthMinutes = items
        .filter((i) => i.kind === 'strength')
        .reduce((sum, i) => sum + ((i.sets ?? 0) * (45 + (i.restSeconds ?? 60))) / 60, 0);
      const cardioMinutes = items.reduce((sum, i) => sum + (i.durationMinutes ?? 0), 0);
      return { day, type: 'workout' as const, focus: template.focus, estMinutes: Math.round(5 + strengthMinutes + cardioMinutes), items };
    }

    // The 7th day of a 7-day plan is gentle mobility work
    if (input.daysPerWeek >= 7 && day === 'sun') {
      const chosen = [...stretches].sort(() => rng() - 0.5).slice(0, 5);
      const items = chosen.map((e) => toItem(e, { kind: 'mobility', sets: 2, holdSeconds: 30 }));
      return { day, type: 'mobility' as const, focus: 'Mobility and stretching', estMinutes: items.length * 2, items };
    }

    return { day, type: 'rest' as const, focus: 'Rest day', estMinutes: 0, items: [] as WorkoutItem[] };
  });

  return {
    split: input.daysPerWeek >= 7 ? `${split.name} + mobility day` : split.name,
    daysPerWeek: input.daysPerWeek,
    days,
    warnings: [...new Set(warnings)],
  };
}

/** A similar exercise (shares a main muscle, same kind of equipment access) to swap in. */
export function chooseReplacementExercise(
  item: WorkoutItem,
  library: ExerciseLite[],
  constraints: ExerciseConstraints,
  avoidIds: string[],
  seed: number
): ExerciseLite | null {
  const rng = createRng(seed);
  const wantedCategory = item.kind === 'cardio' ? 'cardio' : item.kind === 'mobility' ? 'stretching' : null;
  const pool = usableExercises(library, constraints).filter(
    (e) =>
      !avoidIds.includes(e.id) &&
      (wantedCategory ? e.category === wantedCategory : e.category === 'strength' || e.category === 'powerlifting') &&
      (item.kind === 'cardio' || e.primaryMuscles.some((m) => item.primaryMuscles.includes(m)))
  );
  if (!pool.length) return null;
  return pool.map((e) => ({ e, score: rng() })).sort((a, b) => b.score - a.score)[0].e;
}