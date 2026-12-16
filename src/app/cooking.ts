// Which days to cook on, and what that means for the shopping list.
import { addDays, today, weekday } from '../core/dates';
import type { MealPlan, Recipe } from '../core/model';
import { watchlistHits } from '../core/rules/nutrition';

/** The next cooking days from the person's routine, plus any other day that already has something planned. */
export function nextCookDays(cookDays: number[], plans: MealPlan[], n = 2): string[] {
  const out = new Set(plans.filter((p) => p.date >= today() && p.items.length).map((p) => p.date));
  const days = cookDays.length ? cookDays : [7];
  for (let i = 0, found = 0; found < n && i < 14; i++) {
    const d = addDays(today(), i);
    if (days.includes(weekday(d))) {
      out.add(d);
      found++;
    }
  }
  return [...out].sort();
}

export function shoppingList(plan: MealPlan, recipes: Map<string, Recipe>): { name: string; grams: number; salty: boolean }[] {
  const m = new Map<string, number>();
  for (const it of plan.items) {
    const r = recipes.get(it.recipeId);
    if (r) for (const i of r.ingredients) m.set(i.name, (m.get(i.name) ?? 0) + (i.grams * it.portions) / r.servings);
  }
  return [...m].map(([name, grams]) => ({ name, grams, salty: watchlistHits(name).length > 0 })).sort((a, b) => a.name.localeCompare(b.name));
}
export const amount = (g: number) => (g >= 1000 ? `${+(g / 1000).toFixed(2)} kg` : `${Math.round(g)} g`);
