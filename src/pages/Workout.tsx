// The logger. Every planned set is pre-filled; one tap logs it as planned and starts the rest timer.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { targetFor, addExerciseToSession, addSet, deleteSession, finishSession, historyFor, suggestionFor, swapExercise } from '../app/actions';
import { useExercises, useNow } from '../app/hooks';
import { hm, num, setsText, setText } from '../core/format';
import { formatDuration, shortDate } from '../core/dates';
import type { Exercise, ProgramDay, ProgramItem, SetLog, WorkoutSession } from '../core/model';
import { variation } from '../core/coach/suggest';
import { sessionScore, suggestNext } from '../core/rules/lifting';
import { patch, remove, save } from '../db/repo';
import { db } from '../db/schema';
import { ExercisePicker } from '../features/ExercisePicker';
import { repText } from '../features/WorkoutEditor';
import { Icon } from '../ui/icons';
import { Button, Card, LiveText, Page, Sheet, Stat, Stepper, cx } from '../ui/kit';
import { toast } from '../ui/toast';

const REST_KEY = 'lockin-rest';

function useRest() {
  const [rest, setRestState] = useState<{ endAt: number; total: number } | null>(() => {
    try {
      const r = JSON.parse(sessionStorage.getItem(REST_KEY) ?? 'null');
      return r && r.endAt > Date.now() ? r : null;
    } catch {
      return null;
    }
  });
  const setRest = (r: { endAt: number; total: number } | null) => {
    setRestState(r);
    try {
      if (r) sessionStorage.setItem(REST_KEY, JSON.stringify(r));
      else sessionStorage.removeItem(REST_KEY);
    } catch {
      /* storage unavailable: timer still works in memory */
    }
  };
  return [rest, setRest] as const;
}

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.25, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.6);
  } catch {
    /* no audio */
  }
}

/** Keep the screen on while a workout is open, so the phone never locks mid-rest. */
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const get = () => {
      if (document.visibilityState === 'visible') navigator.wakeLock.request('screen').then((l) => (gone ? void l.release() : (lock = l))).catch(() => undefined);
    };
    get();
    document.addEventListener('visibilitychange', get);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', get);
      lock?.release().catch(() => undefined);
    };
  }, [on]);
}

