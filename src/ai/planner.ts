// The AI side of the plan builder: read the request, ask what's missing, draft, and change a draft on request.
// Everything it writes goes through checkPlan, so limits hold no matter what comes back.
import { z } from 'zod';
import { CATALOG } from '../core/catalog';
import { evidenceForPrompt } from '../core/evidence';
import type { Goal, MuscleGroup, Profile } from '../core/model';
import { checkPlan, DEFAULT_WEEKDAYS, type PlanContext, type PlanDraft, type PlanIntake } from '../core/plan';
import { age, constraintsText } from '../core/rules/guardrails';
import { perPortion } from '../core/rules/nutrition';
import type { Lookup } from '../core/volume';
import { parseJson, type LlmProvider } from './provider';

export interface PlanQuestion {
  question: string;
  options: string[];
}

const GOALS = ['recomp', 'lean-bulk', 'cut'] as const;
const MUSCLE = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'core'] as const;
const num = z.coerce.number().finite();
const opt = <T extends z.ZodTypeAny>(t: T) => t.nullish().catch(null);
const Interview = z.object({
  goal: opt(z.enum(GOALS)), experience: opt(z.enum(['new', 'some', 'years'])), gymDays: opt(num), weekdays: opt(z.array(num)), minutes: opt(num), equipment: opt(z.enum(['gym', 'dumbbells', 'bodyweight'])),
  focus: opt(z.array(z.string())), avoid: opt(z.string()), runs: opt(num), runGoal: opt(z.string()), cookSessions: opt(num), portions: opt(num), food: opt(z.string()),
  questions: z.array(z.object({ question: z.string().min(5), options: z.array(z.string()).catch([]) })).catch([]),
});

const who = (p: Profile, kg: number) => `${age(p.birthYear)} years old, ${p.sex === 'other' ? '' : `${p.sex}, `}${p.heightCm} cm, ${Math.round(kg)} kg`;

/** Fill in the answers from the request and come back with the few questions that would change the plan most. */
export async function interview(ai: LlmProvider, prompt: string, base: PlanIntake, ctx: PlanContext): Promise<{ intake: PlanIntake; questions: PlanQuestion[] }> {
  const system = `You prepare a training and meal plan interview. Read the request and return ONLY JSON:
{"goal":"recomp|lean-bulk|cut","experience":"new|some|years","gymDays":n,"weekdays":[1-7, 1=Monday],"minutes":n,"equipment":"gym|dumbbells|bodyweight","focus":[muscles],"avoid":"","runs":n per week,"runGoal":"","cookSessions":0-3 per week,"portions":n cooked portions per week,"food":"likes, dislikes, diet","questions":[{"question":"","options":["",""]}]}
Rules:
- Use null for anything the request does not say. Never guess.
- muscles: ${MUSCLE.join(', ')}.
- The app already asks about: goal, days, minutes, equipment, experience, focus, injuries, runs, cooking, portions, food likes. Do not repeat those.
- questions: at most 3 short extra questions whose answers would really change this plan, each with 2-4 short options. None if the request is clear.
- Never ask for names, addresses or medical history. Write in the language of the request.`;
  const reply = await ai.generate(system, [{ role: 'user', text: `Request: ${prompt}\nPerson: ${who(ctx.profile, ctx.kg)}` }], { json: true, temperature: 0.2 });
  const r = Interview.parse(parseJson(reply));
  const days = r.weekdays?.map(Math.round).filter((d) => d >= 1 && d <= 7);
  const intake: PlanIntake = {
    ...base,
    goal: (r.goal as Goal) ?? base.goal,
    experience: (r.experience as PlanIntake['experience']) ?? base.experience,
    weekdays: days?.length ? [...new Set(days)].sort() : r.gymDays && r.gymDays >= 1 ? DEFAULT_WEEKDAYS[Math.min(6, Math.round(r.gymDays))] : base.weekdays,
    minutes: r.minutes ? Math.min(120, Math.max(20, Math.round(r.minutes))) : base.minutes,
    equipment: (r.equipment as PlanIntake['equipment']) ?? base.equipment,
    focus: r.focus?.length ? (r.focus.map((f) => f.toLowerCase()).filter((f) => (MUSCLE as readonly string[]).includes(f)) as MuscleGroup[]) : base.focus,
    avoid: r.avoid || base.avoid,
    runs: r.runs !== null && r.runs !== undefined ? Math.min(6, Math.max(0, Math.round(r.runs))) : base.runs,
    runGoal: r.runGoal || base.runGoal,
    cookSessions: r.cookSessions !== null && r.cookSessions !== undefined ? Math.min(3, Math.max(0, Math.round(r.cookSessions))) : base.cookSessions,
    portions: r.portions ? Math.min(21, Math.max(1, Math.round(r.portions))) : base.portions,
    food: r.food || base.food,
  };
  return { intake, questions: r.questions.slice(0, 3).map((x) => ({ question: x.question, options: x.options.filter(Boolean).slice(0, 4) })) };
}

