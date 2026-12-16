// Find an ingredient in the food library by name, forgiving case, punctuation and extra words.
import type { Food } from './model';

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9äöå%]+/g, ' ')
    .trim();

/** "eggs" → "egg", "potatoes" → "potato" */
const singular = (w: string) => w.replace(/oes$/, 'o').replace(/([^s])s$/, '$1');

/** First word group before a comma, e.g. "Chicken breast fillet, plain, raw" → "chicken breast fillet". */
const head = (s: string) => norm(s.split(',')[0]);

/**
 * Best library match for a typed ingredient name, or undefined.
 * Exact name, then the part before a comma, then another name for it, then a known name it starts with,
 * then every typed word somewhere in the name (shortest name wins).
 */
export function matchFood(name: string, foods: Food[]): Food | undefined {
  const n = norm(name);
  if (!n) return undefined;
  const exact = foods.find((f) => norm(f.name) === n);
  if (exact) return exact;
  const sameHead = foods.find((f) => head(f.name) === head(name));
  if (sameHead) return sameHead;
  const one = n.split(' ').map(singular).join(' ');
  const same = (a: string) => norm(a) === n || norm(a).split(' ').map(singular).join(' ') === one;
  const plain = foods.find((f) => same(f.name.split(',')[0])) ?? foods.find((f) => f.aliases?.some(same));
  if (plain) return plain;
  // "oliiviöljyä", "chicken breast fillets cut small": the longest known name the text starts with
  const started = foods
    .flatMap((f) => [head(f.name), ...(f.aliases ?? []).map(norm)].map((a) => ({ f, a })))
    .filter(({ a }) => a.length >= 4 && n.startsWith(a) && (n[a.length] === ' ' || n.length - a.length <= 3))
    .sort((x, y) => y.a.length - x.a.length)[0];
  if (started) return started.f;
  const words = n.split(' ').map(singular).filter((w) => w.length > 2);
  if (words.length === 0) return undefined;
  const hits = foods.filter((f) => {
    const fn = ` ${norm(f.name)}`;
    return words.every((w) => fn.includes(` ${w}`));
  });
  return hits.sort((a, b) => a.name.length - b.name.length)[0];
}

/** Foods for a search box: best matches first. */
export function searchFoods(query: string, foods: Food[]): Food[] {
  const q = norm(query);
  if (!q) return foods;
  const words = q.split(' ').map(singular);
  const score = (f: Food) => {
    const names = [norm(f.name), ...(f.aliases ?? []).map(norm)];
    if (names.some((x) => x === q) || head(f.name) === q) return 0;
    if (names.some((x) => x.startsWith(words[0]) && words.every((w) => x.includes(w)))) return 1;
    return names.some((x) => words.every((w) => ` ${x}`.includes(` ${w}`))) ? 2 : 9;
  };
  return foods.map((f, i) => ({ f, i, s: score(f) })).filter((x) => x.s < 9).sort((a, b) => a.s - b.s || a.i - b.i).map((x) => x.f);
}
