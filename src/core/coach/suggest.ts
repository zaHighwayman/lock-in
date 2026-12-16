// The proactive part of the coach: looks at the data and proposes specific changes, each with a reason.
// Plain rules, so it works offline, costs nothing and gives the same answer every time.
import { inSentence, muscleLabel } from '../catalog';
import { addDays, diffDays, weekday, weekStart } from '../dates';
import { num } from '../format';
import { estimateMaintenance, kcalForGoal, measuredMaintenance } from '../energy';
import type { Exercise, MealPlan, MealPrepBatch, MuscleGroup, ProgramDay, Recipe } from '../model';
import { avg7 } from '../rules/bodycomp';
import { detectStall, isDeloadWeek, suggestNext, workingWeight } from '../rules/lifting';
import { dayTotals, proteinTarget } from '../rules/nutrition';
import { dayMinutes, SETS_GOOD, SETS_LOW, weeklySets, type Lookup } from '../volume';
import { buildWeek, exerciseHistories, type CoachData } from './weekly';

export interface CoachAction {
  type: string;
  args: Record<string, unknown>;
}

export interface Suggestion {
  /** stable, so a suggestion put aside stays away */
  id: string;
  area: 'training' | 'food' | 'recovery' | 'running' | 'habits';
  /** 1 = act today … 5 = whenever */
  priority: number;
  title: string;
  why: string;
  evidence?: string[];
  action?: CoachAction;
  actionLabel?: string;
  link?: { to: string; label: string };
  /** how long "Not now" hides it */
  snoozeDays: number;
}

export interface SuggestInput {
  data: CoachData;
  days: ProgramDay[];
  lookup: Lookup;
  pool: Exercise[];
  today: string;
  batches: MealPrepBatch[];
  recipes: Recipe[];
  mealPlans: MealPlan[];
}

const kg = (n: number) => `${+n.toFixed(2)} kg`;
const list = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

