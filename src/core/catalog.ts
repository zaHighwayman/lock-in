// Built-in exercise catalogue. People only get a copy of an exercise when they use it, so their own list stays short.
import type { Exercise, LoadType, MuscleGroup } from './model';

export type Pattern =
  | 'h-press' | 'i-press' | 'v-press' | 'fly' | 'h-pull' | 'v-pull' | 'squat' | 'lunge' | 'hinge' | 'knee-ext' | 'knee-flex' | 'glute'
  | 'side-delt' | 'rear-delt' | 'curl' | 'triceps' | 'calf' | 'core';

type Row = [id: string, name: string, muscle: MuscleGroup, secondary: MuscleGroup[], load: LoadType, pattern: Pattern, repMin: number, repMax: number | null, increment: number, rest: number, cue: string];

const ROWS: Row[] = [
  // chest
  ['bench-press', 'Bench press', 'chest', ['triceps', 'shoulders'], 'barbell', 'h-press', 5, 8, 2.5, 180, 'Shoulder blades back, bar to lower chest.'],
  ['db-bench-press', 'Dumbbell bench press', 'chest', ['triceps', 'shoulders'], 'dumbbell', 'h-press', 6, 10, 2, 150, 'Lower until you feel the chest stretch.'],
  ['machine-chest-press', 'Machine chest press', 'chest', ['triceps', 'shoulders'], 'machine', 'h-press', 8, 12, 2.5, 120, 'Seat so the handles sit at mid-chest.'],
  ['push-up', 'Push-up', 'chest', ['triceps', 'shoulders', 'core'], 'bodyweight', 'h-press', 8, null, 2.5, 90, 'Body in one line, chest to the floor.'],
  ['incline-db-press', 'Incline DB press', 'chest', ['shoulders', 'triceps'], 'dumbbell', 'i-press', 8, 12, 2, 120, 'Bench at about 30 degrees.'],
  ['incline-bb-press', 'Incline barbell press', 'chest', ['shoulders', 'triceps'], 'barbell', 'i-press', 6, 10, 2.5, 150, 'Bar to the upper chest.'],
  ['incline-machine-press', 'Incline machine press', 'chest', ['shoulders', 'triceps'], 'machine', 'i-press', 8, 12, 2.5, 120, 'Press up and slightly in.'],
  ['decline-push-up', 'Feet-raised push-up', 'chest', ['shoulders', 'triceps'], 'bodyweight', 'i-press', 6, null, 2.5, 90, 'Feet on a chair, hips level.'],
  ['cable-fly', 'Cable fly', 'chest', [], 'cable', 'fly', 10, 15, 1.25, 75, 'Open wide, soft elbows.'],
  ['pec-deck', 'Pec deck', 'chest', [], 'machine', 'fly', 10, 15, 2.5, 75, 'Pause in the stretch.'],
  ['db-fly', 'Dumbbell fly', 'chest', [], 'dumbbell', 'fly', 10, 15, 1, 75, 'Light weight, long stretch.'],
  // shoulders
  ['overhead-press', 'Overhead press', 'shoulders', ['triceps'], 'barbell', 'v-press', 6, 10, 2.5, 150, 'Squeeze glutes, bar straight up.'],
  ['db-shoulder-press', 'DB shoulder press', 'shoulders', ['triceps'], 'dumbbell', 'v-press', 8, 12, 2, 120, 'Lower to ear height.'],
  ['machine-shoulder-press', 'Machine shoulder press', 'shoulders', ['triceps'], 'machine', 'v-press', 8, 12, 2.5, 120, 'Keep your back on the pad.'],
  ['pike-push-up', 'Pike push-up', 'shoulders', ['triceps'], 'bodyweight', 'v-press', 5, null, 2.5, 90, 'Hips high, head between hands.'],
  ['lateral-raise', 'Lateral raise', 'shoulders', [], 'dumbbell', 'side-delt', 12, 20, 1, 60, 'Lead with the elbows.'],
  ['cable-lateral-raise', 'Cable lateral raise', 'shoulders', [], 'cable', 'side-delt', 12, 20, 1.25, 60, 'Cable behind you, long range.'],
  ['machine-lateral-raise', 'Machine lateral raise', 'shoulders', [], 'machine', 'side-delt', 12, 20, 2.5, 60, 'Push with the elbows.'],
  ['rear-delt-fly', 'Rear-delt fly', 'shoulders', ['back'], 'dumbbell', 'rear-delt', 12, 20, 1, 60, 'Sweep out, not back.'],
  ['reverse-pec-deck', 'Reverse pec deck', 'shoulders', ['back'], 'machine', 'rear-delt', 12, 20, 2.5, 60, 'Arms long, chest on the pad.'],
  ['face-pull', 'Face pull', 'shoulders', ['back'], 'cable', 'rear-delt', 12, 20, 2.5, 60, 'Pull to the forehead.'],
  // back
  ['barbell-row', 'Barbell row', 'back', ['biceps', 'shoulders'], 'barbell', 'h-pull', 6, 10, 2.5, 150, 'Hinge and hold, pull to the belly.'],
  ['chest-supported-row', 'Chest-supported row', 'back', ['biceps', 'shoulders'], 'machine', 'h-pull', 8, 12, 2.5, 120, 'Let the shoulder blades open each rep.'],
  ['seated-cable-row', 'Seated cable row', 'back', ['biceps', 'shoulders'], 'cable', 'h-pull', 8, 12, 2.5, 120, 'Stretch forward, pull to the waist.'],
  ['db-row', 'One-arm dumbbell row', 'back', ['biceps', 'shoulders'], 'dumbbell', 'h-pull', 8, 12, 2, 90, 'Pull the elbow to the hip.'],
  ['inverted-row', 'Inverted row', 'back', ['biceps', 'shoulders'], 'bodyweight', 'h-pull', 6, null, 2.5, 90, 'Body straight, chest to the bar.'],
  ['pull-up', 'Pull-up', 'back', ['biceps'], 'bodyweight', 'v-pull', 5, null, 2.5, 150, 'Full hang to chin over the bar.'],
  ['chin-up', 'Chin-up', 'back', ['biceps'], 'bodyweight', 'v-pull', 5, null, 2.5, 150, 'Palms towards you, elbows down.'],
  ['lat-pulldown', 'Lat pulldown', 'back', ['biceps'], 'cable', 'v-pull', 8, 12, 2.5, 120, 'Elbows to your sides.'],
  ['single-arm-pulldown', 'Single-arm pulldown', 'back', ['biceps'], 'cable', 'v-pull', 8, 12, 2.5, 90, 'Reach high, pull to the hip.'],
  ['straight-arm-pulldown', 'Straight-arm pulldown', 'back', [], 'cable', 'v-pull', 10, 15, 2.5, 75, 'Arms long, sweep to the thighs.'],
  ['db-pullover', 'Dumbbell pullover', 'back', ['chest'], 'dumbbell', 'v-pull', 10, 15, 2, 75, 'Hips low, long stretch overhead.'],
  ['shrug', 'Shrug', 'back', [], 'dumbbell', 'h-pull', 10, 15, 2, 75, 'Straight up, pause at the top.'],
  // arms
  ['barbell-curl', 'Barbell curl', 'biceps', [], 'barbell', 'curl', 8, 12, 2.5, 90, 'Elbows still.'],
  ['incline-db-curl', 'Incline DB curl', 'biceps', [], 'dumbbell', 'curl', 8, 15, 1, 75, 'Arms hang behind the body.'],
  ['hammer-curl', 'Hammer curl', 'biceps', [], 'dumbbell', 'curl', 8, 12, 1, 75, 'Thumbs up all the way.'],
  ['db-curl', 'Dumbbell curl', 'biceps', [], 'dumbbell', 'curl', 8, 12, 1, 75, 'Turn the palm up as you lift.'],
  ['preacher-curl', 'Preacher curl', 'biceps', [], 'machine', 'curl', 8, 12, 2.5, 75, 'Straighten fully at the bottom.'],
  ['cable-curl', 'Cable curl', 'biceps', [], 'cable', 'curl', 10, 15, 1.25, 75, 'Step back so the arms start stretched.'],
  ['triceps-pushdown', 'Triceps pushdown', 'triceps', [], 'cable', 'triceps', 10, 15, 1.25, 75, 'Elbows pinned.'],
  ['overhead-triceps-ext', 'Overhead triceps extension', 'triceps', [], 'cable', 'triceps', 10, 15, 1.25, 75, 'Deep stretch behind the head.'],
  ['db-overhead-ext', 'Dumbbell overhead extension', 'triceps', [], 'dumbbell', 'triceps', 10, 15, 1, 75, 'Elbows point up.'],
  ['skull-crusher', 'Skull crusher', 'triceps', [], 'barbell', 'triceps', 8, 12, 2.5, 90, 'Lower behind the head, not to it.'],
  ['dips', 'Dips', 'triceps', ['chest', 'shoulders'], 'bodyweight', 'triceps', 6, 12, 2.5, 120, 'Stop when the shoulders feel stretched.'],
  ['close-grip-pushup', 'Close-grip push-up', 'triceps', ['chest'], 'bodyweight', 'triceps', 8, null, 2.5, 75, 'Hands under the chest.'],
  ['close-grip-bench', 'Close-grip bench press', 'triceps', ['chest', 'shoulders'], 'barbell', 'triceps', 6, 10, 2.5, 150, 'Hands just inside shoulder width.'],
  // legs
  ['squat', 'Back squat', 'quads', ['glutes', 'core'], 'barbell', 'squat', 5, 8, 2.5, 180, 'Brace, sit between the hips.'],
  ['front-squat', 'Front squat', 'quads', ['glutes', 'core'], 'barbell', 'squat', 5, 8, 2.5, 180, 'Elbows high.'],
  ['hack-squat', 'Hack squat', 'quads', ['glutes'], 'machine', 'squat', 6, 10, 5, 150, 'Go as deep as you control.'],
  ['leg-press', 'Leg press', 'quads', ['glutes'], 'machine', 'squat', 8, 12, 5, 150, 'Lower back stays on the pad.'],
  ['goblet-squat', 'Goblet squat', 'quads', ['glutes', 'core'], 'dumbbell', 'squat', 8, 15, 2, 90, 'Elbows inside the knees.'],
  ['bodyweight-squat', 'Bodyweight squat', 'quads', ['glutes'], 'bodyweight', 'squat', 15, null, 0, 60, 'Slow down, stand up fast.'],
  ['bulgarian-split-squat', 'Bulgarian split squat', 'quads', ['glutes'], 'dumbbell', 'lunge', 8, 12, 2, 90, 'Back foot on a bench, drop straight down.'],
  ['bw-split-squat', 'Split squat (bodyweight)', 'quads', ['glutes'], 'bodyweight', 'lunge', 10, null, 2.5, 75, 'Back knee almost to the floor.'],
  ['walking-lunge', 'Walking lunge', 'quads', ['glutes'], 'dumbbell', 'lunge', 8, 12, 2, 90, 'Long steps, tall chest.'],
  ['step-up', 'Step-up', 'quads', ['glutes'], 'dumbbell', 'lunge', 8, 12, 2, 75, 'Push through the top foot only.'],
  ['leg-extension', 'Leg extension', 'quads', [], 'machine', 'knee-ext', 10, 15, 2.5, 90, 'Pause at the top.'],
  ['deadlift', 'Deadlift', 'hamstrings', ['glutes', 'back', 'core'], 'barbell', 'hinge', 3, 6, 2.5, 210, 'Push the floor away, bar close.'],
  ['romanian-deadlift', 'Romanian deadlift', 'hamstrings', ['glutes', 'back'], 'barbell', 'hinge', 6, 10, 2.5, 150, 'Hips back until the hamstrings pull.'],
  ['db-rdl', 'Dumbbell Romanian deadlift', 'hamstrings', ['glutes', 'back'], 'dumbbell', 'hinge', 8, 12, 2, 120, 'Dumbbells slide down the thighs.'],
  ['single-leg-rdl', 'Single-leg hinge (bodyweight)', 'hamstrings', ['glutes'], 'bodyweight', 'hinge', 10, null, 2.5, 60, 'Hips square to the floor.'],
  ['back-extension', 'Back extension', 'hamstrings', ['glutes', 'back'], 'bodyweight', 'hinge', 10, 15, 2.5, 90, 'Move at the hips.'],
  ['leg-curl', 'Lying leg curl', 'hamstrings', [], 'machine', 'knee-flex', 10, 15, 2.5, 90, 'Hips stay down.'],
  ['seated-leg-curl', 'Seated leg curl', 'hamstrings', [], 'machine', 'knee-flex', 8, 12, 2.5, 90, 'Lean forward a little.'],
  ['nordic-curl', 'Nordic curl', 'hamstrings', [], 'bodyweight', 'knee-flex', 3, 8, 0, 120, 'Lower as slowly as you can.'],
  ['hip-thrust', 'Hip thrust', 'glutes', ['hamstrings'], 'barbell', 'glute', 8, 12, 5, 120, 'Chin down, lock out with the glutes.'],
  ['glute-bridge', 'Glute bridge (bodyweight)', 'glutes', ['hamstrings'], 'bodyweight', 'glute', 12, null, 2.5, 60, 'One leg when two gets easy.'],
  ['cable-kickback', 'Cable kickback', 'glutes', [], 'cable', 'glute', 10, 15, 1.25, 60, 'Small hinge, long leg.'],
  ['hip-abduction', 'Hip abduction', 'glutes', [], 'machine', 'glute', 12, 20, 2.5, 60, 'Push the knees out, no bouncing.'],
  ['calf-raise', 'Calf raise', 'calves', [], 'machine', 'calf', 10, 20, 2.5, 60, 'Full stretch, pause at the top.'],
  ['seated-calf-raise', 'Seated calf raise', 'calves', [], 'machine', 'calf', 12, 20, 2.5, 60, 'Slow into the stretch.'],
  ['bw-calf-raise', 'Single-leg calf raise', 'calves', [], 'bodyweight', 'calf', 12, null, 2.5, 45, 'Heel below the step.'],
  // core
  ['cable-crunch', 'Cable crunch', 'core', [], 'cable', 'core', 10, 15, 2.5, 60, 'Curl the ribs to the hips.'],
  ['hanging-leg-raise', 'Hanging leg raise', 'core', [], 'bodyweight', 'core', 8, 15, 0, 60, 'Lift the pelvis, not only the legs.'],
  ['ab-wheel', 'Ab wheel', 'core', [], 'bodyweight', 'core', 6, 12, 0, 75, 'Ribs down, roll out slowly.'],
  ['reverse-crunch', 'Reverse crunch', 'core', [], 'bodyweight', 'core', 12, null, 0, 45, 'Roll the hips off the floor.'],
  ['machine-crunch', 'Machine crunch', 'core', [], 'machine', 'core', 10, 15, 2.5, 60, 'Exhale as you curl.'],
  ['pallof-press', 'Pallof press', 'core', [], 'cable', 'core', 10, 15, 1.25, 45, 'Resist the twist.'],
];

