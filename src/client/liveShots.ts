import { simpleDisplay } from './display';
import { useEffect, useRef, useState } from 'react';
import type { RoomSummary } from '../shared/api';
import type { GameView } from '../shared/types';
import { api, roomHeaders } from './api';
import { BoardView } from './game/board3d';
import { boardShot, keepShot, shotState } from './shots';

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Une partie en direct bouge sans cesse : on ne redessine pas la même île plus souvent. */
const PAUSE = 6000;

/** Dessine l'île hors de l'écran, le temps d'en prendre une vue. */
async function draw(view: GameView): Promise<string | null> {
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
      const url = board.snapshot();
      if (url) return url;
    }
    return null;
  } finally {
    board?.dispose(true);
    box.remove();
  }
}

/** Met à jour, une par une, les vues des parties qui ont bougé depuis la dernière. Rend les images à montrer. */
export function useLiveShots(rooms: RoomSummary[]): (id: string) => string | null {
  const [, redraw] = useState(0);
  const latest = useRef(rooms);
  latest.current = rooms;
  useEffect(() => {
    let alive = true;
    // Une vue impossible (accès perdu, 3D indisponible) n'est pas retentée en boucle.
    const failed = new Map<string, number>();
    const drawn = new Map<string, number>();
    void (async () => {
      while (alive) {
        const r = document.hidden ? undefined : latest.current.find((r) => r.status !== 'waiting' && shotState(r.id) < r.updatedAt && failed.get(r.id) !== r.updatedAt && Date.now() - (drawn.get(r.id) ?? 0) > PAUSE);
        if (!r) {
          await wait(1000);
          continue;
        }
        try {
          const url = await draw(await api<GameView>('GET', `/api/rooms/${r.id}/view`, undefined, roomHeaders(r.id)));
          if (!alive) return;
          if (url) keepShot(r.id, url, r.updatedAt);
          if (!url || shotState(r.id) !== r.updatedAt) failed.set(r.id, r.updatedAt);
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
  return boardShot;
}
