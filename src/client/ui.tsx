import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CARDS, PLAYER_COLORS, type Card, type ResMap } from '../shared/types';
import { artOf, label } from './skin';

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
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  chat: <path d="M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12h5" />,
  sound: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />,
  soundOff: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5" />,
  bulb: <path d="M9 17.5h6M10 20.5h4M12 3.5a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3.5z" />,
  music: <path d="M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM9 17.5V6.5l10-2v11" />,
  musicOff: <path d="M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM9 17.5V10M9.5 6.4l9.5-1.9v8.5M15 14a2.5 2.5 0 0 0 3 3.6M4 4l16 16" />,
  leaf: <path d="M5 19C4 10 9 5 20 4.5 20 15 15 20 7 17.5M5 19c2-5 5-8 9-9.5" />,
  bellOff: <path d="M6 16V11a6 6 0 0 1 .9-3.2M10 5.3A6 6 0 0 1 18 11v3.5M16 18H4.5L6 16M10 20.5h4M4 4l16 16" />,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4" />,
  chevron: <path d="M7 10l5 5 5-5" />,
  trade: <path d="M4 8h13l-3-3M20 16H7l3 3" />,
  undo: <path d="M8.5 5L4 9.5 8.5 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-3.5" />,
  forward: <path d="M9 5l7 7-7 7" />,
  back: <path d="M15 5l-7 7 7 7" />,
  logout: <path d="M10 4H5v16h5M9.5 12H20M16 8l4 4-4 4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  city: <path d="M4 20V10l4-3 4 3v10M12 20V6l4-3 4 3v14M3 20h18M7.5 13v2M16 9v2M16 14v2" />,
  lock: <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />,
  pencil: <path d="M5 19l1-4.2L16.2 4.6a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L9.2 18 5 19zM14 7l3 3" />,
  trash: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.2 10.8v5.2M13.8 10.8v5.2" />,
  palette: <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 2-1 1.6-2.2-.5-1.4.3-2.6 1.8-2.6H18a2.7 2.7 0 0 0 2.6-2.8c-.2-5.2-4-9.4-8.6-9.4zM7.6 12.6v.01M9.6 8.3v.01M14.4 8.3v.01" />,
  gear: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  devices: <path d="M12 17H3M5 17V6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5M15 9.5h5a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1z" />,
  play: <path d="M7 4.5l12 7.5-12 7.5z" />,
  minus: <path d="M5 12h14" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  rules: <path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4zM9 9h6M9 13h6" />,
  eye: <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />,
};

