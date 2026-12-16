import { describe, expect, it } from 'vitest';
import type { Run } from '../model';
import { benchmarkStatus, nextEasyKm, nextIntervals, runBalance } from './running';

let n = 0;
const run = (date: string, type: Run['type'], km: number, sec: number, intervals?: Run['intervals']): Run => ({
  id: String(n++), updatedAt: 0, date, type, distanceKm: km, durationSec: sec, intervals,
});

describe('rule 10: 80/20', () => {
  const ws = '2026-10-05';
  it('accepts the planned 2 hard runs', () => {
    const r = runBalance([run('2026-10-05', 'easy', 5, 1800), run('2026-10-06', 'intervals', 5, 1800), run('2026-10-10', 'benchmark', 4, 1230)], ws);
    expect(r.hard).toBe(2);
    expect(r.flags).toEqual([]);
  });
  it('flags a third hard run', () => {
    const r = runBalance([run('2026-10-06', 'intervals', 5, 1800), run('2026-10-08', 'intervals', 5, 1800), run('2026-10-10', 'benchmark', 4, 1230)], ws);
    expect(r.flags[0].rule).toBe(10);
  });
  it('only counts runs inside the week', () => {
    const r = runBalance([run('2026-10-04', 'intervals', 5, 1800), run('2026-10-12', 'intervals', 5, 1800)], ws);
    expect(r.hard).toBe(0);
  });
});

describe('rule 11: interval progression', () => {
  const four = { reps: 5, workM: 400, restSec: 90 };
  it('holds for 2 weeks, then adds a rep', () => {
    const runs = [run('2026-09-29', 'intervals', 5, 1800, four), run('2026-10-06', 'intervals', 5, 1800, four)];
    expect(nextIntervals(runs, '2026-10-07')!.reps).toBe(5);
    expect(nextIntervals(runs, '2026-10-13')!.reps).toBe(6);
  });
  it('caps at 8 × 400 m', () => {
    const runs = [run('2026-09-01', 'intervals', 5, 1800, { reps: 8, workM: 400 })];
    expect(nextIntervals(runs, '2026-10-13')!.reps).toBe(8);
  });
  it('caps at 6 × 3 min', () => {
    const runs = [run('2026-09-01', 'intervals', 5, 1800, { reps: 6, workSec: 180 })];
    expect(nextIntervals(runs, '2026-10-13')!.reps).toBe(6);
  });
  it('returns null with no interval runs', () => {
    expect(nextIntervals([], '2026-10-13')).toBeNull();
  });
});

describe('rule 12: test runs', () => {
  it('uses the chosen target until it is beaten consistently', () => {
    expect(benchmarkStatus([run('2026-10-03', 'benchmark', 4, 1230)], 4, 1200).target).toBe(1200);
    const runs = [1195, 1205, 1190, 1188].map((t, i) => run(`2026-09-${12 + i * 7 > 30 ? 30 : 12 + i * 7}`, 'benchmark', 4, t));
    const s = benchmarkStatus(runs, 4, 1200);
    expect(s.target).toBe(1140);
    expect(s.best).toBe(1188);
  });
  it('without a target, aims for the next full minute under the best', () => {
    expect(benchmarkStatus([], 5).target).toBeNull();
    expect(benchmarkStatus([run('2026-10-03', 'benchmark', 5, 1530)], 5).target).toBe(1500);
  });
  it('scales slightly long courses', () => {
    expect(benchmarkStatus([run('2026-10-03', 'benchmark', 4.1, 1230)], 4).last).toBeCloseTo(1200);
  });
});

describe('rule 13: easy run length', () => {
  it('repeats a distance once before growing it about 10 %', () => {
    expect(nextEasyKm([], false)).toBeNull();
    expect(nextEasyKm([run('2026-10-05', 'easy', 4, 1500), run('2026-10-08', 'easy', 4.5, 1700)], false)).toBe(4.5);
    expect(nextEasyKm([run('2026-10-05', 'easy', 4.5, 1700), run('2026-10-08', 'easy', 4.5, 1700)], false)).toBe(5);
    expect(nextEasyKm([run('2026-10-05', 'easy', 4.5, 1700), run('2026-10-08', 'easy', 4.5, 1700)], true)).toBe(4.5);
  });
});
