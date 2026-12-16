// One workout of the plan: start it, or change it right here.
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate, useParams } from 'react-router-dom';
import { ensureExercises, startSession } from '../app/actions';
import { undoable } from '../app/coachActions';
import { useExercises } from '../app/hooks';
import { WEEKDAYS } from '../core/dates';
import type { ProgramDay } from '../core/model';
import { dayMinutes } from '../core/volume';
import { remove, save, uid } from '../db/repo';
import { db } from '../db/schema';
import { WorkoutEditor } from '../features/WorkoutEditor';
import { Button, Card, Days, Field, LiveText, Page } from '../ui/kit';
import { toast } from '../ui/toast';

export default function DayPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const days = useLiveQuery(() => db.programDays.orderBy('weekday').toArray(), []);
  const { pool, lookup } = useExercises();
  const day = days?.find((d) => d.id === id);
  if (!days) return <Page title=" ">{null}</Page>;
  if (!day) return <Page title="Workout not found" back={() => nav('/train')}>{null}</Page>;

  const update = async (c: Partial<ProgramDay>) => {
    if (c.items) await ensureExercises(c.items.map((i) => i.exerciseId));
    // always build on the stored version, so quick taps never undo each other
    const now = (await db.programDays.get(id)) ?? day;
    await save('programDays', { ...now, ...c });
  };

  return (
    <Page title={day.name} back={() => nav(-1)} sub={`${WEEKDAYS[day.weekday - 1]}, about ${dayMinutes(day.items, lookup)} min`}>
      <Button variant="primary" size="lg" className="mb-3 w-full" disabled={!day.items.length} onClick={async () => nav(`/workout/${await startSession(day)}`)}>
        Start workout
      </Button>
      <Card title="Exercises">
        <WorkoutEditor day={day} days={days} pool={pool} lookup={lookup} onChange={(items) => update({ items })} />
      </Card>
      <Card title="Name and day">
        <Field label="Name">
          <LiveText value={day.name} onCommit={(v) => v.trim() && update({ name: v.trim() })} />
        </Field>
        <div className="mb-1.5 text-sm text-muted">Day</div>
        <Days selected={[day.weekday]} onToggle={(weekday) => update({ weekday })} />
      </Card>
      <div className="grid grid-cols-2 gap-2">
        <Button
          onClick={async () => {
            const free = [1, 2, 3, 4, 5, 6, 7].find((w) => !days.some((d) => d.weekday === w)) ?? day.weekday;
            const copy = { ...day, id: uid(), name: `${day.name} copy`, weekday: free };
            await save('programDays', copy);
            nav(`/train/day/${copy.id}`, { replace: true });
            toast(`Copied to ${WEEKDAYS[free - 1]}`);
          }}
        >
          Duplicate
        </Button>
        <Button
          variant="danger"
          onClick={async () => {
            const undo = await undoable([['programDays', day.id]], () => remove('programDays', day.id));
            nav('/train');
            toast(`Deleted ${day.name}`, undo);
          }}
        >
          Delete workout
        </Button>
      </div>
    </Page>
  );
}