export interface CatalogExercise extends Exercise {
  pattern: Pattern;
}

export const CATALOG: CatalogExercise[] = ROWS.map(([id, name, muscleGroup, secondary, loadType, pattern, repMin, repMax, increment, restSec, cue]) => ({
  id, name, muscleGroup, secondary, loadType, pattern, repMin, repMax, increment, restSec, cue, updatedAt: 0,
  kind: secondary.length ? 'compound' : 'isolation',
}));

const CATALOG_BY_ID = new Map(CATALOG.map((e) => [e.id, e]));
export const catalogById = (id: string) => CATALOG_BY_ID.get(id);

export const MUSCLES: { value: MuscleGroup; label: string }[] = [
  { value: 'chest', label: 'Chest' }, { value: 'back', label: 'Back' }, { value: 'shoulders', label: 'Shoulders' },
  { value: 'biceps', label: 'Biceps' }, { value: 'triceps', label: 'Triceps' }, { value: 'quads', label: 'Quads' },
  { value: 'hamstrings', label: 'Hamstrings' }, { value: 'glutes', label: 'Glutes' }, { value: 'calves', label: 'Calves' }, { value: 'core', label: 'Core' },
];
export const muscleLabel = (m: MuscleGroup) => MUSCLES.find((x) => x.value === m)?.label ?? m;

