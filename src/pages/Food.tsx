import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { cookBatch, eatFromBatch } from '../app/actions';
import { amount, nextCookDays, shoppingList } from '../app/cooking';
import { useAi, useBodyweight, useFoods, useSettings } from '../app/hooks';
import { getProvider } from '../ai/provider';
import { generateRecipe, type RecipeResult } from '../ai/tasks';
import { num } from '../core/format';
import { searchFoods } from '../core/foodmatch';
import { tasteProfile } from '../core/coach/taste';
import { addDays, diffDays, shortDate, today, weekday } from '../core/dates';
import { ZERO, type Food, type FoodLogEntry, type MealPlan, type MealPrepBatch, type Nutrients, type Recipe, type SavedMeal } from '../core/model';
import { dayTotals, fmtSalt, perPortion, proteinTarget, watchlistHits } from '../core/rules/nutrition';
import { patch, remove, save, uid } from '../db/repo';
import { db } from '../db/schema';
import AddFoodSheet, { NutrientInputs, NutrientLine, SLOTS } from '../features/AddFoodSheet';
import { MealChecklist } from '../features/Meals';
import { Icon } from '../ui/icons';
import { Bar, Button, Card, Choices, Days, Empty, ErrorNote, Field, IconButton, NumInput, Page, Segmented, Sheet, Stat, Stepper, cx, inputCls } from '../ui/kit';
import { toast } from '../ui/toast';
import { DAY_NAMES } from './Train';

type Tab = 'day' | 'recipes' | 'prep' | 'library';

export default function FoodPage() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab') as Tab;
  const tab: Tab = ['day', 'recipes', 'prep', 'library'].includes(asked) ? asked : 'day';
  return (
    <Page title="Food">
      <Segmented
        className="mb-3"
        value={tab}
        onChange={(t) => setParams({ tab: t }, { replace: true })}
        options={[{ value: 'day', label: 'Diary' }, { value: 'recipes', label: 'Recipes' }, { value: 'prep', label: 'Cook' }, { value: 'library', label: 'Foods' }]}
      />
      {tab === 'day' && <Diary />}
      {tab === 'recipes' && <Recipes />}
      {tab === 'prep' && <Cook />}
      {tab === 'library' && <Foods />}
    </Page>
  );
}

// ---------------- Diary ----------------

