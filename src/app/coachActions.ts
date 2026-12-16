// Everything the coach can change. Rules and AI both go through this list, so whatever proposes a change,
// it is checked the same way, shown before it happens, and can be undone.
import { z } from 'zod';
import { num as fmt } from '../core/format';
import { estimateMaintenance, deficitAllowed } from '../core/energy';
import { findExercise, guessExercise, mergeExercises } from '../core/catalog';
import { addDays, parseDuration, today, WEEKDAYS, weekStart } from '../core/dates';
import type { Exercise, MealSlot, ProgramDay, Recipe, Settings } from '../core/model';
import { maxDeficit } from '../core/rules/guardrails';
import { avg7 } from '../core/rules/bodycomp';
import { remove, save, uid } from '../db/repo';
import { db, type SyncedTable, type TableTypes } from '../db/schema';
import { ensureExercises, getSettings, logFood } from './actions';

export interface Described {
  title: string;
  detail?: string;
}
export type Undo = () => Promise<void>;

interface Spec<T extends z.ZodTypeAny> {
  /** shown to the AI */
  doc: string;
  schema: T;
  describe: (a: z.infer<T>) => Promise<Described>;
  run: (a: z.infer<T>) => Promise<Undo | void>;
}
const spec = <T extends z.ZodTypeAny>(s: Spec<T>) => s as unknown as Spec<z.ZodTypeAny>;

/** Remember rows before a change and put them back exactly. */
export async function undoable(rows: [SyncedTable, string][], change: () => Promise<unknown>): Promise<Undo> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const t = (n: SyncedTable) => (db as any)[n] as import('dexie').Table<any, string>;
  const before = await Promise.all(rows.map(async ([n, id]) => [n, id, await t(n).get(id)] as const));
  await change();
  return async () => {
    for (const [n, id, row] of before) {
      if (row) await save(n, row as TableTypes[typeof n]);
      else await remove(n, id);
    }
  };
}

const fail = (m: string): never => {
  throw new Error(m);
};
const num = z.coerce.number().finite();
const reps = z.union([z.null(), num.min(1).max(50)]);

async function findDay(ref: string): Promise<ProgramDay> {
  const days = await db.programDays.toArray();
  const r = ref.trim().toLowerCase();
  const wd = WEEKDAYS.findIndex((w) => r.startsWith(w.toLowerCase())) + 1;
  return days.find((d) => d.id === ref) ?? days.find((d) => d.name.toLowerCase() === r) ?? days.find((d) => d.name.toLowerCase().includes(r)) ?? (wd ? days.find((d) => d.weekday === wd) : undefined) ?? fail(`There is no workout called "${ref}".`);
}
async function pool(): Promise<Exercise[]> {
  return mergeExercises(await db.exercises.toArray());
}
async function findEx(ref: string): Promise<Exercise | undefined> {
  const all = await pool();
  return all.find((e) => e.id === ref) ?? findExercise(ref, all);
}
async function inDay(day: ProgramDay, ref: string): Promise<Exercise> {
  const all = await pool();
  const mine = day.items.map((i) => all.find((e) => e.id === i.exerciseId)).filter((e): e is Exercise => !!e);
  return mine.find((e) => e.id === ref) ?? findExercise(ref, mine) ?? fail(`${day.name} has no "${ref}".`);
}
async function findRecipe(ref: string): Promise<Recipe> {
  const all = (await db.recipes.toArray()).filter((r) => !r.archived);
  const r = ref.trim().toLowerCase();
  return all.find((x) => x.id === ref) ?? all.find((x) => x.name.toLowerCase() === r) ?? all.find((x) => x.name.toLowerCase().includes(r)) ?? fail(`There is no recipe called "${ref}".`);
}
const range = (lo: number, hi: number | null) => (hi === null ? 'as many as you can' : lo === hi ? `${lo}` : `${lo}–${hi}`);
async function changeSettings(c: Partial<Settings>) {
  return undoable([['settings', 'settings']], async () => save('settings', { ...(await getSettings()), ...c }));
}
export async function currentKg(): Promise<number | null> {
  const rows = (await db.body.toArray()).filter((b) => b.weightKg).sort((a, b) => a.date.localeCompare(b.date));
  return avg7(rows.map((r) => ({ date: r.date, value: r.weightKg! })), today()) ?? rows[rows.length - 1]?.weightKg ?? null;
}

