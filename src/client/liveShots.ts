import { simpleDisplay } from './display';
import { useEffect, useRef, useState } from 'react';
import type { RoomSummary } from '../shared/api';
import type { GameView } from '../shared/types';
import { api, roomHeaders } from './api';
import { BoardView } from './game/board3d';
import { boardShot, keepShot, keepVista, shotState, vistaShot, vistaState, type Shape } from './shots';

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Une partie en direct bouge sans cesse : on ne redessine pas la même île plus souvent. */
const PAUSE = 6000;

/** Taille à l'écran de la fenêtre de l'accueil ; l'image a deux points par pixel. */
const WINDOW: Record<Shape, [w: number, h: number]> = { tall: [400, 470], wide: [900, 380] };

/** Dessine l'île hors de l'écran, le temps d'en prendre une vue ; `shape` : et la grande vue de la fenêtre. */
async function draw(view: GameView, shape: Shape | null): Promise<{ shot: string; vista: string | null } | null> {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-3000px;top:0;width:760px;height:660px;pointer-events:none';
  box.setAttribute('aria-hidden', 'true');
  const el = document.createElement('div');
  el.style.cssText = 'position:absolute;inset:0';
  box.append(el);
  document.body.append(box);
  let board: BoardView | null = null;
  try {
    board = new BoardView(el, { onVertex() {}, onEdge() {}, onTile() {} }, simpleDisplay(), !!view.space);
    board.sync(view);
    // Le temps que les dessins des ports se chargent.
    for (let i = 0; i < 12; i++) {
      await wait(i ? 250 : 700);
      board.settle();
      const shot = board.snapshot();
      if (!shot) continue;
      if (!shape) return { shot, vista: null };
      [box.style.width, box.style.height] = WINDOW[shape].map((n) => `${n}px`);
      board.pose();
      // Numéros, lueurs et étiquettes se rangent aux images suivantes.
      await wait(300);
      return { shot, vista: board.still() };
    }
    return null;
  } finally {
    board?.dispose(true);
    box.remove();
  }
}

/** Met à jour, une par une, les vues des parties qui ont bougé depuis la dernière. `first` : celle de la fenêtre, qui a aussi une grande vue. */
export function useLiveShots(rooms: RoomSummary[], first: string | null, shape: Shape): { shot: (id: string) => string | null; vista: string | null } {
  const [, redraw] = useState(0);
  const latest = useRef(rooms);
  latest.current = rooms;
  const front = useRef({ first, shape });
  front.current = { first, shape };
  useEffect(() => {
    let alive = true;
    // Une vue impossible (accès perdu, 3D indisponible) n'est pas retentée en boucle.
    const failed = new Map<string, number>();
    const drawn = new Map<string, number>();
    const wantsVista = (r: RoomSummary) => r.id === front.current.first && vistaState(r.id, front.current.shape) < r.updatedAt;
    const old = (r: RoomSummary) => shotState(r.id) < r.updatedAt || wantsVista(r);
    void (async () => {
      while (alive) {
        const r = document.hidden ? undefined : latest.current.find((r) => r.status !== 'waiting' && old(r) && failed.get(r.id) !== r.updatedAt && Date.now() - (drawn.get(r.id) ?? 0) > PAUSE);
        if (!r) {
          await wait(1000);
          continue;
        }
        try {
          const shape = wantsVista(r) ? front.current.shape : null;
          const got = await draw(await api<GameView>('GET', `/api/rooms/${r.id}/view`, undefined, roomHeaders(r.id)), shape);
          if (!alive) return;
          if (got) keepShot(r.id, got.shot, r.updatedAt);
          if (got?.vista && shape) keepVista(r.id, shape, got.vista, r.updatedAt);
          if (!got || shotState(r.id) !== r.updatedAt) failed.set(r.id, r.updatedAt);
          redraw((n) => n + 1);
        } catch {
          failed.set(r.id, r.updatedAt);
        }
        drawn.set(r.id, Date.now());
        await wait(100);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return { shot: boardShot, vista: first ? vistaShot(first, shape) : null };
}
