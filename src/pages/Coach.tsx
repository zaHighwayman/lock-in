// One conversation with the coach. Its own suggestions come first; anything it proposes in an answer waits for a tap.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { askCoach } from '../ai/coach';
import { runAction } from '../app/coachActions';
import { useAi, useBodyweight, useSettings } from '../app/hooks';
import { reviewWeek, writeReview } from '../app/review';
import { addDays, shortDate } from '../core/dates';
import { pubmedUrl } from '../core/evidence';
import type { ChatMessage } from '../core/model';
import { patch, remove, save, saveMany, setMeta, uid } from '../db/repo';
import { db } from '../db/schema';
import { EvidenceLinks, SuggestionList, useSuggestions } from '../features/Coach';
import { Icon } from '../ui/icons';
import { Button, Card, cx, ErrorNote, FlagList, Markdown, Page } from '../ui/kit';
import { toast } from '../ui/toast';

const STARTERS = ['What should I change this week?', 'Am I eating enough for my goal?', 'Make my workouts shorter', 'Write me a quick high-protein dinner'];

export default function CoachPage() {
  const nav = useNavigate();
  const settings = useSettings();
  const bw = useBodyweight();
  const suggestions = useSuggestions();
  const all = useLiveQuery(() => db.chat.orderBy('createdAt').toArray(), []);
  const [earlier, setEarlier] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const ai = useAi();
  const messages = all ?? [];
  const shown = earlier ? messages : messages.slice(-8);

  useEffect(() => {
    if (busy) end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [busy, messages.length]);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  async function send(q: string, retry = false) {
    const asked = q.trim();
    if (!asked || busy) return;
    setError(null);
    setText('');
    setBusy('Thinking');
    const mine: ChatMessage = { id: uid(), updatedAt: 0, role: 'user', text: asked, createdAt: Date.now() };
    if (!retry) await save('chat', mine);
    try {
      const history = [...messages, ...(retry ? [] : [mine])].map((m) => ({
        role: m.role === 'coach' ? ('assistant' as const) : ('user' as const),
        text: m.role === 'coach' && m.actions?.length ? `${m.text}\n[proposed: ${m.actions.map((a) => `${a.title} (${a.state === 'done' ? 'accepted' : a.state === 'dismissed' ? 'declined' : 'not answered'})`).join('; ')}]` : m.text,
      }));
      const r = await askCoach(settings, bw, history, setBusy);
      await save('chat', { id: uid(), role: 'coach', text: r.text, createdAt: Date.now(), guardrailIssues: r.issues, actions: r.actions, evidence: r.evidence, papers: r.papers });
      requestAnimationFrame(() => end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }
  const last = messages[messages.length - 1];

  return (
    <Page
      title="Coach"
      right={
        <Button size="sm" onClick={() => nav('/plan')}>
          New plan
        </Button>
      }
    >
      {suggestions && (
        <Card title={suggestions.length ? 'What I would change' : undefined}>
          {suggestions.length ? <SuggestionList items={suggestions} limit={3} /> : <p className="text-muted">Nothing needs changing right now. I look at every workout, meal and weigh-in, and I'll say when something does.</p>}
        </Card>
      )}
      <Review />

      {messages.length > shown.length && (
        <Button variant="ghost" size="sm" className="mx-auto mb-2 flex" onClick={() => setEarlier(true)}>
          Earlier messages
        </Button>
      )}
      <div className="mt-4 space-y-3">
        {shown.map((m) => (m.role === 'user' ? <p key={m.id} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl bg-accent px-4 py-2.5 text-accent-ink">{m.text}</p> : <Answer key={m.id} m={m} />))}
        {busy && <p className="px-1 text-muted" role="status">{busy}…</p>}
      </div>
      {error && (
        <div className="mt-2 px-1">
          <ErrorNote error={error} />
          {last?.role === 'user' && (
            <Button size="sm" onClick={() => send(last.text, true)}>
              Try again
            </Button>
          )}
        </div>
      )}

      {ai && messages.length === 0 && !busy && (
        <ul className="divide-y divide-line rounded-2xl bg-surface px-4">
          {STARTERS.map((s) => (
            <li key={s}>
              <button type="button" className="min-h-12 w-full py-2.5 text-left" onClick={() => send(s)}>
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!ai && (
        <Card title="Talk to your coach" className={messages.length ? 'mt-3' : undefined}>
          <p className="text-sm text-muted">Suggestions work without AI. To ask questions, or have it change things for you, connect an AI service. Some are free.</p>
          <Button className="mt-3 w-full" onClick={() => nav('/settings/ai')}>
            Connect an AI
          </Button>
        </Card>
      )}

      <div className="mt-4 flex flex-wrap justify-center gap-x-5 text-sm text-muted">
        <Link to="/research" className="flex min-h-11 items-center underline decoration-line underline-offset-4">
          The research behind this
        </Link>
        {messages.length > 0 && (
          <button
            type="button"
            className="min-h-11 underline decoration-line underline-offset-4"
            onClick={async () => {
              const keep = [...messages];
              await remove('chat', keep.map((m) => m.id));
              toast('Conversation cleared', () => saveMany('chat', keep));
            }}
          >
            Clear conversation
          </button>
        )}
      </div>
      <div ref={end} className="h-16 scroll-mb-24" />

      {ai && (
        <form
          className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 bg-bg"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <div className="mx-auto flex max-w-xl items-end gap-2 px-4 py-2">
            <textarea
              ref={input}
              rows={1}
              className="min-h-11 min-w-0 flex-1 resize-none rounded-2xl bg-surface px-4 py-2.5 outline-none placeholder:text-faint"
              placeholder="Ask, or say what to change"
              aria-label="Message to your coach"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(text);
                }
              }}
            />
            <button type="submit" aria-label="Send" disabled={!!busy || !text.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink disabled:opacity-30">
              <Icon name="up" />
            </button>
          </div>
        </form>
      )}
    </Page>
  );
}

function Answer({ m }: { m: ChatMessage }) {
  const nav = useNavigate();
  const actions = m.actions ?? [];
  const open = actions.filter((a) => a.state === 'open');
  const setState = async (id: string, c: Partial<NonNullable<ChatMessage['actions']>[number]>) => {
    const now = await db.chat.get(m.id);
    await patch('chat', m.id, { actions: (now?.actions ?? actions).map((a) => (a.id === id ? { ...a, ...c } : a)) });
  };
  const [busy, setBusy] = useState<string | null>(null);
  const apply = async (a: (typeof actions)[number], quiet = false) => {
    if (a.type === 'build_plan') {
      await setState(a.id, { state: 'done' });
      return nav(`/plan?prompt=${encodeURIComponent(String(a.args.prompt ?? ''))}`);
    }
    setBusy(a.id);
    try {
      const r = await runAction(a.type, a.args);
      await setState(a.id, { state: 'done' });
      if (!quiet)
        toast(r.described.title, r.undo && (async () => {
          await r.undo!();
          await setState(a.id, { state: 'open' });
        }));
    } catch (e) {
      await setState(a.id, { state: 'failed', error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="rounded-2xl bg-surface p-4">
      <Markdown text={m.text} />
      {!!m.guardrailIssues?.length && <p className="mt-3 text-sm text-warn">Part of this goes against your limits, so leave it out: {m.guardrailIssues.join('; ')}</p>}
      {actions.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {actions.map((a) => (
            <li key={a.id} className="py-3">
              <div className="font-medium leading-snug">{a.title}</div>
              {a.detail && <div className="text-sm text-muted">{a.detail}</div>}
              {a.state === 'open' ? (
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="primary" disabled={!!busy} onClick={() => apply(a)}>
                    {busy === a.id ? 'Working…' : a.type === 'build_plan' ? 'Open' : 'Do it'}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => setState(a.id, { state: 'dismissed' })}>
                    No
                  </Button>
                </div>
              ) : (
                <div className={cx('mt-1 text-sm', a.state === 'done' ? 'text-good' : a.state === 'failed' ? 'text-bad' : 'text-muted')}>{a.state === 'done' ? 'Done' : a.state === 'failed' ? a.error : 'Left as it was'}</div>
              )}
            </li>
          ))}
        </ul>
      )}
      {open.length > 1 && (
        <Button
          size="sm"
          className="mt-1"
          disabled={!!busy}
          onClick={async () => {
            // build_plan leaves the page, so it goes last
            for (const a of [...open].sort((x, y) => Number(x.type === 'build_plan') - Number(y.type === 'build_plan'))) await apply(a, true);
          }}
        >
          Do all {open.length}
        </Button>
      )}
      {!!m.evidence?.length && <EvidenceLinks ids={m.evidence} className="mt-3" />}
      {!!m.papers?.length && (
        <ul className="mt-3 space-y-2 text-sm text-muted">
          {m.papers.map((p) => (
            <li key={p.pmid}>
              <a href={pubmedUrl(p.pmid)} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-4">
                {p.title}
              </a>
              . {p.type}, {p.source}, {p.year}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Review() {
  const reports = useLiveQuery(() => db.coachReports.orderBy('weekStart').reverse().toArray(), []);
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ws = reviewWeek();
  const newest = reports?.[0];
  useEffect(() => {
    if (newest) void setMeta('review-seen', newest.weekStart);
  }, [newest]);
  if (!reports) return null;
  const title = (w: string) => `Week of ${shortDate(w)} to ${shortDate(addDays(w, 6))}`;
  const write = async () => {
    setBusy(true);
    setError(null);
    try {
      await writeReview(ws);
      setOpen(ws);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Weekly review">
      {!reports.some((r) => r.weekStart === ws) && (
        <>
          <p className="text-sm text-muted">What went well, what to fix and what to focus on next.</p>
          <ErrorNote error={error} />
          <Button size="sm" className="mt-3" disabled={busy} onClick={write}>
            {busy ? 'Writing…' : `Review ${title(ws)[0].toLowerCase()}${title(ws).slice(1)}`}
          </Button>
        </>
      )}
      <ul className="divide-y divide-line">
        {(all ? reports : reports.slice(0, 1)).map((r) => (
          <li key={r.id}>
            <button type="button" className="flex min-h-12 w-full items-center justify-between gap-3 text-left" aria-expanded={open === r.weekStart} onClick={() => setOpen(open === r.weekStart ? null : r.weekStart)}>
              {title(r.weekStart)}
              <Icon name="down" className={cx('h-4 w-4 text-faint', open === r.weekStart && 'rotate-180')} />
            </button>
            {open === r.weekStart && (
              <div className="pb-3">
                {r.summary ? <Markdown text={r.summary} /> : <FlagList flags={r.flags} empty="A quiet week. Nothing stood out." />}
                {!!r.guardrailIssues?.length && <p className="mt-3 text-sm text-warn">Part of this goes against your limits, so leave it out: {r.guardrailIssues.join('; ')}</p>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {!all && reports.length > 1 && (
        <Button size="sm" variant="ghost" className="-ml-3" onClick={() => setAll(true)}>
          Earlier weeks
        </Button>
      )}
    </Card>
  );
}
