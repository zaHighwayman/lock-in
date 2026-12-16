// Find an exercise, or make one by typing its name. Used everywhere an exercise can be chosen.
import { useMemo, useState } from 'react';
import { findExercise, guessExercise, LOADS, MUSCLES, muscleLabel, searchExercises } from '../core/catalog';
import type { Exercise, MuscleGroup } from '../core/model';
import { save, uid } from '../db/repo';
import { Icon } from '../ui/icons';
import { Button, cx, Field, inputCls, NumInput, Segmented, Sheet, Stepper } from '../ui/kit';
import { toast } from '../ui/toast';

export const exerciseMeta = (e: Exercise) => `${muscleLabel(e.muscleGroup)}, ${(LOADS.find((l) => l.value === e.loadType)?.label ?? e.loadType).toLowerCase()}`;

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  pool: Exercise[];
  onPick: (picked: Exercise[]) => void;
  multi?: boolean;
  suggested?: Exercise[];
  muscle?: MuscleGroup;
  exclude?: string[];
  /** drafts keep new exercises to themselves until the plan is accepted */
  create?: (e: Exercise) => Promise<unknown> | void;
}

export function ExercisePicker(p: Props) {
  if (!p.open) return null;
  return (
    <Sheet open onClose={p.onClose} title={p.title}>
      <Picker {...p} />
    </Sheet>
  );
}