function Diary() {
  const settings = useSettings();
  const bw = useBodyweight();
  const [date, setDate] = useState(today());
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<FoodLogEntry | null>(null);
  const entries = useLiveQuery(() => db.foodLog.where('date').equals(date).toArray(), [date]) ?? [];
  const totals = dayTotals(entries);
  const cron = entries.find((e) => e.source === 'cronometer');
  const target = proteinTarget(bw, settings.proteinGPerKg);
  const saltMax = settings.sodiumCeilingMg;
  const groups = SLOTS.map((s) => ({ ...s, list: entries.filter((e) => e.slot === s.value && e.source !== 'cronometer') })).filter((g) => g.list.length);

  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <IconButton name="back" label="Day before" className="w-11" onClick={() => setDate(addDays(date, -1))} />
        <div className="font-semibold">{date === today() ? 'Today' : date === addDays(today(), -1) ? 'Yesterday' : `${DAY_NAMES[weekday(date) - 1]} ${shortDate(date)}`}</div>
        <IconButton name="next" label="Day after" className="w-11" disabled={date >= today()} onClick={() => setDate(addDays(date, 1))} />
      </div>

      <Card>
        <div className="grid grid-cols-4 gap-2">
          <Stat label="kcal" value={num(totals.kcal)} sub={settings.kcalTarget ? `of ${num(settings.kcalTarget)}` : undefined} />
          <Stat label="Protein" value={`${Math.round(totals.protein)} g`} sub={`of ${target} g`} tone={totals.protein >= target ? 'good' : undefined} />
          <Stat label="Carbs" value={`${Math.round(totals.carbs)} g`} />
          <Stat label="Fat" value={`${Math.round(totals.fat)} g`} />
        </div>
        <div className="mt-3">
          <Bar value={settings.kcalTarget ? totals.kcal : totals.protein} max={settings.kcalTarget ?? target} />
        </div>
        <div className="mt-3 flex justify-between gap-3 text-sm">
          <span className="text-muted">Salt</span>
          <span className={cx('tnum', saltMax && totals.sodiumMg > saltMax ? 'text-bad' : 'text-ink')}>
            {fmtSalt(totals.sodiumMg)}
            {saltMax ? ` of ${fmtSalt(saltMax)}` : ''} g
          </span>
        </div>
        {cron && (
          <button type="button" className="mt-2 block w-full text-left text-sm text-muted" onClick={() => setEditing(cron)}>
            Includes {num(cron.nutrients.kcal)} kcal and {Math.round(cron.nutrients.protein)} g protein from Cronometer.
          </button>
        )}
      </Card>

      <Button variant="primary" size="lg" className="mb-3 w-full" onClick={() => setAdding(true)}>
        Add food
      </Button>

      <div className="mb-3 rounded-2xl bg-surface px-4 py-1 empty:hidden">
        <MealChecklist date={date} />
      </div>

      {groups.length > 0 && (
        <Card>
          {groups.map((g, i) => (
            <section key={g.value} className={cx(i > 0 && 'mt-4')}>
              <h2 className="text-sm font-semibold">{g.label}</h2>
              <ul className="divide-y divide-line">
                {g.list.map((e) => (
                  <li key={e.id}>
                    <button type="button" className="flex min-h-13 w-full items-center gap-3 py-2 text-left" onClick={() => setEditing(e)}>
                      <span className="min-w-0 flex-1">
                        <span className="block leading-tight">{e.name}</span>
                        <NutrientLine n={e.nutrients} />
                      </span>
                      {e.grams && <span className="shrink-0 text-sm text-muted tnum">{e.grams} g</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </Card>
      )}
      <AddFoodSheet open={adding} onClose={() => setAdding(false)} date={date} />
      {editing && <EntrySheet entry={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function EntrySheet({ entry, onClose }: { entry: FoodLogEntry; onClose: () => void }) {
  const [grams, setGrams] = useState<number>(entry.grams ?? 0);
  const [n, setN] = useState<Nutrients>(entry.nutrients);
  const [slot, setSlot] = useState(entry.slot);
  const k = entry.grams ? grams / entry.grams : 1;
  const shown: Nutrients = entry.grams ? { kcal: n.kcal * k, protein: n.protein * k, carbs: n.carbs * k, fat: n.fat * k, sodiumMg: n.sodiumMg * k } : n;
  return (
    <Sheet open onClose={onClose} title={entry.name}>
      {entry.grams ? (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-2">
          <span className="pl-1 text-sm">Amount</span>
          <Stepper value={grams} step={10} decimals={0} unit="g" onChange={setGrams} />
        </div>
      ) : (
        <NutrientInputs n={n} onChange={setN} />
      )}
      <NutrientLine n={shown} full className="mb-4 block" />
      <Choices className="mb-4" options={SLOTS} selected={[slot]} onToggle={setSlot} />
      <Button
        variant="primary"
        className="mb-2 w-full"
        onClick={async () => {
          await save('foodLog', { ...entry, slot, grams: entry.grams ? grams : undefined, nutrients: shown });
          onClose();
        }}
      >
        Save
      </Button>
      <div className="grid grid-cols-2 gap-2">
        <Button
          onClick={async () => {
            const last = await db.savedMeals.orderBy('order').last();
            await save('savedMeals', { id: uid(), name: entry.name, slot, nutrients: shown, order: (last?.order ?? 0) + 1 });
            onClose();
            toast('Added to your everyday meals');
          }}
        >
          Eat this often
        </Button>
        <Button
          variant="danger"
          onClick={async () => {
            await remove('foodLog', entry.id);
            onClose();
            toast(`Removed ${entry.name}`, async () => void (await save('foodLog', entry)));
          }}
        >
          Remove
        </Button>
      </div>
    </Sheet>
  );
}

// ---------------- Recipes ----------------

function Recipes() {
  const nav = useNavigate();
  const ai = useAi();
  const [q, setQ] = useState('');
  const [gen, setGen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const recipes = useLiveQuery(() => db.recipes.orderBy('name').toArray(), []) ?? [];
  const match = (r: Recipe) => !q.trim() || [r.name, ...r.ingredients.map((i) => i.name)].join(' ').toLowerCase().includes(q.trim().toLowerCase());
  const shown = recipes.filter((r) => !r.archived && r.rating !== -1 && match(r)).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.updatedAt - a.updatedAt);
  const away = recipes.filter((r) => (r.archived || r.rating === -1) && match(r));

  return (
    <>
      <div className={cx('mb-3 grid gap-2', ai && 'grid-cols-2')}>
        <Button variant="primary" onClick={() => nav('/food/recipe/new')}>
          New recipe
        </Button>
        {ai && (
          <Button className="bg-surface" onClick={() => setGen(true)}>
            Suggest one
          </Button>
        )}
      </div>
      {recipes.length > 5 && (
        <div className="relative mb-3">
          <Icon name="search" className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
          <input className={cx(inputCls, 'bg-surface pl-10')} placeholder="Name or ingredient" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search recipes" />
        </div>
      )}
      {shown.length === 0 && <Empty>{q ? 'No recipe matches.' : 'No recipes yet.'}</Empty>}
      {shown.length > 0 && (
        <Card>
          <ul className="-my-2 divide-y divide-line">{shown.map((r) => <RecipeRow key={r.id} r={r} />)}</ul>
        </Card>
      )}
      {away.length > 0 && (
        <Button variant="ghost" size="sm" onClick={() => setHidden(!hidden)}>
          {hidden ? 'Hide' : 'Show'} {away.length} you put away
        </Button>
      )}
      {hidden && away.length > 0 && (
        <Card>
          <ul className="-my-2 divide-y divide-line">{away.map((r) => <RecipeRow key={r.id} r={r} />)}</ul>
        </Card>
      )}
      {gen && <GenerateSheet onClose={() => setGen(false)} />}
    </>
  );
}

function RecipeRow({ r }: { r: Recipe }) {
  const nav = useNavigate();
  return (
    <li>
      <button type="button" onClick={() => nav(`/food/recipe/${r.id}`)} className="flex min-h-16 w-full items-center gap-3 py-2.5 text-left">
        <span className="min-w-0 flex-1">
          <span className="block font-medium leading-tight">{r.name}</span>
          <NutrientLine n={perPortion(r)} />
          <span className="block text-sm text-muted">
            {r.servings} portions, {r.freezerFriendly ? 'freezes well' : `${r.fridgeDays ?? 3} days in the fridge`}
          </span>
        </span>
        {r.rating === 1 && <Icon name="thumbUp" className="h-5 w-5 text-muted" />}
        <Icon name="next" className="h-4 w-4 text-faint" />
      </button>
    </li>
  );
}

export function GenerateSheet({ onClose, base }: { onClose: () => void; base?: Recipe }) {
  const nav = useNavigate();
  const settings = useSettings();
  const bw = useBodyweight();
  const [want, setWant] = useState('');
  const [servings, setServings] = useState(base?.servings ?? 5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RecipeResult | null>(null);
  const [why, setWhy] = useState('');

  // about a third of the day's protein in one portion
  const proteinPer = Math.round(proteinTarget(bw, settings.proteinGPerKg) * 0.35);
  const sodiumPer = settings.lowSodium && settings.sodiumCeilingMg ? Math.round(settings.sodiumCeilingMg * 0.3) : null;

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const [recipes, feedback, pantry] = await Promise.all([db.recipes.toArray(), db.recipeFeedback.toArray(), db.foods.toArray()]);
      setResult(
        await generateRecipe(await getProvider(settings), {
          want, servings, proteinPerPortionG: proteinPer, sodiumPerPortionMaxMg: sodiumPer, tasteProfile: tasteProfile(recipes, feedback, settings.foodPreferences), pantry, profile: settings, base,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function keep() {
    if (!result) return;
    const id = uid();
    await save('recipes', { ...result.recipe, id });
    if (base) await save('recipeFeedback', { id: uid(), recipeId: base.id, recipeName: base.name, date: today(), kind: 'comment', comment: `Asked for a version: "${want}"` });
    onClose();
    nav(`/food/recipe/${id}`);
  }
  async function next() {
    if (!result) return;
    // what was turned down and why teaches the next suggestion
    const id = uid();
    await save('recipes', { ...result.recipe, id, rating: -1, archived: true });
    await save('recipeFeedback', { id: uid(), recipeId: id, recipeName: result.recipe.name, date: today(), kind: 'dislike', comment: why || undefined });
    setWhy('');
    await run();
  }

  if (result) {
    const r = result.recipe;
    const salty = [...new Set(r.ingredients.filter((i) => watchlistHits(i.name).length).map((i) => i.name))];
    return (
      <Sheet open onClose={onClose} title={r.name}>
        <NutrientLine n={perPortion(r)} full className="block" />
        <p className="mb-3 text-sm text-muted">
          {r.servings} portions, {r.freezerFriendly ? 'freezes well' : `${r.fridgeDays ?? 3} days in the fridge`}
        </p>
        {result.removed.length > 0 && <p className="mb-2 text-sm text-warn">Left out: {result.removed.join(', ')}.</p>}
        {result.issues.length > 0 && <p className="mb-2 text-sm text-warn">{result.issues.join(' ')}</p>}
        {settings.lowSodium && salty.length > 0 && <p className="mb-2 text-sm text-warn">Check the salt in {salty.join(', ')}.</p>}
        <RecipeBody r={r} />
        <Button variant="primary" size="lg" className="mt-4 w-full" onClick={keep}>
          Keep it
        </Button>
        <div className="mt-2 flex gap-2">
          <input className={cx(inputCls, 'min-w-0 flex-1')} placeholder="What should be different?" value={why} onChange={(e) => setWhy(e.target.value)} />
          <Button onClick={next} disabled={busy}>
            {busy ? 'Writing…' : 'Another'}
          </Button>
        </div>
        <ErrorNote error={error} />
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={onClose} title={base ? `A new version of ${base.name}` : 'What do you feel like?'}>
      <textarea className={cx(inputCls, 'mb-4 h-24')} value={want} onChange={(e) => setWant(e.target.value)} placeholder={base ? 'Spicier, without coconut…' : 'Cheap and fast, something with salmon, or leave it open'} aria-label="What do you want?" />
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="text-sm">Portions</span>
        <Stepper plain value={servings} step={1} min={1} decimals={0} onChange={(v) => setServings(Math.max(1, Math.round(v)))} />
      </div>
      <p className="mb-4 text-sm text-muted">
        About {proteinPer} g protein a portion{settings.lowSodium ? ', no added salt' : ''}. It learns from what you like, dislike and change.
      </p>
      <ErrorNote error={error} />
      <Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={run}>
        {busy ? 'Writing a recipe…' : 'Suggest a recipe'}
      </Button>
    </Sheet>
  );
}

export function RecipeBody({ r }: { r: Pick<Recipe, 'ingredients' | 'steps'> }) {
  return (
    <>
      <ul className="divide-y divide-line">
        {r.ingredients.map((i, k) => (
          <li key={k} className="flex justify-between gap-3 py-2">
            <span className="min-w-0">{i.name}</span>
            <span className="shrink-0 text-muted tnum">{i.grams ? `${i.grams} g` : ''}</span>
          </li>
        ))}
      </ul>
      {r.steps.length > 0 && <ol className="mt-4 list-decimal space-y-2 pl-5">{r.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>}
    </>
  );
}

// ---------------- Cook ----------------

function Cook() {
  const settings = useSettings();
  const plans = useLiveQuery(() => db.mealPlans.toArray(), []);
  const batches = useLiveQuery(() => db.batches.orderBy('cookedOn').toArray(), []) ?? [];
  const left = batches.filter((b) => b.portionsEaten < b.portionsMade);
  if (!plans) return null;
  return (
    <>
      {nextCookDays(settings.cookDays, plans).map((d) => <CookDay key={d} date={d} />)}
      <Card title="In the freezer and fridge">
        {left.length === 0 ? <p className="text-sm text-muted">Nothing yet. Cooked portions show up here and on Today.</p> : <ul className="-my-1 divide-y divide-line">{left.map((b) => <BatchRow key={b.id} b={b} />)}</ul>}
      </Card>
      <Card title="When do you cook?">
        <Days selected={settings.cookDays} onToggle={(d) => patch('settings', 'settings', { cookDays: settings.cookDays.includes(d) ? settings.cookDays.filter((x) => x !== d) : [...settings.cookDays, d] })} />
      </Card>
    </>
  );
}

function BatchRow({ b }: { b: MealPrepBatch }) {
  const days = diffDays(today(), b.cookedOn);
  const old = b.storage === 'fridge' ? days > 3 : days > 90;
  return (
    <li className="py-3">
      <div className="font-medium leading-tight">{b.recipeName}</div>
      <div className={cx('text-sm', old ? 'text-warn' : 'text-muted')}>
        {b.portionsMade - b.portionsEaten} left in the {b.storage}, cooked {days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}
        {old && '. Use it soon'}
      </div>
      <div className="mt-2 flex gap-2">
        <Button size="sm" onClick={async () => { await eatFromBatch(b); toast(`Logged ${b.recipeName}`); }}>
          Eat one
        </Button>
        <Button size="sm" variant="ghost" onClick={async () => { await patch('batches', b.id, { portionsEaten: b.portionsEaten + 1 }); toast('One portion taken out', () => patch('batches', b.id, { portionsEaten: b.portionsEaten })); }}>
          Remove one
        </Button>
      </div>
    </li>
  );
}

function CookDay({ date }: { date: string }) {
  const plan = useLiveQuery(() => db.mealPlans.get(date), [date]);
  const recipes = useLiveQuery(() => db.recipes.orderBy('name').toArray(), []) ?? [];
  const [picking, setPicking] = useState(false);
  const [list, setList] = useState(false);
  const [cooked, setCooked] = useState<{ r: Recipe; portions: number } | null>(null);
  const p: MealPlan = plan ?? { id: date, date, updatedAt: 0, items: [], checked: [] };
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const update = async (c: Partial<MealPlan>) => save('mealPlans', { ...((await db.mealPlans.get(date)) ?? p), ...c });
  const shop = shoppingList(p, byId);
  const checked = new Set(p.checked ?? []);
  const open = shop.filter((x) => !checked.has(x.name)).length;
  const away = diffDays(date, today());

  return (
    <Card title={`${away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : `${DAY_NAMES[weekday(date) - 1]} ${shortDate(date)}`}`}>
      <ul className="divide-y divide-line">
        {p.items.map((it) => {
          const r = byId.get(it.recipeId);
          if (!r) return null;
          return (
            <li key={it.recipeId} className="py-2">
              <div className="font-medium leading-tight">{r.name}</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <Stepper plain value={it.portions} step={1} min={1} decimals={0} onChange={(v) => update({ items: p.items.map((x) => (x.recipeId === it.recipeId ? { ...x, portions: Math.max(1, Math.round(v)) } : x)) })} />
                <span className="flex items-center gap-1">
                  <Button size="sm" onClick={() => setCooked({ r, portions: it.portions })}>
                    Cooked
                  </Button>
                  <IconButton name="close" label={`Remove ${r.name}`} onClick={() => update({ items: p.items.filter((x) => x.recipeId !== it.recipeId) })} />
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <Button size="sm" className={cx(p.items.length > 0 && 'mt-2')} onClick={() => setPicking(true)}>
        <Icon name="plus" className="h-4 w-4" /> Plan a recipe
      </Button>
      {shop.length > 0 && (
        <div className="mt-3 border-t border-line">
          <button type="button" className="flex min-h-12 w-full items-center justify-between gap-3 text-left" aria-expanded={list} onClick={() => setList(!list)}>
            <span>Shopping list</span>
            <span className="flex items-center gap-2 text-sm text-muted">
              {open ? `${open} to buy` : 'All bought'}
              <Icon name="down" className={cx('h-4 w-4', list && 'rotate-180')} />
            </span>
          </button>
          {list && (
            <ul className="divide-y divide-line">
              {[...shop].sort((a, b) => Number(checked.has(a.name)) - Number(checked.has(b.name))).map((x) => (
                <li key={x.name}>
                  <label className="flex min-h-12 items-center gap-3 py-2">
                    <input type="checkbox" checked={checked.has(x.name)} onChange={(e) => update({ checked: e.target.checked ? [...checked, x.name] : [...checked].filter((c) => c !== x.name) })} />
                    <span className={cx('min-w-0 flex-1 leading-tight', checked.has(x.name) && 'text-faint line-through')}>
                      {x.name}
                      {x.salty && <span className="text-sm text-warn"> check the salt</span>}
                    </span>
                    <span className="shrink-0 text-sm text-muted tnum">{amount(x.grams)}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Sheet open={picking} onClose={() => setPicking(false)} title="Plan a recipe">
        <ul className="divide-y divide-line">
          {recipes.filter((r) => !r.archived && r.rating !== -1 && !p.items.some((x) => x.recipeId === r.id)).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).map((r) => (
            <li key={r.id}>
              <button type="button" className="min-h-14 w-full py-2 text-left" onClick={() => { update({ items: [...p.items, { recipeId: r.id, portions: r.servings }] }); setPicking(false); }}>
                <span className="block leading-tight">{r.name}</span>
                <NutrientLine n={perPortion(r)} />
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
      {cooked && <CookedSheet recipe={cooked.r} portions={cooked.portions} onClose={() => setCooked(null)} onDone={() => update({ items: p.items.filter((x) => x.recipeId !== cooked.r.id) })} />}
    </Card>
  );
}

export function CookedSheet({ recipe, portions: start, onClose, onDone }: { recipe: Recipe; portions: number; onClose: () => void; onDone?: () => void }) {
  const [portions, setPortions] = useState(start);
  const [frozen, setFrozen] = useState(recipe.freezerFriendly ? Math.max(0, start - 2) : 0);
  return (
    <Sheet open onClose={onClose} title={`Cooked ${recipe.name}`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="text-sm">Portions</span>
        <Stepper plain value={portions} step={1} min={1} decimals={0} onChange={(v) => setPortions(Math.max(1, Math.round(v)))} />
      </div>
      {recipe.freezerFriendly && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="text-sm">Into the freezer</span>
          <Stepper plain value={frozen} step={1} decimals={0} onChange={(v) => setFrozen(Math.round(v))} />
        </div>
      )}
      <p className="mb-4 text-sm text-muted">Keep what you eat in the next two or three days in the fridge.</p>
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        onClick={async () => {
          await cookBatch(recipe, portions, Math.min(portions, frozen));
          onDone?.();
          onClose();
          toast(`${portions} portions ready. They're on Today.`);
        }}
      >
        Done
      </Button>
    </Sheet>
  );
}

// ---------------- Foods ----------------

function Foods() {
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Food | null>(null);
  const [meal, setMeal] = useState<SavedMeal | null>(null);
  const foods = useFoods() ?? [];
  const meals = useLiveQuery(() => db.savedMeals.orderBy('order').toArray(), []) ?? [];
  // the built-in ones only show up in a search, so the list stays yours
  const list = q.trim() ? searchFoods(q, foods) : foods.filter((f) => !f.id.startsWith('c-'));
  return (
    <>
      <Card title="Everyday meals" action={<Button size="sm" onClick={() => setMeal({ id: uid(), updatedAt: 0, name: '', slot: 'breakfast', nutrients: ZERO, order: Math.max(0, ...meals.map((m) => m.order)) + 1 })}>New</Button>}>
        {meals.length === 0 && <p className="text-sm text-muted">Meals you eat most days. They wait on Today, and one tap logs them.</p>}
        <ul className="-mb-2 divide-y divide-line">
          {meals.map((m) => (
            <li key={m.id}>
              <button type="button" className="min-h-14 w-full py-2 text-left" onClick={() => setMeal(m)}>
                <span className="block leading-tight">{m.name}</span>
                <NutrientLine n={m.nutrients} />
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Your foods" action={<Button size="sm" onClick={() => setEdit({ id: uid(), updatedAt: 0, name: q.trim(), per100: ZERO, source: 'manual' })}>New</Button>}>
        <div className="relative mb-2">
          <Icon name="search" className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
          <input className={cx(inputCls, 'pl-10')} placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search foods" />
        </div>
        <p className="text-sm text-muted">Per 100 g. The starting values are averages, so use the packet when you have it.</p>
        <ul className="divide-y divide-line">
          {list.map((f) => (
            <li key={f.id}>
              <button type="button" className="min-h-14 w-full py-2 text-left" onClick={() => setEdit(f)}>
                <span className="block leading-tight">{f.name}</span>
                <NutrientLine n={f.per100} />
              </button>
            </li>
          ))}
        </ul>
      </Card>
      {edit && <FoodSheet food={edit} onClose={() => setEdit(null)} />}
      {meal && <MealSheet meal={meal} onClose={() => setMeal(null)} />}
    </>
  );
}

function FoodSheet({ food, onClose }: { food: Food; onClose: () => void }) {
  const [f, setF] = useState(food);
  return (
    <Sheet open onClose={onClose} title={food.name || 'New food'}>
      <Field label="Name">
        <input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <div className="mb-1.5 text-sm text-muted">Per 100 g</div>
      <NutrientInputs n={f.per100} onChange={(per100) => setF({ ...f, per100 })} />
      <Field label="One serving, grams (optional)">
        <NumInput value={f.servingG} onChange={(v) => setF({ ...f, servingG: v ?? undefined })} />
      </Field>
      <SaveDelete
        name={food.name}
        canSave={!!f.name.trim()}
        onSave={async () => {
          await save('foods', { ...f, name: f.name.trim(), sodiumWatch: f.per100.sodiumMg > 400 || watchlistHits(f.name).length > 0 });
          onClose();
        }}
        onDelete={async () => {
          await remove('foods', f.id);
          onClose();
          toast(`Deleted ${food.name}`, async () => void (await save('foods', food)));
        }}
      />
    </Sheet>
  );
}

function MealSheet({ meal, onClose }: { meal: SavedMeal; onClose: () => void }) {
  const [m, setM] = useState(meal);
  return (
    <Sheet open onClose={onClose} title={meal.name || 'New everyday meal'}>
      <Field label="Name">
        <input className={inputCls} value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} />
      </Field>
      <Field label="What's in it (optional)">
        <input className={inputCls} value={m.description ?? ''} onChange={(e) => setM({ ...m, description: e.target.value })} />
      </Field>
      <Choices className="mb-4" options={SLOTS} selected={[m.slot]} onToggle={(slot) => setM({ ...m, slot })} />
      <div className="mb-1.5 text-sm text-muted">The whole meal</div>
      <NutrientInputs n={m.nutrients} onChange={(nutrients) => setM({ ...m, nutrients })} />
      <SaveDelete
        name={meal.name}
        canSave={!!m.name.trim()}
        onSave={async () => {
          await save('savedMeals', { ...m, name: m.name.trim(), description: m.description?.trim() || undefined });
          onClose();
        }}
        onDelete={async () => {
          await remove('savedMeals', m.id);
          onClose();
          toast(`Deleted ${meal.name}`, async () => void (await save('savedMeals', meal)));
        }}
      />
    </Sheet>
  );
}

function SaveDelete({ name, canSave, onSave, onDelete }: { name: string; canSave: boolean; onSave: () => void; onDelete: () => void }) {
  return (
    <div className={cx('mt-4 grid gap-2', name && 'grid-cols-2')}>
      {name && (
        <Button variant="danger" onClick={onDelete}>
          Delete
        </Button>
      )}
      <Button variant="primary" disabled={!canSave} onClick={onSave}>
        Save
      </Button>
    </div>
  );
}
