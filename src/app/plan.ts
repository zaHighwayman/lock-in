// Put an accepted plan into the profile, and take it out again if the person changes their mind.
import { mergeFoods } from '../core/foods';
import { weekday, addDays, today } from '../core/dates';
import type { PlanContext, PlanDraft } from '../core/plan';
import { getMeta, remove, save, saveMany, setMeta, uid } from '../db/repo';
import { db, type SyncedTable } from '../db/schema';
import { ensureExercises, getSettings } from './actions';
import { currentKg, type Undo } from './coachActions';

export async function planContext(): Promise<PlanContext> {
  const [settings, own, recipes, foods, kg, activity] = await Promise.all([getSettings(), db.exercises.toArray(), db.recipes.toArray(), db.foods.toArray(), currentKg(), db.activity.where('date').aboveOrEqual(addDays(today(), -14)).toArray()]);
  const steps = activity.filter((a) => a.steps).map((a) => a.steps!);
  return { profile: settings, kg: kg ?? 70, steps: steps.length >= 5 ? Math.round(steps.reduce((a, b) => a + b, 0) / steps.length) : null, own, recipes, foods: mergeFoods(foods), stepGoal: settings.stepGoal };
}

/** The next date (today counts) for each chosen weekday. */
export const nextDates = (weekdays: number[], from = today()) => [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(from, n)).filter((d) => weekdays.includes(weekday(d)));

type Snapshot = { name: string; rows: { table: SyncedTable; id: string; row: unknown }[] };
const PREVIOUS = 'previous-plan';

export async function startPlan(d: PlanDraft, opts: { replaceMeals: boolean }): Promise<Undo> {
  const settings = await getSettings();
  const [oldDays, oldMeals] = await Promise.all([db.programDays.toArray(), db.savedMeals.toArray()]);
  const snap: Snapshot = { name: settings.planName, rows: [] };
  const keep = (table: SyncedTable, id: string, row: unknown) => snap.rows.push({ table, id, row });

  keep('settings', 'settings', settings);
  for (const x of oldDays) keep('programDays', x.id, x);
  const days = d.days.map((x) => ({ ...x, id: uid() }));
  for (const x of days) keep('programDays', x.id, undefined);

  const used = d.days.flatMap((x) => x.items.map((i) => i.exerciseId));
  await ensureExercises(used, d.exercises);
  await remove('programDays', oldDays.map((x) => x.id));
  if (days.length) await saveMany('programDays', days);

  // recipes written for this plan
  for (const r of d.recipes.filter((x) => x.isNew)) {
    keep('recipes', r.recipe.id, undefined);
    await save('recipes', r.recipe);
  }
  // first cooking sessions; the portions are split over them
  const dates = d.recipes.length ? nextDates(d.cookDays) : [];
  for (const [i, date] of dates.entries()) {
    const mine = d.recipes.filter((_, n) => (d.recipes.length >= dates.length ? n % dates.length === i : n === i % d.recipes.length));
    const share = d.recipes.length >= dates.length ? 1 : dates.filter((_, n) => n % d.recipes.length === i % d.recipes.length).length;
    if (!mine.length) continue;
    keep('mealPlans', date, await db.mealPlans.get(date));
    await save('mealPlans', { id: date, date, checked: [], items: mine.map((r) => ({ recipeId: r.recipe.id, portions: Math.max(1, Math.round(r.portions / share)) })) });
  }
  if (d.meals.length) {
    const replaced = opts.replaceMeals ? oldMeals : oldMeals.filter((m) => d.meals.some((x) => x.name.toLowerCase() === m.name.toLowerCase()));
    for (const m of replaced) keep('savedMeals', m.id, m);
    if (replaced.length) await remove('savedMeals', replaced.map((m) => m.id));
    const top = Math.max(0, ...oldMeals.map((m) => m.order));
    for (const [i, m] of d.meals.entries()) {
      const id = uid();
      keep('savedMeals', id, undefined);
      await save('savedMeals', { id, name: m.name, slot: m.slot, nutrients: m.nutrients, description: m.description, order: top + i + 1 });
    }
  }

  await save('settings', {
    ...settings,
    goal: d.goal, equipment: d.equipment, planName: d.name, programStartDate: today(), runSchedule: d.runs, runOverrides: {}, deloadWeek: undefined, snoozed: {},
    kcalTarget: d.kcalTarget, proteinGPerKg: settings.proteinLocked ? settings.proteinGPerKg : d.proteinGPerKg, stepGoal: d.stepGoal,
    cookDays: d.cookDays.length ? d.cookDays : settings.cookDays,
  });
  await setMeta(PREVIOUS, snap);
  return restorePrevious;
}

export const previousPlan = () => getMeta<Snapshot | null>(PREVIOUS, null);

/** Back to exactly what was there before the last plan was started. Logged workouts and food stay. */
export async function restorePrevious(): Promise<void> {
  const snap = await previousPlan();
  if (!snap) return;
  for (const { table, id, row } of snap.rows) {
    if (table === 'settings') {
      // only the plan's own fields: other settings may have changed since
      const old = row as Awaited<ReturnType<typeof getSettings>>;
      await save('settings', {
        ...(await getSettings()),
        goal: old.goal, equipment: old.equipment, planName: old.planName, programStartDate: old.programStartDate, runSchedule: old.runSchedule, runOverrides: old.runOverrides,
        kcalTarget: old.kcalTarget, proteinGPerKg: old.proteinGPerKg, stepGoal: old.stepGoal, cookDays: old.cookDays,
      });
    } else if (row) await save(table, row as never);
    else await remove(table, id);
  }
  await setMeta(PREVIOUS, null);
}
