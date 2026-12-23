import { InjuryArea } from '../../lib/tags';

// Shape of one entry in free-exercise-db (public domain): github.com/yuhonas/free-exercise-db
export interface SourceExercise {
  id: string;
  name: string;
  force: string | null;
  level: string;
  mechanic: string | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
  images: string[];
}

const IMAGE_BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';

const RULES: Record<InjuryArea, RegExp> = {
  knee: /squat|lunge|leg press|leg extension|step.?up|jump|hop|bound|pistol|sissy|burpee|skater|hack|sprint|jog|run|box/i,
  shoulder: /bench press|push.?up|pushup|dip|pull.?up|pullup|chin|fly|flye|pullover|snatch|jerk|overhead|military|upright row|handstand|arnold|lateral raise|front raise|shoulder/i,
  lower_back: /deadlift|good morning|bent.?over|row|swing|clean|snatch|jerk|sit.?up|hyperextension|back extension|superman|front squat|overhead squat|barbell squat/i,
  wrist: /push.?up|pushup|plank|handstand|burpee|crawl|mountain climber|wrist|clean|snatch|front squat/i,
  elbow: /curl|tricep|skull|extension|dip|pull.?up|pullup|chin|close.?grip|pushdown|press.?down|preacher|hammer/i,
  neck: /neck|shrug|upright row|behind the neck/i,
  hip: /hip|abductor|adductor|lunge|split squat|sumo|thrust|bridge|deadlift/i,
  ankle: /calf|jump|hop|bound|sprint|skater|rope|jog|run|box|plyo/i,
};

/**
 * Conservative starter tags: an exercise is flagged for a body area when it loads that
 * area noticeably. The recommended list leaves out flagged exercises for users who report
 * an injury there. These tags are a first pass and worth a review by someone qualified.
 */
export function deriveInjuryFlags(ex: Pick<SourceExercise, 'name' | 'primaryMuscles' | 'secondaryMuscles' | 'category'>): InjuryArea[] {
  const flags = new Set<InjuryArea>();
  const muscles = [...ex.primaryMuscles, ...ex.secondaryMuscles];

  for (const [area, pattern] of Object.entries(RULES) as [InjuryArea, RegExp][]) {
    if (ex.category !== 'stretching' && pattern.test(ex.name)) flags.add(area);
  }
  if (ex.category !== 'stretching') {
    if (ex.primaryMuscles.includes('shoulders')) flags.add('shoulder');
    if (ex.primaryMuscles.includes('lower back')) flags.add('lower_back');
    if (ex.primaryMuscles.some((m) => ['biceps', 'triceps', 'forearms'].includes(m))) flags.add('elbow');
    if (ex.primaryMuscles.includes('neck')) flags.add('neck');
    if (ex.primaryMuscles.includes('calves')) flags.add('ankle');
    if (muscles.includes('lower back') && /squat|deadlift|row/i.test(ex.name)) flags.add('lower_back');
  }
  if (ex.category === 'plyometrics') {
    flags.add('knee');
    flags.add('ankle');
  }
  return [...flags].sort();
}

export function mapExercise(ex: SourceExercise) {
  const slug = ex.id.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const category = ex.category.replace(/\s+/g, '_');

  // Many stretches are listed as "other" but need no equipment
  const equipment = ex.category === 'stretching' && (ex.equipment === 'other' || !ex.equipment)
    ? 'body only'
    : (ex.equipment ?? 'body only');

  return {
    slug,
    name: ex.name,
    category,
    level: ex.level === 'expert' ? 'advanced' : ex.level,
    equipment,
    force: ex.force,
    mechanic: ex.mechanic,
    primary_muscles: ex.primaryMuscles,
    secondary_muscles: ex.secondaryMuscles,
    instructions: ex.instructions,
    images: ex.images.map((p) => IMAGE_BASE + p),
    injury_flags: deriveInjuryFlags(ex),
    // Specialist disciplines stay out of the default library
    is_active: !['strongman', 'olympic_weightlifting'].includes(category),
  };
}