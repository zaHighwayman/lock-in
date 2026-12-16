// Weekly sets per muscle (helping muscles count half) and workout length.
import type { Exercise, MuscleGroup, ProgramDay, ProgramItem } from './model';

export const SETS_LOW = 6;
export const SETS_GOOD = 8;
export const SETS_HIGH = 22;

export type Lookup = (id: string) => Exercise | undefined;

export function weeklySets(days: Pick<ProgramDay, 'items'>[], lookup: Lookup): Map<MuscleGroup, number> {
  const out = new Map<MuscleGroup, number>();
  const add = (m: MuscleGroup, n: number) => out.set(m, (out.get(m) ?? 0) + n);
  for (const d of days) {
    for (const it of d.items) {
      if (it.optional) continue;
      const ex = lookup(it.exerciseId);
      if (!ex) continue;
      add(ex.muscleGroup, it.sets);
      for (const s of ex.secondary ?? []) add(s, it.sets * 0.5);
    }
  }
  return out;
}

/** Minutes for a workout: about 45 s per set plus rest, and 2 min to set up each exercise. */
export function dayMinutes(items: ProgramItem[], lookup: Lookup): number {
  let sec = 0;
  for (const it of items) {
    if (it.optional) continue;
    sec += it.sets * (45 + (lookup(it.exerciseId)?.restSec ?? 90)) + 120;
  }
  return Math.round(sec / 60 / 5) * 5;
}
