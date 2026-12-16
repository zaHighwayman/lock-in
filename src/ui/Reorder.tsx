// Drag-to-reorder list. Only the grip starts a drag, so the page still scrolls normally.
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Icon } from './icons';
import { cx } from './kit';

interface Props<T> {
  items: T[];
  keyOf: (t: T) => string;
  onReorder: (items: T[]) => void;
  render: (t: T, index: number, grip: ReactNode) => ReactNode;
  className?: string;
}

export function Reorder<T>({ items, keyOf, onReorder, render, className }: Props<T>) {
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const start = useRef<{ y: number; mids: number[]; h: number } | null>(null);

  const down = (i: number) => (e: PointerEvent<HTMLButtonElement>) => {
    const rows = [...(list.current?.children ?? [])] as HTMLElement[];
    start.current = { y: e.clientY, mids: rows.map((r) => r.offsetTop + r.offsetHeight / 2), h: rows[i].offsetHeight };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from: i, to: i, dy: 0 });
  };
  const move = (e: PointerEvent) => {
    const s = start.current;
    if (!drag || !s) return;
    const dy = e.clientY - s.y;
    const mid = s.mids[drag.from] + dy;
    let to = 0;
    s.mids.forEach((m, i) => {
      if (i !== drag.from && mid > m) to += 1;
    });
    setDrag({ ...drag, dy, to });
  };
  const up = () => {
    if (drag && drag.to !== drag.from) {
      const next = [...items];
      const [x] = next.splice(drag.from, 1);
      next.splice(drag.to, 0, x);
      onReorder(next);
    }
    setDrag(null);
    start.current = null;
  };
  const shift = (i: number) => {
    if (!drag) return undefined;
    if (i === drag.from) return `translateY(${drag.dy}px)`;
    const h = start.current?.h ?? 0;
    if (i > drag.from && i <= drag.to) return `translateY(${-h}px)`;
    if (i < drag.from && i >= drag.to) return `translateY(${h}px)`;
    return undefined;
  };

  return (
    <ul ref={list} className={cx('relative', className)}>
      {items.map((t, i) => (
        <li key={keyOf(t)} style={{ transform: shift(i) }} className={cx(drag?.from === i ? 'relative z-10 rounded-xl bg-surface-2 shadow-lg' : drag && 'transition-transform')}>
          {render(
            t,
            i,
            <button
              type="button"
              aria-label="Drag to reorder. Use arrow keys to move."
              className="flex h-11 w-8 shrink-0 cursor-grab touch-none items-center justify-center text-faint"
              onPointerDown={down(i)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onKeyDown={(e) => {
                const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1;
                if (to < 0 || to >= items.length) return;
                e.preventDefault();
                const next = [...items];
                const [x] = next.splice(i, 1);
                next.splice(to, 0, x);
                onReorder(next);
              }}
            >
              <Icon name="grip" />
            </button>,
          )}
        </li>
      ))}
    </ul>
  );
}
