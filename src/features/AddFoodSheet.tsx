// Log food from one search box: usual meals, cooked portions, recipes and foods, with the amount typed along
// ("200 g chicken"). Anything else can be photographed, estimated from words, or typed in.
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState, type ReactNode } from 'react';
import { defaultSlot, eatFromBatch, logFood, logRecipePortion } from '../app/actions';
import { useAi, useFoods, useSettings } from '../app/hooks';
import { fileToImagePart, getProvider, type ImagePart } from '../ai/provider';
import { estimateFood, type FoodEstimate } from '../ai/tasks';
import { num } from '../core/format';
import { addDays } from '../core/dates';
import { parseIngredient } from '../core/ingredients';
import { searchFoods } from '../core/foodmatch';
import type { Food, FoodLogEntry, MealPrepBatch, MealSlot, Nutrients, Recipe, SavedMeal } from '../core/model';
import { fmtSalt, forGrams, perPortion, roundN, saltG, sodiumMgFromSalt, watchlistHits } from '../core/rules/nutrition';
import { remove, save, uid } from '../db/repo';
import { db } from '../db/schema';
import { Icon } from '../ui/icons';
import { Button, Choices, ErrorNote, Field, inputCls, NumInput, Sheet, Stepper, cx } from '../ui/kit';
import { toast } from '../ui/toast';

export const SLOTS: { value: MealSlot; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'snack', label: 'Snack' },
  { value: 'dinner', label: 'Dinner' },
  { value: 'evening', label: 'Evening' },
];

export function NutrientLine({ n, className, full }: { n: Nutrients; className?: string; full?: boolean }) {
  return (
    <span className={cx('tnum text-sm text-muted', className)}>
      {num(n.kcal)} kcal, {Math.round(n.protein)} g protein
      {full && `, ${Math.round(n.carbs)} g carbs, ${Math.round(n.fat)} g fat, ${fmtSalt(n.sodiumMg)} g salt`}
    </span>
  );
}

/** kcal / protein / carbs / fat / salt inputs. Salt is typed in grams and stored as sodium mg. */
export function NutrientInputs({ n, onChange }: { n: Nutrients; onChange: (n: Nutrients) => void }) {
  const box = 'mt-1 px-2 py-2 bg-surface border-line';
  const field = (key: 'kcal' | 'protein' | 'carbs' | 'fat', label: string) => (
    <label key={key} className="min-w-0">
      <span className="text-muted">{label}</span>
      <NumInput className={box} value={n[key]} onChange={(v) => onChange({ ...n, [key]: v ?? 0 })} />
    </label>
  );
  return (
    <div className="mb-3 grid grid-cols-3 gap-2 text-sm">
      {field('kcal', 'kcal')}
      {field('protein', 'Protein g')}
      {field('carbs', 'Carbs g')}
      {field('fat', 'Fat g')}
      <label className="min-w-0">
        <span className="text-muted">Salt g</span>
        <NumInput className={box} value={Math.round(saltG(n.sodiumMg) * 100) / 100} onChange={(v) => onChange({ ...n, sodiumMg: sodiumMgFromSalt(v ?? 0) })} />
      </label>
    </div>
  );
}

type View = { kind: 'search' } | { kind: 'amount'; food: Food; grams: number } | { kind: 'photo' } | { kind: 'estimate'; est: FoodEstimate; keep: boolean } | { kind: 'manual'; name: string };

export default function AddFoodSheet({ open, onClose, date }: { open: boolean; onClose: () => void; date: string }) {
  if (!open) return null;
  return (
    <Sheet open onClose={onClose} title="Add food">
      <AddFood date={date} onDone={onClose} />
    </Sheet>
  );
}

