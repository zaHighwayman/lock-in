// Write or change a recipe. Ingredients are typed the way people say them ("2 dl rice", "3 eggs") or pasted as a list.
// Macros come from the food library, and what it doesn't know is estimated by the AI. Totals update as you go.
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAi, useFoods, useSettings } from '../app/hooks';
import { getProvider } from '../ai/provider';
import { estimateIngredients } from '../ai/tasks';
import { num } from '../core/format';
import { describeEdit } from '../core/coach/taste';
import { today } from '../core/dates';
import { matchFood, searchFoods } from '../core/foodmatch';
import { parseIngredientList, type ParsedIngredient } from '../core/ingredients';
import { ZERO, type Food, type Nutrients, type Recipe, type RecipeIngredient } from '../core/model';
import { forbiddenIngredient } from '../core/rules/guardrails';
import { fmtSalt, forGrams, roundN, scaleN, sumN, watchlistHits } from '../core/rules/nutrition';
import { getMeta, save, setMeta, uid } from '../db/repo';
import { db } from '../db/schema';
import { NutrientInputs } from '../features/AddFoodSheet';
import { Icon } from '../ui/icons';
import { Button, Card, ErrorNote, Field, NumInput, Page, Segmented, Stat, Stepper, cx, inputCls } from '../ui/kit';
import { Reorder } from '../ui/Reorder';
import { toast } from '../ui/toast';

type Source = 'manual' | 'library' | 'ai';
interface Row {
  key: string;
  name: string;
  grams: number | null;
  per100: Nutrients | null;
  source: Source | null;
  foodId?: string;
  from?: string;
}
interface Step {
  key: string;
  text: string;
}
interface Draft {
  name: string;
  servings: number;
  freezer: boolean;
  fridgeDays: number;
  rows: Row[];
  steps: Step[];
}
const EMPTY: Draft = { name: '', servings: 4, freezer: true, fridgeDays: 3, rows: [], steps: [] };
const DRAFT_KEY = 'recipe-draft';

const toDraft = (r: Recipe): Draft => ({
  name: r.name,
  servings: r.servings,
  freezer: r.freezerFriendly,
  fridgeDays: r.fridgeDays ?? 3,
  rows: r.ingredients.map((i) => ({ key: uid(), name: i.name, grams: i.grams, per100: i.per100, source: i.macroSource ?? (i.foodId ? 'library' : 'ai'), foodId: i.foodId })),
  steps: r.steps.map((text) => ({ key: uid(), text })),
});
const withLibrary = (r: Row, foods: Food[]): Row => {
  if (r.source === 'manual') return r;
  const f = matchFood(r.name, foods);
  return f ? { ...r, per100: f.per100, source: 'library', foodId: f.id } : { ...r, per100: null, source: null, foodId: undefined };
};

/** Its own copy per recipe, so nothing from the last one lingers. */
export default function RecipeEditorPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  return <Editor key={`${id ?? 'new'}${params.get('from') ?? ''}`} />;
}

