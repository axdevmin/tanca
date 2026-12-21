import { useEffect, type ReactNode } from 'react';
import { CARDS, COMMODITIES, RESOURCE_COLOR, type Card, type ResMap } from '../shared/types';

const PATHS: Record<string, ReactNode> = {
  board: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
    </>
  ),
  build: <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" />,
  cards: (
    <>
      <rect x="4" y="6" width="10" height="14" rx="2" />
      <path d="M9 3.5l9 1.8a1.5 1.5 0 0 1 1.2 1.8L17 17.5" />
    </>
  ),
  stats: <path d="M5 20v-6M10 20V9M15 20v-8M20 20V4" />,
  chat: <path d="M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12h5" />,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4" />,
  chevron: <path d="M7 10l5 5 5-5" />,
  trade: <path d="M4 8h13l-3-3M20 16H7l3 3" />,
  back: <path d="M15 5l-7 7 7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  city: <path d="M4 20V10l4-3 4 3v10M12 20V6l4-3 4 3v14M3 20h18M7.5 13v2M16 9v2M16 14v2" />,
  lock: <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />,
  gear: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  play: <path d="M7 4.5l12 7.5-12 7.5z" />,
  minus: <path d="M5 12h14" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  rules: <path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4zM9 9h6M9 13h6" />,
  eye: <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />,
};

export function Icon({ name, size = 20 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size * 1.1} viewBox="-24 -26 48 54" aria-hidden="true">
      <polygon points="0,-20 17.3,-10 17.3,10 0,20 -17.3,10 -17.3,-10" transform="translate(0,5)" fill="#9c7536" stroke="#9c7536" strokeWidth="4" strokeLinejoin="round" />
      <polygon points="0,-20 17.3,-10 17.3,10 0,20 -17.3,10 -17.3,-10" fill="#e3b565" stroke="#e3b565" strokeWidth="4" strokeLinejoin="round" />
    </svg>
  );
}

export function Modal({ title, children, onClose, wide }: { title?: ReactNode; children: ReactNode; onClose?: () => void; wide?: boolean }) {
  useEffect(() => {
    if (!onClose) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal" role="dialog" aria-modal="true" style={wide ? { width: 'min(620px, 100%)' } : undefined}>
        {(title || onClose) && (
          <div className="row">
            <h2 className="grow">{title}</h2>
            {onClose && (
              <button className="btn ghost icon" onClick={onClose} aria-label="Fermer">
                <Icon name="x" />
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function Cost({ cost }: { cost: Partial<ResMap> }) {
  return (
    <span className="cost" aria-hidden="true">
      {CARDS.flatMap((r) => Array.from({ length: cost[r] ?? 0 }, (_, i) => <Swatch key={r + i} r={r} />))}
    </span>
  );
}

/** Pastille d'une carte ; les marchandises sont rondes. */
export function Swatch({ r }: { r: Card }) {
  return <span className={`res-swatch ${(COMMODITIES as readonly string[]).includes(r) ? 'com' : ''}`} style={{ background: RESOURCE_COLOR[r] }} />;
}

export function Stepper({ value, onChange, max = 19, min = 0 }: { value: number; onChange: (n: number) => void; max?: number; min?: number }) {
  return (
    <div className="stepper">
      <button className="btn sm" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Moins">
        <Icon name="minus" size={16} />
      </button>
      <span className="val">{value}</span>
      <button className="btn sm" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="Plus">
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}
