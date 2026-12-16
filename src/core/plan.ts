// Plans: what we ask, a rule-based first draft, and the checks every AI draft must pass before anyone sees it.
import { z } from 'zod';
import { findExercise, guessExercise, mergeExercises, type Pattern } from './catalog';
import { deficitAllowed, estimateMaintenance, kcalForGoal } from './energy';
import { evidenceById } from './evidence';
import type { Exercise, Food, Goal, LoadType, MealSlot, MuscleGroup, Nutrients, ProgramDay, ProgramItem, Profile, Recipe, RunPlanDay, Settings } from './model';
import { checkText, forbiddenIngredient, maxDeficit } from './rules/guardrails';
import { matchFood } from './foodmatch';
import { simpleMeals } from './meals';
import { perPortion } from './rules/nutrition';
import { dayMinutes, weeklySets, type Lookup } from './volume';

export interface PlanIntake {
  prompt: string;
  goal: Goal;
  experience: 'new' | 'some' | 'years';
  weekdays: number[];
  minutes: number;
  equipment: Settings['equipment'];
  focus: MuscleGroup[];
  /** injuries or movements to leave out */
  avoid: string;
  runs: number;
  runGoal: string;
  /** cooking sessions a week; 0 = no meals in the plan */
  cookSessions: number;
  /** cooked portions needed per week */
  portions: number;
  food: string;
}

export interface DraftRecipe {
  key: string;
  recipe: Omit<Recipe, 'updatedAt'>;
  portions: number;
  isNew: boolean;
}
export interface DraftMeal {
  key: string;
  name: string;
  slot: MealSlot;
  nutrients: Nutrients;
  description?: string;
}

export interface PlanDraft {
  name: string;
  summary: string;
  goal: Goal;
  equipment: Settings['equipment'];
  days: ProgramDay[];
  /** exercises the plan invents that are in neither the person's list nor the catalogue */
  exercises: Exercise[];
  runs: Record<string, RunPlanDay>;
  kcalTarget: number | null;
  proteinGPerKg: number;
  stepGoal: number;
  cookDays: number[];
  recipes: DraftRecipe[];
  meals: DraftMeal[];
  reasons: { text: string; evidence: string[] }[];
  /** notes from the checks, e.g. something that was removed */
  notes: string[];
}

export interface PlanContext {
  profile: Profile;
  kg: number;
  steps: number | null;
  own: Exercise[];
  recipes: Recipe[];
  foods: Food[];
  stepGoal: number;
}

export const DEFAULT_WEEKDAYS: Record<number, number[]> = { 1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6] };

const PREFER: Record<Pattern, string[]> = {
  'h-press': ['bench-press', 'db-bench-press', 'machine-chest-press', 'push-up'],
  'i-press': ['incline-db-press', 'incline-machine-press', 'incline-bb-press', 'decline-push-up'],
  'v-press': ['db-shoulder-press', 'overhead-press', 'machine-shoulder-press', 'pike-push-up'],
  fly: ['cable-fly', 'pec-deck', 'db-fly'],
  'h-pull': ['chest-supported-row', 'seated-cable-row', 'barbell-row', 'db-row', 'inverted-row'],
  'v-pull': ['lat-pulldown', 'pull-up', 'chin-up', 'db-pullover'],
  squat: ['squat', 'leg-press', 'hack-squat', 'goblet-squat', 'bodyweight-squat'],
  lunge: ['bulgarian-split-squat', 'walking-lunge', 'step-up', 'bw-split-squat'],
  hinge: ['romanian-deadlift', 'db-rdl', 'back-extension', 'single-leg-rdl'],
  'knee-ext': ['leg-extension', 'step-up', 'bodyweight-squat'],
  'knee-flex': ['seated-leg-curl', 'leg-curl', 'nordic-curl'],
  glute: ['hip-thrust', 'hip-abduction', 'glute-bridge'],
  'side-delt': ['lateral-raise', 'cable-lateral-raise', 'machine-lateral-raise', 'pike-push-up'],
  'rear-delt': ['reverse-pec-deck', 'face-pull', 'rear-delt-fly', 'inverted-row'],
  curl: ['incline-db-curl', 'cable-curl', 'hammer-curl', 'barbell-curl', 'chin-up'],
  triceps: ['overhead-triceps-ext', 'triceps-pushdown', 'db-overhead-ext', 'close-grip-pushup'],
  calf: ['calf-raise', 'seated-calf-raise', 'bw-calf-raise'],
  core: ['cable-crunch', 'hanging-leg-raise', 'reverse-crunch', 'ab-wheel'],
};

