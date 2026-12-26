import { normalizeEquipment, normalizeInjuries } from '../../lib/tags';

export interface ExerciseConstraints {
  equipmentIn?: string[]; // undefined = any equipment
  levelsIn?: string[]; // undefined = any level
  excludeInjuries: string[];
  allowBarExercises: boolean; // pull-ups, chin-ups and dips need a bar or rings
}

/** What a user can safely and realistically do, from their details form. Used by the library and the plan engine. */
export function exerciseConstraints(d: {
  experience: string;
  workoutLocation: string | null;
  equipment: string[];
  injuries: string[];
}): ExerciseConstraints {
  return {
    // Gym users can use everything; others get bodyweight plus what they own
    equipmentIn: d.workoutLocation === 'gym' ? undefined : ['body only', ...normalizeEquipment(d.equipment)],
    levelsIn: d.experience === 'beginner' ? ['beginner'] : d.experience === 'intermediate' ? ['beginner', 'intermediate'] : undefined,
    excludeInjuries: normalizeInjuries(d.injuries),
    allowBarExercises: d.workoutLocation === 'gym' || d.equipment.some((e) => /pull|chin|\bbar\b|rings?/i.test(e)),
  };
}