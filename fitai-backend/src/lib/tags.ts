// Free-text values users type in the details form ("dumbbells", "lactose intolerant",
// "knee pain") are mapped to the fixed vocabulary used by the content tables.

export const DIET_TYPES = ['vegan', 'vegetarian', 'eggetarian', 'non_vegetarian'] as const;
export type DietType = (typeof DIET_TYPES)[number];

const STRICTNESS: Record<DietType, number> = { vegan: 0, vegetarian: 1, eggetarian: 2, non_vegetarian: 3 };

/** The strictest diet that still allows every item (e.g. paneer + dal => vegetarian). */
export function strictestDiet(types: DietType[]): DietType {
  return types.reduce<DietType>((max, t) => (STRICTNESS[t] > STRICTNESS[max] ? t : max), 'vegan');
}

/** Which food diet types a user's preference allows. */
export function allowedDietTypes(preference: string): DietType[] {
  switch (preference) {
    case 'vegan':
      return ['vegan'];
    case 'vegetarian':
      return ['vegan', 'vegetarian'];
    case 'eggetarian':
      return ['vegan', 'vegetarian', 'eggetarian'];
    default:
      return [...DIET_TYPES]; // non_vegetarian, no_preference
  }
}

const tokens = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
    .map((t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t));

function matchKeywords<T extends string>(values: string[], table: Record<T, string[]>): T[] {
  const found = new Set<T>();
  for (const value of values) {
    const words = new Set(tokens(value));
    for (const [tag, keywords] of Object.entries(table) as [T, string[]][]) {
      if (keywords.some((k) => words.has(k))) found.add(tag);
    }
  }
  return [...found];
}

export const ALLERGENS = ['milk', 'egg', 'gluten', 'peanuts', 'nuts', 'soy', 'fish', 'shellfish', 'sesame'] as const;
export type Allergen = (typeof ALLERGENS)[number];

const ALLERGEN_KEYWORDS: Record<Allergen, string[]> = {
  milk: ['milk', 'dairy', 'lactose', 'cheese', 'paneer', 'curd', 'dahi', 'yogurt', 'whey', 'ghee', 'butter'],
  egg: ['egg', 'anda'],
  gluten: ['gluten', 'wheat', 'barley', 'rye', 'maida'],
  peanuts: ['peanut', 'groundnut', 'moongfali'],
  nuts: ['nut', 'almond', 'cashew', 'walnut', 'pistachio', 'hazelnut'],
  soy: ['soy', 'soya'],
  fish: ['fish'],
  shellfish: ['shellfish', 'prawn', 'shrimp', 'crab', 'lobster'],
  sesame: ['sesame', 'til'],
};

export const normalizeAllergens = (values: string[]) => matchKeywords(values, ALLERGEN_KEYWORDS);

export const INJURY_AREAS = ['knee', 'shoulder', 'lower_back', 'wrist', 'elbow', 'neck', 'hip', 'ankle'] as const;
export type InjuryArea = (typeof INJURY_AREAS)[number];

const INJURY_KEYWORDS: Record<InjuryArea, string[]> = {
  knee: ['knee', 'acl', 'meniscus'],
  shoulder: ['shoulder', 'rotator'],
  lower_back: ['back', 'lumbar', 'spine', 'sciatica', 'disc'],
  wrist: ['wrist', 'carpal'],
  elbow: ['elbow', 'tennis'],
  neck: ['neck', 'cervical'],
  hip: ['hip'],
  ankle: ['ankle', 'foot', 'achilles', 'plantar'],
};

export const normalizeInjuries = (values: string[]) => matchKeywords(values, INJURY_KEYWORDS);

// Equipment values used by the exercise data
export const EQUIPMENT = [
  'body only', 'barbell', 'dumbbell', 'cable', 'machine', 'kettlebells',
  'bands', 'medicine ball', 'exercise ball', 'foam roll', 'e-z curl bar', 'other',
] as const;

const EQUIPMENT_KEYWORDS: [string, string[]][] = [
  ['barbell', ['barbell']],
  ['dumbbell', ['dumbbell', 'dumbell']],
  ['kettlebells', ['kettlebell']],
  ['bands', ['band', 'resistance']],
  ['cable', ['cable']],
  ['machine', ['machine']],
  ['medicine ball', ['medicine']],
  ['exercise ball', ['swiss', 'stability']],
  ['foam roll', ['foam']],
  ['e-z curl bar', ['curl bar', 'ez bar', 'e-z']],
];

export function normalizeEquipment(values: string[]): string[] {
  const found = new Set<string>();
  for (const value of values) {
    const text = value.toLowerCase();
    for (const [canonical, keywords] of EQUIPMENT_KEYWORDS) {
      if (keywords.some((k) => text.includes(k))) found.add(canonical);
    }
  }
  return [...found];
}