const FOCUS_PATTERN: Record<MuscleGroup, Pattern[]> = {
  chest: ['i-press', 'fly'], back: ['v-pull', 'h-pull'], shoulders: ['side-delt', 'rear-delt'], biceps: ['curl'], triceps: ['triceps'],
  quads: ['knee-ext', 'lunge'], hamstrings: ['knee-flex', 'hinge'], glutes: ['glute'], calves: ['calf'], core: ['core'],
};

const DAYS: Record<string, { name: string; p: Pattern[] }> = {
  fa: { name: 'Full body A', p: ['squat', 'h-press', 'h-pull', 'side-delt', 'knee-flex', 'curl', 'triceps'] },
  fb: { name: 'Full body B', p: ['hinge', 'v-press', 'v-pull', 'knee-ext', 'triceps', 'calf', 'core'] },
  fc: { name: 'Full body C', p: ['lunge', 'i-press', 'h-pull', 'knee-flex', 'side-delt', 'curl', 'calf'] },
  ua: { name: 'Upper A', p: ['h-press', 'h-pull', 'v-press', 'v-pull', 'side-delt', 'triceps', 'curl'] },
  ub: { name: 'Upper B', p: ['i-press', 'v-pull', 'h-pull', 'fly', 'rear-delt', 'curl', 'triceps', 'side-delt'] },
  la: { name: 'Lower A', p: ['squat', 'hinge', 'knee-ext', 'knee-flex', 'calf', 'core'] },
  lb: { name: 'Lower B', p: ['hinge', 'lunge', 'knee-flex', 'knee-ext', 'calf', 'core'] },
  push: { name: 'Push', p: ['h-press', 'v-press', 'i-press', 'side-delt', 'triceps', 'fly'] },
  pull: { name: 'Pull', p: ['v-pull', 'h-pull', 'rear-delt', 'curl', 'h-pull', 'curl'] },
  legs: { name: 'Legs', p: ['squat', 'hinge', 'knee-ext', 'knee-flex', 'calf', 'core'] },
};
const SPLITS: Record<number, string[]> = {
  1: ['fa'], 2: ['fa', 'fb'], 3: ['fa', 'fb', 'fc'], 4: ['ua', 'la', 'ub', 'lb'], 5: ['ua', 'la', 'push', 'pull', 'legs'], 6: ['push', 'pull', 'legs', 'push', 'pull', 'legs'],
};
const LEG_DAYS = /lower|legs|full/i;

const ALLOWED: Record<Settings['equipment'], LoadType[]> = {
  gym: ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'], dumbbells: ['dumbbell', 'bodyweight'], bodyweight: ['bodyweight'],
};

