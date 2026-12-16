import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { askCoach, checkActions, readReply } from '../ai/coach';
import type { LlmProvider } from '../ai/provider';
import { defaultIntake } from '../core/intake';
import { addDays, today, weekStart } from '../core/dates';
import { suggestions } from '../core/coach/suggest';
import { mergeExercises } from '../core/catalog';
import { draftPlan } from '../core/plan';
import { save } from '../db/repo';
import { DEFAULT_SETTINGS, SEED_FOODS, SEED_RECIPES } from '../db/seed';
import { db } from '../db/schema';
import { ensureExercises, getSettings, loadCoachData } from './actions';
import { runAction } from './coachActions';
import { planContext, restorePrevious, startPlan } from './plan';
import { cleanQuery } from './research';

const year = new Date().getFullYear();
const scripted = (...replies: string[]): LlmProvider & { seen: { system: string; text: string }[] } => {
  const seen: { system: string; text: string }[] = [];
  return { name: 'fake', seen, generate: async (system, m) => (seen.push({ system, text: m[m.length - 1].text }), replies.shift() ?? '{}') };
};

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await db.foods.bulkPut(SEED_FOODS);
  await db.recipes.bulkPut(SEED_RECIPES);
  await save('settings', { ...DEFAULT_SETTINGS, profileDone: true, birthYear: year - 30, heightCm: 180, sex: 'male' });
  await save('body', { id: 'w-1', date: today(), weightKg: 80, source: 'manual' });
  await ensureExercises(['bench-press', 'lat-pulldown']);
  await save('programDays', { id: 'd1', name: 'Upper', weekday: 1, items: [{ exerciseId: 'bench-press', sets: 3, repMin: 6, repMax: 10 }, { exerciseId: 'lat-pulldown', sets: 3, repMin: 8, repMax: 12 }] });
});
const day = async () => (await db.programDays.get('d1'))!;

describe('what the coach can change', () => {
  it('changes sets, and undo puts them back', async () => {
    const r = await runAction('set_exercise', { day: 'upper', exercise: 'Bench press', sets: 4 });
    expect((await day()).items[0].sets).toBe(4);
    await r.undo!();
    expect((await day()).items[0].sets).toBe(3);
  });
  it('adds, swaps, moves and removes by name', async () => {
    await runAction('add_exercise', { day: 'Upper', exercise: 'lateral raise' });
    await runAction('swap_exercise', { day: 'Mon', from: 'lat pulldown', to: 'pull up' });
    await runAction('move_day', { day: 'Upper', weekday: 'Thursday' });
    const d = await day();
    expect(d.weekday).toBe(4);
    expect(d.items.map((i) => i.exerciseId)).toEqual(['bench-press', 'pull-up', 'lateral-raise']);
    expect(await db.exercises.get('pull-up')).toBeTruthy();
    await runAction('remove_exercise', { day: 'Upper', exercise: 'bench press' });
    expect((await day()).items).toHaveLength(2);
  });
  it('adds and removes a whole workout', async () => {
    const r = await runAction('add_workout', { name: 'Legs', weekday: 'Fri', exercises: [{ exercise: 'squat', sets: 3 }, { exercise: 'Landmine hack march' }] });
    expect(await db.programDays.count()).toBe(2);
    await r.undo!();
    expect(await db.programDays.count()).toBe(1);
  });
  it('refuses starvation calories and locked protein', async () => {
    await expect(runAction('set_targets', { kcalTarget: 1200 })).rejects.toThrow(/too low/);
    await save('settings', { ...(await getSettings()), proteinLocked: true, proteinGPerKg: 1.2 });
    await expect(runAction('set_targets', { proteinGPerKg: 2 })).rejects.toThrow(/locked/);
    expect((await getSettings()).proteinGPerKg).toBe(1.2);
  });
  it('plans cooking', async () => {
    await runAction('plan_cook', { date: today(), recipes: [{ recipe: SEED_RECIPES[0].name, portions: 4 }] });
    expect((await db.mealPlans.get(today()))?.items[0].portions).toBe(4);
  });
});