function Picker({ onClose, pool, onPick, multi, suggested = [], muscle, exclude = [], create }: Props) {
  const [q, setQ] = useState('');
  const [m, setM] = useState<MuscleGroup | 'all'>(muscle ?? 'all');
  const [picked, setPicked] = useState<Exercise[]>([]);
  const list = useMemo(() => {
    const base = pool.filter((e) => !e.archived && !exclude.includes(e.id) && (q.trim() || m === 'all' || e.muscleGroup === m));
    const shown = new Set(suggested.map((e) => e.id));
    return q.trim() ? searchExercises(q, base) : base.filter((e) => !shown.has(e.id)).sort((a, b) => a.name.localeCompare(b.name));
  }, [pool, exclude, q, m, suggested]);
  const exact = q.trim() && findExercise(q, pool)?.name.toLowerCase() === q.trim().toLowerCase();

  const choose = (e: Exercise) => {
    if (!multi) {
      onPick([e]);
      onClose();
    } else setPicked((p) => (p.some((x) => x.id === e.id) ? p.filter((x) => x.id !== e.id) : [...p, e]));
  };
  const make = async () => {
    const e = guessExercise(q, uid());
    if (create) await create(e);
    else await save('exercises', e);
    toast(`Created. Filed under ${exerciseMeta(e).toLowerCase()}.`);
    setQ('');
    choose(e);
  };
  const row = (e: Exercise) => {
    const on = picked.some((x) => x.id === e.id);
    return (
      <li key={e.id}>
        <button type="button" className="flex min-h-13 w-full items-center gap-3 py-2 text-left" onClick={() => choose(e)} aria-pressed={multi ? on : undefined}>
          <span className="min-w-0 flex-1">
            <span className={cx('block leading-tight', on && 'font-semibold')}>{e.name}</span>
            <span className="block text-sm text-muted">{exerciseMeta(e)}</span>
          </span>
          {multi && <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', on ? 'bg-accent text-accent-ink' : 'bg-surface-2')}>{on && <Icon name="check" className="h-4 w-4" />}</span>}
        </button>
      </li>
    );
  };

  return (
    <div>
      <div className="relative mb-3">
        <Icon name="search" className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
        <input className={cx(inputCls, 'pl-10')} placeholder="Search or type a new one" value={q} onChange={(e) => setQ(e.target.value)} autoCorrect="off" aria-label="Search exercises" />
      </div>
      {!q.trim() && (
        <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4">
          {[{ value: 'all' as const, label: 'All' }, ...MUSCLES].map((x) => (
            <button type="button" key={x.value} aria-pressed={m === x.value} onClick={() => setM(x.value)} className={cx('min-h-9 shrink-0 rounded-lg px-3 text-sm', m === x.value ? 'bg-accent font-medium text-accent-ink' : 'bg-surface-2')}>
              {x.label}
            </button>
          ))}
        </div>
      )}
      <div className="h-[52dvh] overflow-y-auto">
        {q.trim() && !exact && (
          <button type="button" onClick={make} className="flex min-h-13 w-full items-center gap-3 border-b border-line py-2 text-left">
            <Icon name="plus" />
            <span className="min-w-0 flex-1 font-medium">Create “{q.trim()}”</span>
          </button>
        )}
        {!q.trim() && suggested.length > 0 && (
          <>
            <h3 className="pt-2 text-sm font-semibold">Good swaps</h3>
            <ul className="mb-3 divide-y divide-line border-b border-line">{suggested.map(row)}</ul>
          </>
        )}
        <ul className="divide-y divide-line">{list.map(row)}</ul>
      </div>
      {multi && (
        <Button
          variant="primary"
          size="lg"
          className="mt-3 w-full"
          disabled={!picked.length}
          onClick={() => {
            onPick(picked);
            onClose();
          }}
        >
          {picked.length ? `Add ${picked.length} ${picked.length === 1 ? 'exercise' : 'exercises'}` : 'Choose exercises'}
        </Button>
      )}
    </div>
  );
}

/** Name, muscles, equipment, weight steps and rest for one exercise. */
export function ExerciseSheet({ exercise, onClose, onSave }: { exercise: Exercise; onClose: () => void; onSave?: (e: Exercise) => void }) {
  const [e, setE] = useState(exercise);
  const set = (c: Partial<Exercise>) => {
    setEdited(true);
    setE((x) => ({ ...x, ...c }));
  };
  // a new one fills itself in from its name: "cable hammer curl" is biceps on a cable
  const isNew = !exercise.name;
  const [edited, setEdited] = useState(false);
  const others = MUSCLES.filter((m) => m.value !== e.muscleGroup);
  return (
    <Sheet open onClose={onClose} title={exercise.name || 'New exercise'}>
      <Field label="Name">
        <input className={inputCls} value={e.name} onChange={(x) => setE((y) => (isNew && !edited && x.target.value.trim() ? { ...guessExercise(x.target.value, y.id), name: x.target.value } : { ...y, name: x.target.value }))} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Main muscle">
          <select className={inputCls} value={e.muscleGroup} onChange={(x) => set({ muscleGroup: x.target.value as MuscleGroup, secondary: (e.secondary ?? []).filter((m) => m !== x.target.value) })}>
            {MUSCLES.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Equipment">
          <select className={inputCls} value={e.loadType} onChange={(x) => set({ loadType: x.target.value as Exercise['loadType'] })}>
            {LOADS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="mb-4">
        <div className="mb-1.5 text-sm text-muted">Also works (counts as half a set)</div>
        <div className="flex flex-wrap gap-2">
          {others.map((m) => {
            const on = e.secondary?.includes(m.value) ?? false;
            return (
              <button type="button" key={m.value} aria-pressed={on} onClick={() => set({ secondary: on ? e.secondary!.filter((x) => x !== m.value) : [...(e.secondary ?? []), m.value] })} className={cx('min-h-9 rounded-lg px-3 text-sm', on ? 'bg-accent text-accent-ink' : 'bg-surface-2')}>
                {m.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-sm">Add per step</span>
        <Stepper plain value={e.increment} step={0.25} unit="kg" onChange={(v) => set({ increment: v })} />
      </div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="text-sm">Rest</span>
        <Stepper plain value={e.restSec} step={15} decimals={0} unit="s" onChange={(v) => set({ restSec: v })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Usual reps, from">
          <NumInput value={e.repMin} onChange={(v) => set({ repMin: Math.max(1, Math.round(v ?? 1)) })} />
        </Field>
        <Field label="To (empty = max)">
          <NumInput value={e.repMax} placeholder="max" onChange={(v) => set({ repMax: v === null ? null : Math.round(v) })} />
        </Field>
      </div>
      <Field label="Reminder while training">
        <input className={inputCls} value={e.cue ?? ''} placeholder="A short cue for yourself" onChange={(x) => set({ cue: x.target.value })} />
      </Field>
      {!onSave && !isNew && (
        <Segmented className="mb-4" value={e.archived ? 'hidden' : 'shown'} onChange={(v) => set({ archived: v === 'hidden' })} options={[{ value: 'shown', label: 'In your list' }, { value: 'hidden', label: 'Hidden' }]} />
      )}
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        disabled={!e.name.trim()}
        onClick={async () => {
          const next = { ...e, name: e.name.trim(), kind: (e.secondary?.length ? 'compound' : 'isolation') as Exercise['kind'] };
          if (onSave) onSave(next);
          else await save('exercises', next);
          onClose();
        }}
      >
        Save
      </Button>
    </Sheet>
  );
}