function AddFood({ date, onDone }: { date: string; onDone: () => void }) {
  const settings = useSettings();
  const ai = useAi();
  const [slot, setSlot] = useState<MealSlot>(defaultSlot());
  const [q, setQ] = useState('');
  const [view, setView] = useState<View>({ kind: 'search' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const meals = useLiveQuery(() => db.savedMeals.orderBy('order').toArray(), []) ?? [];
  const foods = useFoods() ?? [];
  const recipes = useLiveQuery(() => db.recipes.orderBy('name').toArray(), []) ?? [];
  const batches = useLiveQuery(() => db.batches.orderBy('cookedOn').toArray(), []) ?? [];
  const recent = useLiveQuery(() => db.foodLog.where('date').aboveOrEqual(addDays(date, -30)).toArray(), [date]) ?? [];

  const done = (name: string, row?: FoodLogEntry) => {
    onDone();
    toast(`Logged ${name}`, row && (() => remove('foodLog', row.id)));
  };
  const typed = parseIngredient(q);
  const words = (typed?.name ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (name: string) => words.every((w) => name.toLowerCase().includes(w));

  const often = useMemo(() => {
    const by = new Map<string, { e: FoodLogEntry; n: number }>();
    for (const e of recent) {
      if (e.source === 'cronometer' || e.ref?.kind === 'batch' || e.ref?.kind === 'meal') continue;
      const x = by.get(e.name);
      by.set(e.name, { e: !x || e.updatedAt > x.e.updatedAt ? e : x.e, n: (x?.n ?? 0) + (e.slot === slot ? 2 : 1) });
    }
    return [...by.values()].sort((a, b) => b.n - a.n).map((x) => x.e);
  }, [recent, slot]);

  const cooked = batches.filter((b) => b.portionsEaten < b.portionsMade && (!q || hit(b.recipeName)));
  const usual = meals.filter((m) => !q || hit(m.name));
  const again = often.filter((e) => !q || hit(e.name)).slice(0, q ? 4 : 8);
  const myRecipes = q ? recipes.filter((r) => !r.archived && hit(r.name)) : [];
  const myFoods = q ? searchFoods(typed?.name ?? q, foods).slice(0, 12) : [];

  const logMeal = async (m: SavedMeal) => done(m.name, await logFood({ date, slot: m.slot, name: m.name, nutrients: m.nutrients, ref: { kind: 'meal', id: m.id } }));
  const logBatch = async (b: MealPrepBatch) => {
    await eatFromBatch(b, date, slot);
    done(b.recipeName);
  };
  const logRecipe = async (r: Recipe) => {
    await logRecipePortion(r, date, slot);
    done(r.name);
  };
  const logAgain = async (e: FoodLogEntry) => done(e.name, await logFood({ date, slot, name: e.name, grams: e.grams, nutrients: e.nutrients, ref: e.ref, estimated: e.estimated }));

  async function estimate(input: { label?: ImagePart; portion?: ImagePart; text?: string }) {
    setBusy(true);
    setError(null);
    try {
      const est = await estimateFood(await getProvider(settings), input);
      setView({ kind: 'estimate', est: { ...est, grams: Math.round(est.grams) }, keep: !!input.label });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (view.kind === 'amount') {
    const { food, grams } = view;
    return (
      <div>
        <h3 className="mb-3 font-semibold">{food.name}</h3>
        <div className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-2">
          <span className="pl-1 text-sm">Amount</span>
          <Stepper key={food.servingG && Number.isInteger(grams / food.servingG) ? grams : 'g'} value={grams} step={10} decimals={0} unit="g" onChange={(g) => setView({ ...view, grams: g })} />
        </div>
        {food.servingG && <Choices className="mb-3" options={[1, 2, 3].map((x) => ({ value: x, label: `${x} × ${food.servingG} g` }))} selected={[grams / food.servingG]} onToggle={(x) => setView({ ...view, grams: x * food.servingG! })} />}
        <NutrientLine full n={forGrams(food.per100, grams)} className="mb-4 block" />
        <SlotPicker slot={slot} onSlot={setSlot} />
        <Actions onBack={() => setView({ kind: 'search' })}>
          <Button variant="primary" disabled={!grams} onClick={async () => done(food.name, await logFood({ date, slot, name: food.name, grams, nutrients: forGrams(food.per100, grams), ref: { kind: 'food', id: food.id } }))}>
            Log it
          </Button>
        </Actions>
      </div>
    );
  }
  if (view.kind === 'photo') return <Photos busy={busy} error={error} start={q} onBack={() => setView({ kind: 'search' })} onEstimate={estimate} />;
  if (view.kind === 'manual') return <Manual start={view.name} slot={slot} onSlot={setSlot} onBack={() => setView({ kind: 'search' })} onLog={async (name, n) => done(name, await logFood({ date, slot, name, nutrients: n, estimated: true }))} />;
  if (view.kind === 'estimate') {
    const { est, keep } = view;
    const set = (c: Partial<FoodEstimate>) => setView({ ...view, est: { ...est, ...c } });
    return (
      <div>
        <Field label="Food">
          <input className={inputCls} value={est.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <div className="mb-2 flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-2">
          <span className="pl-1 text-sm">Amount</span>
          <Stepper value={est.grams} step={10} decimals={0} unit="g" onChange={(grams) => set({ grams })} />
        </div>
        <NutrientLine full n={forGrams(est.per100, est.grams)} className="mb-2 block font-medium text-ink" />
        <p className="mb-4 text-sm text-muted">
          {est.confidence === 'high' ? 'A good estimate.' : est.confidence === 'medium' ? 'A fair estimate.' : 'A rough guess.'} {est.notes}
        </p>
        <details className="mb-4">
          <summary className="cursor-pointer py-2 text-sm text-muted">Correct the numbers per 100 g</summary>
          <NutrientInputs n={est.per100} onChange={(per100) => set({ per100 })} />
        </details>
        <label className="mb-4 flex min-h-11 items-center justify-between gap-3 text-sm">
          Remember this food
          <input type="checkbox" checked={keep} onChange={(e) => setView({ ...view, keep: e.target.checked })} />
        </label>
        <SlotPicker slot={slot} onSlot={setSlot} />
        <Actions onBack={() => setView({ kind: 'search' })}>
          <Button
            variant="primary"
            disabled={!est.grams || !est.name.trim()}
            onClick={async () => {
              let ref: FoodLogEntry['ref'];
              if (keep) {
                const f = await save('foods', { id: uid(), name: est.name.trim(), per100: roundN(est.per100), source: 'label', sodiumWatch: est.per100.sodiumMg > 400 || watchlistHits(est.name).length > 0 });
                ref = { kind: 'food', id: f.id };
              }
              done(est.name, await logFood({ date, slot, name: est.name.trim(), grams: est.grams, nutrients: forGrams(est.per100, est.grams), estimated: true, ref }));
            }}
          >
            Log it
          </Button>
        </Actions>
      </div>
    );
  }

  const nothing = q.trim() && !usual.length && !cooked.length && !again.length && !myRecipes.length && !myFoods.length;
  return (
    <div>
      <div className="mb-3 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Icon name="search" className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
          <input className={cx(inputCls, 'pl-10')} value={q} onChange={(e) => setQ(e.target.value)} placeholder="200 g chicken" aria-label="Search food" autoCorrect="off" />
        </div>
        {ai && (
          <Button onClick={() => setView({ kind: 'photo' })}>
            Photo
          </Button>
        )}
      </div>
      <SlotPicker slot={slot} onSlot={setSlot} />
      <div className="h-[48dvh] overflow-y-auto">
        {!q.trim() && !usual.length && !cooked.length && !again.length && <p className="py-6 text-center text-sm text-muted">Type what you ate. Foods you log often will wait for you here.</p>}
        <Group title="Cooked and ready">{cooked.map((b) => <Row key={b.id} name={b.recipeName} n={b.perPortion} note={`${b.portionsMade - b.portionsEaten} left`} onPick={() => logBatch(b)} />)}</Group>
        <Group title="Everyday meals">{usual.map((m) => <Row key={m.id} name={m.name} n={m.nutrients} onPick={() => logMeal(m)} />)}</Group>
        <Group title={q ? 'Logged before' : 'You often log'}>{again.map((e) => <Row key={e.id} name={e.name} n={e.nutrients} note={e.grams ? `${e.grams} g` : undefined} onPick={() => logAgain(e)} />)}</Group>
        <Group title="Recipes">{myRecipes.map((r) => <Row key={r.id} name={r.name} n={perPortion(r)} note="1 portion" onPick={() => logRecipe(r)} />)}</Group>
        <Group title="Foods">
          {myFoods.map((f) => {
            const grams = typed?.grams ?? f.servingG ?? 100;
            return <Row key={f.id} name={f.name} n={forGrams(f.per100, grams)} note={`${grams} g`} onPick={() => setView({ kind: 'amount', food: f, grams })} />;
          })}
        </Group>
        {nothing && <p className="pb-2 pt-4 text-sm text-muted">{ai ? 'Not in your foods yet. An estimate usually does the job.' : 'Not in your foods yet. You can copy the numbers from the packet.'}</p>}
        {q.trim() && (
          <div className="border-t border-line pt-1">
            {ai && (
              <button type="button" className="flex min-h-12 w-full items-center gap-3 text-left font-medium disabled:opacity-50" disabled={busy} onClick={() => estimate({ text: q.trim() })}>
                {busy ? 'Estimating…' : `Estimate “${q.trim()}”`}
              </button>
            )}
            <button type="button" className="flex min-h-12 w-full items-center text-left" onClick={() => setView({ kind: 'manual', name: typed?.name ?? q.trim() })}>
              Enter the numbers yourself
            </button>
            <ErrorNote error={error} />
          </div>
        )}
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode[] }) {
  if (!children.length) return null;
  return (
    <section className="pt-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="divide-y divide-line">{children}</ul>
    </section>
  );
}

function Row({ name, n, note, onPick }: { name: string; n: Nutrients; note?: string; onPick: () => void }) {
  return (
    <li>
      <button type="button" className="flex min-h-14 w-full items-center gap-3 py-2 text-left" onClick={onPick}>
        <span className="min-w-0 flex-1">
          <span className="block leading-tight">{name}</span>
          <NutrientLine n={n} />
        </span>
        {note && <span className="shrink-0 text-sm text-muted tnum">{note}</span>}
      </button>
    </li>
  );
}

function SlotPicker({ slot, onSlot }: { slot: MealSlot; onSlot: (s: MealSlot) => void }) {
  return (
    <div className="mb-3 flex flex-wrap gap-1">
      {SLOTS.map((s) => (
        <button type="button" key={s.value} aria-pressed={slot === s.value} onClick={() => onSlot(s.value)} className={cx('min-h-10 flex-auto rounded-lg px-1.5 text-sm', slot === s.value ? 'bg-accent font-medium text-accent-ink' : 'bg-surface-2')}>
          {s.label}
        </button>
      ))}
    </div>
  );
}

const Actions = ({ onBack, children }: { onBack: () => void; children: ReactNode }) => (
  <div className="grid grid-cols-[auto_1fr] gap-2">
    <Button onClick={onBack}>Back</Button>
    {children}
  </div>
);

function Photos({ busy, error, start, onBack, onEstimate }: { busy: boolean; error: string | null; start: string; onBack: () => void; onEstimate: (i: { label?: ImagePart; portion?: ImagePart; text?: string }) => void }) {
  const [label, setLabel] = useState<ImagePart | null>(null);
  const [portion, setPortion] = useState<ImagePart | null>(null);
  const [text, setText] = useState(start);
  return (
    <div>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <PhotoInput label="Your food" image={portion} onImage={setPortion} />
        <PhotoInput label="Nutrition label" image={label} onImage={setLabel} />
      </div>
      <Field label="Anything to add?" hint="An amount you write is used as it is.">
        <input className={inputCls} value={text} onChange={(e) => setText(e.target.value)} placeholder="Half the box" />
      </Field>
      <ErrorNote error={error} />
      <Actions onBack={onBack}>
        <Button variant="primary" disabled={busy || (!label && !portion && !text)} onClick={() => onEstimate({ label: label ?? undefined, portion: portion ?? undefined, text: text || undefined })}>
          {busy ? 'Estimating…' : 'Estimate'}
        </Button>
      </Actions>
      <p className="mt-3 text-sm text-muted">Photos go to your AI service and aren't stored in the app.</p>
    </div>
  );
}

function PhotoInput({ label, image, onImage }: { label: string; image: ImagePart | null; onImage: (i: ImagePart | null) => void }) {
  return (
    <label className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl bg-surface-2 px-2 text-center text-sm">
      {image ? <img src={`data:${image.mimeType};base64,${image.base64}`} className="h-full w-full rounded-xl object-cover" alt={label} /> : (
        <>
          <Icon name="plus" className="h-5 w-5" />
          <span>{label}</span>
        </>
      )}
      <input
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          onImage(f ? await fileToImagePart(f) : null);
        }}
      />
    </label>
  );
}

function Manual({ start, slot, onSlot, onBack, onLog }: { start: string; slot: MealSlot; onSlot: (s: MealSlot) => void; onBack: () => void; onLog: (name: string, n: Nutrients) => void }) {
  const [name, setName] = useState(start);
  const [n, setN] = useState<Nutrients>({ kcal: 0, protein: 0, carbs: 0, fat: 0, sodiumMg: 0 });
  return (
    <div>
      <Field label="Name">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="mb-1.5 text-sm text-muted">What you ate in total</div>
      <NutrientInputs n={n} onChange={setN} />
      <SlotPicker slot={slot} onSlot={onSlot} />
      <Actions onBack={onBack}>
        <Button variant="primary" disabled={!name.trim()} onClick={() => onLog(name.trim(), n)}>
          Log it
        </Button>
      </Actions>
    </div>
  );
}
