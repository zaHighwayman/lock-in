// Starter data for a new person: settings, an ingredient table and a few recipes. Training starts empty;
// the plan builder or a template fills it. Ingredient values are approximate per 100 g (raw unless stated).
import type { Food, Nutrients, Recipe, Settings } from '../core/model';
import { db } from './schema';

/** A new person's starting point. The profile screen fills in the rest on first run. */
export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  updatedAt: 0,
  profileDone: false,
  displayName: '',
  sex: 'other',
  heightCm: 175,
  birthYear: 2008,
  goal: 'recomp',
  goalText: '',
  proteinGPerKg: 1.6,
  proteinLocked: false,
  lowSodium: false,
  sodiumCeilingMg: null,
  dietNotes: '',
  programStartDate: null,
  deloadEvery: 0,
  recompWeeks: 12,
  runSchedule: {},
  aiProvider: 'gemini',
  aiFallback: 'none',
  geminiModel: 'gemini-flash-latest',
  groqModel: 'openai/gpt-oss-120b',
  groqVisionModel: 'qwen/qwen3.8-27b',
  openaiBaseUrl: 'https://openrouter.ai/api/v1',
  openaiModel: '',
  openaiVisionModel: '',
  anthropicModel: 'claude-haiku-5-5',
  ollamaModel: 'llama3.1',
  ollamaUrl: 'http://localhost:11434',
  workerUrl: '',
  foodPreferences: '',
  stepGoal: 7000,
  theme: 'system',
  kcalTarget: null,
  planName: '',
  equipment: 'gym',
  cookDays: [7],
  benchmarkKm: 5,
  benchmarkTargetSec: null,
  autoReview: true,
};

/** Stored settings over defaults, so fields added in later versions always have a value. */
export function withDefaults(s: Settings | undefined): Settings {
  return { ...DEFAULT_SETTINGS, ...(s ?? {}) };
}

/** Bring settings saved by older versions up to date. Values the person set are never replaced. */
export async function upgradeSettings() {
  const s = (await db.settings.get('settings')) as Partial<Settings> | undefined;
  if (!s) return;
  const add: Partial<Settings> = {};
  if (s.profileDone === undefined) {
    // from before profiles existed: keep any limits that were set, and ask for the rest
    Object.assign(add, { profileDone: false, lowSodium: !!s.sodiumCeilingMg, proteinLocked: s.proteinGPerKg !== undefined });
  }
  // the app used to have these two built in
  if (s.benchmarkKm === undefined) add.benchmarkKm = 4;
  if (s.cookDays === undefined) add.cookDays = [7, 3];
  if (Object.keys(add).length) await db.settings.put({ ...DEFAULT_SETTINGS, ...s, ...add, updatedAt: Date.now() } as Settings);
}

const N = (kcal: number, protein: number, carbs: number, fat: number, sodiumMg: number): Nutrients => ({ kcal, protein, carbs, fat, sodiumMg });

const food = (id: string, name: string, per100: Nutrients, extra: Partial<Food> = {}): Food =>
  ({ id: `f-${id}`, name, per100, source: 'fineli', updatedAt: 0, ...extra });

