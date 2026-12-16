// The weekly review. It writes itself once a week when the AI is on, so nobody has to ask for it.
import { getProvider } from '../ai/provider';
import { weeklyReport } from '../ai/tasks';
import { buildWeek } from '../core/coach/weekly';
import { addDays, today, weekday, weekStart } from '../core/dates';
import { getMeta, save, setMeta } from '../db/repo';
import { db } from '../db/schema';
import { getSettings, loadCoachData, programSummary } from './actions';
import { currentKg } from './coachActions';

/** Sunday evening reviews the week that is ending; any other time, the last full week. */
export function reviewWeek(now = new Date()): string {
  const d = today();
  return weekday(d) === 7 && now.getHours() >= 17 ? weekStart(d) : addDays(weekStart(d), -7);
}

const aiReady = async (id: string) => id === 'ollama' || (id !== 'none' && !!(await getMeta(`key:${id}`, '')));

export async function writeReview(ws: string): Promise<void> {
  const settings = await getSettings();
  const end = addDays(ws, 6);
  const week = buildWeek(await loadCoachData(), end < today() ? end : today());
  const existing = await db.coachReports.where('weekStart').equals(ws).first();
  let summary = '';
  let issues: string[] = [];
  let provider = 'rules only';
  if (await aiReady(settings.aiProvider)) {
    const ai = await getProvider(settings);
    const r = await weeklyReport(ai, week.input, await programSummary(), settings, await currentKg());
    [summary, issues, provider] = [r.text, r.issues, ai.name];
  }
  await save('coachReports', { id: existing?.id ?? `review-${ws}`, weekStart: ws, flags: week.flags, input: week.input, summary, provider, guardrailIssues: issues });
}

export async function autoReview(): Promise<void> {
  const s = await getSettings();
  if (!s.autoReview || !s.profileDone || !(await aiReady(s.aiProvider))) return;
  const ws = reviewWeek();
  if (await db.coachReports.where('weekStart').equals(ws).count()) return;
  const inWeek = [ws, addDays(ws, 6)] as const;
  const logged = (await db.sessions.where('date').between(...inWeek, true, true).count()) + (await db.runs.where('date').between(...inWeek, true, true).count()) + (await db.foodLog.where('date').between(...inWeek, true, true).count());
  if (logged < 2) return;
  // at most one try a day, so a missing key or a busy service never nags
  if ((await getMeta('review-tried', '')) === today()) return;
  await setMeta('review-tried', today());
  await writeReview(ws).catch(() => undefined);
}
