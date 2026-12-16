import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useExercises, useSettings } from '../app/hooks';
import { exerciseHistories } from '../core/coach/weekly';
import { addDays, shortDate, today } from '../core/dates';
import { hm, num, setsText, signed } from '../core/format';
import type { ActivityDay } from '../core/model';
import { avg7Series, evaluateBodyComp } from '../core/rules/bodycomp';
import { detectStall, liftTrend, sessionScore, type ExerciseSession } from '../core/rules/lifting';
import { age } from '../core/rules/guardrails';
import { baseline, recoveryFlag, sleepCheck, sleepTargetMin } from '../core/rules/recovery';
import { patch, remove, save, uid } from '../db/repo';
import { db } from '../db/schema';
import { TimeChart } from '../ui/Chart';
import { Icon } from '../ui/icons';
import { Bar, Button, Card, Empty, Field, FlagList, Fold, LiveText, NumInput, Page, Segmented, Sheet, Stat, inputCls } from '../ui/kit';
import { toast } from '../ui/toast';

type Tab = 'body' | 'lifts' | 'activity' | 'recovery';
type Range = 30 | 90 | 365;
const RANGE: Record<Range, string> = { 30: 'month', 90: '3 months', 365: 'year' };

export default function ProgressPage() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab') as Tab;
  const tab: Tab = ['body', 'lifts', 'activity', 'recovery'].includes(asked) ? asked : 'body';
  const [range, setRange] = useState<Range>(90);
  return (
    <Page title="Progress">
      <Segmented
        className="mb-2"
        value={tab}
        onChange={(t) => setParams({ tab: t }, { replace: true })}
        options={[
          { value: 'body', label: 'Body' },
          { value: 'lifts', label: 'Strength' },
          { value: 'activity', label: 'Activity' },
          { value: 'recovery', label: 'Sleep' },
        ]}
      />
      <div className="mb-2 flex items-center justify-end">
        <label className="flex items-center gap-2 text-sm text-muted">
          Last
          <select className="min-h-11 rounded-lg bg-transparent pl-2 font-medium text-ink" value={range} onChange={(e) => setRange(Number(e.target.value) as Range)}>
            {([30, 90, 365] as const).map((r) => (
              <option key={r} value={r}>
                {RANGE[r]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {tab === 'body' && <Body range={range} />}
      {tab === 'lifts' && <Lifts range={range} />}
      {tab === 'activity' && <Activity range={range} />}
      {tab === 'recovery' && <Recovery range={range} />}
    </Page>
  );
}

function Body({ range }: { range: Range }) {
  const from = addDays(today(), -range);
  const rows = useLiveQuery(() => db.body.where('date').aboveOrEqual(addDays(from, -35)).toArray(), [from]) ?? [];
  const sessions = useLiveQuery(() => db.sessions.toArray(), []) ?? [];
  const sets = useLiveQuery(() => db.sets.toArray(), []) ?? [];
  const [logging, setLogging] = useState(false);
  const { goal } = useSettings();

  const weights = rows.filter((r) => r.weightKg !== undefined).map((r) => ({ date: r.date, value: r.weightKg! }));
  const waists = rows.filter((r) => r.waistCm !== undefined).map((r) => ({ date: r.date, value: r.waistCm! }));
  const fat = rows.filter((r) => r.bodyFatPct !== undefined).map((r) => ({ date: r.date, value: r.bodyFatPct! }));
  const avg = avg7Series(weights).filter((p) => p.date >= from);
  const trend = liftTrend([...exerciseHistories(sessions, sets).values()], today());
  const bc = evaluateBodyComp({ weights, waists, liftTrend: trend, refDate: today(), goal });
  const waistShown = waists.filter((w) => w.date >= from);

  return (
    <>
      <Card
        title="Weight"
        action={
          <Button size="sm" onClick={() => setLogging(true)}>
            Log
          </Button>
        }
      >
        {weights.length === 0 ? (
          <p className="text-sm text-muted">Weigh in a few mornings a week. Single days jump around, the average tells the truth.</p>
        ) : (
          <>
            <div className="mb-3 grid grid-cols-3 gap-3">
              <Stat label="7-day average" value={bc.avgNow ? `${num(bc.avgNow, 1)} kg` : '–'} />
              <Stat label="In 2 weeks" value={bc.change2w === null ? '–' : `${signed(bc.change2w)} kg`} />
              <Stat label="In 4 weeks" value={bc.change4w === null ? '–' : `${signed(bc.change4w)} kg`} />
            </div>
            <TimeChart
              series={[
                { name: 'Each day', kind: 'dots', tone: 'muted', data: weights.filter((w) => w.date >= from) },
                { name: 'Average', kind: 'line', data: avg },
              ]}
            />
          </>
        )}
      </Card>
      {bc.flags.length > 0 && (
        <Card title="What it means">
          <FlagList flags={bc.flags} />
        </Card>
      )}
      {waistShown.length > 0 && (
        <Card title="Waist, cm">
          <TimeChart series={[{ name: 'Waist', kind: 'line', data: waistShown }]} />
        </Card>
      )}
      {fat.length > 0 && (
        <Card title="Body fat, %">
          <p className="mb-2 text-sm text-muted">Scales guess this, so only the direction over months means something.</p>
          <TimeChart series={[{ name: 'Body fat', kind: 'line', data: avg7Series(fat).filter((p) => p.date >= from) }]} />
        </Card>
      )}
      <Photos />
      <Sheet open={logging} onClose={() => setLogging(false)} title="Log weight and waist">
        {logging && <BodyForm onDone={() => setLogging(false)} />}
      </Sheet>
    </>
  );
}

function BodyForm({ onDone }: { onDone: () => void }) {
  const [kg, setKg] = useState<number | null>(null);
  const [waist, setWaist] = useState<number | null>(null);
  const [date, setDate] = useState(today());
  return (
    <>
      <div className="grid grid-cols-2 gap-x-3">
        <Field label="Weight, kg">
          <NumInput value={kg} onChange={setKg} />
        </Field>
        <Field label="Waist, cm">
          <NumInput value={waist} onChange={setWaist} />
        </Field>
      </div>
      <Field label="Date">
        <input type="date" className={inputCls} value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </Field>
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        disabled={!kg && !waist}
        onClick={async () => {
          if (kg) await save('body', { id: `w-${date}`, date, weightKg: kg, source: 'manual' });
          if (waist) await save('body', { id: uid(), date, waistCm: waist, source: 'manual' });
          toast('Saved');
          onDone();
        }}
      >
        Save
      </Button>
    </>
  );
}

function Photos() {
  const photos = useLiveQuery(() => db.photos.orderBy('date').reverse().toArray(), []);
  const urls = useMemo(() => (photos ?? []).map((p) => ({ id: p.id, date: p.date, url: URL.createObjectURL(p.blob) })), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u.url)), [urls]);
  return (
    <Card
      title="Progress photos"
      action={
        <label className="inline-flex min-h-9 cursor-pointer items-center rounded-lg bg-surface-2 px-3 text-sm font-medium">
          Add
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={async (e) => {
              const files = [...(e.target.files ?? [])];
              for (const f of files) await db.photos.put({ id: uid(), date: today(), blob: f });
              if (files.length) await patch('settings', 'settings', { lastPhotoAt: today() });
            }}
          />
        </label>
      }
    >
      <p className="text-sm text-muted">They stay on this device and are never sent anywhere. Same place, same light, about once a month.</p>
      {urls.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {urls.map((u) => (
            <figure key={u.id}>
              <img src={u.url} className="aspect-[3/4] w-full rounded-lg object-cover" alt={`Taken ${shortDate(u.date)}`} />
              <figcaption className="flex items-center justify-between text-sm text-muted">
                {shortDate(u.date)}
                <button
                  type="button"
                  aria-label="Delete photo"
                  className="-mr-2 flex h-11 w-11 items-center justify-center text-faint"
                  onClick={async () => {
                    const p = photos?.find((x) => x.id === u.id);
                    await db.photos.delete(u.id);
                    toast('Photo deleted', () => void (p && db.photos.put(p)));
                  }}
                >
                  <Icon name="close" className="h-4 w-4" />
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </Card>
  );
}

const setText = (s: { weight: number; reps: number }) => (s.weight ? `${+s.weight.toFixed(2)} kg × ${s.reps}` : `${s.reps} reps`);
const best = (s: ExerciseSession) => [...s.sets].sort((a, b) => b.weight * (1 + b.reps / 30) - a.weight * (1 + a.reps / 30) || b.reps - a.reps)[0];

function Lifts({ range }: { range: Range }) {
  const { lookup } = useExercises();
  const sessions = useLiveQuery(() => db.sessions.toArray(), []);
  const sets = useLiveQuery(() => db.sets.toArray(), []);
  const hist = useMemo(() => exerciseHistories(sessions ?? [], sets ?? []), [sessions, sets]);
  const [openId, setOpenId] = useState<string | null>(null);
  const from = addDays(today(), -range);

  const rows = useMemo(
    () =>
      [...hist]
        .map(([id, all]) => {
          const h = all.filter((s) => s.date >= from && !s.isDeload && s.sets.length);
          if (!h.length) return null;
          const a = sessionScore(h[0]);
          const b = sessionScore(h[h.length - 1]);
          return { id, name: lookup(id)?.name ?? 'Removed exercise', last: h[h.length - 1], count: h.length, change: h.length > 1 && a > 0 ? (b / a - 1) * 100 : null, stuck: detectStall(all) };
        })
        .filter((r) => r !== null)
        .sort((x, y) => y.last.date.localeCompare(x.last.date) || y.count - x.count),
    [hist, from, lookup],
  );

  if (!sessions || !sets) return null;
  if (rows.length === 0) return <Empty>Finish a workout and your lifts show up here.</Empty>;
  const open = rows.find((r) => r.id === openId);
  const h = open ? (hist.get(open.id) ?? []) : [];
  const bodyweight = h.every((s) => s.sets.every((x) => x.weight === 0));

  return (
    <Card title="Your lifts">
      <p className="-mt-1 mb-2 text-sm text-muted">Best set last time, and how much stronger you are than at the start of this period.</p>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id}>
            <button type="button" className="flex w-full items-center justify-between gap-3 py-3 text-left" onClick={() => setOpenId(r.id)}>
              <span className="min-w-0">
                <span className="block font-medium">{r.name}</span>
                <span className="block text-sm text-muted tnum">
                  {setText(best(r.last))}, {shortDate(r.last.date)}
                </span>
              </span>
              <span className={`shrink-0 text-sm tnum ${r.stuck ? 'text-warn' : 'text-muted'}`}>{r.stuck ? 'Stuck' : r.change === null ? '' : `${signed(r.change, 0)} %`}</span>
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={!!open} onClose={() => setOpenId(null)} title={open?.name ?? ''}>
        {open && (
          <>
            {open.stuck && <p className="mb-4 text-sm">No progress in the last three workouts. Check sleep and food first. If both are fine, swap to a similar exercise for a few weeks.</p>}
            <TimeChart
              series={[{ name: bodyweight ? 'Reps' : 'Strength, kg', kind: 'line', data: h.filter((s) => s.date >= from && !s.isDeload).map((s) => ({ date: s.date, value: sessionScore(s) })) }]}
              format={(v) => num(v)}
            />
            <p className="mb-4 mt-1 text-sm text-muted">{bodyweight ? 'Most reps in one set.' : 'The most you could probably lift once, worked out from your best set.'}</p>
            <h3 className="mb-1 font-semibold">Workouts</h3>
            <ul className="divide-y divide-line text-sm">
              {[...h]
                .reverse()
                .slice(0, 20)
                .map((s, i) => (
                  <li key={i} className="flex justify-between gap-4 py-2.5">
                    <span className="shrink-0 text-muted">
                      {shortDate(s.date)}
                      {s.isDeload && ', easy week'}
                    </span>
                    <span className="text-right tnum">{setsText(s.sets)}</span>
                  </li>
                ))}
            </ul>
          </>
        )}
      </Sheet>
    </Card>
  );
}

function Activity({ range }: { range: Range }) {
  const settings = useSettings();
  const from = addDays(today(), -range);
  const rows = useLiveQuery(() => db.activity.where('date').aboveOrEqual(addDays(from, -7)).toArray(), [from]);
  if (!rows) return null;
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const t = byDate.get(today());
  const last7 = Array.from({ length: 7 }, (_, i) => byDate.get(addDays(today(), -1 - i))).filter((r): r is ActivityDay => !!r);
  const avg = (k: 'steps' | 'activeKcal' | 'exerciseMin') => {
    const v = last7.map((r) => r[k]).filter((x): x is number => typeof x === 'number');
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const goal = settings.stepGoal;
  const shown = rows.filter((r) => r.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  const lastSync = rows.filter((r) => r.source === 'apple-health').sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const n = (v: number | undefined | null) => (v === undefined || v === null ? '–' : num(v));
  const steps = shown.filter((r) => r.steps !== undefined).map((r) => ({ date: r.date, value: r.steps! }));
  const kcal = shown.filter((r) => r.activeKcal !== undefined).map((r) => ({ date: r.date, value: r.activeKcal! }));

  return (
    <>
      <Card title="Today">
        <div className="mb-2 flex items-baseline gap-2">
          <span className="text-3xl font-semibold tnum">{n(t?.steps)}</span>
          <span className="text-sm text-muted tnum">of {num(goal)} steps</span>
        </div>
        <Bar value={t?.steps ?? 0} max={goal} tone={(t?.steps ?? 0) >= goal ? 'good' : 'accent'} />
        {t && (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Stat label="Walked and run" value={t.distanceKm !== undefined ? `${num(t.distanceKm, 1)} km` : '–'} />
            <Stat label="Energy from moving" value={t.activeKcal !== undefined ? `${num(t.activeKcal)} kcal` : '–'} />
            <Stat label="Exercise" value={t.exerciseMin !== undefined ? hm(t.exerciseMin) : '–'} />
            <Stat label="Floors climbed" value={n(t.flights)} />
          </div>
        )}
        <p className="mt-4 text-sm text-muted">
          {lastSync ? `From Apple Health, updated ${new Date(lastSync.updatedAt).toLocaleString('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}. ` : ''}
          <Link to="/health-setup" className="underline decoration-line underline-offset-4">
            {lastSync ? 'Apple Health setup' : 'Connect Apple Health'}
          </Link>
        </p>
      </Card>

      {steps.length > 0 && (
        <Card title="Steps">
          {last7.length > 0 && <p className="-mt-1 mb-3 text-sm text-muted">{n(avg('steps'))} a day over the last week.</p>}
          <TimeChart series={[{ name: 'Steps', kind: 'bars', data: steps }]} target={{ value: goal, label: `Goal ${num(goal)}` }} zero format={(v) => num(v)} />
        </Card>
      )}
      {kcal.length > 0 && (
        <Card title="Energy from moving, kcal">
          <TimeChart series={[{ name: 'kcal', kind: 'bars', data: kcal }]} zero format={(v) => num(v)} />
        </Card>
      )}

      <Fold title="Step goal">
        <LiveText
          value={String(goal)}
          onCommit={(v) => {
            const x = Math.round(Number(v.replace(/[^\d]/g, '')));
            if (x >= 1000 && x <= 50000) void patch('settings', 'settings', { stepGoal: x });
          }}
        />
      </Fold>
      <Fold title="Add a day by hand">
        <ManualActivity />
      </Fold>
    </>
  );
}

function ManualActivity() {
  const [date, setDate] = useState(today());
  const [steps, setSteps] = useState<number | null>(null);
  const [kcal, setKcal] = useState<number | null>(null);
  const existing = useLiveQuery(() => db.activity.get(`activity-${date}`), [date]);
  return (
    <>
      <p className="mb-3 text-sm text-muted">If Apple Health sends numbers for the same day later, those replace these.</p>
      <Field label="Date">
        <input type="date" className={inputCls} value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-x-3">
        <Field label="Steps">
          <NumInput value={steps} onChange={setSteps} placeholder={existing?.steps?.toString()} />
        </Field>
        <Field label="Energy, kcal">
          <NumInput value={kcal} onChange={setKcal} placeholder={existing?.activeKcal?.toString()} />
        </Field>
      </div>
      <Button
        variant="primary"
        className="w-full"
        disabled={steps === null && kcal === null}
        onClick={async () => {
          await save('activity', { ...(existing ?? { source: 'manual' as const }), id: `activity-${date}`, date, steps: steps ?? existing?.steps, activeKcal: kcal ?? existing?.activeKcal });
          setSteps(null);
          setKcal(null);
          toast('Saved');
        }}
      >
        Save
      </Button>
    </>
  );
}

function Recovery({ range }: { range: Range }) {
  const from = addDays(today(), -range);
  const rows = useLiveQuery(() => db.sleep.where('date').aboveOrEqual(addDays(from, -15)).toArray(), [from]);
  const [logging, setLogging] = useState(false);
  const target = sleepTargetMin(age(useSettings().birthYear));
  if (!rows) return null;
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const shown = sorted.filter((r) => r.date >= from);
  const hrB = baseline(sorted, addDays(today(), 1), 'restingHr');
  const hrvB = baseline(sorted, addDays(today(), 1), 'hrv');
  const sleep = sleepCheck(sorted, today(), target);
  const rec = recoveryFlag(sorted, today());
  const flags = [...(rec ? [rec] : []), ...sleep.flags];
  const pts = (k: 'restingHr' | 'hrv') => shown.filter((r) => r[k]).map((r) => ({ date: r.date, value: r[k]! }));
  const nights = shown.filter((r) => r.sleepMin).map((r) => ({ date: r.date, value: r.sleepMin! / 60 }));

  return (
    <>
      <Card
        title="Sleep"
        action={
          <Button size="sm" onClick={() => setLogging(true)}>
            Log
          </Button>
        }
      >
        {nights.length === 0 ? (
          <p className="text-sm text-muted">
            Log a night here, or{' '}
            <Link to="/settings/devices" className="underline decoration-line underline-offset-4">
              connect an Oura ring
            </Link>
            .
          </p>
        ) : (
          <>
            {sleep.avgSleep && <p className="-mt-1 mb-3 text-sm text-muted">{hm(sleep.avgSleep)} a night this week.</p>}
            <TimeChart series={[{ name: 'Hours', kind: 'bars', data: nights }]} target={{ value: target / 60, label: `${target / 60} hours` }} zero format={(v) => (Number.isInteger(v) ? String(v) : num(v, 1))} />
          </>
        )}
      </Card>
      {flags.length > 0 && (
        <Card title="What it means">
          <FlagList flags={flags} />
        </Card>
      )}
      {pts('restingHr').length > 0 && (
        <Card title="Resting heart rate">
          <p className="-mt-1 mb-3 text-sm text-muted">A few beats above your normal can mean stress, too little rest or an illness starting.</p>
          <TimeChart
            series={[{ name: 'Beats a minute', kind: 'line', data: pts('restingHr') }]}
            band={hrB ? { lo: hrB.mean - Math.max(hrB.sd, 2), hi: hrB.mean + Math.max(hrB.sd, 2), label: 'Your normal' } : undefined}
            format={(v) => num(v, Number.isInteger(v) ? 0 : 1)}
          />
        </Card>
      )}
      {pts('hrv').length > 0 && (
        <Card title="Heart rate variability, ms">
          <p className="-mt-1 mb-3 text-sm text-muted">Compare it only with your own normal. Lower for several days means your body is working hard to recover.</p>
          <TimeChart
            series={[{ name: 'HRV', kind: 'line', data: pts('hrv') }]}
            band={hrvB ? { lo: hrvB.mean - Math.max(hrvB.sd, 2), hi: hrvB.mean + Math.max(hrvB.sd, 2), label: 'Your normal' } : undefined}
            format={(v) => num(v, Number.isInteger(v) ? 0 : 1)}
          />
        </Card>
      )}
      <Sheet open={logging} onClose={() => setLogging(false)} title="Log a night">
        {logging && <ManualSleep onDone={() => setLogging(false)} />}
      </Sheet>
    </>
  );
}

function ManualSleep({ onDone }: { onDone: () => void }) {
  const [date, setDate] = useState(today());
  const [bed, setBed] = useState('22:30');
  const [wake, setWake] = useState('06:30');
  const [rhr, setRhr] = useState<number | null>(null);
  const [hrv, setHrv] = useState<number | null>(null);
  const existing = useLiveQuery(() => db.sleep.get(`sleep-${date}`), [date]);
  const mins = (() => {
    const [bh, bm] = bed.split(':').map(Number);
    const [wh, wm] = wake.split(':').map(Number);
    const m = wh * 60 + wm - (bh * 60 + bm);
    return m <= 0 ? m + 24 * 60 : m;
  })();

  return (
    <>
      <Field label="Woke up on">
        <input type="date" className={inputCls} value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-x-3">
        <Field label="Lights out">
          <input type="time" className={inputCls} value={bed} onChange={(e) => e.target.value && setBed(e.target.value)} />
        </Field>
        <Field label="Woke up">
          <input type="time" className={inputCls} value={wake} onChange={(e) => e.target.value && setWake(e.target.value)} />
        </Field>
        <Field label="Resting pulse">
          <NumInput value={rhr} onChange={setRhr} placeholder={existing?.restingHr?.toString() ?? 'Optional'} />
        </Field>
        <Field label="HRV, ms">
          <NumInput value={hrv} onChange={setHrv} placeholder={existing?.hrv?.toString() ?? 'Optional'} />
        </Field>
      </div>
      <p className="mb-3 text-sm text-muted">{hm(mins)} in bed</p>
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        onClick={async () => {
          await save('sleep', { ...(existing ?? {}), id: `sleep-${date}`, date, sleepMin: mins, bedtime: bed, wakeTime: wake, restingHr: rhr ?? existing?.restingHr, hrv: hrv ?? existing?.hrv, source: existing?.source ?? 'manual' });
          toast('Saved');
          onDone();
        }}
      >
        Save
      </Button>
      {existing && (
        <Button
          variant="danger"
          className="mt-2 w-full"
          onClick={async () => {
            await remove('sleep', existing.id);
            toast('Night deleted', () => void save('sleep', existing));
            onDone();
          }}
        >
          Delete this night
        </Button>
      )}
    </>
  );
}
