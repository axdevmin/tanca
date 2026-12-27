import { useEffect, useRef, useState } from 'react';
import { recap, type Recap, type Seen } from '../../shared/recap';
import { type GameView } from '../../shared/types';
import { ago } from '../api';
import { label } from '../skin';
import { Art, Modal } from '../ui';

/** En deçà, on n'a pas vraiment quitté la table. */
const AWAY = 10 * 60_000;
const KEY = 'tanca.seen.';

function load(room: string): Seen | null {
  try {
    return JSON.parse(localStorage.getItem(KEY + room) ?? 'null');
  } catch {
    return null;
  }
}
function save(room: string, view: GameView, me: number) {
  try {
    localStorage.setItem(KEY + room, JSON.stringify({ at: Date.now(), points: view.players.map((p) => p.points), hand: view.players[me].resources } satisfies Seen));
  } catch {
    /* stockage plein ou refusé : tant pis pour le résumé */
  }
}

/** Résumé à montrer au retour d'un joueur, à l'ouverture de la page comme au réveil de l'onglet. */
export function useRecap(room: string, view: GameView, me: number | null) {
  const [shown, setShown] = useState<Recap | null>(null);
  const latest = useRef({ view, me });
  latest.current = { view, me };
  /** Dernière visite en attente de comparaison : tant qu'elle est là, on n'écrase pas la mémoire. */
  const since = useRef<Seen | null>(null);

  useEffect(() => {
    if (me === null) return;
    let timer = 0;
    const compare = () => {
      const { view: v, me: m } = latest.current;
      const from = since.current;
      since.current = null;
      if (m === null) return;
      if (from && v.phase !== 'ended') {
        const r = recap(v, m, from);
        if (r) setShown(r);
      }
      save(room, v, m);
    };
    const back = (wait: number) => {
      // Première visite sur cet appareil : on repart du dernier coup joué.
      const from = load(room) ?? (latest.current.view.players[me].lastActionAt ? { at: latest.current.view.players[me].lastActionAt! } : null);
      if (!from || Date.now() - from.at < AWAY) return;
      since.current = from;
      timer = window.setTimeout(compare, wait);
    };
    back(0);
    const onVisible = () => {
      if (document.hidden) {
        window.clearTimeout(timer);
        if (!since.current) save(room, latest.current.view, me);
      } else {
        // Le temps que la connexion se rétablisse et livre la partie à jour.
        back(1500);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [room, me]);

  useEffect(() => {
    if (me !== null && !document.hidden && !since.current) save(room, view, me);
  }, [view]);

  return [shown, () => setShown(null)] as const;
}

export function AbsenceDialog({ view, recap: r, myCall, onClose }: { view: GameView; recap: Recap; myCall: boolean; onClose: () => void }) {
  const who = (i: number) => (
    <>
      <span className="dot" style={{ background: view.players[i].color }} />
      <strong>{view.players[i].name}</strong>
    </>
  );
  return (
    <Modal title="Pendant ton absence" onClose={onClose}>
      <div className="absence">
        <span className="muted">Ta dernière visite : {ago(r.at)}.</span>
        {r.hand.length > 0 && (
          <section>
            <h3>Ta main</h3>
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              {r.hand.map((h) => (
                <span key={h.card} className={`gain ${h.n < 0 ? 'less' : ''}`} role="img" aria-label={`${h.n > 0 ? 'plus' : 'moins'} ${Math.abs(h.n)} ${label(h.card)}`}>
                  {h.n > 0 ? '+' : '−'}
                  {Math.abs(h.n)}
                  <Art name={h.card} />
                </span>
              ))}
            </div>
          </section>
        )}
        {r.mine.length > 0 && (
          <section>
            <h3>Pour toi</h3>
            <ul className="mine">
              {r.mine.map((t, i) => (
                <li key={i}>{t}.</li>
              ))}
            </ul>
          </section>
        )}
        {r.points.length > 0 && (
          <section>
            <h3>Points</h3>
            <div className="row" style={{ flexWrap: 'wrap', gap: '4px 16px' }}>
              {r.points.map((p) => (
                <span key={p.player} className="row" style={{ gap: 6 }}>
                  {who(p.player)} {p.from} → <b>{p.to}</b>
                </span>
              ))}
            </div>
          </section>
        )}
        {(r.players.length > 0 || r.island.length > 0) && (
          <section>
            <h3>Sur l’île</h3>
            <ul>
              {r.players.map((p) => (
                <li key={p.player}>
                  {who(p.player)} {p.acts.join(', ')}.
                </li>
              ))}
              {r.island.map((t, i) => (
                <li key={`i${i}`}>{t}.</li>
              ))}
            </ul>
          </section>
        )}
        <button className="btn primary lg block" onClick={onClose}>
          {myCall ? 'À moi de jouer' : 'Voir le plateau'}
        </button>
      </div>
    </Modal>
  );
}
