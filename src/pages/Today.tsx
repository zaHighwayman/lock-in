// One question: what should I do now? Then what the coach wants to change, then food.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isEasyWeek, startSession, weekFlags } from '../app/actions';
import { useBodyweight, useExercises, useSettings, useSyncStatus } from '../app/hooks';
import { runFor } from '../app/runs';
import { hm, num } from '../core/format';
import { diffDays, formatDuration, programWeek, today, weekday } from '../core/dates';
import { dayTotals, fmtSalt, proteinTarget } from '../core/rules/nutrition';
import { dayMinutes } from '../core/volume';
import { save, uid } from '../db/repo';
import { db } from '../db/schema';
import AddFoodSheet from '../features/AddFoodSheet';
import { SuggestionList, useSuggestions } from '../features/Coach';
import { MealChecklist } from '../features/Meals';
import { Icon } from '../ui/icons';
import { Bar, Button, Card, NumInput, Page } from '../ui/kit';
import { toast } from '../ui/toast';
import { DAY_NAMES } from './Train';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function TodayPage() {
  const nav = useNavigate();
  const settings = useSettings();
  const bw = useBodyweight();
  const { lookup } = useExercises();
  const d = today();
  const wd = weekday(d);
  const [addFood, setAddFood] = useState(false);
  const suggestions = useSuggestions();

  const allDays = useLiveQuery(() => db.programDays.toArray(), []);
  const sessions = useLiveQuery(() => db.sessions.where('date').equals(d).toArray(), [d]) ?? [];
  const runs = useLiveQuery(() => db.runs.toArray(), []) ?? [];
  const food = useLiveQuery(() => db.foodLog.where('date').equals(d).toArray(), [d]) ?? [];
  const activity = useLiveQuery(() => db.activity.get(`activity-${d}`), [d]);
  const low = useLiveQuery(async () => (await weekFlags(d)).flags.some((f) => f.rule === 15), [d]) ?? false;

  const easyWeek = isEasyWeek(settings, d);
  const week = settings.programStartDate ? programWeek(settings.programStartDate, d) : null;
  const todays = (allDays ?? []).filter((x) => x.weekday === wd);
  const run = runFor(settings, runs, d, easyWeek, low);
  const ran = runs.find((r) => r.date === d);
  const open = sessions.find((s) => !s.endedAt);
  const hasPlan = (allDays?.length ?? 0) > 0 || Object.values(settings.runSchedule).some((r) => r.run);
  const extra = sessions.filter((s) => s.endedAt && !todays.some((x) => x.id === s.programDayId));

  const totals = dayTotals(food);
  const protein = proteinTarget(bw, settings.proteinGPerKg);

  return (
    <Page
      title={DAY_NAMES[wd - 1]}
      sub={`${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}${week && hasPlan ? `, week ${week}` : ''}${easyWeek ? ', easier week' : ''}`}
      right={
        <Link to="/settings" className="flex h-11 w-11 items-center justify-center" aria-label="Settings">
          <Icon name="settings" className="h-6 w-6" />
        </Link>
      }
    >
      {allDays && !hasPlan && !open && (
        <Card>
          <h2 className="text-xl font-semibold">Start with a plan</h2>
          <p className="mt-1 text-muted">Say what you want and how your week looks. Your coach drafts the training and the meals, and you change whatever you like.</p>
          <Button variant="primary" size="lg" className="mt-4 w-full" onClick={() => nav('/plan')}>
            Build my plan
          </Button>
          <Button variant="ghost" className="mt-1 w-full" onClick={() => nav('/train')}>
            I'll set it up myself
          </Button>
        </Card>
      )}

      {(hasPlan || open) && (
        <Card>
          <ul className="divide-y divide-line">
            {todays.map((x) => {
              const s = sessions.find((y) => y.programDayId === x.id);
              return (
                <Task key={x.id} done={!!s?.endedAt} title={x.name} detail={s?.endedAt ? hm(Math.max(1, (s.endedAt - s.startedAt) / 60000)) : `${x.items.length} exercises, about ${dayMinutes(x.items, lookup)} min`} to={s?.endedAt ? `/workout/${s.id}` : `/train/day/${x.id}`}>
                  <Button variant="primary" onClick={async () => nav(`/workout/${await startSession(x)}`)}>
                    {s ? 'Continue' : 'Start'}
                  </Button>
                </Task>
              );
            })}
            {open && !todays.some((x) => x.id === open.programDayId) && (
              <Task title={open.name} detail="In progress" to={`/workout/${open.id}`}>
                <Button variant="primary" onClick={() => nav(`/workout/${open.id}`)}>
                  Continue
                </Button>
              </Task>
            )}
            {run && (
              <Task done={!!ran} title={ran ? `Ran ${ran.distanceKm} km` : run.title} detail={ran ? formatDuration(ran.durationSec) : run.detail} to="/runs">
                <Button variant={todays.length ? 'secondary' : 'primary'} onClick={() => nav(`/runs?type=${run.type}`)}>
                  Log
                </Button>
              </Task>
            )}
            {extra.map((s) => (
              <Task key={s.id} done title={s.name} detail={hm(Math.max(1, (s.endedAt! - s.startedAt) / 60000))} to={`/workout/${s.id}`} />
            ))}
            {!todays.length && !run && !open && !extra.length && (
              <li className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold">Rest day</h2>
                  <p className="text-sm text-muted">Nothing planned. Recovery counts too.</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => nav('/train')}>
                  Train anyway
                </Button>
              </li>
            )}
          </ul>
        </Card>
      )}

      {!!suggestions?.length && (
        <Card title="From your coach">
          <SuggestionList items={suggestions} limit={2} />
        </Card>
      )}

      <Card
        title="Food"
        action={
          <Button size="sm" onClick={() => setAddFood(true)}>
            <Icon name="plus" className="h-4 w-4" /> Add
          </Button>
        }
      >
        <div className="space-y-3">
          {settings.kcalTarget ? <Meter label="Calories" value={totals.kcal} max={settings.kcalTarget} unit="kcal" /> : <p className="text-sm text-muted tnum">{totals.kcal} kcal so far</p>}
          <Meter label="Protein" value={Math.round(totals.protein)} max={protein} unit="g" good />
          {settings.lowSodium && settings.sodiumCeilingMg && <Meter label="Salt" value={totals.sodiumMg} max={settings.sodiumCeilingMg} unit="g" limit format={fmtSalt} />}
        </div>
        {food.some((f) => f.source === 'cronometer') && <p className="mt-2 text-sm text-muted">Includes Cronometer</p>}
        <div className="mt-3 border-t border-line empty:hidden">
          <MealChecklist date={d} />
        </div>
      </Card>

      <CheckIn date={d} />

      {activity?.steps !== undefined && (
        <Link to="/progress?tab=activity" className="mb-3 block rounded-2xl bg-surface p-4">
          <Meter label="Steps" value={activity.steps} max={settings.stepGoal} unit="" good />
        </Link>
      )}

      <Reminders date={d} />
      <AddFoodSheet open={addFood} onClose={() => setAddFood(false)} date={d} />
    </Page>
  );
}

