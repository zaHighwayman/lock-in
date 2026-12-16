// The coach's suggestions: what to change, why, the research behind it, and one button to do it.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getSettings, loadCoachData } from '../app/actions';
import { runAction } from '../app/coachActions';
import { mergeExercises } from '../core/catalog';
import { suggestions, type Suggestion } from '../core/coach/suggest';
import { addDays, today } from '../core/dates';
import { evidenceById, GRADE_LABEL, pubmedUrl, type Evidence } from '../core/evidence';
import { patch } from '../db/repo';
import { db } from '../db/schema';
import { Button, Sheet } from '../ui/kit';
import { toast } from '../ui/toast';

/** Recomputed whenever anything it depends on changes. */
export function useSuggestions(): Suggestion[] | undefined {
  return useLiveQuery(async () => {
    const [data, days, own, batches, recipes, mealPlans] = await Promise.all([loadCoachData(), db.programDays.toArray(), db.exercises.toArray(), db.batches.toArray(), db.recipes.toArray(), db.mealPlans.toArray()]);
    const pool = mergeExercises(own);
    const byId = new Map(pool.map((e) => [e.id, e]));
    return suggestions({ data, days, pool, lookup: (id) => byId.get(id), today: today(), batches, recipes, mealPlans });
  }, []);
}

async function snooze(id: string, days: number) {
  const s = await getSettings();
  const d = today();
  const keep = Object.fromEntries(Object.entries(s.snoozed ?? {}).filter(([, until]) => until > d));
  await patch('settings', 'settings', { snoozed: { ...keep, [id]: addDays(d, days) } });
}
async function unsnooze(id: string) {
  const s = await getSettings();
  const { [id]: _gone, ...rest } = s.snoozed ?? {};
  await patch('settings', 'settings', { snoozed: rest });
}

export function SuggestionList({ items, limit }: { items: Suggestion[]; limit?: number }) {
  const [all, setAll] = useState(false);
  const shown = limit && !all ? items.slice(0, limit) : items;
  return (
    <div>
      <ul className="divide-y divide-line">
        {shown.map((s) => (
          <SuggestionItem key={s.id} s={s} />
        ))}
      </ul>
      {shown.length < items.length && (
        <Button variant="ghost" size="sm" className="mt-2 -ml-3" onClick={() => setAll(true)}>
          Show {items.length - shown.length} more
        </Button>
      )}
    </div>
  );
}

function SuggestionItem({ s }: { s: Suggestion }) {
  const [busy, setBusy] = useState(false);
  const later = async () => {
    await snooze(s.id, s.snoozeDays);
    toast(s.action || s.link ? 'Put aside for now' : 'Got it', () => unsnooze(s.id));
  };
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <h3 className="font-semibold leading-snug">{s.title}</h3>
      <p className="mt-1 text-sm text-muted">{s.why}</p>
      {s.evidence && <EvidenceLinks ids={s.evidence} className="mt-1.5" />}
      <div className="mt-3 flex flex-wrap gap-2">
        {s.action && (
          <Button
            variant="primary"
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await runAction(s.action!.type, s.action!.args);
                await snooze(s.id, s.snoozeDays);
                toast(`Done. ${r.described.title}`, async () => {
                  await r.undo?.();
                  await unsnooze(s.id);
                });
              } catch (e) {
                toast(e instanceof Error ? e.message : 'That didn\'t work.');
                setBusy(false);
              }
            }}
          >
            {s.actionLabel ?? 'Apply'}
          </Button>
        )}
        {s.link && (
          <Link to={s.link.to} className="inline-flex min-h-9 items-center rounded-xl bg-surface-2 px-3 py-1.5 text-sm font-medium leading-tight">
            {s.link.label}
          </Link>
        )}
        <Button size="sm" variant={s.action || s.link ? 'ghost' : 'secondary'} onClick={later}>
          {s.action || s.link ? 'Not now' : 'Got it'}
        </Button>
      </div>
    </li>
  );
}

/** "Research: weekly sets, protein", tap to read what the studies found. */
export function EvidenceLinks({ ids, className = '' }: { ids: string[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const list = ids.map(evidenceById).filter((e): e is Evidence => !!e);
  if (!list.length) return null;
  return (
    <>
      <button type="button" className={`block min-h-9 py-1.5 text-left text-sm text-muted underline decoration-line underline-offset-4 ${className}`} onClick={() => setOpen(true)}>
        Research: {list.map((e) => e.topic.toLowerCase()).join(', ')}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="What the research says">
        <EvidenceList list={list} />
      </Sheet>
    </>
  );
}

export function EvidenceList({ list }: { list: Evidence[] }) {
  return (
    <ul className="divide-y divide-line">
      {list.map((e) => (
        <li key={e.id} className="py-4 first:pt-0">
          <h3 className="font-semibold">{e.topic}</h3>
          <p className="mt-1 text-sm">{e.finding}</p>
          <p className="mt-2 text-sm text-muted">In this app: {e.practice}</p>
          {e.limits && <p className="mt-2 text-sm text-muted">Keep in mind: {e.limits}</p>}
          <p className="mt-2 text-sm text-muted">
            {GRADE_LABEL[e.grade]}.{' '}
            <a href={pubmedUrl(e.pmid)} target="_blank" rel="noreferrer" className="underline underline-offset-4">
              {e.source}, {e.year}
            </a>
          </p>
        </li>
      ))}
    </ul>
  );
}