describe('the conversation', () => {
  it('reads JSON, and plain text from models that ignore it', () => {
    expect(readReply('{"reply":"Hi","actions":[]}').reply).toBe('Hi');
    expect(readReply('Just text').reply).toBe('Just text');
  });
  it('turns proposals into checked cards without changing anything', async () => {
    const ai = scripted(JSON.stringify({ reply: 'Add a set.', actions: [{ type: 'set_exercise', args: { day: 'Upper', exercise: 'bench press', sets: 4 } }, { type: 'delete_everything', args: {} }], evidence: ['volume', 'nope'] }));
    const r = await askCoach(await getSettings(), 80, [{ role: 'user', text: 'chest?' }], undefined, ai);
    expect(r.actions).toHaveLength(1);
    expect(r.actions[0].title).toMatch(/4 ×/);
    expect(r.evidence).toEqual(['volume']);
    expect((await day()).items[0].sets).toBe(3);
    expect(ai.seen[0].system).toContain('Upper');
  });
  it('explains proposals that are not allowed', async () => {
    const r = await checkActions([{ type: 'set_targets', args: { kcalTarget: 1000 } }]);
    expect(r.actions).toHaveLength(0);
    expect(r.problems[0]).toMatch(/too low/);
  });
  it('flags advice that breaks the limits', async () => {
    const r = await askCoach(await getSettings(), 80, [{ role: 'user', text: 'x' }], undefined, scripted('{"reply":"Run a 900 kcal deficit."}'));
    expect(r.issues.length).toBeGreaterThan(0);
  });
  it('still answers when the search finds nothing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"esearchresult":{"idlist":[]}}')));
    const r = await askCoach(await getSettings(), 80, [{ role: 'user', text: 'creatine?' }], undefined, scripted('{"reply":"","search":"grip training hypertrophy"}', '{"reply":"Little is known."}'));
    vi.unstubAllGlobals();
    expect(r.text).toBe('Little is known.');
    expect(r.papers).toEqual([]);
  });
  it('sends only topic words to PubMed', () => {
    expect(cleanQuery('I am 34 years old, 80 kg: sleep and my strength in 2026?')).toBe('sleep strength');
  });
});

describe('starting a plan', () => {
  it('replaces the week, keeps history, and can be taken back', async () => {
    await save('sessions', { id: 's1', date: addDays(today(), -3), name: 'Upper', startedAt: 1, endedAt: 2 });
    const before = await getSettings();
    const s = defaultIntake(before, []);
    const ctx = await planContext();
    const d = draftPlan({ ...s, weekdays: [1, 3, 5], runs: 2, cookSessions: 2, portions: 6 }, ctx);
    await startPlan(d, { replaceMeals: false });
    const days = await db.programDays.toArray();
    expect(days.map((x) => x.weekday).sort()).toEqual([1, 3, 5]);
    for (const i of days.flatMap((x) => x.items)) expect(await db.exercises.get(i.exerciseId)).toBeTruthy();
    const now = await getSettings();
    expect(now.kcalTarget).toBe(d.kcalTarget);
    expect(Object.values(now.runSchedule).filter((r) => r.run)).toHaveLength(2);
    const plans = await db.mealPlans.toArray();
    expect(plans).toHaveLength(2);
    expect(plans.flatMap((p) => p.items).reduce((a, i) => a + i.portions, 0)).toBe(6);
    expect(await db.savedMeals.count()).toBeGreaterThan(0);

    await restorePrevious();
    expect((await db.programDays.toArray()).map((x) => x.id)).toEqual(['d1']);
    expect((await getSettings()).kcalTarget).toBe(before.kcalTarget);
    expect(await db.mealPlans.count()).toBe(0);
    expect(await db.savedMeals.count()).toBe(0);
    expect(await db.sessions.count()).toBe(1);
  });
});

describe('suggestions that come by themselves', () => {
  const now = async () => {
    const [data, days, own, batches, recipes, mealPlans] = await Promise.all([loadCoachData(), db.programDays.toArray(), db.exercises.toArray(), db.batches.toArray(), db.recipes.toArray(), db.mealPlans.toArray()]);
    const pool = mergeExercises(own);
    return suggestions({ data, days, pool, lookup: (id) => pool.find((e) => e.id === id), today: today(), batches, recipes, mealPlans });
  };
  it('stays quiet for someone who just started', async () => {
    await db.programDays.clear();
    expect((await now()).filter((s) => s.area !== 'food')).toEqual([]);
  });
  it('every proposal can actually be carried out', async () => {
    const ws = weekStart(today());
    // three weeks of the same bench numbers: a stall
    for (let w = 1; w <= 4; w++) {
      const date = addDays(ws, -7 * w);
      await save('sessions', { id: `s${w}`, date, programDayId: 'd1', name: 'Upper', startedAt: 1, endedAt: 2 });
      for (let n = 1; n <= 3; n++) {
        await save('sets', { id: `b${w}${n}`, sessionId: `s${w}`, exerciseId: 'bench-press', date, order: 0, setNo: n, weight: 60, reps: 7, done: true });
        await save('sets', { id: `l${w}${n}`, sessionId: `s${w}`, exerciseId: 'lat-pulldown', date, order: 1, setNo: n, weight: 50, reps: 12, done: true });
      }
    }
    const list = await now();
    expect(list.length).toBeGreaterThan(0);
    expect(list.some((s) => /bench/i.test(s.title + s.why))).toBe(true);
    for (const s of list) {
      expect(s.title.length).toBeGreaterThan(3);
      if (s.action) await expect(checkActions([s.action]).then((r) => r.problems)).resolves.toEqual([]);
    }
  });
});