/** The draft in the same short shape the AI answers in. */
function compact(d: PlanDraft, lookup: Lookup) {
  return {
    name: d.name, summary: d.summary, goal: d.goal,
    days: d.days.map((x) => ({ name: x.name, weekday: x.weekday, exercises: x.items.map((i) => ({ name: lookup(i.exerciseId)?.name ?? '', sets: i.sets, repMin: i.repMin, repMax: i.repMax })) })),
    runs: Object.entries(d.runs).filter(([, r]) => r.run).map(([weekday, r]) => ({ weekday: Number(weekday), type: r.run })),
    kcal: d.kcalTarget, cookDays: d.cookDays,
    recipes: d.recipes.map((r) => ({ name: r.recipe.name, portions: r.portions })),
    meals: d.meals.map((m) => ({ name: m.name, slot: m.slot, kcal: m.nutrients.kcal, protein: m.nutrients.protein, carbs: m.nutrients.carbs, fat: m.nutrients.fat, saltG: Math.round(m.nutrients.sodiumMg / 40) / 10, description: m.description })),
  };
}

const SHAPE = `{"name":"short plan name","summary":"one sentence","goal":"recomp|lean-bulk|cut","days":[{"name":"","weekday":1-7,"exercises":[{"name":"","sets":n,"repMin":n,"repMax":n or null for as many as possible}]}],"runs":[{"weekday":n,"type":"easy|intervals|benchmark"}],"kcal":n,"cookDays":[n],"recipes":[{"name":"","servings":n,"portions":n per week,"freezerFriendly":bool,"ingredients":[{"name":"","grams":n for the whole recipe,"per100":{"kcal":n,"protein":n,"carbs":n,"fat":n,"sodiumMg":n}}],"steps":[""]}],"meals":[{"name":"","slot":"breakfast|lunch|snack|evening","kcal":n,"protein":n,"carbs":n,"fat":n,"saltG":n,"description":"amounts in grams"}],"reasons":[{"text":"","evidence":["id"]}]}`;

function planSystem(ctx: PlanContext, names: string[]) {
  return `You are an experienced strength and nutrition coach writing a personal plan for someone: ${who(ctx.profile, ctx.kg)}.
${constraintsText(ctx.profile)}
Return ONLY JSON in this shape:
${SHAPE}
Training rules:
- Follow the request and the answers first. Keep the given weekdays and session length (about 3 minutes per set including rest for big lifts, 2 for small ones).
- About 8-20 sets a week for each main muscle (helping muscles count half); more for focus muscles, fewer for beginners. Train muscles twice a week when days allow.
- Prefer these exercise names, exactly as written: ${names.join('; ')}. Use another real exercise only if the request needs it.
Meal rules:
- Meals plus one cooked recipe portion should add up to about the kcal and protein targets per day. Recipes are the cooked dinners. Leave recipes and meals empty if the person doesn't want meals.
- Reuse saved recipes by name (then only name and portions are needed). A new recipe needs every ingredient with grams and realistic values per 100 g, and short clear steps. Ordinary supermarket food.
Reasons: 3-5, each one plain sentence about a choice in this plan, with evidence ids from this list where they apply. Never claim more than the finding says, and say "early evidence" when the grade is early:
${evidenceForPrompt()}
Plain words, no hype, no emojis, no em dashes. Write in the language of the request. Never mention supplements.`;
}

