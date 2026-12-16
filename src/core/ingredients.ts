// "2 dl rice", "400g chicken breast", "3 eggs", "½ onion", "rice 2 dl" → a name and a weight in grams.

export interface ParsedIngredient {
  name: string;
  grams: number | null;
  /** what was typed, when grams had to be worked out from a volume or a count */
  from?: string;
}

// grams in one decilitre
const DL: [RegExp, number][] = [
  [/oil|öljy|butter|margarine/i, 91], [/oat|kaura|flake|hiutale|muesli|granola/i, 38], [/flour|jauho/i, 62], [/protein powder|whey/i, 40], [/cocoa/i, 45],
  [/pasta|macaroni|penne|fusilli/i, 40], [/rice|riisi|quinoa|bulgur|couscous|barley/i, 83], [/lentil|linssi|split pea|chickpea|bean|papu/i, 80], [/sugar|sokeri/i, 85], [/honey|syrup|hunaja/i, 140],
  [/grated|shredded|raaste/i, 40], [/spinach|lettuce|salad|herb|parsley|basil|cilantro/i, 12], [/berr|marja/i, 55], [/nut|seed|almond|pähkin|siemen/i, 60], [/pea|corn|maissi|herne/i, 65], [/onion|sipuli|pepper|carrot|porkkana/i, 55],
];
// grams in one piece
const PIECE: [RegExp, number][] = [
  [/garlic|valkosipuli/i, 4], [/\begg|kananmun/i, 55], [/spring onion/i, 15], [/onion|sipuli/i, 100], [/sweet potato|bataatti/i, 200], [/potato|peruna/i, 90], [/carrot|porkkana/i, 80], [/(bell|sweet|red|green|yellow) pepper|paprika\b/i, 150],
  [/cherry tomato/i, 12], [/tomato|tomaatti/i, 110], [/cucumber|kurkku/i, 350], [/courgette|zucchini|kesäkurpitsa/i, 250], [/banana|banaani/i, 120], [/apple|omena/i, 150], [/lime/i, 50], [/lemon|sitruuna/i, 70], [/orange|appelsiini/i, 160], [/avocado/i, 140],
  [/chicken breast|broilerin filee/i, 160], [/thigh/i, 120], [/salmon|lohi/i, 150], [/tortilla|wrap/i, 45], [/slice|viipale|bread|leipä/i, 35], [/chil/i, 10], [/broccoli/i, 350], [/cauliflower/i, 600], [/cabbage|kaali/i, 900],
];
const hit = (list: [RegExp, number][], name: string) => list.find(([re]) => re.test(name))?.[1];

const UNIT: Record<string, string> = {
  g: 'g', gr: 'g', gram: 'g', grams: 'g', kg: 'kg', l: 'l', litre: 'l', liter: 'l', litres: 'l', liters: 'l', dl: 'dl', cl: 'cl', ml: 'ml',
  tbsp: 'tbsp', tbs: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', rkl: 'tbsp', tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', tl: 'tsp', cup: 'cup', cups: 'cup', oz: 'oz', lb: 'lb', lbs: 'lb',
  can: 'can', cans: 'can', tin: 'can', tins: 'can', tlk: 'can', prk: 'can', clove: 'pc', cloves: 'pc', kynsi: 'pc', kynttä: 'pc', pc: 'pc', pcs: 'pc', piece: 'pc', pieces: 'pc', kpl: 'pc', x: 'pc', slice: 'slice', slices: 'slice', pinch: 'pinch',
};
const FRACTION: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const NUMBER = String.raw`(?:\d+\s+\d\/\d|\d\/\d|\d+(?:[.,]\d+)?\s*[½¼¾⅓⅔]?|[½¼¾⅓⅔])`;
const UNITS = Object.keys(UNIT).sort((a, b) => b.length - a.length).join('|');

function toNumber(s: string): number {
  const t = s.trim().replace(',', '.');
  const mixed = t.match(/^(?:(\d+)\s+)?(\d)\/(\d)$/);
  if (mixed) return Number(mixed[1] ?? 0) + Number(mixed[2]) / Number(mixed[3]);
  const f = t.slice(-1);
  if (FRACTION[f]) return Number(t.slice(0, -1) || 0) + FRACTION[f];
  return Number(t);
}

export function gramsFor(amount: number, unit: string, name: string): number {
  const dl = hit(DL, name) ?? 100;
  const piece = hit(PIECE, name) ?? 100;
  const g = { g: 1, kg: 1000, l: dl * 10, dl, cl: dl / 10, ml: dl / 100, tbsp: dl * 0.15, tsp: dl * 0.05, cup: dl * 2.4, oz: 28.35, lb: 453.6, can: /tuna|tonnikala/i.test(name) ? 150 : /bean|pea|lentil|papu|herne|linssi|corn|maissi/i.test(name) ? 230 : 400, slice: 35, pinch: 0.5, pc: piece }[unit] ?? 1;
  const v = amount * g;
  return v < 10 ? Math.round(v * 10) / 10 : Math.round(v);
}

export function parseIngredient(line: string): ParsedIngredient | null {
  const t = line.replace(/^[\s•*\-–·▢☐]+/, '').replace(/(\d)\s*[-–]\s*\d+(?=\s|[a-z])/i, '$1').trim();
  if (!t) return null;
  const before = t.match(new RegExp(`^(${NUMBER})\\s*(?:(${UNITS})\\b\\.?)?\\s*(?:of\\s+)?(.+)$`, 'i'));
  const after = before ? null : t.match(new RegExp(`^(.+?)[\\s,:(]+(${NUMBER})\\s*(${UNITS})?\\.?\\)?$`, 'i'));
  const [amount, unitWord, rawName] = before ? [before[1], before[2], before[3]] : after ? [after[2], after[3], after[1]] : [null, undefined, t];
  const name = rawName.trim().replace(/^[,.:-]\s*/, '').replace(/\s+/g, ' ');
  if (!name) return null;
  const nice = name[0].toUpperCase() + name.slice(1);
  if (amount === null) return { name: nice, grams: null };
  const n = toNumber(amount);
  if (!Number.isFinite(n) || n <= 0) return { name: nice, grams: null };
  const unit = unitWord ? UNIT[unitWord.toLowerCase()] : 'pc';
  // "200 chicken" almost always means grams
  if (!unitWord && n >= 20) return { name: nice, grams: Math.round(n) };
  const sized = /clove/i.test(unitWord ?? '') && !/garlic/i.test(name) ? `garlic ${name}` : name;
  return { name: nice, grams: gramsFor(n, unit, sized), ...(unit === 'g' || unit === 'kg' ? {} : { from: `${amount.trim()}${unitWord ? ` ${unitWord}` : ''}` }) };
}

/** A pasted list, one ingredient per line. Headings such as "For the sauce:" are skipped. */
export const parseIngredientList = (text: string): ParsedIngredient[] =>
  text.split(/\r?\n/).filter((l) => l.trim() && !/:\s*$/.test(l) && !/^ingredients$/i.test(l.trim())).map(parseIngredient).filter((x): x is ParsedIngredient => !!x);
