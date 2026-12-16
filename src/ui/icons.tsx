// One small set of line icons, so the interface never relies on emoji or symbol characters.
const PATHS = {
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  grip: 'M5 9h14M5 15h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16.5 16.5L21 21',
  up: 'M7 11l5-5 5 5M12 6v13',
  thumbUp: 'M7 11v9H4v-9zM7 11l4-8c1.700 0 2.500 1 2.500 2.500V9H19c1 0 1.800.900 1.600 1.900l-1.400 7.300c-.200 1-1 1.800-2 1.800H7',
  thumbDown: 'M17 13V4h3v9zM17 13l-4 8c-1.700 0-2.500-1-2.500-2.500V15H5c-1 0-1.800-.900-1.600-1.900l1.400-7.300c.200-1 1-1.800 2-1.800H17',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.500v5M8 14.500v5',
  today: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4',
  train: 'M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12',
  food: 'M7 3v8a3 3 0 0 0 3 3v7M10 3v6M4 3v6a3 3 0 0 0 3 3M17 3c-2 2-2 6 0 8v10',
  progress: 'M4 18l5-6 4 3 7-9',
  coach: 'M4 5h16v11H10l-5 4v-4H4z',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