export const LOADS: { value: LoadType; label: string }[] = [
  { value: 'barbell', label: 'Barbell' }, { value: 'dumbbell', label: 'Dumbbell' }, { value: 'machine', label: 'Machine' },
  { value: 'cable', label: 'Cable' }, { value: 'bodyweight', label: 'Bodyweight' },
];

/** The person's own exercises first; catalogue entries fill the gaps. Their edits always win. */
export function mergeExercises(own: Exercise[]): Exercise[] {
  const have = new Map(own.map((e) => [e.id, e]));
  const merged = own.map((e) => {
    const c = CATALOG_BY_ID.get(e.id);
    return c ? { ...c, ...e, secondary: e.secondary ?? c.secondary, pattern: e.pattern ?? c.pattern, cue: e.cue ?? c.cue } : e;
  });
  return [...merged, ...CATALOG.filter((c) => !have.has(c.id))];
}

const norm = (s: string) =>
  s.toLowerCase()
    .replace(/\bdb\b|\bdumbbells?\b/g, 'dumbbell').replace(/\bbb\b/g, 'barbell').replace(/\bohp\b/g, 'overhead press').replace(/\brdls?\b/g, 'romanian deadlift')
    .replace(/[^a-z0-9äöå]+/g, ' ').replace(/\b(\w{3,})s\b/g, '$1').trim();

