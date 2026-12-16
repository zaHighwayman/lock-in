// Simple everyday meals from the food library, sized so the whole day meets both the calorie and the protein target.
// Used when the AI hasn't written any.
import { matchFood } from './foodmatch';
import type { Food, MealSlot, Nutrients } from './model';
import { forGrams, roundN, sumN } from './rules/nutrition';

interface Template {
  name: string;
  slot: MealSlot;
  /** food, usual grams, and how it may grow: protein foods, low-protein energy ("light"), vegetables (never), the rest */
  items: [string, number, ('protein' | 'light' | 'fixed')?][];
  tags: string;
}
const T: Template[] = [
  { name: 'Porridge with quark and berries', slot: 'breakfast', tags: 'dairy milk', items: [['Oat flakes', 70], ['Milk 1.5 %', 200], ['Quark, plain', 125, 'protein'], ['Mixed berries, frozen', 100, 'fixed']] },
  { name: 'Porridge with banana and eggs', slot: 'breakfast', tags: 'egg', items: [['Oat flakes', 80], ['Banana', 120, 'light'], ['Egg', 110, 'protein']] },
  { name: 'Porridge with banana', slot: 'breakfast', tags: '', items: [['Oat flakes', 90], ['Banana', 120, 'light'], ['Mixed berries, frozen', 100, 'fixed']] },
  { name: 'Chicken, rice and vegetables', slot: 'lunch', tags: 'meat chicken', items: [['Chicken breast fillet', 120, 'protein'], ['Basmati rice, dry', 80, 'light'], ['Broccoli', 150, 'fixed'], ['Rapeseed oil', 10, 'light']] },
  { name: 'Lentil and potato bowl', slot: 'lunch', tags: '', items: [['Red lentils, dry', 70, 'protein'], ['Potato', 300, 'light'], ['Spinach, frozen', 100, 'fixed'], ['Olive oil', 12, 'light']] },
  { name: 'Skyr and banana', slot: 'snack', tags: 'dairy milk', items: [['Skyr, plain', 150, 'protein'], ['Banana', 120, 'light']] },
  { name: 'Eggs and potatoes', slot: 'snack', tags: 'egg', items: [['Egg', 110, 'protein'], ['Potato', 200, 'light']] },
  { name: 'Chickpea and vegetable bowl', slot: 'snack', tags: '', items: [['Chickpeas', 150, 'protein'], ['Bell pepper', 100, 'fixed'], ['Olive oil', 5, 'light']] },
  { name: 'Oats with milk and banana', slot: 'evening', tags: 'dairy milk', items: [['Oat flakes', 50], ['Milk 1.5 %', 200], ['Banana', 120, 'light']] },
  { name: 'Oats with banana and berries', slot: 'evening', tags: '', items: [['Oat flakes', 60], ['Banana', 120, 'light'], ['Mixed berries, frozen', 100, 'fixed']] },
];
/** For people whose protein amount is fixed: energy from fruit, rice and oil instead. */
const LOW_PROTEIN: Template[] = [
  { name: 'Fruit bowl', slot: 'snack', tags: '', items: [['Banana', 150, 'light'], ['Mixed berries, frozen', 150, 'fixed']] },
  { name: 'Rice porridge with berries', slot: 'evening', tags: 'dairy milk', items: [['Basmati rice, dry', 60, 'light'], ['Milk 1.5 %', 150], ['Mixed berries, frozen', 100, 'fixed']] },
  { name: 'Roast potatoes and peppers', slot: 'evening', tags: '', items: [['Potato', 300, 'light'], ['Bell pepper', 100, 'fixed'], ['Olive oil', 12, 'light']] },
];

