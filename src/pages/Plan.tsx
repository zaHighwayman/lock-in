// The plan builder: say what you want → check the answers it filled in → get a full draft → change anything, by hand
// or by asking → start it. Nothing touches the profile before the last button.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { aiDraft, aiRevise, interview, type PlanQuestion } from '../ai/planner';
import { getProvider } from '../ai/provider';
import { useAi, useExercises, useSettings } from '../app/hooks';
import { planContext, previousPlan, restorePrevious, startPlan } from '../app/plan';
import { num } from '../core/format';
import { mergeExercises, MUSCLES } from '../core/catalog';
import { today, WEEKDAYS } from '../core/dates';
import { defaultIntake, readPrompt } from '../core/intake';
import type { Exercise, ProgramDay, RunPlanDay } from '../core/model';
import { draftPlan, planDiff, type DraftMeal, type DraftRecipe, type PlanDraft, type PlanIntake } from '../core/plan';
import { fmtSalt, perPortion } from '../core/rules/nutrition';
import { dayMinutes } from '../core/volume';
import { getMeta, save, setMeta, uid } from '../db/repo';
import { db } from '../db/schema';
import { NutrientInputs, SLOTS } from '../features/AddFoodSheet';
import { EvidenceLinks } from '../features/Coach';
import { MuscleVolume, WorkoutEditor } from '../features/WorkoutEditor';
import { Icon } from '../ui/icons';
import { Button, Card, Choices, Days, cx, ErrorNote, Field, inputCls, NumInput, Page, Segmented, Sheet, Stepper } from '../ui/kit';
import { toast } from '../ui/toast';

type Stage = 'ask' | 'questions' | 'draft';
interface State {
  stage: Stage;
  intake: PlanIntake;
  questions: PlanQuestion[];
  answers: Record<string, string>;
  draft: PlanDraft | null;
}
const KEY = 'plan-draft';
const IDEAS = ['Build muscle, 4 days a week, about an hour', 'Lose fat but keep my strength, gym 3 times a week', 'Get stronger and run a faster 5 km', 'Short home workouts with dumbbells, 30 minutes'];

