// Daily energy: a formula to start from, replaced by the person's own data once there is enough of it.
import { addDays, diffDays } from './dates';
import type { Goal, Profile } from './model';
import { age, maxDeficit } from './rules/guardrails';

type Who = Pick<Profile, 'sex' | 'heightCm' | 'birthYear'>;

/** Resting energy. Schofield (weight) for 10–17-year-olds, Mifflin–St Jeor for adults. */
export function restingKcal(p: Who, kg: number): number {
  const a = age(p.birthYear);
  const male = a < 18 ? 17.686 * kg + 658.2 : 10 * kg + 6.25 * p.heightCm - 5 * a + 5;
  const female = a < 18 ? 13.384 * kg + 692.6 : 10 * kg + 6.25 * p.heightCm - 5 * a - 161;
  return p.sex === 'male' ? male : p.sex === 'female' ? female : (male + female) / 2;
}

/** Maintenance estimate from activity. Formulas are easily off by 10 %, which is why the app corrects itself later. */
export function estimateMaintenance(p: Who, kg: number, sessionsPerWeek: number, steps: number | null): number {
  const base = steps === null ? 1.45 : steps < 5000 ? 1.35 : steps < 8000 ? 1.45 : steps < 12000 ? 1.55 : 1.65;
  return Math.round((restingKcal(p, kg) * (base + Math.min(7, sessionsPerWeek) * 0.025)) / 10) * 10;
}

export interface Measured {
  kcal: number;
  days: number;
}

/**
 * Maintenance from what was actually eaten and how weight moved (about 7,700 kcal per kg).
 * Needs two weeks of weigh-ins and at least 10 fully logged days; otherwise null.
 */
export function measuredMaintenance(intake: { date: string; kcal: number }[], weights: { date: string; value: number }[], ref: string): Measured | null {
  const from = addDays(ref, -20);
  // half-logged days would make maintenance look far too low
  const food = intake.filter((d) => d.date >= from && d.date < ref && d.kcal >= 1200);
  const w = weights.filter((x) => x.date >= from && x.date <= ref);
  if (food.length < 10 || w.length < 8) return null;
  const x = w.map((p) => diffDays(p.date, from));
  if (Math.max(...x) - Math.min(...x) < 13) return null;
  const mx = x.reduce((a, b) => a + b, 0) / x.length;
  const my = w.reduce((a, b) => a + b.value, 0) / w.length;
  const slope = x.reduce((a, xi, i) => a + (xi - mx) * (w[i].value - my), 0) / x.reduce((a, xi) => a + (xi - mx) ** 2, 0);
  const avg = food.reduce((a, d) => a + d.kcal, 0) / food.length;
  return { kcal: Math.round((avg - slope * 7700) / 10) * 10, days: food.length };
}

/** Is an energy deficit reasonable at all? Never for someone already light for their height. */
export function deficitAllowed(p: Who, kg: number): boolean {
  return kg / (p.heightCm / 100) ** 2 >= 18.5;
}

export function kcalForGoal(goal: Goal, maintenance: number, p: Who, kg: number): number {
  const delta = goal === 'lean-bulk' ? 250 : goal === 'cut' && deficitAllowed(p, kg) ? -Math.min(400, maxDeficit(goal, p.birthYear)) : 0;
  return Math.round((maintenance + delta) / 50) * 50;
}