function allowed(t: Template, food: string): boolean {
  const f = food.toLowerCase();
  if (/vegan/.test(f)) return !/dairy|egg|meat/.test(t.tags);
  if (/vegetarian|no meat|pescatarian/.test(f) && /meat/.test(t.tags)) return false;
  if (/lactose|dairy|milk/.test(f) && /dairy/.test(t.tags)) return false;
  if (/(no|without|allergic to|hate|avoid)\s+eggs?/.test(f) && /egg/.test(t.tags)) return false;
  for (const m of f.matchAll(/(?:no|without|allergic to|hate|avoid)\s+([a-zäö]{3,})/g)) if (`${t.name} ${t.items.map((i) => i[0]).join(' ')}`.toLowerCase().includes(m[1].replace(/s$/, ''))) return false;
  return true;
}

export interface SimpleMeal {
  name: string;
  slot: MealSlot;
  nutrients: Nutrients;
  description: string;
}

const steps = (lo: number, hi: number) => Array.from({ length: Math.round((hi - lo) * 10) + 1 }, (_, i) => lo + i / 10);

/** Breakfast, lunch, a snack and, on higher targets, something in the evening. */
export function simpleMeals(
  target: { kcal: number; protein: number; locked?: boolean },
  dinner: Nutrients | null,
  food: string,
  foods: Food[],
): SimpleMeal[] {
  const usual = fit(target, dinner, food, foods, T);
  if (!target.locked) return usual;
  const protein = (m: SimpleMeal[]) => m.reduce((a, x) => a + x.nutrients.protein, dinner?.protein ?? target.protein * 0.35);
  return protein(usual) > target.protein * 1.08 ? fit(target, dinner, food, foods, [...LOW_PROTEIN, ...T]) : usual;
}

function fit(
  target: { kcal: number; protein: number; locked?: boolean },
  dinner: Nutrients | null,
  food: string,
  foods: Food[],
  templates: Template[],
): SimpleMeal[] {
  const kcal = target.kcal - (dinner?.kcal ?? target.kcal * 0.3);
  const protein = target.protein - (dinner?.protein ?? target.protein * 0.35);
  const slots: MealSlot[] = kcal > 1600 ? ['breakfast', 'lunch', 'snack', 'evening'] : ['breakfast', 'lunch', 'snack'];
  const meals = slots
    .map((slot) => templates.find((x) => x.slot === slot && allowed(x, food) && x.items.every(([n]) => matchFood(n, foods))))
    .filter((t): t is Template => !!t)
    .map((t) => ({ t, items: t.items.map(([n, g, kind]) => ({ f: matchFood(n, foods)!, g, kind: kind ?? ('rest' as const) })) }));
  if (!meals.length) return [];

  const all = meals.flatMap((m) => m.items);
  const part = (kind: string) => sumN(all.filter((i) => i.kind === kind).map((i) => forGrams(i.f.per100, i.g)));
  const [P, L, R, V] = ['protein', 'light', 'rest', 'fixed'].map(part);

  // Try every sensible combination of portion sizes and keep the one closest to the day's targets,
  // preferring normal portions. Extra protein hardly counts against it, unless the amount is fixed.
  let best = { score: Infinity, protein: 1, light: 1, rest: 1, fixed: 1 };
  for (const p of steps(0.6, 1.6))
    for (const l of steps(0.6, 2))
      for (const r of steps(0.5, 1.7)) {
        const k = (P.kcal * p + L.kcal * l + R.kcal * r + V.kcal) / kcal - 1;
        const over = (P.protein * p + L.protein * l + R.protein * r + V.protein - protein) / target.protein;
        const score = Math.abs(k) * 6 + (over < 0 ? -over * 5 : over * (target.locked ? 5 : 0.8)) + (Math.abs(p - 1) + Math.abs(l - 1) + Math.abs(r - 1)) * 0.12;
        if (score < best.score) best = { score, protein: p, light: l, rest: r, fixed: 1 };
      }

  return meals.map(({ t, items }) => {
    const sized = items.map((i) => ({ f: i.f, g: Math.max(5, Math.round((i.g * best[i.kind]) / 5) * 5) }));
    return { name: t.name, slot: t.slot, nutrients: roundN(sumN(sized.map((i) => forGrams(i.f.per100, i.g)))), description: sized.map((i) => `${i.g} g ${i.f.name.split(',')[0].toLowerCase()}`).join(', ') };
  });
}
