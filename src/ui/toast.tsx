// One short message at the bottom, optionally with Undo. Deleting never needs an "are you sure?" when it can be undone.
import { useEffect, useState } from 'react';

interface Toast {
  id: number;
  text: string;
  undo?: () => void | Promise<void>;
}

let push: ((t: Toast) => void) | null = null;
let n = 0;

export function toast(text: string, undo?: Toast['undo']) {
  push?.({ id: ++n, text, undo });
}

export function Toaster() {
  const [t, setT] = useState<Toast | null>(null);
  useEffect(() => {
    push = setT;
    return () => {
      push = null;
    };
  }, []);
  useEffect(() => {
    if (!t) return;
    const timer = setTimeout(() => setT(null), t.undo ? 7000 : 3000);
    return () => clearTimeout(timer);
  }, [t]);
  if (!t) return null;
  return (
    <div className={`pointer-events-none fixed inset-x-0 ${location.hash.startsWith('#/coach') ? 'bottom-32' : 'bottom-20'} z-[60] flex justify-center px-4 safe-bottom`} role="status">
      <div className="pointer-events-auto flex max-w-md items-center gap-4 rounded-xl bg-ink px-4 py-3 text-sm text-bg shadow-lg">
        <span className="min-w-0">{t.text}</span>
        {t.undo && (
          <button
            className="shrink-0 font-semibold underline underline-offset-4"
            onClick={async () => {
              const u = t.undo!;
              setT(null);
              await u();
            }}
          >
            Undo
          </button>
        )}
      </div>
    </div>
  );
}
