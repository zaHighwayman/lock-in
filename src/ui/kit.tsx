// Small shared components. Big tap targets: this is used between sets with sweaty hands.
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { WEEKDAYS } from '../core/dates';
import type { Flag } from '../core/model';
import { Icon, type IconName } from './icons';

// Later classes win over earlier ones of the same kind, so "w-20" really overrides a base "w-full".
const KINDS: [RegExp, string][] = [
  [/^w-/, 'w'],
  [/^py-/, 'py'],
  [/^px-/, 'px'],
  [/^text-(xs|sm|base|lg|xl|\dxl)$/, 'size'],
  [/^text-(left|center|right)$/, 'align'],
  [/^bg-/, 'bg'],
  [/^min-h-/, 'min-h'],
  [/^text-(ink|muted|faint|good|warn|bad|surface|accent|accent-ink)$/, 'color'],
];
export function cx(...c: (string | false | null | undefined)[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const cls of c.filter(Boolean).join(' ').split(/\s+/).reverse()) {
    const kind = KINDS.find(([re]) => re.test(cls))?.[1];
    if (kind) {
      if (seen.has(kind)) continue;
      seen.add(kind);
    }
    out.push(cls);
  }
  return out.reverse().join(' ');
}

export function Page({ title, right, children, back, sub }: { title: string; right?: ReactNode; children: ReactNode; back?: () => void; sub?: ReactNode }) {
  return (
    <div className="mx-auto max-w-xl px-4 pb-32 safe-top">
      <header className="flex items-start gap-3 pb-4 pt-3">
        {back && (
          <button onClick={back} className="-ml-2 flex h-9 w-9 shrink-0 items-center justify-center text-ink" aria-label="Back">
            <Icon name="back" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className={cx('font-bold leading-tight tracking-tight', back ? 'pt-1 text-xl' : 'text-3xl')}>{title}</h1>
          {sub && <div className="mt-1 text-sm text-muted">{sub}</div>}
        </div>
        {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
      </header>
      {children}
    </div>
  );
}

export function Card({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cx('mb-3 rounded-2xl bg-surface p-4', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="min-w-0 font-semibold">{title}</h2>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** A card that stays out of the way until it is opened. */
export function Fold({ title, children, open: start = false }: { title: string; children: ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(start);
  return (
    <section className="mb-3 rounded-2xl bg-surface">
      <button type="button" className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="font-semibold">{title}</span>
        <Icon name="down" className={cx('h-4 w-4 shrink-0 text-faint', open && 'rotate-180')} />
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({ variant = 'secondary', className, size = 'md', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <button
      type="button"
      {...p}
      className={cx(
        'inline-flex min-w-0 items-center justify-center gap-1.5 rounded-xl text-center font-medium leading-tight transition-opacity active:opacity-60 disabled:opacity-40',
        size === 'sm' && 'min-h-9 px-3 py-1.5 text-sm',
        size === 'md' && 'min-h-11 px-4 py-2.5',
        size === 'lg' && 'min-h-13 px-5 py-3.5 text-lg',
        variant === 'primary' && 'bg-accent text-accent-ink',
        variant === 'secondary' && 'bg-surface-2 text-ink',
        variant === 'ghost' && 'text-muted',
        variant === 'danger' && 'bg-surface-2 text-bad',
        className,
      )}
    />
  );
}

/** Square icon button with a full-size tap area. */
export function IconButton({ name, label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { name: IconName; label: string }) {
  return (
    <button type="button" {...p} aria-label={label} className={cx('flex h-11 w-9 shrink-0 items-center justify-center text-muted disabled:opacity-30', className)}>
      <Icon name={name} />
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, className }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cx('flex rounded-xl bg-surface-2 p-1', className)} role="tablist">
      {options.map((o) => (
        <button
          type="button"
          role="tab"
          aria-selected={value === o.value}
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cx('min-h-9 min-w-0 flex-1 rounded-lg px-1.5 py-1.5 text-sm leading-tight max-[340px]:px-0.5 max-[340px]:text-xs', value === o.value ? 'bg-raised font-semibold text-ink shadow-sm' : 'text-muted')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Tappable choices that wrap onto new lines. Single or multiple selection. */
export function Choices<T extends string | number>({ options, selected, onToggle, className }: { options: { value: T; label: string }[]; selected: T[]; onToggle: (v: T) => void; className?: string }) {
  return (
    <div className={cx('flex flex-wrap gap-2', className)}>
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <button
            type="button"
            key={String(o.value)}
            aria-pressed={on}
            onClick={() => onToggle(o.value)}
            className={cx('min-h-10 max-w-full rounded-lg px-3 py-2 text-left text-sm leading-tight', on ? 'bg-accent font-medium text-accent-ink' : 'bg-surface-2 text-ink')}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** The seven days on one line. */
export function Days({ selected, onToggle, className }: { selected: number[]; onToggle: (d: number) => void; className?: string }) {
  return (
    <div className={cx('grid grid-cols-7 gap-1', className)}>
      {WEEKDAYS.map((label, i) => {
        const on = selected.includes(i + 1);
        return (
          <button type="button" key={label} aria-pressed={on} onClick={() => onToggle(i + 1)} className={cx('min-h-11 min-w-0 rounded-lg text-center text-sm max-[340px]:text-xs', on ? 'bg-accent font-medium text-accent-ink' : 'bg-surface-2')}>
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-faint">{hint}</span>}
    </label>
  );
}

/**
 * Text field for values stored in the database. Keeps its own state while typing and saves shortly after,
 * so slow storage round-trips never swallow keystrokes.
 */
export function LiveText({ value: raw, onCommit, multiline, className, ...rest }: { value: string | undefined; onCommit: (v: string) => void; multiline?: boolean; className?: string; placeholder?: string; type?: string }) {
  const value = raw ?? '';
  const [v, setV] = useState(value);
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(value);
  useEffect(() => {
    if (!focused.current) setV(value);
  }, [value]);
  const change = (x: string) => {
    setV(x);
    latest.current = x;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onCommit(x), 400);
  };
  const common = {
    className: cx(inputCls, className),
    value: v,
    onFocus: () => (focused.current = true),
    onBlur: () => {
      focused.current = false;
      clearTimeout(timer.current);
      if (latest.current !== value) onCommit(latest.current);
    },
    ...rest,
  };
  return multiline ? <textarea {...common} onChange={(e) => change(e.target.value)} /> : <input {...common} onChange={(e) => change(e.target.value)} />;
}

export const inputCls = 'w-full rounded-xl border border-transparent bg-surface-2 px-3 py-2.5 text-ink placeholder:text-faint outline-none focus:border-ink';

export function NumInput({ value, onChange, step = 'any', placeholder, className }: { value: number | null | undefined; onChange: (v: number | null) => void; step?: string; placeholder?: string; className?: string }) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value));
  useEffect(() => {
    const parsed = text === '' ? null : Number(text.replace(',', '.'));
    if (parsed !== (value ?? null)) setText(value === null || value === undefined ? '' : String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      inputMode="decimal"
      step={step}
      placeholder={placeholder}
      className={cx(inputCls, 'tnum', className)}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const t = e.target.value.replace(',', '.').trim();
        if (t === '') onChange(null);
        else if (Number.isFinite(Number(t))) onChange(Number(t));
      }}
    />
  );
}

/** ± buttons around a typeable value. Keeps its own state so rapid taps never read a stale value. */
/** `plain` is for white cards; without it the buttons are made for a grey panel. */
export function Stepper({ value, step, onChange, unit, min = 0, decimals = 2, plain }: { plain?: boolean; value: number; step: number; onChange: (v: number) => void; unit?: string; min?: number; decimals?: number }) {
  const fix = (v: number) => Math.round(v * 10 ** decimals) / 10 ** decimals;
  const [v, setV] = useState(value);
  const [text, setText] = useState(String(fix(value)));
  const commit = (n: number) => {
    const c = Math.max(min, fix(n));
    setV(c);
    setText(String(c));
    onChange(c);
  };
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button type="button" aria-label="Less" className={cx('h-11 w-11 shrink-0 rounded-xl text-xl', plain ? 'bg-surface-2' : 'bg-surface')} onClick={() => commit(v - step)}>
        −
      </button>
      <div className={cx('flex items-baseline justify-center gap-1', unit ? 'w-24 max-[340px]:w-20' : 'w-14')}>
        <input
          inputMode="decimal"
          className={cx('min-w-0 bg-transparent py-1.5 text-lg font-semibold tnum outline-none', unit ? 'w-12 flex-1 text-right' : 'w-full text-center')}
          value={text}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value.replace(',', '.'));
            if (e.target.value.trim() !== '' && Number.isFinite(n)) {
              setV(n);
              onChange(Math.max(min, fix(n)));
            }
          }}
          onBlur={() => setText(String(fix(v)))}
        />
        {unit && <span className="flex-1 whitespace-nowrap text-sm text-muted">{unit}</span>}
      </div>
      <button type="button" aria-label="More" className={cx('h-11 w-11 shrink-0 rounded-xl text-xl', plain ? 'bg-surface-2' : 'bg-surface')} onClick={() => commit(v + step)}>
        +
      </button>
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div
        className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-surface px-4 pt-4 safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="min-w-0 pt-1.5 text-lg font-semibold leading-tight">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="-mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted">
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>
        <div className="pb-6">{children}</div>
      </div>
    </div>
  );
}

const flagDot = { good: 'bg-good', info: 'bg-faint', warn: 'bg-warn' };

export function FlagList({ flags, empty }: { flags: Flag[]; empty?: string }) {
  if (flags.length === 0) return empty ? <p className="text-sm text-muted">{empty}</p> : null;
  return (
    <ul className="space-y-3">
      {flags.map((f, i) => (
        <li key={i} className="flex items-start gap-2.5">
          <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', flagDot[f.level])} />
          <div className="min-w-0">
            <div className="text-sm font-medium">{f.title}</div>
            {f.detail && <div className="mt-0.5 text-sm text-muted">{f.detail}</div>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'warn' | 'bad' }) {
  return (
    <div className="min-w-0">
      <div className="text-sm leading-tight text-muted">{label}</div>
      <div className={cx('text-lg font-semibold tnum', tone === 'good' && 'text-good', tone === 'warn' && 'text-warn', tone === 'bad' && 'text-bad')}>{value}</div>
      {sub && <div className="text-sm text-faint">{sub}</div>}
    </div>
  );
}

export function Bar({ value, max, tone = 'accent' }: { value: number; max: number; tone?: 'accent' | 'warn' | 'bad' | 'good' }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
      <div className={cx('h-full rounded-full', tone === 'accent' && 'bg-accent', tone === 'warn' && 'bg-warn', tone === 'bad' && 'bg-bad', tone === 'good' && 'bg-good')} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-6 text-center text-sm text-muted">{children}</div>;
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null;
  return <p className="my-2 text-sm text-bad">{error}</p>;
}

/** Tiny Markdown renderer for coach text: headings, lists, bold, paragraphs. */
export function Markdown({ text }: { text: string }) {
  const html = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|\s)[_*](\S(?:[^_*\n]*\S)?)[_*](?=\s|[.,!?]|$)/g, '$1<em>$2</em>')
    .split(/\n{2,}|\n(?=#)|\n(?=\d+\.\s)|\n(?=[-*]\s)/)
    .map((block) => {
      const b = block.trim();
      if (/^#{1,3}\s/.test(b)) return `<h2>${b.replace(/^#{1,3}\s*/, '')}</h2>`;
      if (/^\d+\.\s/.test(b)) return `<ol><li>${b.replace(/^\d+\.\s*/, '')}</li></ol>`;
      if (/^[-*]\s/.test(b)) return `<ul><li>${b.replace(/^[-*]\s*/, '')}</li></ul>`;
      return b ? `<p>${b.replace(/\n/g, '<br/>')}</p>` : '';
    })
    .join('')
    .replace(/<\/ol><ol>/g, '')
    .replace(/<\/ul><ul>/g, '');
  return <div className="md text-sm" dangerouslySetInnerHTML={{ __html: html }} />;
}
