import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { addDays, today } from '../core/dates';
import { mergeFoods } from '../core/foods';
import { mergeExercises } from '../core/catalog';
import type { Exercise, Food, Settings } from '../core/model';
import { db } from '../db/schema';
import { withDefaults } from '../db/seed';
import { getSyncStatus, subscribeSync, type SyncStatus } from '../db/sync';
import { avg7 } from '../core/rules/bodycomp';

export function useSettings(): Settings {
  return withDefaults(useLiveQuery(() => db.settings.get('settings'), []));
}

const NONE: Exercise[] = [];

/** Every exercise the person can pick: their own plus the built-in catalogue. */
export function useExercises(extra: Exercise[] = NONE): { pool: Exercise[]; lookup: (id: string) => Exercise | undefined; own: Exercise[] } {
  const own = useLiveQuery(() => db.exercises.toArray(), []);
  return useMemo(() => {
    const pool = [...extra, ...mergeExercises(own ?? [])];
    const byId = new Map(pool.map((e) => [e.id, e]));
    return { pool, lookup: (id: string) => byId.get(id), own: own ?? [] };
  }, [own, extra]);
}

/** 7-day average weight, falling back to the latest weigh-in, then the profile's 68 kg. */
export function useBodyweight(): number {
  return (
    useLiveQuery(async () => {
      const from = addDays(today(), -30);
      const rows = await db.body.where('date').aboveOrEqual(from).toArray();
      const w = rows.filter((r) => r.weightKg).map((r) => ({ date: r.date, value: r.weightKg! }));
      const avg = avg7(w, today());
      if (avg) return Math.round(avg * 10) / 10;
      const latest = await db.body.orderBy('date').reverse().filter((r) => !!r.weightKg).first();
      return latest?.weightKg ?? 68;
    }, []) ?? 68
  );
}

export function useSyncStatus(): SyncStatus {
  const [s, setS] = useState(getSyncStatus());
  useEffect(() => {
    const unsub = subscribeSync(setS);
    return () => {
      unsub();
    };
  }, []);
  return s;
}

/** Re-render every `ms` (for timers). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** True when an AI service is chosen and can actually be used (has its key). */
export function useAi(): boolean {
  return (
    useLiveQuery(async () => {
      const id = (await db.settings.get('settings'))?.aiProvider ?? 'none';
      return id === 'ollama' || (id !== 'none' && !!(await db.meta.get(`key:${id}`))?.value);
    }, []) ?? false
  );
}

/** The person's own foods plus the built-in ones. Null until loaded. */
export function useFoods(): Food[] | null {
  const own = useLiveQuery(() => db.foods.orderBy('name').toArray(), []);
  return useMemo(() => (own ? mergeFoods(own) : null), [own]);
}