export default function WorkoutPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const session = useLiveQuery(async () => (await db.sessions.get(id)) ?? null, [id]);
  const sets = useLiveQuery(() => db.sets.where('sessionId').equals(id).toArray(), [id]) ?? [];
  const { pool, lookup } = useExercises();
  const day = useLiveQuery(async () => (session?.programDayId ? db.programDays.get(session.programDayId) : undefined), [session?.programDayId]);
  const [rest, setRest] = useRest();
  const [adding, setAdding] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [fresh, setFresh] = useState(false);
  const now = useNow(1000);
  useAwake(!!session && !session.endedAt);

  const groups = useMemo(() => {
    const m = new Map<string, { order: number; exerciseId: string; sets: SetLog[] }>();
    for (const s of sets) {
      const k = `${s.order}:${s.exerciseId}`;
      if (!m.has(k)) m.set(k, { order: s.order, exerciseId: s.exerciseId, sets: [] });
      m.get(k)!.sets.push(s);
    }
    return [...m.values()].sort((a, b) => a.order - b.order).map((g) => ({ ...g, sets: g.sets.sort((a, b) => a.setNo - b.setNo) }));
  }, [sets]);

  const fired = useRef(false);
  useEffect(() => {
    if (!rest) return;
    if (now >= rest.endAt && !fired.current) {
      fired.current = true;
      beep();
      setTimeout(() => setRest(null), 1500);
    }
    if (now < rest.endAt) fired.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, rest]);

  if (session === undefined) return <Page title=" ">{null}</Page>;
  if (session === null) return <Page title="Workout not found" back={() => nav('/train')}>{null}</Page>;

  const done = sets.filter((s) => s.done).length;
  const over = !!session.endedAt;
  const elapsed = ((session.endedAt ?? now) - session.startedAt) / 1000;
  const finish = async () => {
    await finishSession(session, session.notes);
    setRest(null);
    setFinishing(false);
    setFresh(true);
    window.scrollTo(0, 0);
  };

  return (
    <Page
      title={session.name}
      back={() => (over && !fresh ? nav(-1) : nav('/'))}
      sub={over ? shortDate(session.date) : `${formatDuration(elapsed)}, ${done} of ${sets.length} sets${session.isDeload ? ', easier week' : ''}`}
      right={
        !over && (
          <Button variant={done > 0 && done === sets.length ? 'primary' : 'secondary'} size="sm" onClick={() => (done === sets.length && done > 0 ? finish() : setFinishing(true))}>
            Finish
          </Button>
        )
      }
    >
      {over && <Summary session={session} day={day} sets={sets} lookup={lookup} elapsed={elapsed} onDone={fresh ? () => nav('/') : undefined} />}

      {groups.map((g) => {
        const ex = lookup(g.exerciseId);
        if (!ex) return null;
        const item = day?.items.find((i) => i.exerciseId === ex.id) ?? { exerciseId: ex.id, sets: g.sets.length, repMin: ex.repMin, repMax: ex.repMax };
        return (
          <ExerciseCard
            key={`${g.order}:${g.exerciseId}`}
            session={session}
            ex={ex}
            item={item}
            order={g.order}
            sets={g.sets}
            swaps={day ? [variation(ex, day, [day], pool), ...pool.filter((e) => e.pattern && e.pattern === ex.pattern && e.id !== ex.id)].filter((e): e is Exercise => !!e) : pool.filter((e) => e.pattern && e.pattern === ex.pattern && e.id !== ex.id)}
            pool={pool}
            onRest={(sec) => setRest(sets.filter((s) => !s.done).length <= 1 ? null : { endAt: Date.now() + sec * 1000, total: sec })}
          />
        );
      })}

      <Button className={cx('mb-3 w-full', 'bg-surface')} onClick={() => setAdding(true)}>
        <Icon name="plus" /> Add exercises
      </Button>
      <Card title="Notes">
        <LiveText multiline className="h-20" value={session.notes} onCommit={(notes) => patch('sessions', session.id, { notes })} placeholder="How it felt, aches, anything to remember" />
      </Card>
      {over && (
        <Button
          variant="danger"
          className="w-full bg-surface"
          onClick={async () => {
            const keep = [...sets];
            await deleteSession(session.id);
            nav('/train');
            toast('Workout deleted', async () => {
              await save('sessions', session);
              for (const s of keep) await save('sets', s);
            });
          }}
        >
          Delete workout
        </Button>
      )}

      {rest && <RestBar rest={rest} now={now} onAdd={(s) => setRest({ endAt: rest.endAt + s * 1000, total: rest.total + s })} onSkip={() => setRest(null)} />}

      <ExercisePicker
        open={adding}
        onClose={() => setAdding(false)}
        title="Add exercises"
        pool={pool}
        multi
        onPick={async (list) => {
          for (const e of list) await addExerciseToSession(session, e.id);
        }}
      />

      <Sheet open={finishing} onClose={() => setFinishing(false)} title={done ? 'Finish here?' : 'Nothing is ticked yet'}>
        <p className="mb-4 text-muted">{done ? `${sets.length - done} ${sets.length - done === 1 ? 'set is' : 'sets are'} not done and won't be saved.` : 'End the workout without saving any sets, or go back and tick the ones you did.'}</p>
        <Button
          variant="primary"
          size="lg"
          className="w-full"
          onClick={async () => {
            if (done) return finish();
            await deleteSession(session.id);
            setRest(null);
            nav('/');
          }}
        >
          {done ? 'Finish workout' : 'End without saving'}
        </Button>
      </Sheet>
    </Page>
  );
}

