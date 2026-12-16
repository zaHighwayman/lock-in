// Read what someone typed ("4 days a week, 45 min, want bigger shoulders, cook on Sundays") into plan answers,
// so the questions arrive already filled in. Works without AI.
import { MUSCLES } from './catalog';
import type { MuscleGroup, Settings } from './model';
import { DEFAULT_WEEKDAYS, type PlanIntake } from './plan';

const WORDS: Record<string, number> = { one: 1, once: 1, two: 2, twice: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
const N = '(\\d+|one|once|two|twice|three|four|five|six|seven)';
const n = (s: string) => WORDS[s.toLowerCase()] ?? Number(s);
const DAY_WORDS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

const MUSCLE_WORDS: [RegExp, MuscleGroup[]][] = [
  [/chest|pecs?\b/, ['chest']], [/\bback\b(?!\s*(pain|hurts|ache|injur))|lats?\b|v-?taper/, ['back']], [/shoulder|delt|v-?taper/, ['shoulders']], [/\barms?\b/, ['biceps', 'triceps']], [/bicep/, ['biceps']], [/tricep/, ['triceps']],
  [/\blegs?\b(?!\s*day)|quads?\b/, ['quads', 'hamstrings']], [/hamstring/, ['hamstrings']], [/glute|butt|booty/, ['glutes']], [/cal(f|ves)\b/, ['calves']], [/\babs?\b|six.?pack|\bcore\b/, ['core']],
];

export function defaultIntake(s: Settings, gymDays: number[]): PlanIntake {
  const runs = Object.values(s.runSchedule).filter((r) => r.run).length;
  return {
    prompt: '', goal: s.goal, experience: 'some', weekdays: gymDays.length ? [...new Set(gymDays)].sort() : DEFAULT_WEEKDAYS[3], minutes: 60, equipment: s.equipment,
    focus: [], avoid: '', runs, runGoal: '', cookSessions: Math.min(3, Math.max(1, s.cookDays.length)), portions: 5, food: s.foodPreferences ?? '',
  };
}

export function readPrompt(text: string, base: PlanIntake): PlanIntake {
  const t = text.toLowerCase().replace(/[’]/g, "'");
  const q: PlanIntake = { ...base, prompt: text.trim() };

  if (/recomp|lose fat and (build|gain)|build muscle and lose|maintain/.test(t)) q.goal = 'recomp';
  else if (/lose (weight|fat|belly)|fat loss|weight loss|\bcut(ting)?\b|lean(er)? out|get lean|slim/.test(t)) q.goal = 'cut';
  else if (/bulk|gain (weight|muscle|size)|build (more )?muscle|get (big|bigger|massive)|bigger|put on/.test(t)) q.goal = 'lean-bulk';

  if (/beginner|never (lifted|trained|been)|new to|just start|first time/.test(t)) q.experience = 'new';
  else if (/advanced|(lifted|lifting|training|trained) (for )?(many|several|\d+) years|years of (lifting|training)/.test(t)) q.experience = 'years';

  const named = DAY_WORDS.map((d, i) => (new RegExp(`\\b(${d}|${d.slice(0, 3)})s?\\b`).test(t.replace(/(cook|prep)[^.,;]*/g, '')) ? i + 1 : 0)).filter(Boolean);
  const runPart = t.match(new RegExp(`(?:run|running|jog)\\w*\\s+(?:about\\s+)?${N}(?:\\s*(?:x|times|days))?|${N}\\s*(?:x\\s*)?(?:easy\\s+)?(?:runs?\\b|times running)`));
  if (runPart) q.runs = Math.min(6, n(runPart[1] ?? runPart[2]));
  else if (/no running|don't (want to )?run|hate running|without running/.test(t)) q.runs = 0;
  else if (/\b(run|running|jog|5 ?k|10 ?k|marathon)\b/.test(t) && q.runs === 0) q.runs = 2;
  const race = t.match(/(sub[- ]?\d+[^,.;]*|(5|10|21|42) ?k(m)?\b[^,.;]*|(half )?marathon[^,.;]*)/);
  if (race) q.runGoal = race[0].trim();

  const rest = runPart ? t.replace(runPart[0], ' ') : t;
  const freq = rest.match(new RegExp(`${N}\\s*(?:x|times|days?|workouts?|sessions?|gym)\\s*(?:a|per|/|every|each)?\\s*(?:week|wk|gym|workout|day)?`)) ?? rest.match(new RegExp(`(?:gym|lift|train|workout)\\w*\\s+${N}\\b(?!\\s*(?:min|hour|h\\b))`));
  if (named.length >= 2) q.weekdays = named;
  else if (freq && n(freq[1]) >= 1 && n(freq[1]) <= 7) q.weekdays = DEFAULT_WEEKDAYS[Math.min(6, n(freq[1]))];

  const min = t.match(/(\d{2,3})\s*-?\s*(?:min|minutes?)\b/);
  if (min) q.minutes = Math.min(120, Math.max(20, Number(min[1])));
  else if (/(an|one|1) hour/.test(t)) q.minutes = 60;
  else if (/(half an hour|30 ?min)/.test(t)) q.minutes = 30;

  if (/no equipment|body ?weight( only)?|calisthenics/.test(t) && !/kg|per/.test(t.match(/body ?weight.{0,6}/)?.[0] ?? '')) q.equipment = 'bodyweight';
  else if (/dumbbells?( only)?|at home|home (gym|workout)/.test(t) && !/\bgym\b(?<!home gym)/.test(t)) q.equipment = 'dumbbells';
  else if (/\bgym\b|barbell|machines?/.test(t)) q.equipment = 'gym';

  const avoid = [...t.matchAll(/(?:bad|sore|injured|hurt|painful)\s+(\w+)|(\w+)\s+(?:pain|hurts|injury|ache)|(?:no|avoid|hate|can't do|don't like)\s+((?!running|run\b|cook|meal|meat|equipment|time|gym)[a-z ]+?)(?=[,.;]| and | but |$)/g)]
    .map((m) => (m[1] ?? m[2] ?? m[3]).trim()).filter((x) => /knee|shoulder|back|elbow|wrist|hip|ankle|neck|squat|deadlift|bench|press|row|curl|lunge|machine|pull|dip|burpee/.test(x));
  if (avoid.length) q.avoid = [...new Set(avoid)].join(', ');

  const focus = MUSCLE_WORDS.filter(([re]) => re.test(t.replace(/(bad|sore|injured|hurt|painful)\s+\w+|\w+\s+(pain|hurts|injury|ache)/g, ''))).flatMap(([, m]) => m);
  if (focus.length && focus.length <= 5) q.focus = [...new Set(focus)].filter((m) => MUSCLES.some((x) => x.value === m));

  if (/no (cooking|meal ?prep|meals)|don't (want to )?cook|only (the )?(training|workouts?)/.test(t)) q.cookSessions = 0;
  else {
    const cook = t.match(new RegExp(`(?:cook|meal ?prep|prep)\\w*[^.,;]{0,12}?${N}\\s*(?:x|times|days?)?\\s*(?:a|per)?\\s*(?:week)?`)) ?? t.match(new RegExp(`${N}\\s*(?:x|times)?\\s*(?:a week\\s*)?(?:meal ?preps?|cook)`));
    if (cook && n(cook[1]) <= 7) q.cookSessions = Math.min(3, n(cook[1]));
    else if (/(cook|meal ?prep|prep)/.test(t) && q.cookSessions === 0) q.cookSessions = 1;
  }
  const portions = t.match(/(\d+)\s*(?:portions|meals|dinners|lunches)/);
  if (portions) q.portions = Math.min(21, Math.max(1, Number(portions[1])));
  const diet = [...t.matchAll(/\b(vegetarian|vegan|lactose[- ]free|gluten[- ]free|pescatarian|halal|no (?:meat|fish|nuts|dairy|eggs|pork|beef|mushrooms?))\b|allergic to ([a-z ]+?)(?=[,.;]| and |$)/g)].map((m) => m[1] ?? `allergic to ${m[2]}`);
  if (diet.length) q.food = [...new Set([...diet, ...(base.food ? [base.food] : [])])].join(', ');
  return q;
}