/** A name inside a sentence: "bench press", but still "Romanian deadlift" and "DB fly". */
export const inSentence = (name: string) => name.replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase()).replace(/\b(romanian|bulgarian|nordic|arnold)\b/g, (w) => w[0].toUpperCase() + w.slice(1));

/** Find an exercise from a typed or AI-written name. Exact first, then all words present. */
export function findExercise(name: string, list: Exercise[]): Exercise | undefined {
  const n = norm(name);
  if (!n) return undefined;
  const exact = list.find((e) => norm(e.name) === n);
  if (exact) return exact;
  const words = n.split(' ');
  const hits = list.filter((e) => {
    const w = norm(e.name).split(' ');
    return words.every((x) => w.includes(x)) || (w.length > 1 && w.every((x) => words.includes(x)));
  });
  return hits.sort((a, b) => Math.abs(norm(a.name).length - n.length) - Math.abs(norm(b.name).length - n.length))[0];
}

/** Ranked search for the picker: name starts, words start, then muscle or equipment. */
export function searchExercises(q: string, list: Exercise[]): Exercise[] {
  const n = norm(q);
  if (!n) return list;
  const words = n.split(' ');
  return list
    .map((e) => {
      const name = norm(e.name);
      const hay = `${name} ${e.muscleGroup} ${e.loadType}`;
      if (!words.every((w) => hay.includes(w))) return null;
      return { e, score: name.startsWith(n) ? 0 : words.every((w) => name.includes(w)) ? 1 : 2 };
    })
    .filter((x): x is { e: Exercise; score: number } => !!x)
    .sort((a, b) => a.score - b.score || a.e.name.length - b.e.name.length)
    .map((x) => x.e);
}

