import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SEED_FOODS, SEED_RECIPES } from '../db/seed';
import { CATALOG, catalogById, findExercise, guessExercise, searchExercises } from './catalog';
import { EVIDENCE } from './evidence';
import { defaultIntake, readPrompt } from './intake';
import type { Settings } from './model';
import { checkPlan, draftPlan, planDiff, type PlanContext, type PlanIntake } from './plan';
import { perPortion } from './rules/nutrition';
import { dayMinutes, weeklySets } from './volume';

const year = new Date().getFullYear();
const adult: Settings = { ...DEFAULT_SETTINGS, birthYear: year - 30, heightCm: 180, sex: 'male' };
const ctx = (s: Partial<Settings> = {}, kg = 80): PlanContext => ({ profile: { ...adult, ...s }, kg, steps: null, own: [], recipes: SEED_RECIPES, foods: SEED_FOODS, stepGoal: 7000 });
const intake = (c: Partial<PlanIntake> = {}): PlanIntake => ({ ...defaultIntake(adult, []), ...c });
const read = (t: string) => readPrompt(t, intake({ runs: 0 }));

describe('the built-in lists', () => {
  it('have unique ids and real references', () => {
    expect(new Set(CATALOG.map((e) => e.id)).size).toBe(CATALOG.length);
    expect(new Set(EVIDENCE.map((e) => e.id)).size).toBe(EVIDENCE.length);
    for (const e of EVIDENCE) expect(e.pmid).toMatch(/^\d{7,8}$/);
  });
  it('find exercises by everyday names and guess sensible defaults for new ones', () => {
    expect(findExercise('bench press', CATALOG)?.id).toBe('bench-press');
    expect(searchExercises('lat pull', CATALOG)[0].id).toBe('lat-pulldown');
    const e = guessExercise('cable hammer curl', 'x');
    expect(e.muscleGroup).toBe('biceps');
    expect(e.loadType).toBe('cable');
  });
});

describe('reading a request', () => {
  it('picks up days, time, goal and focus', () => {
    const q = read('I want bigger shoulders and arms, 4 days a week, 45 min, at the gym');
    expect(q.weekdays).toHaveLength(4);
    expect(q.minutes).toBe(45);
    expect(q.goal).toBe('lean-bulk');
    expect(q.focus).toEqual(expect.arrayContaining(['shoulders', 'biceps', 'triceps']));
  });
  it('keeps runs apart from gym days', () => {
    const q = read('gym 3 times a week and 2 runs, want a sub 25 5k');
    expect(q.weekdays).toHaveLength(3);
    expect(q.runs).toBe(2);
  });
  it('picks up cooking, portions and diet', () => {
    const q = read('meal prep twice a week, 8 portions, vegetarian, allergic to nuts');
    expect(q.cookSessions).toBe(2);
    expect(q.portions).toBe(8);
    expect(q.food).toMatch(/vegetarian/);
    expect(q.food).toMatch(/nuts/);
  });
  it('reads injuries as things to avoid, not as focus', () => {
    const q = read('bad knees, lose fat, train at home with dumbbells, no cooking');
    expect(q.avoid).toMatch(/knee/);
    expect(q.goal).toBe('cut');
    expect(q.equipment).toBe('dumbbells');
    expect(q.cookSessions).toBe(0);
  });
  it('leaves everything alone when nothing is said', () => {
    expect(read('hello').weekdays).toEqual(intake().weekdays);
  });
});

