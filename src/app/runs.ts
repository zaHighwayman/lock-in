// What to run on a given day, in words.
import { formatDuration, weekday } from '../core/dates';
import type { Run, Settings } from '../core/model';
import { benchmarkStatus, nextEasyKm, nextIntervals } from '../core/rules/running';

export function runFor(s: Settings, runs: Run[], date: string, easyWeek: boolean, lowRecovery: boolean): { type: 'easy' | 'intervals' | 'benchmark'; title: string; detail: string } | null {
  const planned = (s.runOverrides?.[date] ?? s.runSchedule[String(weekday(date))])?.run;
  if (!planned) return null;
  const km = nextEasyKm(runs, lowRecovery || easyWeek);
  const easy = { type: 'easy' as const, title: km ? `Easy run, ${km} km` : 'Easy run', detail: km ? 'A pace where you could still talk' : 'About 20–30 minutes, a pace where you could still talk' };
  if (planned === 'optional-easy') return { ...easy, detail: 'Optional, only if your legs feel good' };
  if (planned === 'easy') return easy;
  if (easyWeek) return { ...easy, detail: 'Easy instead of hard this week' };
  if (planned === 'intervals') return { type: 'intervals', title: 'Intervals', detail: nextIntervals(runs, date)?.message ?? 'Start with 5 × 400 m, 90 s rest' };
  const b = benchmarkStatus(runs, s.benchmarkKm, s.benchmarkTargetSec);
  return { type: 'benchmark', title: `${s.benchmarkKm} km test`, detail: b.target ? `Aim for under ${formatDuration(b.target)}` : 'Run it well to set a starting time' };
}
