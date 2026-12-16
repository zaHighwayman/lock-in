// Today's eating as a checklist: the meals you usually have and whatever is cooked. One tap logs, another undoes.
import { useLiveQuery } from 'dexie-react-hooks';
import { eatFromBatch, logFood } from '../app/actions';
import { num } from '../core/format';
import type { MealSlot } from '../core/model';
import { patch, remove } from '../db/repo';
import { db } from '../db/schema';
import { Icon } from '../ui/icons';
import { cx } from '../ui/kit';
import { toast } from '../ui/toast';

const ORDER: MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner', 'evening'];

export function MealChecklist({ date }: { date: string }) {
  const meals = useLiveQuery(() => db.savedMeals.orderBy('order').toArray(), []) ?? [];
  const logged = useLiveQuery(() => db.foodLog.where('date').equals(date).toArray(), [date]) ?? [];
  const batches = useLiveQuery(() => db.batches.orderBy('cookedOn').toArray(), []) ?? [];
  const cooked = batches.filter((b) => b.portionsEaten < b.portionsMade || logged.some((l) => l.ref?.id === b.id));
  if (!meals.length && !cooked.length) return null;

  const rows = [
    ...meals.map((m) => ({ id: m.id, slot: m.slot, name: m.name, n: m.nutrients, note: '', log: () => logFood({ date, slot: m.slot, name: m.name, nutrients: m.nutrients, ref: { kind: 'meal', id: m.id } }), undo: async () => {} })),
    ...cooked.map((b) => ({
      id: b.id, slot: 'dinner' as MealSlot, name: b.recipeName, n: b.perPortion, note: `${b.portionsMade - b.portionsEaten} left`,
      log: () => eatFromBatch(b, date),
      undo: async () => patch('batches', b.id, { portionsEaten: Math.max(0, b.portionsEaten - 1) }),
    })),
  ].sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot));

  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => {
        const hit = logged.find((l) => l.ref?.id === r.id);
        return (
          <li key={r.id}>
            <button
              type="button"
              aria-pressed={!!hit}
              className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
              onClick={async () => {
                if (hit) {
                  await remove('foodLog', hit.id);
                  await r.undo();
                } else {
                  await r.log();
                  toast(`Logged ${r.name}`);
                }
              }}
            >
              <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', hit ? 'bg-good text-surface' : 'border-2 border-line')}>{hit && <Icon name="check" className="h-4 w-4" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block leading-tight">{r.name}</span>
                <span className="block text-sm text-muted tnum">
                  {num(r.n.kcal)} kcal, {Math.round(r.n.protein)} g protein{r.note && `, ${r.note}`}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