const GUESS: [RegExp, MuscleGroup, MuscleGroup[], Pattern][] = [
  [/leg curl|nordic|ham(string)? curl/, 'hamstrings', [], 'knee-flex'],
  [/deadlift|rdl|good ?morning|hinge|hyperext|back ext/, 'hamstrings', ['glutes', 'back'], 'hinge'],
  [/calf|calves/, 'calves', [], 'calf'],
  [/leg ext|sissy/, 'quads', [], 'knee-ext'],
  [/lunge|split squat|step ?up/, 'quads', ['glutes'], 'lunge'],
  [/squat|leg press|hack/, 'quads', ['glutes'], 'squat'],
  [/thrust|glute|kickback|abduct/, 'glutes', [], 'glute'],
  [/curl/, 'biceps', [], 'curl'],
  [/tricep|pushdown|skull|dip\b|dips/, 'triceps', [], 'triceps'],
  [/lateral|side raise|side delt|upright/, 'shoulders', [], 'side-delt'],
  [/rear delt|face pull|reverse (fly|pec)/, 'shoulders', ['back'], 'rear-delt'],
  [/overhead|shoulder|military|arnold|pike/, 'shoulders', ['triceps'], 'v-press'],
  [/fly|flye|pec deck|crossover/, 'chest', [], 'fly'],
  [/incline/, 'chest', ['shoulders', 'triceps'], 'i-press'],
  [/bench|chest|push ?up|press/, 'chest', ['triceps', 'shoulders'], 'h-press'],
  [/pull ?up|chin ?up|pull ?down|lat\b|pullover/, 'back', ['biceps'], 'v-pull'],
  [/row|shrug|back/, 'back', ['biceps'], 'h-pull'],
  [/crunch|plank|ab\b|abs|core|sit ?up|leg raise|twist|hollow/, 'core', [], 'core'],
];

/** Sensible starting values for an exercise someone types in, so creating one takes a single tap. */
export function guessExercise(name: string, id: string): Exercise {
  const n = name.toLowerCase();
  const hit = GUESS.find(([re]) => re.test(n));
  const loadType: LoadType = /dumbbell|\bdb\b|goblet/.test(n) ? 'dumbbell'
    : /cable|rope|pulldown|pushdown/.test(n) ? 'cable'
    : /machine|smith|press machine|pec deck|hack|leg (press|curl|ext)/.test(n) ? 'machine'
    : /push ?up|pull ?up|chin ?up|\bdips?\b|plank|bodyweight|sit ?up|nordic|hollow|pike/.test(n) ? 'bodyweight'
    : /barbell|\bbb\b|\bbar\b|deadlift|squat|bench/.test(n) ? 'barbell' : 'dumbbell';
  const secondary = hit?.[2] ?? [];
  const compound = secondary.length > 0;
  return {
    id, updatedAt: 0, name: name.trim().replace(/^./, (c) => c.toUpperCase()),
    muscleGroup: hit?.[1] ?? 'chest', secondary, pattern: hit?.[3], loadType, kind: compound ? 'compound' : 'isolation',
    repMin: compound ? 6 : 10, repMax: compound ? 10 : 15,
    increment: loadType === 'dumbbell' ? (compound ? 2 : 1) : 2.5, restSec: compound ? 120 : 75,
  };
}