export const SEED_FOODS: Food[] = [
  food('chicken-breast', 'Chicken breast fillet, plain (not marinated), raw', N(105, 23.5, 0, 1.2, 60)),
  food('chicken-thigh', 'Chicken thigh fillet, plain, raw', N(130, 19, 0, 6, 75)),
  food('beef-10', 'Beef mince 10 %, raw', N(170, 20, 0, 10, 70)),
  food('salmon', 'Salmon fillet, raw', N(200, 20, 0, 13, 50)),
  food('egg', 'Egg', N(140, 12.5, 0.5, 10, 140)),
  food('red-lentils', 'Red lentils, dry', N(330, 24, 50, 1.5, 5)),
  food('kidney-beans', 'Kidney beans, canned, no added salt, drained', N(100, 7, 14, 0.5, 10)),
  food('black-beans', 'Black beans, canned, no added salt, drained', N(95, 6.5, 14, 0.5, 10)),
  food('chickpeas', 'Chickpeas, canned, no added salt, drained', N(120, 7, 17, 2.5, 10)),
  food('crushed-tomatoes', 'Crushed tomatoes, canned, no added salt', N(25, 1.2, 4, 0.2, 20)),
  food('tomato-paste', 'Tomato paste, no added salt', N(90, 4.5, 15, 0.5, 60)),
  food('onion', 'Onion', N(35, 1, 7, 0.1, 3)),
  food('garlic', 'Garlic', N(140, 6, 30, 0.5, 15)),
  food('ginger', 'Ginger, fresh', N(80, 1.8, 15, 0.8, 13)),
  food('carrot', 'Carrot', N(35, 0.8, 7, 0.2, 60)),
  food('celery', 'Celery', N(15, 0.7, 2, 0.2, 80)),
  food('bell-pepper', 'Bell pepper', N(30, 1, 5, 0.3, 3)),
  food('zucchini', 'Zucchini', N(17, 1.2, 2.5, 0.3, 8)),
  food('spinach', 'Spinach, frozen', N(25, 3, 1, 0.4, 70)),
  food('broccoli', 'Broccoli', N(35, 3.5, 3, 0.4, 25)),
  food('peas', 'Green peas, frozen', N(75, 5.5, 10, 0.5, 5)),
  food('sweet-potato', 'Sweet potato', N(85, 1.6, 18, 0.1, 50)),
  food('potato', 'Potato', N(75, 2, 16, 0.1, 5)),
  food('rice', 'Basmati rice, dry', N(355, 8, 78, 0.8, 2)),
  food('pasta', 'Wholegrain pasta, dry', N(350, 13, 65, 2.5, 5)),
  food('oats', 'Oat flakes', N(370, 13, 58, 7, 5)),
  food('rapeseed-oil', 'Rapeseed oil', N(900, 0, 0, 100, 0)),
  food('olive-oil', 'Olive oil', N(900, 0, 0, 100, 0)),
  food('coconut-light', 'Coconut milk, light', N(75, 0.8, 2, 7, 15)),
  food('milk', 'Milk 1.5 %', N(45, 3.4, 4.8, 1.5, 40)),
  food('rahka', 'Quark, plain', N(65, 11, 4, 0.2, 40)),
  food('skyr', 'Skyr, plain', N(60, 11, 4, 0.2, 45)),
  food('banana', 'Banana', N(90, 1.1, 20, 0.3, 1)),
  food('berries', 'Mixed berries, frozen', N(40, 0.8, 7, 0.4, 1)),
  food('lemon', 'Lemon juice', N(22, 0.4, 7, 0.2, 1)),
  food('stock-nosalt', 'Vegetable stock, homemade, no salt', N(5, 0.3, 1, 0, 20)),
  food('cumin', 'Cumin, ground', N(375, 18, 44, 22, 170)),
  food('paprika', 'Paprika powder (smoked or sweet)', N(280, 14, 34, 13, 70)),
  food('chili-flakes', 'Chili flakes (pure, no salt)', N(320, 12, 50, 17, 30)),
  food('curry-powder', 'Curry powder, no salt added', N(330, 12, 30, 14, 50)),
  food('garam-masala', 'Garam masala, no salt added', N(380, 15, 45, 15, 100)),
  food('oregano', 'Oregano, dried', N(265, 9, 25, 4, 25)),
  food('basil', 'Basil, dried', N(250, 23, 10, 4, 75)),
  food('thyme', 'Thyme, dried', N(275, 9, 27, 7, 55)),
  food('black-pepper', 'Black pepper', N(250, 10, 38, 3, 20)),
  food('parsley', 'Parsley, fresh', N(36, 3, 6, 0.8, 56)),
];

const F = new Map(SEED_FOODS.map((f) => [f.id.slice(2), f]));
const ing = (key: string, grams: number) => {
  const f = F.get(key);
  if (!f) throw new Error(`seed: unknown food ${key}`);
  return { name: f.name, grams, per100: f.per100, foodId: f.id };
};

