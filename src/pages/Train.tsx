// The training week: what happens on which day, and a way into changing any of it.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isEasyWeek, startSession } from '../app/actions';
import { useExercises, useSettings } from '../app/hooks';
import { runFor } from '../app/runs';
import { addDays, shortDate, today, weekStart } from '../core/dates';
import type { RunPlanDay } from '../core/model';
import { dayMinutes } from '../core/volume';
import { patch, save, uid } from '../db/repo';
import { db } from '../db/schema';
import { MuscleVolume } from '../features/WorkoutEditor';
import { Icon } from '../ui/icons';
import { Button, Card, Fold, Choices, cx, Page, Sheet } from '../ui/kit';

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const RUN_CHOICES = [
  { value: 'none', label: 'No run' }, { value: 'easy', label: 'Easy' }, { value: 'intervals', label: 'Intervals' }, { value: 'benchmark', label: 'Test run' }, { value: 'optional-easy', label: 'Optional easy' },
];

export default function TrainPage() {
  const nav = useNavigate();
  const settings = useSettings();
  const { lookup } = useExercises();
  const days = useLiveQuery(() => db.programDays.orderBy('weekday').toArray(), []);
  const runs = useLiveQuery(() => db.runs.toArray(), []) ?? [];
  const sessions = useLiveQuery(() => db.sessions.orderBy('date').reverse().limit(200).toArray(), []) ?? [];
  const [edit, setEdit] = useState<number | null>(null);
  const [allHistory, setAllHistory] = useState(false);
  const d = today();
  const ws = weekStart(d);
  const easyWeek = isEasyWeek(settings, d);
  if (!days) return <Page title="Train">{null}</Page>;

  const newWorkout = async (weekday: number) => {
    const id = uid();
    await save('programDays', { id, name: `${DAY_NAMES[weekday - 1]} workout`, weekday, items: [] });
    nav(`/train/day/${id}`);
  };
  const history = allHistory ? sessions : sessions.slice(0, 5);

  return (
    <Page title="Train" sub={settings.planName || undefined}>
      <Card title="This week" action={easyWeek ? <span className="text-sm text-muted">Easier week</span> : undefined}>
        <ul className="divide-y divide-line">
          {DAY_NAMES.map((name, i) => {
            const date = addDays(ws, i);
            const mine = days.filter((x) => x.weekday === i + 1);
            const run = runFor(settings, runs, date, easyWeek, false);
            const ran = runs.some((r) => r.date === date);
            return (
              <li key={name} className="flex gap-3 py-1">
                <button type="button" className="w-11 shrink-0 py-3 text-left" onClick={() => setEdit(i + 1)} aria-label={`Change ${name}`}>
                  <span className={cx('text-sm', date === d ? 'font-bold' : 'text-muted')}>{name.slice(0, 3)}</span>
                </button>
                <div className="min-w-0 flex-1">
                  {mine.map((x) => {
                    const s = sessions.find((y) => y.date === date && y.programDayId === x.id);
                    return (
                      <Link key={x.id} to={s ? `/workout/${s.id}` : `/train/day/${x.id}`} className="flex min-h-12 items-center gap-3 py-1.5">
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium leading-tight">{x.name}</span>
                          <span className="block text-sm text-muted">{s?.endedAt ? 'Done' : s ? 'In progress' : `${x.items.length} exercises, ${dayMinutes(x.items, lookup)} min`}</span>
                        </span>
                        {s?.endedAt ? <Icon name="check" className="h-5 w-5 text-good" /> : <Icon name="next" className="h-4 w-4 text-faint" />}
                      </Link>
                    );
                  })}
                  {run && (
                    <Link to={`/runs?type=${run.type}`} className="flex min-h-12 items-center gap-3 py-1.5">
                      <span className="min-w-0 flex-1 leading-tight">{run.title}</span>
                      {ran ? <Icon name="check" className="h-5 w-5 text-good" /> : <Icon name="next" className="h-4 w-4 text-faint" />}
                    </Link>
                  )}
                  {!mine.length && !run && (
                    <button type="button" className="flex min-h-12 w-full items-center text-left text-muted" onClick={() => setEdit(i + 1)}>
                      Rest
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="mb-3 grid grid-cols-2 gap-2">
        <Button onClick={() => nav('/plan')}>{days.length ? 'New plan' : 'Build a plan'}</Button>
        <Button onClick={async () => nav(`/workout/${await startSession(null)}`)}>Empty workout</Button>
      </div>

      {days.length > 0 && (
        <Fold title="Weekly sets per muscle">
          <MuscleVolume days={days} lookup={lookup} />
        </Fold>
      )}

      {sessions.length > 0 && (
        <Card title="Past workouts">
          <ul className="divide-y divide-line">
            {history.map((s) => (
              <li key={s.id}>
                <Link to={`/workout/${s.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2">
                  <span className="min-w-0 leading-tight">{s.name}</span>
                  <span className="shrink-0 text-sm text-muted">{s.endedAt ? shortDate(s.date) : 'In progress'}</span>
                </Link>
              </li>
            ))}
          </ul>
          {!allHistory && sessions.length > 5 && (
            <Button size="sm" variant="ghost" className="mt-1 -ml-3" onClick={() => setAllHistory(true)}>
              Show all
            </Button>
          )}
        </Card>
      )}

      <Card>
        <ul className="divide-y divide-line">
          {[
            { to: '/runs', label: 'Runs' }, { to: '/exercises', label: 'Exercises' }, { to: '/import', label: 'Import from another app' },
          ].map((l) => (
            <li key={l.to}>
              <Link to={l.to} className="flex min-h-12 items-center justify-between gap-3">
                {l.label}
                <Icon name="next" className="h-4 w-4 text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <Sheet open={edit !== null} onClose={() => setEdit(null)} title={edit ? `Every ${DAY_NAMES[edit - 1]}` : ''}>
        {edit !== null && (
          <>
            <h3 className="mb-2 font-semibold">Workout</h3>
            <div className="mb-5 space-y-2">
              {days.filter((x) => x.weekday === edit).map((x) => (
                <Button key={x.id} className="w-full" onClick={() => nav(`/train/day/${x.id}`)}>
                  Edit {x.name}
                </Button>
              ))}
              {days.filter((x) => x.weekday !== edit).length > 0 && (
                <select
                  className="w-full rounded-xl bg-surface-2 px-3 py-3"
                  value=""
                  aria-label="Move a workout here"
                  onChange={async (e) => {
                    await patch('programDays', e.target.value, { weekday: edit });
                    setEdit(null);
                  }}
                >
                  <option value="">Move a workout here</option>
                  {days.filter((x) => x.weekday !== edit).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} ({DAY_NAMES[x.weekday - 1]})
                    </option>
                  ))}
                </select>
              )}
              <Button className="w-full" onClick={() => newWorkout(edit)}>
                New workout
              </Button>
            </div>
            <h3 className="mb-2 font-semibold">Run</h3>
            <Choices
              options={RUN_CHOICES}
              selected={[settings.runSchedule[String(edit)]?.run ?? 'none']}
              onToggle={(v) => patch('settings', 'settings', { runSchedule: { ...settings.runSchedule, [String(edit)]: v === 'none' ? {} : { run: v as RunPlanDay['run'] } } })}
            />
          </>
        )}
      </Sheet>
    </Page>
  );
}