export default function PlanPage() {
  const nav = useNavigate();
  const settings = useSettings();
  const [params] = useSearchParams();
  const gymDays = useLiveQuery(() => db.programDays.toArray(), []);
  const kgKnown = useLiveQuery(async () => (await db.body.filter((b) => !!b.weightKg).count()) > 0, []);
  const before = useLiveQuery(async () => (await previousPlan())?.name ?? null, []);
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kg, setKg] = useState<number | null>(null);
  const ai = useAi();
  const begun = useRef(false);

  // a half-made plan is still here tomorrow
  useEffect(() => {
    if (begun.current || !gymDays || !settings.profileDone) return;
    begun.current = true;
    (async () => {
      const kept = await getMeta<State | null>(KEY, null);
      const base = defaultIntake(settings, gymDays.map((d) => d.weekday));
      const days = Number(params.get('days'));
      const prompt = params.get('prompt') ?? (days ? `${days} workouts a week, so it fits my weeks better` : '');
      if (prompt) setS({ stage: 'ask', intake: readPrompt(prompt, base), questions: [], answers: {}, draft: null });
      else setS(kept ?? { stage: 'ask', intake: base, questions: [], answers: {}, draft: null });
    })();
  }, [gymDays, settings, params]);
  useEffect(() => {
    if (!s) return;
    const t = setTimeout(() => setMeta(KEY, s), 300);
    return () => clearTimeout(t);
  }, [s]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [s?.stage]);

  if (!s) return <Page title=" ">{null}</Page>;
  const setIntake = (c: Partial<PlanIntake>) => setS((x) => x && { ...x, intake: { ...x.intake, ...c } });

  async function toQuestions() {
    if (!s) return;
    setError(null);
    let intake = readPrompt(s.intake.prompt, s.intake);
    let questions: PlanQuestion[] = [];
    if (ai && s.intake.prompt.trim()) {
      setBusy('Reading what you wrote');
      try {
        const r = await interview(await getProvider(settings), s.intake.prompt, intake, await planContext());
        intake = r.intake;
        questions = r.questions;
      } catch {
        /* the answers read from the text are enough to go on */
      }
      setBusy(null);
    }
    setS({ ...s, intake, questions, answers: {}, stage: 'questions' });
  }

  async function build() {
    if (!s) return;
    setError(null);
    setBusy('Putting your plan together');
    try {
      if (kg && kg >= 30 && kg <= 250) await save('body', { id: `w-${today()}`, date: today(), weightKg: kg, source: 'manual' });
      const ctx = await planContext();
      const base = draftPlan(s.intake, ctx);
      let draft = base;
      if (ai) {
        const pool = new Map(mergeExercises(ctx.own).map((e) => [e.id, e]));
        try {
          draft = await aiDraft(await getProvider(settings), s.intake, s.questions.map((q) => ({ question: q.question, answer: s.answers[q.question] ?? '' })), base, ctx, (id) => pool.get(id));
        } catch (e) {
          draft = { ...base, notes: [`The AI didn't answer (${e instanceof Error ? e.message : 'unknown problem'}), so this draft comes from the built-in planner. You can still change everything, or go back and try again.`] };
        }
      }
      setS({ ...s, draft, stage: 'draft' });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  if (busy) {
    return (
      <Page title={busy}>
        <p className="text-muted">This can take up to a minute. You can leave this screen open.</p>
        <div className="mt-6 h-1 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full w-1/3 animate-[slide_1.6s_ease-in-out_infinite] rounded-full bg-ink" />
        </div>
      </Page>
    );
  }

  if (s.stage === 'ask') {
    return (
      <Page title="What do you want?" back={() => nav(-1)} sub="Goals, days, gym or home, food, anything that matters. One sentence is enough.">
        <textarea
          className={cx(inputCls, 'min-h-36 bg-surface text-lg')}
          value={s.intake.prompt}
          onChange={(e) => setIntake({ prompt: e.target.value })}
          placeholder="I want…"
          aria-label="What do you want?"
        />
        <Button variant="primary" size="lg" className="mt-3 w-full" onClick={toQuestions}>
          Continue
        </Button>
        {!s.intake.prompt && (
          <div className="mt-6">
            <h2 className="mb-1 px-1 text-sm text-muted">For example</h2>
            <ul className="divide-y divide-line rounded-2xl bg-surface px-4">
              {IDEAS.map((x) => (
                <li key={x}>
                  <button type="button" className="min-h-12 w-full py-2.5 text-left leading-snug" onClick={() => setIntake({ prompt: x })}>
                    {x}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!ai && (
          <p className="mt-6 px-1 text-sm text-muted">
            The built-in planner makes the plan from your answers. For one written around your own words, <Link to="/settings/ai" className="underline underline-offset-4">connect an AI</Link>.
          </p>
        )}
        {before !== null && before !== undefined && (
          <Button
            variant="ghost"
            className="mt-4 w-full"
            onClick={async () => {
              await restorePrevious();
              toast('Your earlier plan is back');
              nav('/train');
            }}
          >
            Go back to {before || 'my earlier plan'}
          </Button>
        )}
      </Page>
    );
  }

  if (s.stage === 'questions') {
    const q = s.intake;
    return (
      <Page title="Does this look right?" back={() => setS({ ...s, stage: 'ask' })} sub="Filled in from what you wrote. Change what's wrong, skip the rest.">
        <Card title="Goal">
          <Choices options={[{ value: 'lean-bulk', label: 'Build muscle' }, { value: 'recomp', label: 'Build muscle, lose fat' }, { value: 'cut', label: 'Lose fat' }]} selected={[q.goal]} onToggle={(goal) => setIntake({ goal: goal as PlanIntake['goal'] })} />
        </Card>
        <Card title="Workout days" action={<span className="text-sm text-muted">{q.weekdays.length} a week</span>}>
          <Days selected={q.weekdays} onToggle={(d) => setIntake({ weekdays: q.weekdays.includes(d) ? q.weekdays.filter((x) => x !== d) : [...q.weekdays, d].sort() })} />
          <h3 className="mb-2 mt-5 font-semibold">Time per workout</h3>
          <Choices options={[30, 45, 60, 75, 90].map((value) => ({ value, label: `${value} min` }))} selected={[q.minutes]} onToggle={(minutes) => setIntake({ minutes })} />
          <h3 className="mb-2 mt-5 font-semibold">Where</h3>
          <Choices options={[{ value: 'gym', label: 'Gym' }, { value: 'dumbbells', label: 'Dumbbells at home' }, { value: 'bodyweight', label: 'No equipment' }]} selected={[q.equipment]} onToggle={(v) => setIntake({ equipment: v as PlanIntake['equipment'] })} />
          <h3 className="mb-2 mt-5 font-semibold">Experience</h3>
          <Choices options={[{ value: 'new', label: 'New to lifting' }, { value: 'some', label: 'Some months' }, { value: 'years', label: 'Years' }]} selected={[q.experience]} onToggle={(v) => setIntake({ experience: v as PlanIntake['experience'] })} />
        </Card>
        <Card title="Muscles to focus on">
          <Choices options={MUSCLES} selected={q.focus} onToggle={(m) => setIntake({ focus: q.focus.includes(m) ? q.focus.filter((x) => x !== m) : [...q.focus, m] })} />
          <div className="mt-5">
            <Field label="Injuries or exercises to leave out">
              <input className={inputCls} value={q.avoid} onChange={(e) => setIntake({ avoid: e.target.value })} placeholder="Nothing" />
            </Field>
          </div>
        </Card>
        <Card title="Runs a week">
          <Choices options={[0, 1, 2, 3, 4, 5].map((value) => ({ value, label: value ? String(value) : 'None' }))} selected={[q.runs]} onToggle={(runs) => setIntake({ runs })} />
        </Card>
        <Card title="Cooking ahead">
          <Choices options={[{ value: 0, label: 'No meals, just training' }, { value: 1, label: 'Once a week' }, { value: 2, label: 'Twice' }, { value: 3, label: 'Three times' }]} selected={[q.cookSessions]} onToggle={(cookSessions) => setIntake({ cookSessions })} />
          {q.cookSessions > 0 && (
            <>
              <div className="my-4 flex items-center justify-between gap-3">
                <span className="text-sm">Cooked portions a week</span>
                <Stepper plain value={q.portions} step={1} min={1} decimals={0} onChange={(v) => setIntake({ portions: Math.min(21, Math.max(1, Math.round(v))) })} />
              </div>
              <Field label="Food you like, dislike or can't eat">
                <textarea className={cx(inputCls, 'h-20')} value={q.food} onChange={(e) => setIntake({ food: e.target.value })} placeholder="Anything goes" />
              </Field>
            </>
          )}
        </Card>
        {s.questions.map((x) => (
          <Card key={x.question} title={x.question}>
            {x.options.length > 0 && <Choices className="mb-3" options={x.options.map((o) => ({ value: o, label: o }))} selected={[s.answers[x.question] ?? '']} onToggle={(v) => setS({ ...s, answers: { ...s.answers, [x.question]: s.answers[x.question] === v ? '' : v } })} />}
            <input className={inputCls} value={x.options.includes(s.answers[x.question]) ? '' : s.answers[x.question] ?? ''} onChange={(e) => setS({ ...s, answers: { ...s.answers, [x.question]: e.target.value } })} placeholder={x.options.length ? 'Something else' : 'Your answer'} aria-label={x.question} />
          </Card>
        ))}
        {kgKnown === false && (
          <Card title="Your weight">
            <p className="mb-3 text-sm text-muted">Needed to work out your calories and protein.</p>
            <div className="flex items-center gap-2">
              <NumInput className="w-28" value={kg} onChange={setKg} />
              <span className="text-muted">kg</span>
            </div>
          </Card>
        )}
        <ErrorNote error={error} />
        <Button variant="primary" size="lg" className="w-full" disabled={(!q.weekdays.length && !q.runs) || (kgKnown === false && !(kg && kg >= 30 && kg <= 250))} onClick={build}>
          Build my plan
        </Button>
        {kgKnown === false && !kg && <p className="mt-2 text-center text-sm text-muted">Add your weight first.</p>}
      </Page>
    );
  }

  return s.draft ? <Draft draft={s.draft} setDraft={(fn) => setS((x) => x?.draft ? { ...x, draft: fn(x.draft) } : x)} back={() => setS({ ...s, stage: 'questions' })} discard={async () => {
    const kept = s;
    setS({ ...s, stage: 'ask', draft: null, questions: [], answers: {}, intake: { ...s.intake, prompt: '' } });
    toast('Draft thrown away', () => setS(kept));
  }} ai={ai} /> : null;
}

function Draft({ draft, setDraft, back, discard, ai }: { draft: PlanDraft; setDraft: (fn: (d: PlanDraft) => PlanDraft) => void; back: () => void; discard: () => void; ai: boolean }) {
  const nav = useNavigate();
  const settings = useSettings();
  const { pool, lookup } = useExercises(draft.exercises);
  const oldDays = useLiveQuery(() => db.programDays.count(), []) ?? 0;
  const oldMeals = useLiveQuery(() => db.savedMeals.count(), []) ?? 0;
  const kg = useLiveQuery(async () => (await planContext()).kg, []) ?? null;
  const [replaceMeals, setReplaceMeals] = useState<'add' | 'replace'>('add');
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changes, setChanges] = useState<{ list: string[]; before: PlanDraft } | null>(null);
  const [starting, setStarting] = useState(false);

  const setDay = (id: string, c: Partial<ProgramDay>) => setDraft((d) => ({ ...d, days: d.days.map((x) => (x.id === id ? { ...x, ...c } : x)).sort((a, b) => a.weekday - b.weekday) }));
  const revise = async () => {
    if (!ask.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const next = await aiRevise(await getProvider(settings), ask.trim(), draft, await planContext(), lookup);
      const names = new Map(next.exercises.map((e) => [e.id, e]));
      setChanges({ list: planDiff(draft, next, (id) => lookup(id) ?? names.get(id)), before: draft });
      setDraft(() => next);
      setAsk('');
      window.scrollTo(0, 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const runDays = Object.entries(draft.runs).filter(([, r]) => r.run);

  return (
    <Page title={draft.name || 'Your plan'} back={back} sub={draft.summary}>
      {draft.notes.map((n) => (
        <p key={n} className="mb-3 px-1 text-sm text-muted">{n}</p>
      ))}
      {changes && (
        <Card title="What changed" action={<button type="button" className="min-h-9 text-sm text-muted underline underline-offset-4" onClick={() => { setDraft(() => changes.before); setChanges(null); }}>Undo</button>}>
          {changes.list.length ? (
            <ul className="list-disc space-y-1 pl-5 text-sm">{changes.list.slice(0, 12).map((c) => <li key={c}>{c}</li>)}</ul>
          ) : (
            <p className="text-sm text-muted">Nothing in the plan itself. See the reasons further down.</p>
          )}
        </Card>
      )}

      <h2 className="mb-2 mt-5 px-1 text-lg font-semibold">Training</h2>
      {draft.days.map((d) => {
        const open = openDay === d.id;
        return (
          <Card key={d.id}>
            <button type="button" className="flex w-full items-center gap-3 text-left" aria-expanded={open} onClick={() => setOpenDay(open ? null : d.id)}>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold leading-tight">{d.name}</span>
                <span className="block text-sm text-muted">{WEEKDAYS[d.weekday - 1]}, {d.items.length} exercises, about {dayMinutes(d.items, lookup)} min</span>
                {!open && <span className="mt-1.5 block text-sm leading-snug">{d.items.map((i) => lookup(i.exerciseId)?.name).filter(Boolean).join(', ')}</span>}
              </span>
              <Icon name="down" className={cx('h-4 w-4 text-faint', open && 'rotate-180')} />
            </button>
            {open && (
              <div className="mt-3 border-t border-line pt-2">
                <WorkoutEditor
                  day={d}
                  days={draft.days}
                  pool={pool}
                  lookup={lookup}
                  onChange={(items) => setDay(d.id, { items })}
                  onCreate={(e) => setDraft((x) => ({ ...x, exercises: [...x.exercises, e] }))}
                  onEditExercise={async (e: Exercise) => {
                    if (draft.exercises.some((x) => x.id === e.id)) setDraft((x) => ({ ...x, exercises: x.exercises.map((y) => (y.id === e.id ? e : y)) }));
                    else await save('exercises', e);
                  }}
                />
                <div className="mt-5">
                  <Field label="Name">
                    <input className={inputCls} value={d.name} onChange={(e) => setDay(d.id, { name: e.target.value })} />
                  </Field>
                  <Days selected={[d.weekday]} onToggle={(weekday) => setDay(d.id, { weekday })} />
                  <Button
                    variant="danger"
                    size="sm"
                    className="mt-4"
                    onClick={() => {
                      const kept = draft.days;
                      setDraft((x) => ({ ...x, days: x.days.filter((y) => y.id !== d.id) }));
                      toast(`Removed ${d.name}`, () => setDraft((x) => ({ ...x, days: kept })));
                    }}
                  >
                    Remove workout
                  </Button>
                </div>
              </div>
            )}
          </Card>
        );
      })}
      <Button
        className="mb-3 w-full bg-surface"
        onClick={() => {
          const id = uid();
          const weekday = [1, 2, 3, 4, 5, 6, 7].find((w) => !draft.days.some((d) => d.weekday === w)) ?? 1;
          setDraft((x) => ({ ...x, days: [...x.days, { id, updatedAt: 0, name: 'New workout', weekday, items: [] }].sort((a, b) => a.weekday - b.weekday) }));
          setOpenDay(id);
        }}
      >
        <Icon name="plus" /> Add a workout
      </Button>
      <Fold title="Runs" detail={runDays.length ? runDays.map(([d, r]) => `${WEEKDAYS[Number(d) - 1]} ${RUN_NAME[r.run!]}`).join(', ') : 'None'}>
        <ul className="divide-y divide-line">
          {WEEKDAYS.map((w, i) => (
            <li key={w} className="flex min-h-13 items-center justify-between gap-3">
              <span>{w}</span>
              <select className="max-w-44 rounded-xl bg-surface-2 px-3 py-2" aria-label={`Run on ${w}`} value={draft.runs[String(i + 1)]?.run ?? 'none'} onChange={(e) => setDraft((x) => {
                const runs = { ...x.runs };
                if (e.target.value === 'none') delete runs[String(i + 1)];
                else runs[String(i + 1)] = { run: e.target.value as RunPlanDay['run'] };
                return { ...x, runs };
              })}>
                <option value="none">No run</option>
                {Object.entries(RUN_NAME).map(([v, l]) => <option key={v} value={v}>{l[0].toUpperCase() + l.slice(1)}</option>)}
              </select>
            </li>
          ))}
        </ul>
      </Fold>
      <Fold title="Weekly sets per muscle" detail="See how the work is spread">
        <MuscleVolume days={draft.days} lookup={lookup} />
      </Fold>

      <h2 className="mb-2 mt-6 px-1 text-lg font-semibold">Food</h2>
      <Card title="Daily targets">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="text-sm">Calories</span>
          <Stepper plain key={draft.kcalTarget ?? 0} value={draft.kcalTarget ?? 2400} step={50} min={1200} decimals={0} unit="kcal" onChange={(v) => setDraft((x) => ({ ...x, kcalTarget: Math.round(v) }))} />
        </div>
        <p className="mt-2 text-sm text-muted">
          {kg ? `${Math.round(kg * draft.proteinGPerKg)} g protein (${draft.proteinGPerKg} g per kg${settings.proteinLocked ? ', your fixed target' : ''}). ` : ''}
          The calories are an estimate. Your coach corrects them after a couple of weeks of weigh-ins.
        </p>
      </Card>
      {(draft.recipes.length > 0 || draft.cookDays.length > 0) && <Recipes draft={draft} setDraft={setDraft} />}
      {draft.meals.length > 0 && <Meals draft={draft} setDraft={setDraft} />}

      {draft.reasons.length > 0 && (
        <Card title="Why it looks like this">
          <ul className="space-y-4">
            {draft.reasons.map((r) => (
              <li key={r.text}>
                <p className="text-sm">{r.text}</p>
                <EvidenceLinks ids={r.evidence} className="mt-1" />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {ai && (
        <Card title="Ask for a change">
          <textarea className={cx(inputCls, 'h-20')} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Shorter Fridays, no squats, cheaper food…" aria-label="Ask for a change" />
          <ErrorNote error={error} />
          <Button className="mt-2 w-full" disabled={busy || !ask.trim()} onClick={revise}>
            {busy ? 'Changing the plan…' : 'Change it'}
          </Button>
        </Card>
      )}

      {draft.meals.length > 0 && oldMeals > 0 && (
        <Card title="You already have everyday meals">
          <Segmented value={replaceMeals} onChange={setReplaceMeals} options={[{ value: 'add', label: 'Keep them too' }, { value: 'replace', label: 'Replace them' }]} />
        </Card>
      )}
      <Button
        variant="primary"
        size="lg"
        className="mt-2 w-full"
        disabled={starting || busy || (!draft.days.some((d) => d.items.length) && !runDays.length)}
        onClick={async () => {
          setStarting(true);
          const undo = await startPlan({ ...draft, days: draft.days.filter((d) => d.items.length) }, { replaceMeals: replaceMeals === 'replace' });
          await setMeta(KEY, null);
          nav('/');
          toast('Your plan is ready', undo);
        }}
      >
        Start this plan
      </Button>
      {oldDays > 0 && <p className="mt-2 text-center text-sm text-muted">It takes the place of your current workouts. Your history stays, and you can go back.</p>}
      <Button variant="ghost" className="mt-1 w-full" onClick={discard}>
        Throw this draft away
      </Button>
    </Page>
  );
}

const RUN_NAME: Record<string, string> = { easy: 'easy', intervals: 'intervals', benchmark: 'test run', 'optional-easy': 'optional easy' };

function Fold({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <button type="button" className="flex w-full items-center gap-3 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-muted">{detail}</span>
        </span>
        <Icon name="down" className={cx('h-4 w-4 text-faint', open && 'rotate-180')} />
      </button>
      {open && <div className="mt-4">{children}</div>}
    </Card>
  );
}

function Recipes({ draft, setDraft }: { draft: PlanDraft; setDraft: (fn: (d: PlanDraft) => PlanDraft) => void }) {
  const saved = useLiveQuery(() => db.recipes.toArray(), []) ?? [];
  const [show, setShow] = useState<DraftRecipe | null>(null);
  const others = saved.filter((r) => !r.archived && !draft.recipes.some((x) => x.key === r.id));
  return (
    <Card title="Cook ahead">
      <div className="mb-2 text-sm text-muted">Cooking days</div>
      <Days selected={draft.cookDays} onToggle={(d) => setDraft((x) => ({ ...x, cookDays: x.cookDays.includes(d) ? x.cookDays.filter((y) => y !== d) : [...x.cookDays, d] }))} />
      <ul className="mt-3 divide-y divide-line">
        {draft.recipes.map((r) => {
          const n = perPortion(r.recipe);
          return (
            <li key={r.key} className="py-3">
              <button type="button" className="block w-full text-left" onClick={() => setShow(r)}>
                <span className="block font-medium leading-tight">{r.recipe.name}</span>
                <span className="block text-sm text-muted">{num(n.kcal)} kcal, {Math.round(n.protein)} g protein{r.isNew ? ', new recipe' : ''}</span>
              </button>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-sm text-muted">Portions</span>
                <span className="flex items-center">
                  <Stepper plain value={r.portions} step={1} min={1} decimals={0} onChange={(v) => setDraft((x) => ({ ...x, recipes: x.recipes.map((y) => (y.key === r.key ? { ...y, portions: Math.max(1, Math.round(v)) } : y)) }))} />
                  <button type="button" className="flex h-11 w-9 items-center justify-center text-muted" aria-label={`Remove ${r.recipe.name}`} onClick={() => setDraft((x) => ({ ...x, recipes: x.recipes.filter((y) => y.key !== r.key) }))}>
                    <Icon name="close" className="h-4 w-4" />
                  </button>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {others.length > 0 && (
        <select className={cx(inputCls, 'mt-2')} value="" aria-label="Add a saved recipe" onChange={(e) => {
          const r = others.find((x) => x.id === e.target.value);
          if (r) setDraft((x) => ({ ...x, recipes: [...x.recipes, { key: r.id, recipe: r, portions: r.servings, isNew: false }] }));
        }}>
          <option value="">Add a saved recipe</option>
          {others.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      )}
      <Sheet open={!!show} onClose={() => setShow(null)} title={show?.recipe.name ?? ''}>
        {show && (
          <>
            <p className="mb-4 text-sm text-muted">Makes {show.recipe.servings} portions, {fmtSalt(perPortion(show.recipe).sodiumMg)} g salt each.</p>
            <ul className="divide-y divide-line">
              {show.recipe.ingredients.map((i) => (
                <li key={i.name} className="flex justify-between gap-3 py-2"><span className="min-w-0">{i.name}</span><span className="shrink-0 text-muted tnum">{i.grams} g</span></li>
              ))}
            </ul>
            <ol className="mt-4 list-decimal space-y-2 pl-5">{show.recipe.steps.map((x) => <li key={x}>{x}</li>)}</ol>
          </>
        )}
      </Sheet>
    </Card>
  );
}

function Meals({ draft, setDraft }: { draft: PlanDraft; setDraft: (fn: (d: PlanDraft) => PlanDraft) => void }) {
  const [edit, setEdit] = useState<DraftMeal | null>(null);
  const day = draft.meals.reduce((a, m) => a + m.nutrients.kcal, draft.recipes[0] ? perPortion(draft.recipes[0].recipe).kcal : 0);
  const put = (m: DraftMeal) => setDraft((x) => ({ ...x, meals: x.meals.map((y) => (y.key === m.key ? m : y)) }));
  return (
    <Card title="Everyday meals">
      <ul className="divide-y divide-line">
        {draft.meals.map((m) => (
          <li key={m.key}>
            <button type="button" className="block min-h-13 w-full py-2.5 text-left" onClick={() => setEdit(m)}>
              <span className="block font-medium leading-tight">{m.name}</span>
              {m.description && <span className="block text-sm">{m.description}</span>}
              <span className="block text-sm text-muted">{SLOTS.find((s) => s.value === m.slot)?.label}, {num(m.nutrients.kcal)} kcal, {Math.round(m.nutrients.protein)} g protein</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted">
        These show up on Today, and one tap logs them.
        {draft.kcalTarget && ` ${draft.recipes[0] ? 'With one cooked portion they' : 'They'} cover about ${num(Math.round(day / 10) * 10)} of your ${num(draft.kcalTarget)} kcal.`}
        {draft.kcalTarget && day < draft.kcalTarget * 0.85 && ' The rest is up to you.'}
      </p>
      {edit && (
        <Sheet open onClose={() => setEdit(null)} title="Everyday meal">
          <Field label="Name"><input className={inputCls} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <Field label="What's in it"><input className={inputCls} value={edit.description ?? ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
          <div className="mb-4"><Choices options={SLOTS} selected={[edit.slot]} onToggle={(slot) => setEdit({ ...edit, slot })} /></div>
          <NutrientInputs n={edit.nutrients} onChange={(nutrients) => setEdit({ ...edit, nutrients })} />
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="danger" onClick={() => { setDraft((x) => ({ ...x, meals: x.meals.filter((y) => y.key !== edit.key) })); setEdit(null); }}>Remove</Button>
            <Button variant="primary" onClick={() => { put(edit); setEdit(null); }}>Save</Button>
          </div>
        </Sheet>
      )}
    </Card>
  );
}