export const SEED_RECIPES: Recipe[] = [
  {
    id: 'r-chili', name: 'Chicken & bean chili with rice', servings: 6, freezerFriendly: true, source: 'seed', updatedAt: 0, tags: ['freezer', 'high-protein'],
    ingredients: [
      ing('chicken-breast', 900), ing('kidney-beans', 480), ing('black-beans', 240), ing('crushed-tomatoes', 800),
      ing('tomato-paste', 70), ing('onion', 200), ing('garlic', 15), ing('bell-pepper', 300), ing('cumin', 8),
      ing('paprika', 8), ing('chili-flakes', 3), ing('oregano', 3), ing('rapeseed-oil', 20), ing('rice', 450),
    ],
    steps: [
      'Dice onion and pepper, mince garlic. Cut chicken into 2 cm cubes.',
      'Heat oil in a large pot, brown the chicken in two batches, set aside.',
      'Soften onion and pepper 5 min, add garlic, cumin, paprika, chili and oregano for 1 min.',
      'Add tomato paste, crushed tomatoes, beans and the chicken. Simmer 25 min, lid half on.',
      'Cook the rice. Portion 6 boxes with rice on one side; cool, then freeze. Finish with lime or lemon juice.',
    ],
  },
  {
    id: 'r-bolognese', name: 'Beef bolognese (homemade sauce) with wholegrain pasta', servings: 6, freezerFriendly: true, source: 'seed', updatedAt: 0, tags: ['freezer'],
    ingredients: [
      ing('beef-10', 800), ing('onion', 200), ing('carrot', 200), ing('celery', 100), ing('garlic', 15),
      ing('crushed-tomatoes', 800), ing('tomato-paste', 70), ing('oregano', 3), ing('basil', 3), ing('black-pepper', 2),
      ing('olive-oil', 15), ing('pasta', 480),
    ],
    steps: [
      'Finely dice onion, carrot and celery (or grate them).',
      'Brown the mince in the oil in batches, then add the vegetables and cook 8 min.',
      'Add garlic, tomato paste, crushed tomatoes, herbs and pepper. Simmer at least 30 min.',
      'Cook pasta, portion with sauce into 6 boxes and freeze.',
    ],
  },
  {
    id: 'r-curry', name: 'Chicken & red lentil curry with rice', servings: 6, freezerFriendly: true, source: 'seed', updatedAt: 0, tags: ['freezer'],
    ingredients: [
      ing('chicken-thigh', 800), ing('red-lentils', 250), ing('coconut-light', 400), ing('crushed-tomatoes', 400),
      ing('onion', 200), ing('garlic', 15), ing('ginger', 20), ing('curry-powder', 15), ing('garam-masala', 8),
      ing('spinach', 300), ing('rapeseed-oil', 15), ing('rice', 420),
    ],
    steps: [
      'Soften the onion in oil 6 min. Add garlic, ginger, curry powder and garam masala for 1 min.',
      'Add the chicken (bite-size), rinsed lentils, tomatoes, coconut milk and 400 ml water. Simmer 25 min, stirring.',
      'Stir in the spinach for the last 5 min. Finish with lemon juice.',
      'Serve with rice. Portion and freeze 6 boxes.',
    ],
  },
  {
    id: 'r-meatballs', name: 'Baked meatballs in tomato sauce with potatoes', servings: 6, freezerFriendly: true, source: 'seed', updatedAt: 0, tags: ['freezer'],
    ingredients: [
      ing('beef-10', 900), ing('egg', 55), ing('oats', 60), ing('onion', 150), ing('garlic', 10), ing('black-pepper', 2),
      ing('oregano', 2), ing('crushed-tomatoes', 800), ing('tomato-paste', 50), ing('basil', 2), ing('olive-oil', 10),
      ing('potato', 1200),
    ],
    steps: [
      'Oven 220 °C. Grate the onion, mix with mince, egg, oats, garlic, pepper and oregano.',
      'Roll ~30 balls, bake on a lined tray 15 min.',
      'Simmer tomatoes, paste, basil and oil 10 min, add the meatballs and simmer 10 min more.',
      'Boil the potatoes. Portion 6 boxes and freeze.',
    ],
  },
  {
    id: 'r-shepherds', name: "Shepherd's pie with lentils", servings: 6, freezerFriendly: true, source: 'seed', updatedAt: 0, tags: ['freezer'],
    ingredients: [
      ing('beef-10', 600), ing('red-lentils', 200), ing('onion', 200), ing('carrot', 250), ing('peas', 200),
      ing('tomato-paste', 60), ing('stock-nosalt', 500), ing('thyme', 3), ing('black-pepper', 2), ing('rapeseed-oil', 10),
      ing('potato', 1400), ing('milk', 150),
    ],
    steps: [
      'Brown mince in the oil, add diced onion and carrot for 6 min.',
      'Add lentils, tomato paste, thyme, pepper and no-salt stock. Simmer 20 min until lentils are soft, then stir in peas.',
      'Boil potatoes, mash with warm milk.',
      'Spread filling in a dish, top with mash, bake 200 °C for 25 min. Cut into 6 and freeze.',
    ],
  },
  {
    id: 'r-tray', name: 'Oven tray salmon + vegetables', servings: 3, freezerFriendly: false, fridgeDays: 3, source: 'seed', updatedAt: 0, tags: ['fridge'],
    ingredients: [
      ing('salmon', 450), ing('sweet-potato', 600), ing('broccoli', 400), ing('bell-pepper', 200), ing('olive-oil', 20),
      ing('lemon', 30), ing('paprika', 4), ing('garlic', 10), ing('black-pepper', 2),
    ],
    steps: [
      'Oven 210 °C. Cube the sweet potato, toss with half the oil and paprika, roast 15 min.',
      'Add broccoli and pepper with the rest of the oil and garlic, then the salmon pieces on top.',
      'Roast 12–14 min more. Lemon juice and pepper to finish.',
      'Keep in the fridge, eat within 2–3 days (does not freeze well).',
    ],
  },
];

export async function seedIfEmpty() {
  const existing = await db.settings.get('settings');
  if (existing) return false;
  const now = Date.now();
  const stamp = <T extends { updatedAt: number }>(rows: T[]) => rows.map((r) => ({ ...r, updatedAt: now }));
  await db.transaction('rw', [db.settings, db.foods, db.recipes], async () => {
    await db.settings.put({ ...DEFAULT_SETTINGS, updatedAt: now });
    await db.foods.bulkPut(stamp(SEED_FOODS));
    await db.recipes.bulkPut(stamp(SEED_RECIPES));
  });
  return true;
}