/** Movements to steer away from for a sore area. A preference, not medical advice. */
function avoided(text: string): (e: Exercise) => boolean {
  const t = text.toLowerCase();
  const tests: ((e: Exercise) => boolean)[] = [];
  if (/knee|polv/.test(t)) tests.push((e) => ['squat', 'lunge', 'knee-ext'].includes(e.pattern ?? '') && e.id !== 'leg-press');
  if (/shoulder|olkap/.test(t)) tests.push((e) => e.pattern === 'v-press' || e.id === 'dips' || e.id === 'bench-press');
  if (/back|selk|spine/.test(t)) tests.push((e) => ['barbell-row', 'deadlift', 'romanian-deadlift', 'squat', 'front-squat'].includes(e.id));
  if (/elbow|kyyn/.test(t)) tests.push((e) => ['skull-crusher', 'overhead-triceps-ext', 'dips'].includes(e.id));
  if (/wrist|rante/.test(t)) tests.push((e) => ['barbell-curl', 'push-up', 'front-squat'].includes(e.id));
  for (const w of t.split(/[,;.\n]| and | or /).map((x) => x.replace(/\b(no|not|avoid|without|hate|don't like)\b/g, '').trim()).filter((x) => x.length > 3)) {
    tests.push((e) => e.name.toLowerCase().includes(w));
  }
  return (e) => tests.some((f) => f(e));
}

const MEAT = /chicken|beef|pork|turkey|salmon|fish|tuna|mince|ham|bacon|shrimp|meatball/i;
function fitsDiet(r: Pick<Recipe, 'name' | 'ingredients'>, food: string): boolean {
  const t = food.toLowerCase();
  const all = [r.name, ...r.ingredients.map((i) => i.name)].join(' ');
  if (/vegan/.test(t) && (MEAT.test(all) || /\begg|milk|quark|skyr|cheese|yog/i.test(all))) return false;
  if (/vegetarian|no meat/.test(t) && MEAT.test(all)) return false;
  for (const m of t.matchAll(/\b(?:no|without|allergic to|hate|avoid)\s+([a-zäö]{3,})/g)) if (all.toLowerCase().includes(m[1].replace(/s$/, ''))) return false;
  return true;
}

let seq = 0;
const key = (p: string) => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** A complete plan from rules alone. */
export function draftPlan(q: PlanIntake, ctx: PlanContext): PlanDraft {
  const pool = mergeExercises(ctx.own).filter((e) => !e.archived && ALLOWED[q.equipment].includes(e.loadType));
  const byId = new Map(pool.map((e) => [e.id, e]));
  const lookup: Lookup = (id) => byId.get(id);
  const skip = avoided(q.avoid);
  const weekdays = [...new Set(q.weekdays)].sort((a, b) => a - b).slice(0, 6);
  const split = SPLITS[Math.max(1, weekdays.length)];
  const used = new Map<string, number>();

  const choose = (p: Pattern, taken: Set<string>): Exercise | undefined => {
    const options = [...PREFER[p].map((id) => byId.get(id)).filter((e): e is Exercise => !!e), ...pool.filter((e) => e.pattern === p && !PREFER[p].includes(e.id))];
    const ok = options.filter((e) => !taken.has(e.id) && !skip(e) && !(q.experience === 'new' && ['nordic-curl', 'ab-wheel'].includes(e.id)));
    // the same lift twice a week is fine for big lifts; small ones rotate
    return ok.sort((a, b) => (used.get(a.id) ?? 0) - (used.get(b.id) ?? 0))[0];
  };
  const item = (e: Exercise, sets: number): ProgramItem => ({ exerciseId: e.id, sets, repMin: e.repMin, repMax: e.repMax });

  const days: ProgramDay[] = weekdays.map((weekday, i) => {
    const t = DAYS[split[i]];
    const taken = new Set<string>();
    const items: ProgramItem[] = [];
    for (const p of t.p) {
      const e = choose(p, taken);
      if (!e) continue;
      taken.add(e.id);
      used.set(e.id, (used.get(e.id) ?? 0) + 1);
      items.push(item(e, q.experience === 'new' ? 2 : e.kind === 'compound' ? 3 : 2));
    }
    const twin = split.indexOf(split[i]) !== i;
    return { id: key('day'), updatedAt: 0, weekday, name: twin ? `${t.name} 2` : split.filter((s) => s === split[i]).length > 1 ? `${t.name} 1` : t.name, items };
  });

  // focus muscles: bring each to about 12 sets, on the days that have most room
  for (const m of q.focus) {
    for (let guard = 0; guard < 8 && (weeklySets(days, lookup).get(m) ?? 0) < 12; guard++) {
      const day = [...days].sort((a, b) => dayMinutes(a.items, lookup) - dayMinutes(b.items, lookup) || directSets(a, m, lookup) - directSets(b, m, lookup))[0];
      if (!day) break;
      const same = day.items.find((it) => lookup(it.exerciseId)?.muscleGroup === m && it.sets < 4);
      if (same) same.sets += 1;
      else {
        const e = FOCUS_PATTERN[m].map((p) => choose(p, new Set(day.items.map((x) => x.exerciseId)))).find(Boolean);
        if (!e) break;
        used.set(e.id, (used.get(e.id) ?? 0) + 1);
        day.items.push(item(e, 2));
      }
    }
  }
  for (const d of days) fitTime(d, q.minutes, q.focus, lookup);

  const runs = planRuns(q.runs, days);
  const locked = ctx.profile.proteinLocked;
  const maintenance = estimateMaintenance(ctx.profile, ctx.kg, days.length + q.runs, ctx.steps);
  const { recipes, cookDays } = pickRecipes(q, ctx);
  const kcalTarget = kcalForGoal(q.goal, maintenance, ctx.profile, ctx.kg);
  const proteinGPerKg = locked ? ctx.profile.proteinGPerKg : q.goal === 'cut' ? 1.8 : 1.6;
  const notes: string[] = [];
  let meals: DraftMeal[] = q.cookSessions > 0 ? simpleMeals({ kcal: kcalTarget, protein: proteinGPerKg * ctx.kg, locked }, recipes[0] ? perPortion(recipes[0].recipe) : null, `${q.food} ${ctx.profile.dietNotes}`, ctx.foods).map((m) => ({ key: key('meal'), ...m })) : [];
  const dayProtein = meals.reduce((a, m) => a + m.nutrients.protein, recipes[0] ? perPortion(recipes[0].recipe).protein : 0);
  if (locked && dayProtein > proteinGPerKg * ctx.kg * 1.2) {
    meals = [];
    notes.push('No everyday meals are suggested, because none fit inside your fixed protein amount. You can add your own under Food.');
  }
  const reasons: PlanDraft['reasons'] = [
    { text: `${days.length} ${days.length === 1 ? 'workout' : 'workouts'} a week, so each muscle is trained ${days.length >= 4 || days.length === 2 || days.length === 3 ? 'about twice' : 'once'} and no single session gets too long.`, evidence: ['frequency', 'session-volume'] },
    { text: 'Most muscles land at a weekly number of sets that is known to work, with room to add later.', evidence: ['volume'] },
  ];
  if (q.runs > 0) reasons.push({ text: `${q.runs === 1 ? 'One easy run a week' : `${q.runs} runs a week, mostly easy`}, placed away from leg days where possible.`, evidence: ['concurrent', 'run-intensity'] });
  reasons.push(
    q.goal === 'cut'
      ? { text: 'A small calorie deficit, so you lose fat without giving up muscle.', evidence: ['deficit', 'protein'] }
      : q.goal === 'lean-bulk'
        ? { text: 'A small calorie surplus. Gaining faster mostly adds fat.', evidence: ['surplus', 'protein'] }
        : { text: 'Calories at maintenance, adjusted from your weight trend.', evidence: ['deficit', 'protein'] },
  );

  return {
    name: days.length ? `${days.length}-day ${split.includes('ua') ? 'upper/lower' : split.includes('push') ? 'push/pull/legs' : 'full body'}` : 'My plan',
    summary: `${days.length} ${days.length === 1 ? 'workout' : 'workouts'} of about ${q.minutes} minutes${q.runs ? `, ${q.runs} ${q.runs === 1 ? 'run' : 'runs'}` : ''}${recipes.length ? `, cooking ${['', 'once', 'twice', 'three times'][cookDays.length]} a week` : ''}.`,
    goal: q.goal, equipment: q.equipment, days, exercises: [], runs,
    kcalTarget,
    proteinGPerKg,
    stepGoal: ctx.steps !== null && ctx.steps >= 7000 ? Math.min(12000, Math.round(ctx.steps / 1000) * 1000) : 7000,
    cookDays, recipes, meals, reasons, notes,
  };
}

const directSets = (d: ProgramDay, m: MuscleGroup, l: Lookup) => d.items.reduce((a, it) => a + (l(it.exerciseId)?.muscleGroup === m ? it.sets : 0), 0);

/** Trim from the bottom of the workout until it fits, sparing the muscles that matter most to the person. */
function fitTime(d: ProgramDay, minutes: number, focus: MuscleGroup[], lookup: Lookup) {
  for (let guard = 0; guard < 30 && dayMinutes(d.items, lookup) > minutes + 5; guard++) {
    const spare = [...d.items].reverse();
    const notFocus = (it: ProgramItem) => !focus.includes(lookup(it.exerciseId)?.muscleGroup ?? 'core');
    const trim = spare.find((it) => it.sets > 2 && notFocus(it)) ?? spare.find((it) => it.sets > 2);
    if (trim) trim.sets -= 1;
    else if (d.items.length > 3) d.items.splice(d.items.indexOf(spare.find(notFocus) ?? spare[0]), 1);
    else break;
  }
}

export function planRuns(count: number, days: ProgramDay[]): Record<string, RunPlanDay> {
  const out: Record<string, RunPlanDay> = {};
  if (count <= 0) return out;
  const isLeg = (wd: number) => days.some((d) => d.weekday === wd && LEG_DAYS.test(d.name));
  const isGym = (wd: number) => days.some((d) => d.weekday === wd);
  const next = (wd: number) => (wd % 7) + 1;
  const prev = (wd: number) => ((wd + 5) % 7) + 1;
  const free = [1, 2, 3, 4, 5, 6, 7];
  const take = (score: (wd: number) => number, run: RunPlanDay['run']) => {
    const wd = [...free].sort((a, b) => score(b) - score(a) || a - b)[0];
    if (wd === undefined) return;
    free.splice(free.indexOf(wd), 1);
    out[String(wd)] = { run };
  };
  const spread = (wd: number) => -(out[String(next(wd))] ? 2 : 0) - (out[String(prev(wd))] ? 2 : 0);
  // the hard run first: not on, before, or right after legs
  if (count >= 2) take((wd) => (isLeg(wd) ? -6 : 0) + (isLeg(next(wd)) ? -4 : 0) + (isLeg(prev(wd)) ? -2 : 0) + (isGym(wd) ? -1 : 1), 'intervals');
  for (let i = count >= 2 ? 1 : 0; i < Math.min(7, count); i++) take((wd) => spread(wd) + (isGym(wd) ? 0 : 2) + (isLeg(wd) ? -1 : 0), 'easy');
  return out;
}

function pickRecipes(q: PlanIntake, ctx: PlanContext): { recipes: DraftRecipe[]; cookDays: number[] } {
  if (q.cookSessions <= 0 || q.portions <= 0) return { recipes: [], cookDays: [] };
  const cookDays = [[7], [7, 3], [7, 2, 4]][Math.min(3, q.cookSessions) - 1];
  const food = `${q.food} ${ctx.profile.dietNotes}`;
  const ok = ctx.recipes.filter((r) => !r.archived && r.rating !== -1 && fitsDiet(r, food)).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || Number(b.freezerFriendly) - Number(a.freezerFriendly));
  const n = Math.min(ok.length, q.portions > 4 ? 2 : 1);
  return { cookDays, recipes: ok.slice(0, n).map((r, i) => ({ key: r.id, recipe: r, isNew: false, portions: Math.ceil((q.portions - i) / n) })) };
}

// ---------- checking an AI draft ----------

const num = z.coerce.number().finite();
const RawPlan = z.object({
  name: z.string().catch(''),
  summary: z.string().catch(''),
  days: z.array(z.object({
    name: z.string().catch('Workout'),
    weekday: num.catch(0),
    exercises: z.array(z.object({ name: z.string(), sets: num.catch(3), repMin: num.nullish().catch(null), repMax: num.nullish().catch(null), reps: z.string().nullish().catch(null) })).catch([]),
  })).catch([]),
  runs: z.array(z.object({ weekday: num, type: z.string() })).catch([]),
  kcal: num.nullish().catch(null),
  recipes: z.array(z.object({
    name: z.string(), servings: num.catch(4), portions: num.nullish().catch(null), freezerFriendly: z.boolean().catch(true),
    ingredients: z.array(z.object({ name: z.string(), grams: num, per100: z.object({ kcal: num, protein: num, carbs: num, fat: num, sodiumMg: num.catch(0) }) })).catch([]),
    steps: z.array(z.string()).catch([]),
  })).catch([]),
  meals: z.array(z.object({ name: z.string(), slot: z.string().catch('snack'), kcal: num, protein: num, carbs: num.catch(0), fat: num.catch(0), saltG: num.catch(0), description: z.string().nullish().catch(null) })).catch([]),
  reasons: z.array(z.object({ text: z.string(), evidence: z.array(z.string()).catch([]) })).catch([]),
});

const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner', 'evening'];
const RUNS = ['easy', 'intervals', 'benchmark', 'optional-easy'];
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Turn whatever the AI returned into a safe, complete draft. Anything missing or unusable falls back to `base`.
 * Personal limits (locked protein, salt, deficit size) are applied here, whatever the AI wrote.
 */
export function checkPlan(raw: unknown, base: PlanDraft, ctx: PlanContext, allowedDays?: number[]): PlanDraft {
  const r = RawPlan.parse(raw ?? {});
  const known = [...mergeExercises(ctx.own), ...base.exercises];
  const invented: Exercise[] = [...base.exercises];
  const notes: string[] = [...base.notes];

  const days: ProgramDay[] = [];
  const takenDays = new Set<number>();
  for (const d of r.days.slice(0, 7)) {
    const items: ProgramItem[] = [];
    for (const x of d.exercises.slice(0, 12)) {
      if (!x.name.trim()) continue;
      let e = findExercise(x.name, [...known, ...invented]);
      if (!e) {
        e = guessExercise(x.name, key('ex'));
        invented.push(e);
      }
      if (items.some((i) => i.exerciseId === e.id)) continue;
      const parsed = x.reps?.match(/(\d+)\s*(?:[-–to]+\s*(\d+))?/);
      let lo = Math.round(x.repMin ?? (parsed ? Number(parsed[1]) : e.repMin));
      let hi = x.repMax ?? (parsed ? Number(parsed[2] ?? parsed[1]) : e.repMax);
      if (/amrap|max|as many/i.test(x.reps ?? '')) hi = null;
      lo = clamp(lo, 1, 30);
      items.push({ exerciseId: e.id, sets: clamp(Math.round(x.sets), 1, 6), repMin: lo, repMax: hi === null ? null : clamp(Math.round(hi), lo, 40) });
    }
    if (!items.length) continue;
    const free = [...(allowedDays ?? []), 1, 2, 3, 4, 5, 6, 7].filter((w) => !takenDays.has(w));
    const weekday = Number.isInteger(d.weekday) && d.weekday >= 1 && d.weekday <= 7 && !takenDays.has(d.weekday) ? d.weekday : free[0];
    takenDays.add(weekday);
    days.push({ id: key('day'), updatedAt: 0, name: d.name.trim().slice(0, 40) || 'Workout', weekday, items });
  }
  const useDays = days.length ? days.sort((a, b) => a.weekday - b.weekday) : base.days;
  if (!days.length && base.days.length) notes.push('The workouts come from the built-in planner because the draft had none.');

  const runs: Record<string, RunPlanDay> = {};
  for (const x of r.runs) {
    const t = x.type.toLowerCase();
    const run = RUNS.find((k) => k === t) ?? (/interval|tempo|hard|speed|threshold/.test(t) ? 'intervals' : /test|bench|time trial/.test(t) ? 'benchmark' : 'easy');
    if (x.weekday >= 1 && x.weekday <= 7) runs[String(Math.round(x.weekday))] = { run: run as RunPlanDay['run'] };
  }

  // calories: within the safe band around the estimate
  const p = ctx.profile;
  const sessions = useDays.length + Object.keys(runs).length;
  const maintenance = estimateMaintenance(p, ctx.kg, sessions, ctx.steps);
  const low = deficitAllowed(p, ctx.kg) ? maintenance - maxDeficit(base.goal, p.birthYear) : maintenance;
  const wanted = r.kcal && r.kcal > 800 ? r.kcal : base.kcalTarget ?? maintenance;
  const kcalTarget = Math.round(clamp(wanted, low, maintenance + 400) / 50) * 50;
  if (r.kcal && r.kcal > 800 && Math.abs(r.kcal - kcalTarget) >= 50) notes.push(`Calories adjusted from ${Math.round(r.kcal)} to ${kcalTarget} to stay in a safe range.`);

  const recipes: DraftRecipe[] = [];
  for (const x of r.recipes.slice(0, 5)) {
    const same = ctx.recipes.find((e) => e.name.toLowerCase() === x.name.trim().toLowerCase());
    if (same) {
      recipes.push({ key: same.id, recipe: same, portions: clamp(Math.round(x.portions ?? same.servings), 1, 14), isNew: false });
      continue;
    }
    const ingredients = [];
    for (const i of x.ingredients) {
      const bad = forbiddenIngredient(i.name, p.lowSodium);
      if (bad) {
        notes.push(`Left ${i.name.toLowerCase()} out of ${x.name}.`);
        continue;
      }
      const f = matchFood(i.name, ctx.foods);
      ingredients.push(f ? { name: f.name, grams: Math.round(i.grams), per100: f.per100, foodId: f.id, macroSource: 'library' as const } : { name: i.name, grams: Math.round(i.grams), per100: i.per100, macroSource: 'ai' as const });
    }
    if (ingredients.length < 2) continue;
    const id = key('recipe');
    recipes.push({
      key: id, isNew: true, portions: clamp(Math.round(x.portions ?? x.servings), 1, 14),
      recipe: {
        id, name: x.name.trim(), servings: clamp(Math.round(x.servings), 1, 12), ingredients, freezerFriendly: x.freezerFriendly, fridgeDays: x.freezerFriendly ? undefined : 3,
        steps: x.steps.filter((s) => s.trim() && !checkText(s, p).length), source: 'ai', rating: 0,
      },
    });
  }

  const meals: DraftMeal[] = r.meals.slice(0, 6).map((m) => ({
    key: key('meal'), name: m.name.trim().slice(0, 60), slot: (SLOTS.find((s) => s === m.slot.toLowerCase()) ?? 'snack') as MealSlot,
    nutrients: { kcal: clamp(Math.round(m.kcal), 0, 2500), protein: clamp(Math.round(m.protein), 0, 150), carbs: clamp(Math.round(m.carbs), 0, 400), fat: clamp(Math.round(m.fat), 0, 150), sodiumMg: clamp(Math.round(m.saltG * 400), 0, 4000) },
    description: m.description ?? undefined,
  }));

  // a protein amount set by a doctor holds for the suggested meals too
  const dinner = perPortion((recipes[0] ?? base.recipes[0])?.recipe ?? { ingredients: [], servings: 1 });
  const proteinDay = meals.reduce((a, m) => a + m.nutrients.protein, dinner.protein);
  const tooMuch = p.proteinLocked && meals.length > 0 && proteinDay > p.proteinGPerKg * ctx.kg * 1.15;
  if (tooMuch) notes.push('The suggested meals had more protein than your fixed amount, so they were left out or replaced.');

  const reasons = r.reasons
    .filter((x) => x.text.trim() && !checkText(x.text, p).length)
    .slice(0, 6)
    .map((x) => ({ text: x.text.trim(), evidence: x.evidence.map((e) => e.replace(/[[\]]/g, '').trim()).filter((e) => evidenceById(e)) }));
  const summary = r.summary.trim() && !checkText(r.summary, p).length ? r.summary.trim() : base.summary;

  return {
    ...base,
    name: r.name.trim().slice(0, 50) || base.name, summary, days: useDays,
    exercises: invented.filter((e) => useDays.some((d) => d.items.some((i) => i.exerciseId === e.id))),
    runs: r.runs.length ? runs : base.runs, kcalTarget,
    proteinGPerKg: p.proteinLocked ? p.proteinGPerKg : base.proteinGPerKg,
    recipes: recipes.length ? recipes : base.recipes, meals: meals.length && !tooMuch ? meals : base.meals,
    reasons: reasons.length ? reasons : base.reasons, notes,
  };
}

/** Short, human list of what changed between two drafts. */
export function planDiff(a: PlanDraft, b: PlanDraft, lookup: Lookup): string[] {
  const out: string[] = [];
  const n = (id: string) => lookup(id)?.name ?? 'an exercise';
  const WD = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  for (const d of b.days) {
    const o = a.days.find((x) => x.name === d.name) ?? a.days.find((x) => x.weekday === d.weekday);
    if (!o) {
      out.push(`New workout: ${d.name} (${WD[d.weekday]})`);
      continue;
    }
    if (o.name !== d.name) out.push(`${o.name} is now ${d.name}`);
    if (o.weekday !== d.weekday) out.push(`${d.name} moved to ${WD[d.weekday]}`);
    const oi = new Map(o.items.map((i) => [i.exerciseId, i]));
    const ni = new Map(d.items.map((i) => [i.exerciseId, i]));
    for (const [id, i] of ni) {
      const w = oi.get(id);
      if (!w) out.push(`${d.name}: added ${n(id)}`);
      else if (w.sets !== i.sets || w.repMin !== i.repMin || w.repMax !== i.repMax) out.push(`${d.name}: ${n(id)} now ${i.sets} × ${i.repMax === null ? 'max' : `${i.repMin}–${i.repMax}`}`);
    }
    for (const id of oi.keys()) if (!ni.has(id)) out.push(`${d.name}: removed ${n(id)}`);
  }
  for (const o of a.days) if (!b.days.some((d) => d.name === o.name || d.weekday === o.weekday)) out.push(`Removed ${o.name}`);
  if (a.kcalTarget !== b.kcalTarget) out.push(`Calories from ${a.kcalTarget ?? 'none'} to ${b.kcalTarget ?? 'none'}`);
  const runs = (p: PlanDraft) => Object.keys(p.runs).filter((k) => p.runs[k].run).length;
  if (runs(a) !== runs(b)) out.push(`Runs a week from ${runs(a)} to ${runs(b)}`);
  for (const r of b.recipes) if (!a.recipes.some((x) => x.recipe.name === r.recipe.name)) out.push(`Added recipe: ${r.recipe.name}`);
  for (const r of a.recipes) if (!b.recipes.some((x) => x.recipe.name === r.recipe.name)) out.push(`Removed recipe: ${r.recipe.name}`);
  return out;
}
