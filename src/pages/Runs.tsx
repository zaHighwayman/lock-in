import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSettings } from '../app/hooks';
import { runFor } from '../app/runs';
import { addDays, formatDuration, pacePerKm, parseDuration, shortDate, today, WEEKDAYS, weekday, weekStart } from '../core/dates';
import type { Run, RunType } from '../core/model';
import { benchmarkStatus, runBalance, timeAt } from '../core/rules/running';
import { remove, save, uid } from '../db/repo';
import { db } from '../db/schema';
import { TimeChart } from '../ui/Chart';
import { Icon } from '../ui/icons';
import { Button, Card, ErrorNote, Field, FlagList, NumInput, Page, Segmented, Sheet, Stat, inputCls, cx } from '../ui/kit';
import { toast } from '../ui/toast';

const TYPE: Record<RunType, string> = { easy: 'Easy run', intervals: 'Intervals', benchmark: 'Test run', other: 'Run' };

export default function RunsPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const settings = useSettings();
  const runs = useLiveQuery(() => db.runs.orderBy('date').reverse().toArray(), []) ?? [];
  const asked = params.get('type') as RunType | null;
  const [editing, setEditing] = useState<Run | 'new' | null>(asked && asked in TYPE ? 'new' : null);

  const bench = benchmarkStatus(runs, settings.benchmarkKm, settings.benchmarkTargetSec);
  const week = runBalance(runs, weekStart(today()));
  const next = Array.from({ length: 7 }, (_, i) => addDays(today(), i))
    .filter((d) => !runs.some((r) => r.date === d))
    .map((d) => ({ d, plan: runFor(settings, runs, d, settings.deloadWeek === weekStart(d), false) }))
    .find((x) => x.plan);
  const total = week.hard + week.easy;

  return (
    <Page
      title="Runs"
      back={() => nav(-1)}
      right={
        <Button variant="primary" size="sm" onClick={() => setEditing('new')}>
          Log a run
        </Button>
      }
    >
      {next?.plan && (
        <Card title={next.d === today() ? 'Today' : next.d === addDays(today(), 1) ? 'Tomorrow' : `Next, ${WEEKDAYS[weekday(next.d) - 1]}`}>
          <div className="text-lg font-semibold">{next.plan.title}</div>
          <p className="mt-0.5 text-sm text-muted">{next.plan.detail}.</p>
        </Card>
      )}

      <Card title="This week">
        <p className="text-sm">{total === 0 ? 'No runs yet.' : `${total} ${total === 1 ? 'run' : 'runs'}: ${week.easy} easy, ${week.hard} hard.`}</p>
        <p className="mt-1 text-sm text-muted">Most of your running should feel easy. One or two hard runs are enough.</p>
        {week.flags.length > 0 && (
          <div className="mt-3">
            <FlagList flags={week.flags} />
          </div>
        )}
      </Card>

      {bench.count > 0 && (
        <Card title={`${settings.benchmarkKm} km test`}>
          <div className="mb-3 grid grid-cols-3 gap-3">
            <Stat label="Last" value={bench.last ? formatDuration(bench.last) : '–'} tone={bench.last && bench.target && bench.last < bench.target ? 'good' : undefined} />
            <Stat label="Best" value={bench.best ? formatDuration(bench.best) : '–'} />
            <Stat label="Aim for" value={bench.target ? formatDuration(bench.target) : '–'} />
          </div>
          {bench.count > 1 && (
            <TimeChart
              series={[{ name: 'Time', kind: 'line', data: bench.history.map((h) => ({ date: h.date, value: h.sec })) }]}
              target={bench.target ? { value: bench.target, label: `Aim ${formatDuration(bench.target)}` } : undefined}
              format={(v) => formatDuration(v)}
              unit={60}
            />
          )}
        </Card>
      )}

      <Card title="History">
        {runs.length === 0 ? (
          <p className="text-sm text-muted">Runs you log show up here.</p>
        ) : (
          <ul className="divide-y divide-line">
            {runs.slice(0, 40).map((r) => {
              const pace = pacePerKm(r.durationSec, r.distanceKm);
              const iv = r.intervals;
              return (
                <li key={r.id}>
                  <button type="button" className="flex w-full items-center justify-between gap-3 py-3 text-left" onClick={() => setEditing(r)}>
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {TYPE[r.type]}
                        {iv && `, ${iv.reps} × ${iv.workM ? `${iv.workM} m` : formatDuration(iv.workSec ?? 0)}`}
                      </span>
                      <span className="block text-sm text-muted tnum">
                        {shortDate(r.date)}, {r.distanceKm} km in {formatDuration(r.durationSec)}
                        {pace ? `, ${formatDuration(pace)} per km` : ''}
                      </span>
                      {r.type === 'benchmark' && Math.abs(r.distanceKm - settings.benchmarkKm) > 0.05 && (
                        <span className="block text-sm text-muted tnum">
                          Same pace over {settings.benchmarkKm} km: {formatDuration(timeAt(r, settings.benchmarkKm))}
                        </span>
                      )}
                    </span>
                    <Icon name="next" className="h-4 w-4 shrink-0 text-faint" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Log a run' : 'Edit run'}>
        {editing && <RunForm key={editing === 'new' ? 'new' : editing.id} run={editing === 'new' ? null : editing} type={asked ?? next?.plan?.type ?? 'easy'} testKm={settings.benchmarkKm} onDone={() => setEditing(null)} />}
      </Sheet>
    </Page>
  );
}

function RunForm({ run, type: startType, testKm, onDone }: { run: Run | null; type: RunType; testKm: number; onDone: () => void }) {
  const [type, setType] = useState<RunType>(run?.type ?? startType);
  const [date, setDate] = useState(run?.date ?? today());
  const [km, setKm] = useState<number | null>(run?.distanceKm ?? (startType === 'benchmark' ? testKm : null));
  const [time, setTime] = useState(run ? formatDuration(run.durationSec) : '');
  const [hr, setHr] = useState<number | null>(run?.avgHr ?? null);
  const [reps, setReps] = useState<number | null>(run?.intervals?.reps ?? 5);
  const [workKind, setWorkKind] = useState<'m' | 's'>(run?.intervals?.workSec ? 's' : 'm');
  const [work, setWork] = useState<number | null>(run?.intervals?.workM ?? run?.intervals?.workSec ?? 400);
  const [restSec, setRestSec] = useState<number | null>(run?.intervals?.restSec ?? 90);
  const [notes, setNotes] = useState(run?.notes ?? '');
  const [error, setError] = useState<string | null>(null);

  const sec = parseDuration(time);
  const pace = sec && km ? pacePerKm(sec, km) : null;

  async function submit() {
    if (!km || !sec) return setError('Add the distance and the time, for example 25:30.');
    await save('runs', {
      id: run?.id ?? uid(),
      date,
      type,
      distanceKm: km,
      durationSec: sec,
      avgHr: hr ?? undefined,
      notes: notes.trim() || undefined,
      intervals: type === 'intervals' && reps ? { reps, ...(workKind === 'm' ? { workM: work ?? undefined } : { workSec: work ?? undefined }), restSec: restSec ?? undefined } : undefined,
    });
    toast('Run saved');
    onDone();
  }

  return (
    <>
      <Segmented
        className="mb-4"
        value={type}
        onChange={(t) => {
          setType(t);
          if (t === 'benchmark' && !km) setKm(testKm);
        }}
        options={[
          { value: 'easy', label: 'Easy' },
          { value: 'intervals', label: 'Intervals' },
          { value: 'benchmark', label: 'Test' },
          { value: 'other', label: 'Other' },
        ]}
      />
      <div className="grid grid-cols-2 gap-x-3">
        <Field label="Distance, km">
          <NumInput value={km} onChange={setKm} />
        </Field>
        <Field label="Time">
          <input className={cx(inputCls, 'tnum')} inputMode="text" placeholder="25:30" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
      </div>
      {type === 'intervals' && (
        <>
          <Segmented
            className="mb-3"
            value={workKind}
            onChange={(k) => {
              setWorkKind(k);
              setWork(k === 'm' ? 400 : 180);
            }}
            options={[
              { value: 'm', label: 'By distance' },
              { value: 's', label: 'By time' },
            ]}
          />
          <div className="grid grid-cols-3 gap-x-3">
            <Field label="Repeats">
              <NumInput value={reps} onChange={setReps} />
            </Field>
            <Field label={workKind === 'm' ? 'Metres' : 'Seconds'}>
              <NumInput value={work} onChange={setWork} />
            </Field>
            <Field label="Rest, s">
              <NumInput value={restSec} onChange={setRestSec} />
            </Field>
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-x-3">
        <Field label="Heart rate (optional)">
          <NumInput value={hr} onChange={setHr} />
        </Field>
        <Field label="Date">
          <input type="date" className={inputCls} value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </Field>
      </div>
      <Field label="Notes (optional)">
        <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {pace && <p className="mb-3 text-sm text-muted tnum">{formatDuration(pace)} per km</p>}
      <ErrorNote error={error} />
      <Button variant="primary" size="lg" className="w-full" onClick={submit}>
        Save
      </Button>
      {run && (
        <Button
          variant="danger"
          className="mt-2 w-full"
          onClick={async () => {
            await remove('runs', run.id);
            toast('Run deleted', () => void save('runs', run));
            onDone();
          }}
        >
          Delete run
        </Button>
      )}
    </>
  );
}