export function suggestions(input: SuggestInput): Suggestion[] {
  const { data, days, lookup, pool, today: d } = input;
  const s = data.settings;
  const out: Suggestion[] = [];
  const week = buildWeek(data, d);
  const flag = (rule: number) => week.flags.find((f) => f.rule === rule && f.level === 'warn');
  const hist = exerciseHistories(data.sessions, data.sets);
  const lowRecovery = !!flag(15);
  const deloadNow = s.deloadWeek === weekStart(d) || isDeloadWeek(s.programStartDate, d, s.deloadEvery);
  const doneDays = new Set(data.sessions.filter((x) => x.endedAt).map((x) => `${x.date}|${x.programDayId}`));

  // ---- the next workout: heavier weights
  const upcoming = [0, 1, 2, 3, 4, 5, 6]
    .map((i) => ({ date: addDays(d, i), day: days.find((x) => x.weekday === weekday(addDays(d, i))) }))
    .find((x) => x.day && !doneDays.has(`${x.date}|${x.day.id}`));
  if (upcoming?.day && !deloadNow) {
    const ups: string[] = [];
    for (const it of upcoming.day.items) {
      const ex = lookup(it.exerciseId);
      const h = hist.get(it.exerciseId);
      if (!ex || !h?.length) continue;
      const n = suggestNext(h, { sets: it.sets, repMin: it.repMin, repMax: it.repMax, increment: ex.increment });
      if ((n.kind === 'increase' || n.kind === 'add-load') && n.weight > workingWeight(h[h.length - 1].sets)) ups.push(`${ex.name} ${kg(n.weight)}`);
    }
    if (ups.length) {
      const when = diffDays(upcoming.date, d) === 0 ? 'today' : diffDays(upcoming.date, d) === 1 ? 'tomorrow' : 'next time';
      out.push({
        id: `heavier:${upcoming.date}:${upcoming.day.id}`, area: 'training', priority: when === 'today' ? 1 : 3, snoozeDays: 7,
        title: ups.length === 1 ? `Go heavier ${when}: ${ups[0]}` : `Go heavier on ${ups.length} lifts ${when}`,
        why: `You reached the top of the rep range on every set. ${ups.length > 1 ? `${list(ups)}. ` : ''}The new ${ups.length > 1 ? 'weights are' : 'weight is'} already filled in.`,
        evidence: ['progression'],
      });
    }
  }

  // ---- fatigue: an easier week
  const worn = !!flag(17) || (lowRecovery && (week.input.lifting.shareOfLiftsDropping ?? 0) >= 0.3);
  if (worn && !deloadNow && s.deloadWeek !== addDays(weekStart(d), 7)) {
    out.push({
      id: `deload:${weekStart(d)}`, area: 'recovery', priority: 1, snoozeDays: 7,
      title: 'Take an easier week', why: 'Several lifts are going down and your recovery is low. Same exercises, half the sets, lighter weights, easy runs.',
      evidence: ['deload', 'sleep'], action: { type: 'start_deload', args: { week: weekday(d) <= 4 ? 'this' : 'next' } }, actionLabel: weekday(d) <= 4 ? 'Start now' : 'Start Monday',
    });
  }

  // ---- low recovery and a hard run coming
  for (const i of [0, 1]) {
    const date = addDays(d, i);
    const run = s.runOverrides?.[date]?.run ?? s.runSchedule[String(weekday(date))]?.run;
    if (!lowRecovery || deloadNow || (run !== 'intervals' && run !== 'benchmark') || data.runs.some((r) => r.date === date)) continue;
    out.push({
      id: `easyrun:${date}`, area: 'running', priority: 1, snoozeDays: 1,
      title: `Make ${i === 0 ? "today's" : "tomorrow's"} hard run an easy one`, why: flag(15)?.detail ?? 'Your recovery is below normal.',
      evidence: ['sleep'], action: { type: 'run_override', args: { date, run: 'easy' } }, actionLabel: 'Make it easy',
    });
    break;
  }

  // ---- stalled lifts (at most two at once)
  const sets = weeklySets(days, lookup);
  let stalls = 0;
  for (const day of days) {
    for (const it of day.items) {
      const ex = lookup(it.exerciseId);
      const h = hist.get(it.exerciseId);
      if (!ex || !h || stalls >= 2 || deloadNow || worn || out.some((x) => x.id === `stall:${ex.id}`) || !detectStall(h)) continue;
      if (diffDays(d, h[h.length - 1].date) > 21) continue;
      stalls++;
      const base = { id: `stall:${ex.id}`, area: 'training' as const, priority: 2, snoozeDays: 14 };
      const total = Math.round(sets.get(ex.muscleGroup) ?? 0);
      if (lowRecovery || flag(16)) {
        out.push({ ...base, title: `${ex.name} has stalled. Sleep first`, why: 'No progress in 3 sessions, and your sleep or recovery is down. Keep the weight and fix that before changing the plan.', evidence: ['sleep', 'sleep-more'] });
      } else if (total < 12 && it.sets < 5) {
        out.push({ ...base, title: `Add a set of ${inSentence(ex.name)}`, why: `No progress in 3 sessions, you are recovering well, and ${muscleLabel(ex.muscleGroup).toLowerCase()} only gets about ${total} sets a week.`, evidence: ['volume'], action: { type: 'set_exercise', args: { day: day.id, exercise: ex.id, sets: it.sets + 1 } }, actionLabel: `Make it ${it.sets + 1} sets` });
      } else {
        const alt = variation(ex, day, days, pool);
        if (alt) out.push({ ...base, title: `Swap ${inSentence(ex.name)} for ${inSentence(alt.name)}`, why: 'No progress in 3 sessions with enough sets and decent recovery. A similar exercise often gets things moving.', evidence: ['variation'], action: { type: 'swap_exercise', args: { day: day.id, from: ex.id, to: alt.id } }, actionLabel: 'Swap it' });
      }
    }
  }

  // ---- a muscle the plan barely trains
  if (days.length >= 2 && data.sessions.length >= 3) {
    const main: MuscleGroup[] = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'biceps', 'triceps'];
    const low = main.filter((m) => (sets.get(m) ?? 0) < SETS_LOW).sort((a, b) => (sets.get(a) ?? 0) - (sets.get(b) ?? 0))[0];
    const day = [...days].sort((a, b) => dayMinutes(a.items, lookup) - dayMinutes(b.items, lookup))[0];
    const ex = low && pool.find((e) => e.muscleGroup === low && !e.archived && !days.some((x) => x.items.some((i) => i.exerciseId === e.id)) && usable(e, s.equipment));
    if (low && ex && day) {
      const have = Math.round(sets.get(low) ?? 0);
      out.push({
        id: `lowvol:${low}`, area: 'training', priority: 3, snoozeDays: 30,
        title: `Your plan is light on ${muscleLabel(low).toLowerCase()}`, why: `It gets about ${have} ${have === 1 ? 'set' : 'sets'} a week. Around ${SETS_GOOD} or more tends to grow better. ${day.name} has the most room.`,
        evidence: ['volume'], action: { type: 'add_exercise', args: { day: day.id, exercise: ex.id, sets: 3 } }, actionLabel: `Add ${inSentence(ex.name)}`,
      });
    }
  }

  // ---- food: eat more or less
  const weights = data.body.filter((b) => b.weightKg !== undefined).map((b) => ({ date: b.date, value: b.weightKg! }));
  const now = avg7(weights, d) ?? weights[weights.length - 1]?.value ?? null;
  const food = data.food.filter((f) => f.date < d);
  const perDay = [...new Set(food.map((f) => f.date))].map((date) => ({ date, ...dayTotals(food.filter((f) => f.date === date)) }));
  const measured = measuredMaintenance(perDay, weights, d);
  const body = week.flags.find((f) => f.area === 'body' && f.kcalDelta);
  if (body?.kcalDelta) {
    const current = s.kcalTarget ?? (now ? estimateMaintenance(s, now, days.length, week.input.activity.avgSteps) : null);
    const more = body.kcalDelta > 0;
    const goalNote = s.goal === 'recomp' ? 'You want to hold your weight' : s.goal === 'cut' ? 'You want to lose slowly' : 'You want to gain slowly';
    out.push({
      id: `kcal:${body.rule}:${weekStart(d)}`, area: 'food', priority: 2, snoozeDays: 7,
      title: more ? `Eat about ${body.kcalDelta} kcal more a day` : `Eat about ${-body.kcalDelta} kcal less a day`,
      why: `${body.title}. ${goalNote}, so ${more ? 'add a carb portion at dinner' : 'trim the carbs at dinner a little'}. Keep every meal and your protein.`,
      evidence: [s.goal === 'lean-bulk' ? 'surplus' : 'deficit'],
      ...(current ? { action: { type: 'set_targets', args: { kcalTarget: Math.round((current + body.kcalDelta) / 50) * 50 } }, actionLabel: `Set ${num(Math.round((current + body.kcalDelta) / 50) * 50)} kcal` } : {}),
    });
  } else if (measured && now && s.kcalTarget) {
    const ideal = kcalForGoal(s.goal, measured.kcal, s, now);
    if (Math.abs(ideal - s.kcalTarget) >= 200) {
      out.push({
        id: `tdee:${weekStart(d)}`, area: 'food', priority: 3, snoozeDays: 14, title: `Change your calories to ${num(ideal)}`,
        why: `From ${measured.days} logged days and your weight, you burn about ${num(measured.kcal)} kcal a day. That is more accurate than the formula your target started from.`,
        action: { type: 'set_targets', args: { kcalTarget: ideal } }, actionLabel: `Set ${num(ideal)} kcal`,
      });
    }
  }
  const recent = perDay.filter((x) => diffDays(d, x.date) <= 7 && x.kcal >= 1000);
  if (now && recent.length >= 4) {
    const target = proteinTarget(now, s.proteinGPerKg);
    const avg = recent.reduce((a, x) => a + x.protein, 0) / recent.length;
    if (avg < target * 0.85) {
      const gap = Math.round(target - avg);
      out.push({ id: `protein:${weekStart(d)}`, area: 'food', priority: 2, snoozeDays: 7, title: `You are about ${gap} g short on protein most days`, why: `Averaging ${Math.round(avg)} g against a target of ${target} g. One extra protein-rich snack or a bigger dinner portion covers it.`, evidence: ['protein'], link: { to: '/food', label: 'See your food' } });
    }
  }

  // ---- cooking: plan it before the day arrives
  for (const i of [0, 1, 2]) {
    const date = addDays(d, i);
    if (!s.cookDays.includes(weekday(date))) continue;
    if (input.mealPlans.some((p) => p.date === date && p.items.length) || input.batches.some((b) => b.cookedOn === date)) break;
    const left = input.batches.reduce((a, b) => a + Math.max(0, b.portionsMade - b.portionsEaten), 0);
    const lastCooked = new Map<string, string>();
    for (const b of input.batches) if ((lastCooked.get(b.recipeId) ?? '') < b.cookedOn) lastCooked.set(b.recipeId, b.cookedOn);
    const pick = input.recipes.filter((r) => !r.archived && r.rating !== -1).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (lastCooked.get(a.id) ?? '').localeCompare(lastCooked.get(b.id) ?? '')).slice(0, left >= 4 ? 1 : 2);
    if (!pick.length) break;
    out.push({
      id: `cook:${date}`, area: 'food', priority: i === 0 ? 1 : 2, snoozeDays: 3,
      title: `${i === 0 ? 'Cook today' : i === 1 ? 'Cook tomorrow' : 'Cooking in two days'}: ${list(pick.map((r) => r.name))}`,
      why: `${left === 0 ? 'Nothing cooked is left' : `${left} cooked ${left === 1 ? 'portion is' : 'portions are'} left`}. Accept and the shopping list is ready.`,
      action: { type: 'plan_cook', args: { date, recipes: pick.map((r) => ({ recipe: r.id, portions: r.servings })) } }, actionLabel: 'Plan it',
      link: { to: '/food?tab=prep', label: 'Choose others' },
    });
    break;
  }

  // ---- the plan doesn't fit real life
  if (days.length >= 2 && s.programStartDate && diffDays(d, s.programStartDate) >= 14) {
    let planned = 0;
    let done = 0;
    for (let i = 1; i <= 14; i++) {
      const date = addDays(d, -i);
      if (!days.some((x) => x.weekday === weekday(date))) continue;
      planned++;
      if (data.sessions.some((x) => x.date === date && x.endedAt)) done++;
    }
    if (planned >= 4 && done / planned <= 0.5) {
      const fit = Math.max(1, Math.round(done / 2));
      out.push({ id: `missed:${weekStart(d)}`, area: 'habits', priority: 2, snoozeDays: 14, title: 'Fit the plan to the week you actually have', why: `You did ${done} of ${planned} workouts in two weeks. A plan for ${Math.max(2, fit)} days that you finish beats ${days.length} that you don't.`, evidence: ['short-sessions', 'frequency'], link: { to: `/plan?days=${Math.max(2, fit)}`, label: 'Make it fit' } });
    }
  }

  // ---- steps and old settings
  const steps = week.input.activity;
  if (steps.daysWithData >= 4 && steps.avgSteps !== null && s.stepGoal > 7000 && steps.avgSteps < s.stepGoal * 0.6) {
    out.push({ id: 'steps-goal', area: 'habits', priority: 4, snoozeDays: 30, title: 'Try a step goal of 7,000', why: `You average ${steps.avgSteps.toLocaleString('en-GB')}. Most of the health benefit comes by about 7,000 a day.`, evidence: ['steps'], action: { type: 'set_targets', args: { stepGoal: 7000 } }, actionLabel: 'Set 7,000' });
  }
  if (s.deloadEvery > 0) {
    out.push({ id: 'auto-deload', area: 'recovery', priority: 5, snoozeDays: 90, title: 'Take easier weeks when you need them', why: `Right now you get one every ${s.deloadEvery} weeks whether you need it or not. Your coach can watch your lifts and recovery and suggest it at the right time instead.`, evidence: ['deload'], action: { type: 'set_targets', args: { deloadEvery: 0 } }, actionLabel: 'Switch' });
  }

  const hidden = (x: Suggestion) => (s.snoozed?.[x.id] ?? '') > d;
  return out.filter((x) => !hidden(x)).sort((a, b) => a.priority - b.priority);
}

const usable = (e: Exercise, eq: CoachData['settings']['equipment']) => eq === 'gym' || e.loadType === 'bodyweight' || (eq === 'dumbbells' && e.loadType === 'dumbbell');

/** A fair swap: alternatives the person set first, then the same movement with other equipment. */
export function variation(ex: Exercise, day: ProgramDay, days: ProgramDay[], pool: Exercise[]): Exercise | undefined {
  const inPlan = new Set(days.flatMap((x) => x.items.map((i) => i.exerciseId)));
  const alt = day.items.find((i) => i.exerciseId === ex.id)?.alternatives?.map((id) => pool.find((e) => e.id === id)).find((e) => e && !inPlan.has(e.id));
  if (alt) return alt;
  const ok = pool.filter((e) => e.id !== ex.id && !e.archived && !inPlan.has(e.id) && e.muscleGroup === ex.muscleGroup);
  return ok.find((e) => e.pattern === ex.pattern && e.loadType !== 'bodyweight') ?? ok.find((e) => e.pattern === ex.pattern) ?? ok[0];
}