describe('the built-in plan', () => {
  for (const n of [1, 2, 3, 4, 5, 6]) {
    for (const equipment of ['gym', 'dumbbells', 'bodyweight'] as const) {
      it(`${n} days, ${equipment}: fits the time, uses what is there and has no gaps`, () => {
        const d = draftPlan(intake({ weekdays: [1, 2, 3, 4, 5, 6].slice(0, n), minutes: 60, equipment }), ctx());
        expect(d.days).toHaveLength(n);
        for (const day of d.days) {
          expect(day.items.length).toBeGreaterThanOrEqual(3);
          expect(new Set(day.items.map((i) => i.exerciseId)).size).toBe(day.items.length);
          expect(dayMinutes(day.items, catalogById)).toBeLessThanOrEqual(66);
          for (const i of day.items) {
            const e = catalogById(i.exerciseId)!;
            if (equipment === 'bodyweight') expect(e.loadType).toBe('bodyweight');
            if (equipment === 'dumbbells') expect(['dumbbell', 'bodyweight']).toContain(e.loadType);
          }
        }
        expect(new Set(d.days.map((x) => x.name)).size).toBe(d.days.length);
      });
    }
  }
  it('gives focus muscles more work', () => {
    const base = weeklySets(draftPlan(intake({ weekdays: [1, 2, 4, 5] }), ctx()).days, catalogById).get('shoulders') ?? 0;
    const more = weeklySets(draftPlan(intake({ weekdays: [1, 2, 4, 5], focus: ['shoulders'] }), ctx()).days, catalogById).get('shoulders') ?? 0;
    expect(more).toBeGreaterThanOrEqual(base);
    expect(more).toBeGreaterThanOrEqual(11);
  });
  it('leaves out what hurts', () => {
    const d = draftPlan(intake({ weekdays: [1, 3, 5], avoid: 'bad knees' }), ctx());
    expect(d.days.flatMap((x) => x.items.map((i) => i.exerciseId))).not.toContain('squat');
  });
  it('plans meals near the calorie target, and respects the diet', () => {
    const d = draftPlan(intake({ cookSessions: 1, portions: 5, food: 'vegetarian' }), ctx());
    expect(d.recipes.every((r) => !/chicken|beef|salmon|meat/i.test(JSON.stringify(r.recipe.ingredients.map((i) => i.name))))).toBe(true);
    expect(d.meals.some((m) => /chicken/i.test(m.name))).toBe(false);
  });
  for (const [name, set, kg] of [['an adult', {}, 80], ['someone with a fixed protein amount', { proteinLocked: true, proteinGPerKg: 1.5 }, 70], ['a small person', { sex: 'female', heightCm: 160 }, 55]] as [string, Partial<Settings>, number][]) {
    it(`a day of meals meets the calories and protein of ${name}`, () => {
      const c = ctx(set, kg);
      const d = draftPlan(intake({ cookSessions: 1, goal: 'recomp' }), c);
      const dinner = perPortion(d.recipes[0].recipe);
      const sum = (k: 'kcal' | 'protein') => d.meals.reduce((a, m) => a + m.nutrients[k], dinner[k]);
      expect(Math.abs(sum('kcal') / d.kcalTarget! - 1)).toBeLessThan(0.12);
      expect(sum('protein') / (d.proteinGPerKg * kg)).toBeGreaterThan(0.9);
      expect(sum('protein') / (d.proteinGPerKg * kg)).toBeLessThan(set.proteinLocked ? 1.2 : 1.4);
    });
  }
  it('suggests no meals rather than breaking a low fixed protein amount', () => {
    const d = draftPlan(intake({ cookSessions: 1, goal: 'recomp' }), ctx({ proteinLocked: true, proteinGPerKg: 0.9 }, 70));
    expect(d.meals).toEqual([]);
    expect(d.notes[0]).toMatch(/fixed protein/);
  });
  it('never sets a teenager a large deficit, and keeps a fixed protein amount', () => {
    const teen = ctx({ birthYear: year - 16, heightCm: 175, proteinLocked: true, proteinGPerKg: 1.2 }, 75);
    const cut = draftPlan(intake({ goal: 'cut' }), teen);
    const hold = draftPlan(intake({ goal: 'recomp' }), teen);
    expect(hold.kcalTarget! - cut.kcalTarget!).toBeLessThanOrEqual(250);
    expect(cut.proteinGPerKg).toBe(1.2);
  });
});

describe('checking an AI draft', () => {
  const base = draftPlan(intake({ weekdays: [1, 3, 5] }), ctx());
  it('survives rubbish', () => {
    for (const x of [null, {}, { days: 'no' }, { days: [{ exercises: null }] }]) expect(checkPlan(x, base, ctx()).days).toEqual(base.days);
  });
  it('matches names, invents what is missing, and clamps numbers', () => {
    const d = checkPlan({ days: [{ name: 'Push', weekday: 1, exercises: [{ name: 'bench press', sets: 40, repMin: 6, repMax: 10 }, { name: 'Zercher carry march', sets: 3, reps: '8-12' }] }] }, base, ctx());
    expect(d.days[0].items[0]).toMatchObject({ exerciseId: 'bench-press', sets: 6, repMin: 6, repMax: 10 });
    expect(d.days[0].items[1]).toMatchObject({ repMin: 8, repMax: 12 });
    expect(d.exercises).toHaveLength(1);
  });
  it('pulls dangerous calories back into range and says so', () => {
    const d = checkPlan({ kcal: 1100 }, base, ctx());
    expect(d.kcalTarget!).toBeGreaterThan(1800);
    expect(d.notes.join()).toMatch(/Calories adjusted/);
  });
  it('drops salt and salty advice on a low-salt diet', () => {
    const low = ctx({ lowSodium: true, sodiumCeilingMg: 2000 });
    const per100 = { kcal: 100, protein: 10, carbs: 5, fat: 2, sodiumMg: 50 };
    const d = checkPlan({ recipes: [{ name: 'Stew', servings: 4, portions: 4, freezerFriendly: true, ingredients: [{ name: 'Beef', grams: 500, per100 }, { name: 'Carrot', grams: 200, per100 }, { name: 'Salt', grams: 5, per100 }], steps: ['Cook.'] }] }, base, low);
    expect(d.recipes[0].recipe.ingredients.map((i) => i.name)).not.toContain('Salt');
    expect(d.notes.join()).toMatch(/Left salt out/);
  });
  it('keeps only evidence that exists', () => {
    const d = checkPlan({ reasons: [{ text: 'Because.', evidence: ['volume', 'made-up'] }] }, base, ctx());
    expect(d.reasons[0].evidence).toEqual(['volume']);
  });
  it('describes changes', () => {
    const next = { ...base, kcalTarget: base.kcalTarget! + 100, days: base.days.slice(1) };
    const t = planDiff(base, next, catalogById).join('\n');
    expect(t).toMatch(/Removed/);
    expect(t).toMatch(/Calories/);
  });
});