const recipesText = (ctx: PlanContext) => ctx.recipes.filter((r) => !r.archived && r.rating !== -1).slice(0, 20).map((r) => {
  const n = perPortion(r);
  return `${r.name} (${Math.round(n.kcal)} kcal, ${Math.round(n.protein)} g protein a portion${r.rating === 1 ? ', liked' : ''})`;
}).join('; ');

export async function aiDraft(ai: LlmProvider, q: PlanIntake, answers: { question: string; answer: string }[], base: PlanDraft, ctx: PlanContext, lookup: Lookup): Promise<PlanDraft> {
  const allowed = { gym: null, dumbbells: ['dumbbell', 'bodyweight'], bodyweight: ['bodyweight'] }[q.equipment];
  const names = CATALOG.filter((e) => !allowed || allowed.includes(e.loadType)).map((e) => e.name);
  const { prompt, ...facts } = q;
  const start = compact(base, lookup);
  const text = `Request: ${prompt || 'a plan that fits my answers'}
Answers: ${JSON.stringify(facts)}
${answers.filter((a) => a.answer).map((a) => `${a.question} ${a.answer}`).join('\n')}
Targets: ${base.kcalTarget} kcal, ${Math.round(ctx.kg * base.proteinGPerKg)} g protein a day.
Saved recipes: ${recipesText(ctx) || 'none'}
A rule-based starting point to improve and make personal:
${JSON.stringify({ ...start, summary: undefined, meals: start.meals.map((m) => m.name) })}`;
  const reply = await ai.generate(planSystem(ctx, names), [{ role: 'user', text }], { json: true, temperature: 0.5 });
  return checkPlan(parseJson(reply), { ...base, notes: [] }, ctx, q.weekdays);
}

/** Change a draft the way the person asked. Parts that weren't mentioned stay as they are. */
export async function aiRevise(ai: LlmProvider, request: string, draft: PlanDraft, ctx: PlanContext, lookup: Lookup): Promise<PlanDraft> {
  const text = `My current draft:
${JSON.stringify(compact(draft, lookup))}
Saved recipes: ${recipesText(ctx) || 'none'}

Change it like this: ${request}

Return the whole plan again with the change made and everything else exactly as it was. Recipes that stay need only name and portions. If the change goes against the evidence or the constraints, do the closest sensible version and say so in the first reason.`;
  const raw = parseJson<Record<string, unknown>>(await ai.generate(planSystem(ctx, CATALOG.map((e) => e.name)), [{ role: 'user', text }], { json: true, temperature: 0.3 }));
  // an empty list in the answer means "take these out", a missing one means "leave them"
  const given = (k: string) => Array.isArray(raw[k]);
  const base: PlanDraft = {
    ...draft,
    goal: GOALS.includes(raw.goal as Goal) ? (raw.goal as Goal) : draft.goal,
    cookDays: given('cookDays') ? [...new Set((raw.cookDays as unknown[]).map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))] : draft.cookDays,
    recipes: given('recipes') ? [] : draft.recipes, meals: given('meals') ? [] : draft.meals, runs: given('runs') ? {} : draft.runs,
  };
  const fresh = draft.recipes.filter((r) => r.isNew);
  base.notes = [];
  const next = checkPlan(raw, base, { ...ctx, recipes: [...fresh.map((r) => ({ ...r.recipe, updatedAt: 0 })), ...ctx.recipes] });
  return { ...next, recipes: next.recipes.map((r) => ({ ...r, isNew: r.isNew || fresh.some((f) => f.key === r.key) })) };
}