/** What you did, what got better, and what to expect next time. */
function Summary({ session, day, sets, lookup, elapsed, onDone }: { session: WorkoutSession; day?: ProgramDay; sets: SetLog[]; lookup: (id: string) => Exercise | undefined; elapsed: number; onDone?: () => void }) {
  const ids = [...new Set(sets.filter((s) => s.done).map((s) => s.exerciseId))];
  const bests = useLiveQuery(async () => {
    const out: string[] = [];
    for (const id of ids) {
      const before = (await historyFor(id, session.id)).filter((h) => h.date <= session.date && !h.isDeload);
      if (!before.length) continue;
      const now = sessionScore({ date: session.date, sets: sets.filter((s) => s.done && s.exerciseId === id) });
      if (now > Math.max(...before.map(sessionScore)) + 0.01) out.push(lookup(id)?.name ?? '');
    }
    return out;
  }, [ids.join(), session.id]);
  const next = useLiveQuery(async () => {
    if (!onDone) return [];
    const out: { id: string; name: string; text: string; up: boolean }[] = [];
    for (const id of ids) {
      const ex = lookup(id);
      const item = day?.items.find((i) => i.exerciseId === id);
      if (!ex || !item) continue;
      const s = suggestNext(await historyFor(id), targetFor(item, ex));
      const used = Math.max(...sets.filter((x) => x.done && x.exerciseId === id).map((x) => x.weight));
      out.push({ id, name: ex.name, text: setText(s.weight, s.reps[0]), up: s.weight > used });
    }
    return out;
  }, [ids.join(), session.id, day?.id, !!onDone, sets.length]);
  const volume = sets.filter((s) => s.done).reduce((a, s) => a + s.weight * s.reps, 0);
  return (
    <Card>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Time" value={hm(Math.max(1, elapsed / 60))} />
        <Stat label="Sets" value={sets.filter((s) => s.done).length} />
        <Stat label="Lifted" value={`${num(Math.round(volume))} kg`} />
      </div>
      {!!bests?.length && (
        <p className="mt-4 text-sm">
          <span className="font-semibold text-good">New best:</span> {bests.join(', ')}
        </p>
      )}
      {!!next?.length && (
        <>
          <h3 className="mt-5 mb-1 text-sm font-semibold">Next time</h3>
          <ul>
            {next.map((n) => (
              <li key={n.id} className="flex justify-between gap-3 py-1 text-sm">
                <span className="min-w-0">{n.name}</span>
                <span className={cx('shrink-0 tnum', n.up ? 'font-semibold' : 'text-muted')}>{n.text}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {onDone && (
        <Button variant="primary" size="lg" className="mt-4 w-full" onClick={onDone}>
          Done
        </Button>
      )}
    </Card>
  );
}

function RestBar({ rest, now, onAdd, onSkip }: { rest: { endAt: number; total: number }; now: number; onAdd: (s: number) => void; onSkip: () => void }) {
  const left = Math.min(rest.total, Math.max(0, Math.ceil((rest.endAt - now) / 1000)));
  const pct = Math.min(100, (1 - left / rest.total) * 100);
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 bg-surface shadow-lg safe-bottom">
      <div className="h-1 bg-surface-2">
        <div className="h-full bg-ink transition-[width] duration-1000 ease-linear" style={{ width: `${pct}%` }} />
      </div>
      <div className="mx-auto flex max-w-xl items-center gap-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-sm leading-tight text-muted">{left === 0 ? 'Rest over' : 'Rest'}</div>
          <div className="text-2xl font-semibold leading-tight tnum">{left === 0 ? 'Go' : formatDuration(left)}</div>
        </div>
        <Button onClick={() => onAdd(30)}>+30 s</Button>
        <Button onClick={onSkip}>Skip</Button>
      </div>
    </div>
  );
}

function ExerciseCard({ session, ex, item, order, sets, swaps, pool, onRest }: {
  session: WorkoutSession;
  ex: Exercise;
  item: ProgramItem;
  order: number;
  sets: SetLog[];
  swaps: Exercise[];
  pool: Exercise[];
  onRest: (sec: number) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);
  const info = useLiveQuery(() => suggestionFor(ex, item, session.id, !!session.isDeload), [ex.id, session.id, item.sets, item.repMin, item.repMax]);
  const step = ex.increment || (ex.loadType === 'bodyweight' ? 2.5 : 1);
  const needsWeight = (s: SetLog) => !s.done && s.weight === 0 && ex.loadType !== 'bodyweight';
  const heavier = info && (info.suggestion.kind === 'increase' || info.suggestion.kind === 'add-load');

  return (
    <section className="mb-3 rounded-2xl bg-surface px-4 pb-2 pt-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold leading-tight">{ex.name}</h2>
          <p className="mt-0.5 text-sm text-muted tnum">
            {item.sets} × {repText(item)}
            {item.optional && ', optional'}
            {info?.last && `. Last time ${setsText(info.last.sets)}`}
          </p>
        </div>
        {!session.endedAt && (
          <button type="button" className="-mr-1 min-h-9 shrink-0 px-1 text-sm text-muted underline decoration-line underline-offset-4" onClick={() => setSwapping(true)}>
            Swap
          </button>
        )}
      </div>
      {!session.endedAt && info && <p className={cx('mt-2 text-sm', heavier ? 'font-semibold' : 'text-muted')}>{info.suggestion.message}</p>}
      {!session.endedAt && ex.cue && info?.suggestion.kind === 'start' && <p className="mt-1 text-sm text-muted">{ex.cue}</p>}

      <ul className="mt-2 divide-y divide-line">
        {sets.map((s) => (
          <li key={s.id}>
            <div className="flex items-center gap-2 py-1.5">
              <span className="w-5 shrink-0 text-sm text-faint tnum">{s.setNo}</span>
              <button type="button" className="min-h-12 min-w-0 flex-1 text-left tnum" aria-expanded={editing === s.id} onClick={() => setEditing(editing === s.id ? null : s.id)}>
                {needsWeight(s) ? (
                  <span className="text-muted underline decoration-line underline-offset-4">Set weight, {s.reps} reps</span>
                ) : (
                  <span className={cx('text-lg font-semibold', !s.done && 'text-muted')}>
                    {s.weight > 0 && `${+s.weight.toFixed(2)} kg × `}
                    {s.reps}
                    {s.weight === 0 && ' reps'}
                  </span>
                )}
                {s.rir !== undefined && <span className="ml-2 text-sm text-muted">{s.rir} left</span>}
              </button>
              <button
                type="button"
                aria-label={s.done ? `Undo set ${s.setNo}` : `Log set ${s.setNo}`}
                aria-pressed={s.done}
                onClick={async () => {
                  if (needsWeight(s)) return setEditing(s.id);
                  await patch('sets', s.id, { done: !s.done });
                  if (!s.done) {
                    onRest(ex.restSec || 90);
                    setEditing(null);
                  }
                }}
                className={cx('flex h-12 w-14 shrink-0 items-center justify-center rounded-xl', s.done ? 'bg-good text-surface' : 'bg-surface-2 text-ink')}
              >
                <Icon name="check" className="h-6 w-6" />
              </button>
            </div>
            {editing === s.id && (
              <div className="mb-3 space-y-2 rounded-xl bg-surface-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm">{ex.loadType === 'bodyweight' ? 'Added weight' : 'Weight'}</span>
                  <Stepper
                    value={s.weight}
                    step={step}
                    unit="kg"
                    onChange={(v) => {
                      // the new weight carries over to the sets still to come
                      patch('sets', s.id, { weight: v });
                      for (const x of sets) if (x.setNo > s.setNo && !x.done) patch('sets', x.id, { weight: v });
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm">Reps</span>
                  <Stepper value={s.reps} step={1} decimals={0} onChange={(v) => patch('sets', s.id, { reps: v })} />
                </div>
                <div>
                  <div className="mb-1.5 text-sm">Reps you had left</div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[0, 1, 2, 3, 4].map((r) => (
                      <button type="button" key={r} aria-pressed={s.rir === r} onClick={() => patch('sets', s.id, { rir: s.rir === r ? undefined : r })} className={cx('h-11 rounded-lg text-sm', s.rir === r ? 'bg-accent text-accent-ink' : 'bg-surface')}>
                        {r}
                        {r === 4 && '+'}
                      </button>
                    ))}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  className="w-full bg-transparent"
                  onClick={async () => {
                    await remove('sets', s.id);
                    toast(`Removed set ${s.setNo}`, async () => void (await save('sets', s)));
                  }}
                >
                  Remove this set
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="flex min-h-11 w-full items-center justify-center gap-1.5 text-sm text-muted" onClick={() => addSet(session, ex.id, order)}>
        <Icon name="plus" className="h-4 w-4" /> Set
      </button>

      <ExercisePicker
        open={swapping}
        onClose={() => setSwapping(false)}
        title={`Swap ${ex.name}`}
        pool={pool}
        muscle={ex.muscleGroup}
        suggested={[...new Map(swaps.map((e) => [e.id, e])).values()].slice(0, 4)}
        exclude={[ex.id]}
        onPick={async ([to]) => {
          await swapExercise(session, order, ex.id, to.id, item);
          toast(`Swapped for ${to.name}, today only`);
        }}
      />
    </section>
  );
}