function Task({ title, detail, done, to, children }: { title: string; detail: string; done?: boolean; to: string; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      <Link to={to} className="min-w-0 flex-1">
        <span className="block text-xl font-semibold leading-tight">{title}</span>
        <span className="mt-0.5 block text-sm text-muted">{detail}</span>
      </Link>
      <div className="shrink-0">{done ? <Icon name="check" className="h-6 w-6 text-good" /> : children}</div>
    </li>
  );
}

function Meter({ label, value, max, unit, good, limit, format = (n) => num(n) }: { label: string; value: number; max: number; unit: string; good?: boolean; limit?: boolean; format?: (n: number) => string }) {
  const over = value > max;
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap justify-between gap-x-3 text-sm">
        <span>{label}</span>
        <span className="text-muted tnum">
          <span className="font-medium text-ink">{format(value)}</span> of {format(max)} {unit}
        </span>
      </div>
      <Bar value={value} max={max} tone={limit ? (over ? 'bad' : value > max * 0.85 ? 'warn' : 'accent') : good && value >= max ? 'good' : 'accent'} />
    </div>
  );
}

/** Weight each morning and waist once a week, in one small card that disappears when done. */
function CheckIn({ date }: { date: string }) {
  const rows = useLiveQuery(() => db.body.orderBy('date').reverse().limit(60).toArray(), []);
  const [kg, setKg] = useState<number | null>(null);
  const [cm, setCm] = useState<number | null>(null);
  if (!rows) return null;
  const lastKg = rows.find((b) => b.weightKg);
  const lastCm = rows.find((b) => b.waistCm !== undefined);
  const needKg = lastKg?.date !== date;
  const needCm = !lastCm || diffDays(date, lastCm.date) >= 7;
  if (!needKg && !needCm) return null;
  const okKg = kg !== null && kg >= 30 && kg <= 250;
  const okCm = cm !== null && cm >= 40 && cm <= 200;
  return (
    <Card title="Check in">
      <div className="flex items-end gap-2">
        {needKg && (
          <label className="min-w-0 flex-1 text-sm text-muted">
            Weight, kg
            <NumInput className="mt-1" value={kg} onChange={setKg} placeholder={lastKg ? String(lastKg.weightKg) : ''} />
          </label>
        )}
        {needCm && (
          <label className="min-w-0 flex-1 text-sm text-muted">
            Waist, cm
            <NumInput className="mt-1" value={cm} onChange={setCm} placeholder={lastCm ? String(lastCm.waistCm) : ''} />
          </label>
        )}
        <Button
          variant="primary"
          disabled={!okKg && !okCm}
          onClick={async () => {
            if (okKg) await save('body', { id: `w-${date}`, date, weightKg: kg!, source: 'manual' });
            if (okCm) await save('body', { id: uid(), date, waistCm: cm!, source: 'manual' });
            toast('Saved');
          }}
        >
          Save
        </Button>
      </div>
    </Card>
  );
}

/** Rare housekeeping. Quiet, at the bottom, and only when it is due. */
function Reminders({ date }: { date: string }) {
  const settings = useSettings();
  const sync = useSyncStatus();
  const logged = useLiveQuery(async () => (await db.sets.count()) + (await db.foodLog.count()), []) ?? 0;
  const review = useLiveQuery(async () => {
    const last = await db.coachReports.orderBy('weekStart').last();
    return !!last?.summary && diffDays(date, last.weekStart) < 14 && (await db.meta.get('review-seen'))?.value !== last.weekStart;
  }, [date]);
  const items: { to: string; text: string }[] = [];
  if (review) items.push({ to: '/coach', text: 'Your weekly review is ready' });
  if (logged > 30 && sync.state === 'off' && (!settings.lastExportAt || Date.now() - settings.lastExportAt > 14 * 864e5)) items.push({ to: '/settings/data', text: 'Back up your data. It is only on this device.' });
  if (logged > 30 && (!settings.lastPhotoAt || diffDays(date, settings.lastPhotoAt) >= 28)) items.push({ to: '/progress?tab=body', text: 'Take a progress photo' });
  if (!items.length) return null;
  return (
    <ul className="px-1">
      {items.map((i) => (
        <li key={i.text}>
          <Link to={i.to} className="flex min-h-11 items-center justify-between gap-3 text-sm text-muted">
            {i.text}
            <Icon name="next" className="h-4 w-4" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