const RUN = z.enum(['easy', 'intervals', 'benchmark', 'optional-easy', 'none']);
const RUN_LABEL: Record<z.infer<typeof RUN>, string> = { easy: 'easy run', intervals: 'intervals', benchmark: 'test run', 'optional-easy': 'optional easy run', none: 'no run' };
const weekdayNo = z.union([num.int().min(1).max(7), z.string()]).transform((v, ctx) => {
  if (typeof v === 'number') return v;
  const i = WEEKDAYS.findIndex((w) => v.toLowerCase().startsWith(w.toLowerCase())) + 1;
  if (!i) ctx.addIssue({ code: 'custom', message: 'unknown weekday' });
  return i;
});
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const SLOT = z.enum(['breakfast', 'lunch', 'snack', 'dinner', 'evening']);

export const ACTIONS = {
  set_exercise: spec({
    doc: 'set_exercise {day, exercise, sets?, repMin?, repMax?}: change sets or reps. repMax null = as many as possible.',
    schema: z.object({ day: z.string(), exercise: z.string(), sets: num.int().min(1).max(8).optional(), repMin: num.int().min(1).max(50).optional(), repMax: reps.optional() }),
    async describe(a) {
      const d = await findDay(a.day);
      const e = await inDay(d, a.exercise);
      const it = d.items.find((i) => i.exerciseId === e.id)!;
      const n = { sets: a.sets ?? it.sets, lo: a.repMin ?? it.repMin, hi: a.repMax === undefined ? it.repMax : a.repMax };
      return { title: `${e.name}: ${n.sets} × ${range(n.lo, n.hi)}`, detail: `${d.name}, was ${it.sets} × ${range(it.repMin, it.repMax)}` };
    },
    async run(a) {
      const d = await findDay(a.day);
      const e = await inDay(d, a.exercise);
      return undoable([['programDays', d.id]], () =>
        save('programDays', { ...d, items: d.items.map((i) => (i.exerciseId === e.id ? { ...i, sets: a.sets ?? i.sets, repMin: a.repMin ?? i.repMin, repMax: a.repMax === undefined ? i.repMax : a.repMax } : i)) }));
    },
  }),
  add_exercise: spec({
    doc: 'add_exercise {day, exercise, sets?, repMin?, repMax?}: add an exercise to a workout. Unknown names are created.',
    schema: z.object({ day: z.string(), exercise: z.string().min(2), sets: num.int().min(1).max(8).default(3), repMin: num.int().min(1).max(50).optional(), repMax: reps.optional() }),
    async describe(a) {
      const d = await findDay(a.day);
      const e = (await findEx(a.exercise)) ?? guessExercise(a.exercise, 'new');
      if (d.items.some((i) => i.exerciseId === e.id)) fail(`${d.name} already has ${e.name}.`);
      return { title: `Add ${e.name} to ${d.name}`, detail: `${a.sets} × ${range(a.repMin ?? e.repMin, a.repMax === undefined ? e.repMax : a.repMax)}` };
    },
    async run(a) {
      const d = await findDay(a.day);
      const e = (await findEx(a.exercise)) ?? guessExercise(a.exercise, uid());
      await ensureExercises([e.id], [e]);
      return undoable([['programDays', d.id]], () =>
        save('programDays', { ...d, items: [...d.items, { exerciseId: e.id, sets: a.sets, repMin: a.repMin ?? e.repMin, repMax: a.repMax === undefined ? e.repMax : a.repMax }] }));
    },
  }),
  remove_exercise: spec({
    doc: 'remove_exercise {day, exercise}',
    schema: z.object({ day: z.string(), exercise: z.string() }),
    async describe(a) {
      const d = await findDay(a.day);
      return { title: `Remove ${(await inDay(d, a.exercise)).name} from ${d.name}` };
    },
    async run(a) {
      const d = await findDay(a.day);
      const e = await inDay(d, a.exercise);
      return undoable([['programDays', d.id]], () => save('programDays', { ...d, items: d.items.filter((i) => i.exerciseId !== e.id) }));
    },
  }),
  swap_exercise: spec({
    doc: 'swap_exercise {day, from, to}',
    schema: z.object({ day: z.string(), from: z.string(), to: z.string() }),
    async describe(a) {
      const d = await findDay(a.day);
      const from = await inDay(d, a.from);
      const to = (await findEx(a.to)) ?? guessExercise(a.to, 'new');
      return { title: `Swap ${from.name} for ${to.name}`, detail: d.name };
    },
    async run(a) {
      const d = await findDay(a.day);
      const from = await inDay(d, a.from);
      const to = (await findEx(a.to)) ?? guessExercise(a.to, uid());
      await ensureExercises([to.id], [to]);
      return undoable([['programDays', d.id]], () =>
        save('programDays', { ...d, items: d.items.map((i) => (i.exerciseId === from.id ? { ...i, exerciseId: to.id, repMin: to.repMin, repMax: to.repMax, alternatives: [...new Set([from.id, ...(i.alternatives ?? [])])].filter((x) => x !== to.id) } : i)) }));
    },
  }),
  move_day: spec({
    doc: 'move_day {day, weekday}: weekday 1 = Monday … 7 = Sunday',
    schema: z.object({ day: z.string(), weekday: weekdayNo }),
    async describe(a) {
      const d = await findDay(a.day);
      return { title: `Move ${d.name} to ${WEEKDAYS[a.weekday - 1]}`, detail: `Now on ${WEEKDAYS[d.weekday - 1]}` };
    },
    async run(a) {
      const d = await findDay(a.day);
      return undoable([['programDays', d.id]], () => save('programDays', { ...d, weekday: a.weekday }));
    },
  }),
  set_targets: spec({
    doc: 'set_targets {kcalTarget?, proteinGPerKg?, stepGoal?, goal?, deloadEvery?}: goal is recomp, lean-bulk or cut',
    schema: z.object({ kcalTarget: num.min(800).max(6000).optional(), proteinGPerKg: num.min(0.8).max(2.4).optional(), stepGoal: num.int().min(1000).max(40000).optional(), goal: z.enum(['recomp', 'lean-bulk', 'cut']).optional(), deloadEvery: num.int().min(0).max(12).optional() }),
    async describe(a) {
      const s = await getSettings();
      if (a.proteinGPerKg !== undefined && s.proteinLocked && a.proteinGPerKg !== s.proteinGPerKg) fail('Your protein target is locked in your profile, so the coach can\'t change it.');
      if (a.kcalTarget !== undefined) {
        const kg = await currentKg();
        if (!kg) fail('Log your weight first, so your calories can be set safely.');
        else {
          const runs = Object.values(s.runSchedule).filter((r) => r.run).length;
          const m = estimateMaintenance(s, kg, (await db.programDays.count()) + runs, null);
          const goal = a.goal ?? s.goal;
          // the formula can be 10 % off, so allow for that before refusing
          const floor = (m - (deficitAllowed(s, kg) ? maxDeficit(goal, s.birthYear) : 0)) * 0.9;
          if (a.kcalTarget < floor) fail(`${fmt(a.kcalTarget)} kcal is too low for you. It would cost muscle and energy.`);
        }
      }
      const parts: string[] = [];
      if (a.kcalTarget !== undefined) parts.push(`${fmt(a.kcalTarget)} kcal a day${s.kcalTarget ? ` (was ${s.kcalTarget})` : ''}`);
      if (a.proteinGPerKg !== undefined) parts.push(`${a.proteinGPerKg} g/kg protein`);
      if (a.stepGoal !== undefined) parts.push(`${fmt(a.stepGoal)} steps`);
      if (a.goal) parts.push({ recomp: 'Goal: recomp', 'lean-bulk': 'Goal: lean bulk', cut: 'Goal: lose fat' }[a.goal]);
      if (a.deloadEvery !== undefined) parts.push(a.deloadEvery === 0 ? 'Easier weeks only when needed' : `Easier week every ${a.deloadEvery} weeks`);
      return parts.length ? { title: parts.join(', ') } : fail('Nothing to change.');
    },
    run: (a) => changeSettings({ ...a, ...(a.kcalTarget !== undefined ? { kcalTarget: Math.round(a.kcalTarget) } : {}) }),
  }),
  set_run: spec({
    doc: 'set_run {weekday, run}: weekly running. run is easy, intervals, benchmark, optional-easy or none',
    schema: z.object({ weekday: weekdayNo, run: RUN }),
    describe: async (a) => ({ title: `${WEEKDAYS[a.weekday - 1]}: ${RUN_LABEL[a.run]}`, detail: 'Every week' }),
    async run(a) {
      const s = await getSettings();
      return changeSettings({ runSchedule: { ...s.runSchedule, [String(a.weekday)]: a.run === 'none' ? {} : { run: a.run } } });
    },
  }),
  run_override: spec({
    doc: 'run_override {date, run}: change one day\'s run only',
    schema: z.object({ date, run: RUN }),
    describe: async (a) => ({ title: `${a.date === today() ? 'Today' : a.date}: ${RUN_LABEL[a.run]}`, detail: 'This day only' }),
    async run(a) {
      const s = await getSettings();
      const keep = Object.fromEntries(Object.entries(s.runOverrides ?? {}).filter(([d]) => d >= today()));
      return changeSettings({ runOverrides: { ...keep, [a.date]: a.run === 'none' ? {} : { run: a.run } } });
    },
  }),
  start_deload: spec({
    doc: 'start_deload {week}: an easier week, "this" or "next"',
    schema: z.object({ week: z.enum(['this', 'next']).default('this') }),
    describe: async (a) => ({ title: `Easier week ${a.week === 'this' ? 'now' : 'from Monday'}`, detail: 'Same exercises, half the sets, about 10 % lighter' }),
    run: (a) => changeSettings({ deloadWeek: addDays(weekStart(today()), a.week === 'this' ? 0 : 7) }),
  }),
  plan_cook: spec({
    doc: 'plan_cook {date, recipes: [{recipe, portions}]}: plan a cooking day; the shopping list follows',
    schema: z.object({ date, recipes: z.array(z.object({ recipe: z.string(), portions: num.int().min(1).max(20) })).min(1).max(4) }),
    async describe(a) {
      const names = await Promise.all(a.recipes.map(async (r: { recipe: string; portions: number }) => `${(await findRecipe(r.recipe)).name} × ${r.portions}`));
      return { title: `Cook on ${a.date === today() ? 'today' : a.date}`, detail: names.join(', ') };
    },
    async run(a) {
      const items = await Promise.all(a.recipes.map(async (r: { recipe: string; portions: number }) => ({ recipeId: (await findRecipe(r.recipe)).id, portions: r.portions })));
      return undoable([['mealPlans', a.date]], () => save('mealPlans', { id: a.date, date: a.date, items, checked: [] }));
    },
  }),
  log_food: spec({
    doc: 'log_food {name, kcal, protein, carbs, fat, saltG?, slot?, date?}: slot is breakfast, lunch, snack, dinner or evening',
    schema: z.object({ name: z.string().min(1), kcal: num.min(0).max(4000), protein: num.min(0).max(300), carbs: num.min(0).max(600).default(0), fat: num.min(0).max(300).default(0), saltG: num.min(0).max(20).default(0), slot: SLOT.default('snack'), date: date.optional() }),
    describe: async (a) => ({ title: `Log ${a.name}`, detail: `${fmt(a.kcal)} kcal, ${Math.round(a.protein)} g protein (estimate)` }),
    async run(a) {
      const row = await logFood({ date: a.date ?? today(), slot: a.slot as MealSlot, name: a.name, estimated: true, nutrients: { kcal: a.kcal, protein: a.protein, carbs: a.carbs, fat: a.fat, sodiumMg: a.saltG * 400 } });
      return () => remove('foodLog', row.id);
    },
  }),
  log_weight: spec({
    doc: 'log_weight {kg, date?}',
    schema: z.object({ kg: num.min(30).max(250), date: date.optional() }),
    describe: async (a) => ({ title: `Log weight ${a.kg} kg` }),
    run: (a) => undoable([['body', `w-${a.date ?? today()}`]], () => save('body', { id: `w-${a.date ?? today()}`, date: a.date ?? today(), weightKg: a.kg, source: 'manual' })),
  }),
  log_run: spec({
    doc: 'log_run {km, time, type?, date?}: time is mm:ss; type is easy, intervals, benchmark or other',
    schema: z.object({ km: num.min(0.2).max(100), time: z.string(), type: z.enum(['easy', 'intervals', 'benchmark', 'other']).default('easy'), date: date.optional() }),
    describe: async (a) => ((parseDuration(a.time) ?? 0) > 0 ? { title: `Log ${a.km} km in ${a.time}`, detail: RUN_LABEL[(a.type === 'other' ? 'easy' : a.type) as 'easy'] } : fail('The run needs a time like 25:30.')),
    async run(a) {
      const row = await save('runs', { id: uid(), date: a.date ?? today(), type: a.type, distanceKm: a.km, durationSec: parseDuration(a.time)! });
      return () => remove('runs', row.id);
    },
  }),
  add_workout: spec({
    doc: 'add_workout {name, weekday, exercises: [{exercise, sets, repMin?, repMax?}]}: a new workout in the week',
    schema: z.object({ name: z.string().min(1).max(40), weekday: weekdayNo, exercises: z.array(z.object({ exercise: z.string().min(2), sets: num.int().min(1).max(8).default(3), repMin: num.int().min(1).max(50).optional(), repMax: reps.optional() })).min(1).max(12) }),
    describe: async (a) => ({ title: `New workout: ${a.name}`, detail: `${WEEKDAYS[a.weekday - 1]}: ${a.exercises.map((e: { exercise: string; sets: number }) => `${e.exercise} × ${e.sets}`).join(', ')}` }),
    async run(a) {
      const made: Exercise[] = [];
      const items: ProgramDay['items'] = [];
      for (const x of a.exercises as { exercise: string; sets: number; repMin?: number; repMax?: number | null }[]) {
        let e = (await findEx(x.exercise)) ?? findExercise(x.exercise, made);
        if (!e) made.push((e = guessExercise(x.exercise, uid())));
        const id = e.id;
        if (!items.some((i) => i.exerciseId === id)) items.push({ exerciseId: id, sets: x.sets, repMin: x.repMin ?? e.repMin, repMax: x.repMax === undefined ? e.repMax : x.repMax });
      }
      await ensureExercises(items.map((i) => i.exerciseId), made);
      const id = uid();
      await save('programDays', { id, name: a.name, weekday: a.weekday, items });
      return () => remove('programDays', id);
    },
  }),
  remove_workout: spec({
    doc: 'remove_workout {day}: take a whole workout out of the week',
    schema: z.object({ day: z.string() }),
    describe: async (a) => ({ title: `Remove ${(await findDay(a.day)).name}`, detail: 'Workouts you have done stay in your history' }),
    async run(a) {
      const d = await findDay(a.day);
      return undoable([['programDays', d.id]], () => remove('programDays', d.id));
    },
  }),
  create_recipe: spec({
    doc: 'create_recipe {want, servings}: write a new recipe and save it. want describes the dish',
    schema: z.object({ want: z.string().min(3).max(300), servings: num.int().min(1).max(12).default(4) }),
    describe: async (a) => ({ title: 'Write a recipe', detail: `${a.want}, ${a.servings} portions` }),
    async run(a) {
      const s = await getSettings();
      const [{ getProvider }, { generateRecipe }, { tasteProfile }, recipes, feedback, pantry] = await Promise.all([import('../ai/provider'), import('../ai/tasks'), import('../core/coach/taste'), db.recipes.toArray(), db.recipeFeedback.toArray(), db.foods.toArray()]);
      const r = await generateRecipe(await getProvider(s), { want: a.want, servings: a.servings, proteinPerPortionG: 40, sodiumPerPortionMaxMg: s.lowSodium && s.sodiumCeilingMg ? Math.round(s.sodiumCeilingMg * 0.35) : null, tasteProfile: tasteProfile(recipes, feedback, s.foodPreferences), pantry, profile: s });
      const id = uid();
      await save('recipes', { ...r.recipe, id });
      return () => remove('recipes', id);
    },
  }),
  remember_food: spec({
    doc: 'remember_food {note}: remember a food they like, dislike or want more of, for recipes and plans',
    schema: z.object({ note: z.string().min(2).max(120) }),
    describe: async (a) => ({ title: 'Remember for recipes', detail: a.note }),
    async run(a) {
      const s = await getSettings();
      return changeSettings({ foodPreferences: [s.foodPreferences.trim(), a.note.trim()].filter(Boolean).join('\n') });
    },
  }),
} satisfies Record<string, Spec<z.ZodTypeAny>>;

export type ActionType = keyof typeof ACTIONS;
export const isAction = (t: string): t is ActionType => t in ACTIONS;

/** Check a proposed action and say in plain words what it would do. Throws a readable error if it can't be done. */
export async function describeAction(type: string, args: unknown): Promise<Described & { args: Record<string, unknown> }> {
  if (!isAction(type)) throw new Error('The coach proposed something this app can\'t do.');
  const parsed = ACTIONS[type].schema.safeParse(args);
  if (!parsed.success) throw new Error('The coach left out something needed for this change.');
  return { ...(await ACTIONS[type].describe(parsed.data)), args: parsed.data as Record<string, unknown> };
}

export async function runAction(type: string, args: unknown): Promise<{ described: Described; undo?: Undo }> {
  const d = await describeAction(type, args);
  const undo = await ACTIONS[type as ActionType].run(d.args);
  return { described: d, undo: undo ?? undefined };
}

export const actionDocs = () => Object.values(ACTIONS).map((a) => `- ${a.doc}`).join('\n');