function Editor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const from = params.get('from');
  const nav = useNavigate();
  const settings = useSettings();
  const ai = useAi();
  const foods = useFoods();
  const [existing, setExisting] = useState<Recipe | null>(null);
  const [d, setD] = useState<Draft | null>(null);
  const [resumed, setResumed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [guessing, setGuessing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const failed = useRef(new Set<string>());
  const touched = useRef(false);

  useEffect(() => {
    (async () => {
      const src = id ?? from;
      if (src) {
        const r = await db.recipes.get(src);
        if (r) {
          if (id) setExisting(r);
          setD({ ...toDraft(r), ...(from ? { name: `${r.name} 2` } : {}) });
          return;
        }
      }
      const kept = await getMeta<Draft | null>(DRAFT_KEY, null);
      setResumed(!!kept);
      setD(kept ?? EMPTY);
    })();
  }, [id, from]);

  // a half-written recipe survives closing the app
  useEffect(() => {
    if (!d || id || from || !touched.current) return;
    const t = setTimeout(() => setMeta(DRAFT_KEY, d), 400);
    return () => clearTimeout(t);
  }, [d, id, from]);

  const change = (fn: (d: Draft) => Draft) => {
    touched.current = true;
    setD((x) => (x ? fn(x) : x));
  };
  const setRow = (key: string, c: Partial<Row>) => change((x) => ({ ...x, rows: x.rows.map((r) => (r.key === key ? { ...r, ...c } : r)) }));
  const addRows = (list: ParsedIngredient[]) => change((x) => ({ ...x, rows: [...x.rows, ...list.map((p) => withLibrary({ key: uid(), name: p.name, grams: p.grams, from: p.from, per100: null, source: null }, foods ?? []))] }));

  // estimate what the library doesn't know, shortly after the list stops changing
  const unknown = (d?.rows ?? []).filter((r) => r.name.trim() && !r.per100 && !failed.current.has(r.name.trim().toLowerCase()));
  const unknownKey = unknown.map((r) => r.key + r.name).join('|');
  useEffect(() => {
    if (!unknown.length || !ai) return;
    const t = setTimeout(async () => {
      setGuessing(true);
      setAiError(null);
      try {
        const est = await estimateIngredients(await getProvider(settings), unknown.map((r) => r.name.trim()));
        setD((x) => x && {
          ...x,
          rows: x.rows.map((r) => {
            const i = unknown.findIndex((u) => u.key === r.key);
            return i >= 0 && !r.per100 && r.name === unknown[i].name ? { ...r, per100: roundN(est[i]), source: 'ai' as const } : r;
          }),
        });
      } catch (e) {
        unknown.forEach((r) => failed.current.add(r.name.trim().toLowerCase()));
        setAiError(e instanceof Error ? e.message : String(e));
      } finally {
        setGuessing(false);
      }
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unknownKey, retry, ai]);

  if (!d || !foods) return <Page title=" ">{null}</Page>;

  const used = d.rows.filter((r) => r.name.trim() && (r.grams ?? 0) > 0);
  const whole = roundN(sumN(used.filter((r) => r.per100).map((r) => forGrams(r.per100!, r.grams!))));
  const portion = roundN(scaleN(whole, 1 / Math.max(1, d.servings)));
  const missing = used.filter((r) => !r.per100);
  const noAmount = d.rows.filter((r) => r.name.trim() && !r.grams);

  async function saveIt() {
    if (!d || !foods) return;
    setError(null);
    if (!d.name.trim()) return setError('Give the recipe a name.');
    if (!used.length) return setError('Add at least one ingredient with an amount.');
    const bad = used.map((r) => forbiddenIngredient(r.name, settings.lowSodium)).find(Boolean);
    if (bad) return setError(`Your low-salt setting leaves this out: ${bad}.`);

    const known = new Set(foods.filter((f) => !f.id.startsWith('c-')).map((f) => f.name.trim().toLowerCase()));
    const ingredients: RecipeIngredient[] = [];
    for (const r of d.rows.filter((x) => x.name.trim())) {
      let foodId = r.foodId;
      const n = r.name.trim();
      // macros typed by hand are worth keeping for next time
      if (r.source === 'manual' && r.per100 && !known.has(n.toLowerCase())) {
        foodId = uid();
        await save('foods', { id: foodId, name: n, per100: r.per100, source: 'manual', sodiumWatch: watchlistHits(n).length > 0 });
        known.add(n.toLowerCase());
      }
      ingredients.push({ name: n, grams: r.grams ?? 0, per100: r.per100 ?? ZERO, foodId, macroSource: r.per100 ? r.source ?? 'manual' : undefined });
    }
    const base: Omit<Recipe, 'updatedAt'> = existing ?? { id: uid(), name: '', servings: 1, ingredients: [], steps: [], freezerFriendly: true, source: 'manual', rating: 0 };
    const next: Omit<Recipe, 'updatedAt'> = { ...base, name: d.name.trim(), servings: d.servings, freezerFriendly: d.freezer, fridgeDays: d.freezer ? undefined : d.fridgeDays, ingredients, steps: d.steps.map((s) => s.text.trim()).filter(Boolean) };
    if (existing) {
      const detail = describeEdit(existing, { ...next, updatedAt: 0 });
      if (detail) await save('recipeFeedback', { id: uid(), recipeId: next.id, recipeName: next.name, date: today(), kind: 'edit', detail });
    }
    await save('recipes', next);
    if (!id && !from) await setMeta(DRAFT_KEY, null);
    toast('Recipe saved');
    if (id) nav(-1);
    else nav(`/food/recipe/${next.id}`, { replace: true });
  }

  return (
    <Page
      title={existing ? 'Edit recipe' : 'New recipe'}
      back={() => nav(-1)}
      right={
        <Button variant="primary" size="sm" onClick={saveIt}>
          Save
        </Button>
      }
    >
      <ErrorNote error={error} />
      {resumed && (
        <div className="mb-3 flex items-center justify-between gap-3 px-1 text-sm text-muted">
          <span>Picked up where you left off.</span>
          <button
            type="button"
            className="min-h-9 shrink-0 underline underline-offset-4"
            onClick={async () => {
              await setMeta(DRAFT_KEY, null);
              touched.current = false;
              setResumed(false);
              setD(EMPTY);
            }}
          >
            Start over
          </button>
        </div>
      )}
      <Card>
        <Field label="Name">
          <GrowText live className={cx(inputCls, 'block')} label="Name" placeholder="What is it called?" value={d.name} onChange={(name) => change((x) => ({ ...x, name: name.replace(/\n+/g, ' ') }))} />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm">Portions</span>
          <Stepper plain key={existing?.id ?? 'new'} value={d.servings} step={1} min={1} decimals={0} onChange={(v) => change((x) => ({ ...x, servings: Math.max(1, Math.round(v)) }))} />
        </div>
      </Card>

      <div className="sticky top-0 z-10 -mx-4 mb-3 bg-bg px-4 py-2">
        <div className="grid grid-cols-5 gap-1">
          <Stat label="kcal" value={portion.kcal} />
          <Stat label="Protein" value={Math.round(portion.protein)} />
          <Stat label="Carbs" value={Math.round(portion.carbs)} />
          <Stat label="Fat" value={Math.round(portion.fat)} />
          <Stat label="Salt" value={fmtSalt(portion.sodiumMg)} />
        </div>
        <p className="mt-0.5 text-sm text-muted">
          Per portion, in grams{guessing ? '. Looking up the rest…' : missing.length ? `. ${missing.length} not counted yet` : ''}
        </p>
      </div>

      <Card title="Ingredients">
        <Reorder
          items={d.rows}
          keyOf={(r) => r.key}
          onReorder={(rows) => change((x) => ({ ...x, rows }))}
          className="divide-y divide-line"
          render={(r, _i, grip) => (
            <IngredientRow
              r={r}
              grip={grip}
              open={open === r.key}
              onToggle={() => setOpen(open === r.key ? null : r.key)}
              guessing={guessing}
              onChange={(c) => setRow(r.key, c)}
              onRename={(name) => setRow(r.key, withLibrary({ ...r, name }, foods))}
              onAuto={() => {
                failed.current.delete(r.name.trim().toLowerCase());
                setRow(r.key, withLibrary({ ...r, source: null, per100: null }, foods));
              }}
              onRemove={() => {
                const before = d.rows;
                change((x) => ({ ...x, rows: x.rows.filter((y) => y.key !== r.key) }));
                toast(`Removed ${r.name || 'ingredient'}`, () => change((x) => ({ ...x, rows: before })));
              }}
            />
          )}
        />
        <AddIngredient foods={foods} onAdd={addRows} />
        {noAmount.length > 0 && <p className="mt-2 text-sm text-muted">{noAmount.length === 1 ? `${noAmount[0].name} has` : `${noAmount.length} ingredients have`} no amount, so {noAmount.length === 1 ? 'it isn\'t' : 'they aren\'t'} counted.</p>}
        {aiError && (
          <div className="mt-3">
            <p className="text-sm text-muted">Some ingredients couldn't be looked up: {aiError} You can type the numbers from the label instead.</p>
            <Button
              size="sm"
              className="mt-2"
              onClick={() => {
                failed.current.clear();
                setAiError(null);
                setRetry((n) => n + 1);
              }}
            >
              Try again
            </Button>
          </div>
        )}
      </Card>

      <Card title="Method">
        <Reorder
          items={d.steps}
          keyOf={(s) => s.key}
          onReorder={(steps) => change((x) => ({ ...x, steps }))}
          className="divide-y divide-line"
          render={(s, i, grip) => (
            <div className="flex items-start gap-2 py-1">
              <span className="w-5 shrink-0 pt-2.5 text-sm text-faint tnum">{i + 1}</span>
              <GrowText value={s.text} label={`Step ${i + 1}`} onChange={(text) => change((x) => ({ ...x, steps: text.trim() ? x.steps.map((y) => (y.key === s.key ? { ...y, text } : y)) : x.steps.filter((y) => y.key !== s.key) }))} />
              {grip}
            </div>
          )}
        />
        <AddSteps onAdd={(list) => change((x) => ({ ...x, steps: [...x.steps, ...list.map((text) => ({ key: uid(), text }))] }))} />
      </Card>

      <Card title="Keeps in">
        <Segmented value={d.freezer ? 'freezer' : 'fridge'} onChange={(v) => change((x) => ({ ...x, freezer: v === 'freezer' }))} options={[{ value: 'freezer', label: 'Freezer' }, { value: 'fridge', label: 'Fridge only' }]} />
        {!d.freezer && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-sm">Good for</span>
            <Stepper plain value={d.fridgeDays} step={1} min={1} decimals={0} unit="days" onChange={(v) => change((x) => ({ ...x, fridgeDays: v }))} />
          </div>
        )}
      </Card>

      <ErrorNote error={error} />
      <Button variant="primary" size="lg" className="w-full" onClick={saveIt}>
        Save recipe
      </Button>
    </Page>
  );
}

function IngredientRow({ r, grip, open, guessing, onToggle, onChange, onRename, onAuto, onRemove }: {
  r: Row; grip: ReactNode; open: boolean; guessing: boolean; onToggle: () => void; onChange: (c: Partial<Row>) => void; onRename: (n: string) => void; onAuto: () => void; onRemove: () => void;
}) {
  const [name, setName] = useState(r.name);
  useEffect(() => setName(r.name), [r.name]);
  const n = r.per100 && r.grams ? forGrams(r.per100, r.grams) : null;
  const salty = watchlistHits(r.name).length > 0;
  return (
    <div>
      <div className="flex items-center gap-1">
        <button type="button" className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left" aria-expanded={open} onClick={onToggle}>
          <span className="min-w-0 flex-1">
            <span className="block leading-tight">{r.name || 'Unnamed'}</span>
            <span className={cx('block text-sm tnum', r.per100 ? 'text-muted' : 'text-warn')}>
              {n ? `${num(n.kcal)} kcal, ${Math.round(n.protein)} g protein` : !r.grams ? 'How much?' : guessing ? 'Looking it up…' : 'Add its nutrition'}
              {salty && ', salty'}
            </span>
          </span>
          <span className="shrink-0 text-right tnum">
            {r.grams ? `${r.grams} g` : ''}
            {r.from && <span className="block text-sm text-faint">{r.from}</span>}
          </span>
        </button>
        {grip}
      </div>
      {open && (
        <div className="mb-3 rounded-xl bg-surface-2 p-3">
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <Field label="Ingredient">
              <input className={cx(inputCls, 'bg-surface')} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== r.name && onRename(name.trim())} />
            </Field>
            <Field label="Grams">
              <NumInput className="bg-surface" value={r.grams} onChange={(grams) => onChange({ grams, from: undefined })} />
            </Field>
          </div>
          <div className="mb-1.5 text-sm text-muted">
            Per 100 g{r.source === 'library' ? ', from your foods' : r.source === 'ai' ? ', estimated' : r.source === 'manual' ? ', typed by you' : ''}
          </div>
          <NutrientInputs n={r.per100 ?? ZERO} onChange={(per100) => onChange({ per100, source: 'manual', foodId: undefined })} />
          <div className="mt-2 flex flex-wrap gap-2">
            {r.source === 'manual' && (
              <Button size="sm" className="bg-surface" onClick={onAuto}>
                Fill in for me
              </Button>
            )}
            <Button size="sm" variant="danger" className="bg-surface" onClick={onRemove}>
              Remove
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function AddIngredient({ foods, onAdd }: { foods: Food[]; onAdd: (l: ParsedIngredient[]) => void }) {
  const [text, setText] = useState('');
  const parsed = parseIngredientList(text);
  const typed = parsed[0]?.name.toLowerCase() ?? '';
  const ideas = useMemo(() => (typed.length < 2 ? [] : searchFoods(typed, foods).slice(0, 4)), [typed, foods]);
  const add = (list = parsed) => {
    if (!list.length) return;
    onAdd(list);
    setText('');
  };
  return (
    <div className="mt-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          className={cx(inputCls, 'min-w-0 flex-1')}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e: ClipboardEvent<HTMLInputElement>) => {
            const t = e.clipboardData.getData('text');
            if (/\n/.test(t.trim())) {
              e.preventDefault();
              add(parseIngredientList(t));
            }
          }}
          placeholder="2 dl rice"
          aria-label="Add an ingredient"
          enterKeyHint="done"
        />
        <Button type="submit" disabled={!parsed.length}>
          Add
        </Button>
      </form>
      {ideas.length > 0 && (
        <ul className="mt-1 divide-y divide-line">
          {ideas.map((f) => (
            <li key={f.id}>
              <button type="button" className="flex min-h-11 w-full items-center gap-2 py-1.5 text-left text-sm" onClick={() => add([{ ...parsed[0], name: f.name, grams: parsed[0].grams ?? f.servingG ?? null }])}>
                <Icon name="plus" className="h-4 w-4 text-faint" />
                <span className="min-w-0 flex-1">{f.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!text && <p className="mt-2 text-sm text-muted">Write amounts as you like: g, dl, tbsp or pieces. You can also paste a whole list.</p>}
    </div>
  );
}

function AddSteps({ onAdd }: { onAdd: (l: string[]) => void }) {
  const [text, setText] = useState('');
  const clean = (t: string) => t.split(/\r?\n/).map((s) => s.replace(/^\s*(?:step\s*)?\d+[.):]\s*|^[\s•*-]+/i, '').trim()).filter(Boolean);
  const add = (t: string) => {
    const l = clean(t);
    if (l.length) onAdd(l);
    setText('');
  };
  return (
    <form
      className="mt-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        add(text);
      }}
    >
      <input
        className={cx(inputCls, 'min-w-0 flex-1')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          const t = e.clipboardData.getData('text');
          if (/\n/.test(t.trim())) {
            e.preventDefault();
            add(t);
          }
        }}
        placeholder="Add a step"
        aria-label="Add a step"
        enterKeyHint="done"
      />
      <Button type="submit" disabled={!text.trim()}>
        Add
      </Button>
    </form>
  );
}

/** A text field as tall as its text. */
function GrowText({ value, label, onChange, live, className, placeholder }: { value: string; label: string; onChange: (v: string) => void; live?: boolean; className?: string; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [v]);
  return <textarea ref={ref} rows={1} aria-label={label} placeholder={placeholder} className={cx('min-w-0 flex-1 resize-none overflow-hidden bg-transparent py-2 leading-snug outline-none', className)} value={v} onChange={(e) => { setV(e.target.value); if (live) onChange(e.target.value); }} onBlur={() => v !== value && onChange(v)} />;
}
