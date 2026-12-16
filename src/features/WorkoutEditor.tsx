// The exercise list of one workout: drag to reorder, tap to change sets and reps, swap, remove with undo.
// It only reports changes, so the same editor works on the live plan and on a draft.
import { useState, type ReactNode } from 'react';
import { variation } from '../core/coach/suggest';
import type { Exercise, ProgramDay, ProgramItem } from '../core/model';
import { SETS_GOOD, SETS_HIGH, weeklySets, type Lookup } from '../core/volume';
import { MUSCLES } from '../core/catalog';
import { Icon } from '../ui/icons';
import { Button, cx, Stepper } from '../ui/kit';
import { Reorder } from '../ui/Reorder';
import { toast } from '../ui/toast';
import { ExercisePicker, ExerciseSheet } from './ExercisePicker';

export const repText = (it: Pick<ProgramItem, 'repMin' | 'repMax'>) => (it.repMax === null ? 'max reps' : it.repMin === it.repMax ? `${it.repMin}` : `${it.repMin}–${it.repMax}`);
const restText = (s: number) => (s >= 120 ? `${+(s / 60).toFixed(1)} min rest` : `${s} s rest`);

interface Props {
  day: ProgramDay;
  days: ProgramDay[];
  pool: Exercise[];
  lookup: Lookup;
  onChange: (items: ProgramItem[]) => void;
  onCreate?: (e: Exercise) => Promise<unknown> | void;
  onEditExercise?: (e: Exercise) => void;
}

export function WorkoutEditor({ day, days, pool, lookup, onChange, onCreate, onEditExercise }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [swap, setSwap] = useState<string | null>(null);
  const [details, setDetails] = useState<Exercise | null>(null);
  const { items } = day;
  const patch = (id: string, c: Partial<ProgramItem>) => onChange(items.map((i) => (i.exerciseId === id ? { ...i, ...c } : i)));
  const swapping = swap ? lookup(swap) : undefined;
  const swapIdeas = swapping ? [variation(swapping, day, days, pool), ...pool.filter((e) => e.pattern && e.pattern === swapping.pattern && e.id !== swapping.id)].filter((e): e is Exercise => !!e) : [];

  return (
    <>
      {items.length === 0 && <p className="py-2 text-sm text-muted">No exercises yet.</p>}
      <Reorder
        items={items}
        keyOf={(i) => i.exerciseId}
        onReorder={onChange}
        className="divide-y divide-line"
        render={(it, _i, grip) => {
          const ex = lookup(it.exerciseId);
          const isOpen = open === it.exerciseId;
          return (
            <div>
              <div className="flex items-center gap-1">
                <button type="button" className="flex min-h-15 min-w-0 flex-1 items-center gap-3 py-2 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : it.exerciseId)}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium leading-tight">{ex?.name ?? 'Unknown exercise'}</span>
                    <span className="block text-sm text-muted tnum">
                      {it.sets} × {repText(it)}
                      {ex && `, ${restText(ex.restSec)}`}
                      {it.optional && ', optional'}
                    </span>
                  </span>
                  <Icon name="down" className={cx('h-4 w-4 text-faint transition-transform', isOpen && 'rotate-180')} />
                </button>
                {grip}
              </div>
              {isOpen && ex && (
                <div className="pb-4">
                  <div className="space-y-2 rounded-xl bg-surface-2 p-3">
                    <Row label="Sets">
                      <Stepper key={`s${it.exerciseId}`} value={it.sets} step={1} min={1} decimals={0} onChange={(v) => patch(it.exerciseId, { sets: Math.min(10, Math.max(1, v)) })} />
                    </Row>
                    <Row label={it.repMax === null ? 'At least' : 'Reps from'}>
                      <Stepper key={`a${it.exerciseId}`} value={it.repMin} step={1} min={1} decimals={0} onChange={(v) => patch(it.exerciseId, { repMin: Math.max(1, v), repMax: it.repMax === null ? null : Math.max(v, it.repMax) })} />
                    </Row>
                    {it.repMax !== null && (
                      <Row label="to">
                        <Stepper key={`b${it.exerciseId}`} value={it.repMax} step={1} min={1} decimals={0} onChange={(v) => patch(it.exerciseId, { repMax: Math.max(1, v), repMin: Math.min(it.repMin, Math.max(1, v)) })} />
                      </Row>
                    )}
                    <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
                      As many reps as possible
                      <input type="checkbox" checked={it.repMax === null} onChange={(e) => patch(it.exerciseId, { repMax: e.target.checked ? null : Math.max(it.repMin, ex.repMax ?? it.repMin + 4) })} />
                    </label>
                    <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
                      Optional, skip when short on time
                      <input type="checkbox" checked={!!it.optional} onChange={(e) => patch(it.exerciseId, { optional: e.target.checked || undefined })} />
                    </label>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <Button size="sm" onClick={() => setSwap(it.exerciseId)}>
                      Swap
                    </Button>
                    <Button size="sm" onClick={() => setDetails(ex)}>
                      Details
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        const before = items;
                        onChange(items.filter((i) => i.exerciseId !== it.exerciseId));
                        toast(`Removed ${ex.name}`, () => onChange(before));
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        }}
      />
      <Button className="mt-3 w-full" onClick={() => setAdding(true)}>
        <Icon name="plus" /> Add exercises
      </Button>

      <ExercisePicker
        open={adding}
        onClose={() => setAdding(false)}
        title={`Add to ${day.name}`}
        pool={pool}
        multi
        create={onCreate}
        exclude={items.map((i) => i.exerciseId)}
        onPick={(list) => onChange([...items, ...list.map((e) => ({ exerciseId: e.id, sets: 3, repMin: e.repMin, repMax: e.repMax }))])}
      />
      <ExercisePicker
        open={!!swap}
        onClose={() => setSwap(null)}
        title={`Swap ${swapping?.name ?? ''}`}
        pool={pool}
        create={onCreate}
        muscle={swapping?.muscleGroup}
        suggested={[...new Map(swapIdeas.map((e) => [e.id, e])).values()].slice(0, 4)}
        exclude={items.map((i) => i.exerciseId)}
        onPick={([e]) => {
          const before = items;
          onChange(items.map((i) => (i.exerciseId === swap ? { ...i, exerciseId: e.id, repMin: e.repMin, repMax: e.repMax } : i)));
          toast(`Swapped for ${e.name}`, () => onChange(before));
        }}
      />
      {details && <ExerciseSheet exercise={details} onClose={() => setDetails(null)} onSave={onEditExercise} />}
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      {children}
    </div>
  );
}

/** Weekly sets per muscle, so gaps in a plan are visible at a glance. */
export function MuscleVolume({ days, lookup }: { days: ProgramDay[]; lookup: Lookup }) {
  const sets = weeklySets(days, lookup);
  const max = Math.max(20, ...sets.values());
  return (
    <div>
      <ul className="space-y-2.5">
        {MUSCLES.map((m) => {
          const n = sets.get(m.value) ?? 0;
          return (
            <li key={m.value} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-2 text-sm">
              <span>{m.label}</span>
              <span className="relative h-1.5 rounded-full bg-surface-2">
                <span className={cx('absolute inset-y-0 left-0 rounded-full', n < SETS_GOOD ? 'bg-faint' : 'bg-ink')} style={{ width: `${Math.min(100, (n / max) * 100)}%` }} />
              </span>
              <span className="text-right text-muted tnum">{Math.round(n)}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-sm text-muted">
        Sets a week. Helping muscles count half. About {SETS_GOOD}–20 suits most people; beyond {SETS_HIGH}, extra sets add little.
      </p>
    </div>
  );
}


