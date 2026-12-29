// Ce que vaut l'endroit visé : ce qu'on y récolte, ou ce que la brume y bloque.

import type { ReactNode } from 'react';
import { robberVictims } from '../../shared/engine';
import { isSea } from '../../shared/scenarios';
import { rollChance, TERRAIN_RESOURCE, type GameView, type Tile } from '../../shared/types';
import { label, terrainLabel } from '../skin';
import { Art } from '../ui';
import type { Mode } from './board3d';

const and = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l.at(-1)}`);

/** Endroits jouables, de gauche à droite puis de haut en bas : l'ordre des flèches du clavier. */
export function spotOrder(view: GameView, mode: Mode): { on: 'onVertex' | 'onEdge' | 'onTile'; ids: number[] } {
  const { vertices, edges, tiles } = view.board;
  const sorted = (ids: number[], at: (id: number) => { x: number; y: number }) => [...new Set(ids)].sort((a, b) => at(a).y - at(b).y || at(a).x - at(b).x);
  if (mode.kind === 'robber') return { on: 'onTile', ids: sorted(mode.tiles, (i) => tiles[i]) };
  if (mode.kind === 'road')
    return {
      on: 'onEdge',
      ids: sorted([...mode.edges, ...(mode.shipEdges ?? [])], (i) => ({ x: vertices[edges[i].a].x + vertices[edges[i].b].x, y: vertices[edges[i].a].y + vertices[edges[i].b].y })),
    };
  return { on: 'onVertex', ids: mode.kind === 'none' ? [] : sorted(mode.vertices, (i) => vertices[i]) };
}

/** Chance qu'un lancer donne quelque chose ici : un numéro présent deux fois ne compte qu'une fois. */
const chance = (tiles: Tile[]) => Math.round([...new Set(tiles.map((t) => t.number!))].reduce((n, x) => n + (6 - Math.abs(7 - x)) / 36, 0) * 100);

/** La consigne, remplacée par la valeur de l'endroit dès qu'on en vise un. */
export function SpotCard({ view, me, mode, id, children }: { view: GameView; me: number; mode: Mode; id: number | null; children: ReactNode }) {
  if (id === null) return children;
  const { board } = view;
  if (mode.kind === 'settlement' || mode.kind === 'city') {
    const yields = board.vertices[id].tiles.map((t) => board.tiles[t]).filter((t) => t.number && !t.flooded && !t.pirates);
    const port = board.ports.find((p) => [board.edges[p.edge].a, board.edges[p.edge].b].includes(id));
    if (!yields.length && !port) return children;
    const double = mode.kind === 'city' || mode.city;
    return (
      <>
        <strong>{!yields.length ? 'Rien à récolter ici' : double ? 'Ici, tu récoltes double' : 'Ici, tu récoltes'}</strong>
        {yields.length > 0 && (
          <span className="yields">
            {yields.map((t) => {
              const r = TERRAIN_RESOURCE[t.terrain];
              return (
                <span key={t.id} className={`got ${t.number === 6 || t.number === 8 ? 'hot' : ''}`} title={`${rollChance(t.number!)} % de chance`}>
                  {r ? <Art name={r} /> : null}
                  <span className={r ? 'sr-only' : ''}>{r ? label(r) : terrainLabel(t)} </span>
                  {t.number}
                </span>
              );
            })}
          </span>
        )}
        <span>
          {yields.length > 0 && `Sur ${chance(yields)} % des lancers`}
          {yields.length > 0 && port && ', '}
          {port && `${yields.length ? 'port' : 'Port'} ${port.kind === 'any' ? '3:1' : `2:1 ${label(port.kind).toLowerCase()}`}`}
        </span>
      </>
    );
  }
  if (mode.kind === 'robber' && mode.carry) {
    const t = board.tiles[id];
    if (isSea(t)) {
      const near = robberVictims(view, id, me).map((p) => view.players[p].name);
      return (
        <>
          <strong>Le corsaire, ici</strong>
          <span>{near.length ? `Tu pourras voler ${and(near)}.` : 'Personne à voler autour.'}</span>
        </>
      );
    }
    const owners = [...new Set(t.vertices.map((v) => view.buildings[v]?.owner).filter((o): o is number => o !== undefined))];
    const others = owners.filter((o) => o !== me).map((o) => view.players[o].name);
    return (
      <>
        <strong>
          {terrainLabel(t)}
          {t.number ? ` ${t.number}, à l’arrêt` : ''}
        </strong>
        <span>
          {others.length ? `Gêne ${and(others)}` : 'Ne gêne personne'}
          {owners.includes(me) && (others.length ? ', et toi aussi' : ', sauf toi')}.
        </span>
      </>
    );
  }
  return children;
}
