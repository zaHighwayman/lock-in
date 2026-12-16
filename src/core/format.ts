// One way to write numbers, everywhere.
export const num = (n: number, decimals = 0): string => (Object.is(n, -0) ? 0 : n).toLocaleString('en-GB', { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
/** "+0.4", "−1.2", "0" */
export const signed = (n: number, decimals = 1): string => {
  const r = Number(n.toFixed(decimals));
  return r === 0 ? '0' : `${r > 0 ? '+' : '−'}${num(Math.abs(r), decimals)}`;
};
export const hm = (min: number): string => {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
};
const kgText = (w: number) => `${num(w, Number.isInteger(w) ? 0 : Number.isInteger(w * 10) ? 1 : 2)}\u00a0kg`;
/** One set: "35 kg × 6", or "8 reps" without a weight. */
export const setText = (weight: number, reps: number): string => (weight ? `${kgText(weight)} × ${reps}` : `${reps} reps`);
/** "3 × 8 at 32.5 kg" when every set was the same, otherwise "32.5 kg × 8, 8, 7" or each set on its own. */
export const setsText = (sets: { weight: number; reps: number }[]): string => {
  const kg = kgText;
  if (!sets.length) return '';
  const w = sets[0].weight;
  const sameW = sets.every((s) => s.weight === w);
  if (sameW && sets.every((s) => s.reps === sets[0].reps)) return `${sets.length} × ${sets[0].reps}${w ? ` at ${kg(w)}` : ''}`;
  if (sameW) return `${sets.map((s) => s.reps).join(', ')} reps${w ? ` at ${kg(w)}` : ''}`;
  return sets.map((s) => (s.weight ? `${kg(s.weight)} × ${s.reps}` : `${s.reps}`)).join(', ');
};
