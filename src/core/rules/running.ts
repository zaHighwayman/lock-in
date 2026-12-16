// Rules 10–13: running balance, interval progression, test runs, easy-run distance.
import { addDays, diffDays, formatDuration } from '../dates';
import type { Flag, Run } from '../model';

export const HARD_TYPES: Run['type'][] = ['intervals', 'benchmark'];
export const MAX_HARD_PER_WEEK = 2;

export function isHard(r: Run): boolean {
  return HARD_TYPES.includes(r.type);
}

/** Rule 10 — 80/20 check on the 7 days starting at weekStart. */
export function runBalance(runs: Run[], weekStart: string): { hard: number; easy: number; hardShare: number | null; flags: Flag[] } {
  const end = addDays(weekStart, 6);
  const week = runs.filter((r) => r.date >= weekStart && r.date <= end);
  const hard = week.filter(isHard);
  const easy = week.filter((r) => !isHard(r));
  const hardSec = hard.reduce((a, r) => a + r.durationSec, 0);
  const totalSec = week.reduce((a, r) => a + r.durationSec, 0);
  const flags: Flag[] = [];
  if (hard.length > MAX_HARD_PER_WEEK) {
    flags.push({
      rule: 10,
      area: 'running',
      level: 'warn',
      title: `${hard.length} hard runs this week`,
      detail: 'One or two hard runs a week is plenty next to lifting. Make the extra ones easy.',
    });
  }
  return { hard: hard.length, easy: easy.length, hardShare: totalSec ? hardSec / totalSec : null, flags };
}

/** Rep caps: 8 × 400 m or 6 × 3 min. */
export function intervalCap(spec: Run['intervals']): number {
  if (!spec) return 8;
  if (spec.workSec !== undefined && spec.workSec >= 150) return 6;
  return 8;
}

/** Rule 11 — add one rep every 2 weeks, up to the cap. */
export function nextIntervals(runs: Run[], refDate: string): { reps: number; message: string; spec: Run['intervals'] } | null {
  const iv = runs
    .filter((r) => r.type === 'intervals' && r.intervals && r.date <= refDate)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (iv.length === 0) return null;
  const last = iv[iv.length - 1];
  const spec = last.intervals!;
  const cap = intervalCap(spec);
  // first date of the current streak at this rep count
  let since = last.date;
  for (let i = iv.length - 1; i >= 0 && iv[i].intervals!.reps === spec.reps; i--) since = iv[i].date;
  const work = spec.workM ? `${spec.workM} m` : spec.workSec ? formatDuration(spec.workSec) : 'rep';
  if (spec.reps >= cap) return { reps: spec.reps, spec, message: `${cap} × ${work}, a little faster than last time` };
  if (diffDays(refDate, since) >= 14) {
    return { reps: spec.reps + 1, spec, message: `${spec.reps + 1} × ${work}, one more than last time` };
  }
  return { reps: spec.reps, spec, message: `${spec.reps} × ${work}, same as last time` };
}

/** A test run's time scaled to exactly `km` (courses are never quite the right length). */
export function timeAt(r: Run, km: number): number {
  return r.distanceKm > 0 ? (r.durationSec * km) / r.distanceKm : r.durationSec;
}

/**
 * Rule 12: the time to chase. Starts at the person's own target (or the next full minute under their best)
 * and moves on once 3 of the last 4 tests beat it. Null until there is something to go on.
 */
export function benchmarkStatus(runs: Run[], km = 5, firstTarget: number | null = null) {
  const b = runs.filter((r) => r.type === 'benchmark').sort((a, c) => a.date.localeCompare(c.date));
  const times = b.map((r) => timeAt(r, km));
  const best = times.length ? Math.min(...times) : null;
  const last4 = times.slice(-4);
  let target = firstTarget ?? (best === null ? null : Math.floor((best - 1) / 60) * 60);
  for (let i = 0; target !== null && i < 20 && last4.filter((x) => x < target!).length >= 3; i++) target -= target / km > 270 ? 60 : 30;
  return { count: b.length, best, last: times.length ? times[times.length - 1] : null, target, history: b.map((r) => ({ date: r.date, sec: timeAt(r, km) })) };
}

/** Rule 13: easy runs grow by about 10 % once the same distance has been done twice. Null = no easy runs yet. */
export function nextEasyKm(runs: Run[], recoveryLow: boolean): number | null {
  const easy = runs.filter((r) => r.type === 'easy' && r.distanceKm > 0).sort((a, b) => a.date.localeCompare(b.date));
  const last = easy[easy.length - 1];
  if (!last) return null;
  const q = (n: number) => Math.round(n * 4) / 4;
  const prev = easy[easy.length - 2];
  if (recoveryLow || !prev || prev.distanceKm < last.distanceKm - 0.2) return q(last.distanceKm);
  return Math.max(q(last.distanceKm * 1.1), q(last.distanceKm) + 0.25);
}