export function Icon({ name, size = 20 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

/** Couleurs de joueur assez claires pour porter un dessin sombre : bleu, blanc et rose. */
const DARK_INK = new Set([1, 2, 5]);
/** La couleur d'un siège et l'encre qui se lit dessus. */
export const seatInk = (color: number) => ({ '--c': PLAYER_COLORS[color], '--ink': DARK_INK.has(color) ? '#241a14' : '#fff' }) as CSSProperties;
/** L'initiale d'un joueur, pour sa pastille. */
export const initial = (name: string | null) => [...(name ?? '').trim()][0]?.toUpperCase() ?? '';

/** Un bot : toujours cette tête de robot, à la couleur de son siège. Un joueur a une pastille ronde ou un pion. */
export function Robot({ color, size = 24 }: { color: number; size?: number }) {
  return (
    <svg className="robot" width={size} height={size} viewBox="0 0 24 24" style={seatInk(color)} aria-hidden="true">
      <path className="line" d="M12 6V3.4M2.2 12.5v4M21.8 12.5v4" />
      <circle className="line knob" cx="12" cy="2.6" r="1.5" />
      <rect className="head" x="4" y="6.4" width="16" height="15.6" rx="4.6" />
      <path className="look" d="M9 12.1v1.8M15 12.1v1.8" />
      <path className="grin" d="M9.4 18.1h5.2" />
    </svg>
  );
}

/** Autour d'une table : la pastille ronde d'un joueur, la tête d'un bot, ou une place libre. */
export function Face({ seat, small }: { seat: { idx: number; name: string | null; bot: unknown; claimed: boolean }; small?: boolean }) {
  if (seat.bot) return <Robot color={seat.idx} size={small ? 20 : 26} />;
  return (
    <span className={`face ${small ? 'small' : ''} ${seat.claimed ? '' : 'open'}`} style={seatInk(seat.idx)} aria-hidden="true">
      {seat.claimed && !small && initial(seat.name)}
    </span>
  );
}

/** L'emblème du logo ; `size` est sa hauteur. */
export function Logo({ size = 44 }: { size?: number }) {
  return <img className="logo" src="/brand/tanca.webp" width={Math.round(size * 0.839)} height={size} alt="" />;
}

/** Le mot « Tanca » du logo, à la couleur du texte. */
declare const __VERSION__: string;
/** Version livrée, la même que le tag Git ; rien si elle est inconnue. */
export const Version = () => (__VERSION__ ? <small className="version" aria-label={`Version ${__VERSION__.slice(1)}`}>{__VERSION__}</small> : null);

export const Wordmark = ({ height = 28 }: { height?: number }) => <span className="wordmark" role="img" aria-label="Tanca" style={{ height }} />;

/** Fenêtre native : le navigateur garde le focus dedans et la dessine au-dessus de tout. */
export function Modal({ title, children, onClose, wide }: { title?: ReactNode; children: ReactNode; onClose?: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    const focused = d.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    d.showModal();
    (focused ?? d).focus();
    return () => d.close();
  }, []);
  /** Une réponse imposée ne se ferme pas, mais s'écarte le temps de regarder le plateau. */
  const [aside, setAside] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const step = (away: boolean) => {
    setAside(away);
    if (away) ref.current!.close();
    else ref.current!.showModal();
  };
  useEffect(() => void (aside && back.current?.focus()), [aside]);
  return (
    <>
      {aside && (
        <button ref={back} type="button" className="btn primary lg aside-back" onClick={() => step(false)}>
          Revenir à mon choix
        </button>
      )}
      <dialog
        ref={ref}
        tabIndex={-1}
        className={`modal ${wide ? 'wide' : ''}`}
        aria-labelledby={title ? id : undefined}
        onCancel={(e) => {
          e.preventDefault();
          if (onClose) onClose();
          else step(true);
        }}
        onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
      >
        <div className="modal-body">
          {(title || onClose) && (
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <h2 id={id} className="grow" style={{ paddingTop: 9 }}>
                {title}
              </h2>
              {onClose && (
                <button type="button" className="btn ghost icon" onClick={onClose} aria-label="Fermer">
                  <Icon name="x" />
                </button>
              )}
              {!onClose && (
                <button type="button" className="btn ghost" onClick={() => step(true)}>
                  <Icon name="eye" /> Plateau
                </button>
              )}
            </div>
          )}
          {children}
        </div>
      </dialog>
    </>
  );
}

/** Message bref, placé au-dessus des fenêtres ouvertes. */
export function Toast({ text, err }: { text: string; err?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.showPopover?.(), []);
  return (
    <div ref={ref} popover="manual" role="status" className={`toast ${err ? 'err' : ''}`}>
      {text}
    </div>
  );
}

export function Cost({ cost }: { cost: Partial<ResMap> }) {
  const list = CARDS.filter((r) => cost[r]);
  if (!list.length) return null;
  return (
    <span className="cost" role="img" aria-label={list.map((r) => `${cost[r]} ${label(r).toLowerCase()}`).join(', ')}>
      {list.map((r) => (
        <span key={r} title={label(r)}>
          {cost[r]}
          <Swatch r={r} />
        </span>
      ))}
    </span>
  );
}

/** Illustration rendue avec le moteur du plateau (scripts/illustrations.ts). */
export const Art = ({ name }: { name: string }) => <img src={artOf(name)} alt="" draggable={false} />;

/** Une ressource ou une marchandise ; son nom est toujours écrit à côté. */
export const Swatch = ({ r }: { r: Card }) => <img className="res-swatch" src={artOf(r)} alt="" draggable={false} />;

export function Stepper({ value, onChange, max = 19, min = 0, what = '' }: { what?: string; value: number; onChange: (n: number) => void; max?: number; min?: number }) {
  return (
    <div className="stepper">
      <button type="button" className="btn" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Moins ${what}`.trim()}>
        <Icon name="minus" size={16} />
      </button>
      <span className="val" aria-live="polite">{value}</span>
      <button type="button" className="btn" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`Plus ${what}`.trim()}>
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

/** Ferme un volet avec Échap ou le geste retour d'Android, là où le navigateur le permet. */
export function useCloseWatcher(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const W = (window as unknown as { CloseWatcher?: new () => { onclose: (() => void) | null; destroy(): void } }).CloseWatcher;
    if (W) {
      const w = new W();
      w.onclose = () => close.current();
      return () => w.destroy();
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);
}
