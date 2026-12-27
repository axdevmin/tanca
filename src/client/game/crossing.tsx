// Grande traversée : ce que l'écran de jeu ajoute au classique.

import { useState } from 'react';
import { CONVOY_FED, CONVOY_LOAD, CONVOY_STEPS, demand, depot, EAST_POINTS, FEED_COST, FIRST_POINTS, NEXT_POINTS, stepsOf, townsOf } from '../../shared/crossing';
import { RESOURCES, type Action, type GameView, type ResMap } from '../../shared/types';
import { label } from '../skin';
import { Art, Cost, Modal, Stepper, Swatch } from '../ui';

/** Le chargement du joueur, toujours visible ; un appui ouvre le carnet de route. */
export function ConvoyBadge({ view, onOpen }: { view: GameView; onOpen: () => void }) {
  const c = view.me === null ? undefined : view.crossing!.convoys[view.me];
  const load = c?.load ?? [];
  const text = `Convoi : ${load.length ? load.map((r) => label(r).toLowerCase()).join(', ') : 'vide'}. Ouvrir le carnet de route.`;
  return (
    <button className="floating convoy-badge" onClick={onOpen} aria-label={text}>
      <Art name="convoy" />
      {c && (
        <span className="slots">
          {Array.from({ length: CONVOY_LOAD }, (_, i) => (
            <i key={i}>{load[i] && <Swatch r={load[i]} />}</i>
          ))}
        </span>
      )}
    </button>
  );
}

/** Carnet de route : ce que chaque bourg attend, et le chargement quand le convoi est à quai. */
export function ConvoyDialog({ view, can, run, onClose }: { view: GameView; can: boolean; run: (a: Action) => Promise<boolean>; onClose: () => void }) {
  const x = view.crossing!;
  const me = view.me;
  const c = me === null ? undefined : x.convoys[me];
  const hand = me === null ? null : view.players[me].resources;
  const had = Object.fromEntries(RESOURCES.map((r) => [r, c?.load.filter((l) => l === r).length ?? 0])) as ResMap;
  const [want, setWant] = useState(had);
  const total = RESOURCES.reduce((n, r) => n + want[r], 0);
  const docked = !!c && me !== null && depot(view, me, c.at);
  const room = c && me !== null ? demand(view, me) : null;
  const changed = RESOURCES.some((r) => want[r] !== had[r]);
  const towns = townsOf(view.board).sort((a, b) => a.x - b.x || a.y - b.y);
  return (
    <Modal title="Carnet de route" onClose={onClose}>
      {c && hand && (
        <>
          <h3 className="load-title">Ton convoi</h3>
          {!docked ? (
            <p style={{ margin: 0 }}>
              {c.load.length ? <>Il porte {c.load.map((r, i) => <Swatch key={i} r={r} />)} </> : 'Il est vide. '}
              Pour changer son chargement, amène-le dans une de tes colonies de l’ouest, ou dans une de tes colonies au bord d’un bourg.
            </p>
          ) : (
            <div>
              {RESOURCES.filter((r) => room![r] > 0 || had[r] > 0).map((r) => (
                <div key={r} className="res-row">
                  <Swatch r={r} />
                  <span className="grow">
                    {label(r)} <span className="faint">(en main : {hand[r] + had[r] - want[r]})</span>
                  </span>
                  <Stepper what={label(r)} value={want[r]} max={can ? Math.min(room![r], hand[r] + had[r], want[r] + CONVOY_LOAD - total) : want[r]} onChange={(n) => can && setWant({ ...want, [r]: n })} />
                </div>
              ))}
              <button className="btn primary lg" style={{ width: '100%', marginTop: 10 }} disabled={!can || !changed} onClick={() => void run({ type: 'loadConvoy', resources: want }).then((ok) => ok && onClose())}>
                {can ? `Charger ${total}/${CONVOY_LOAD}` : 'Tu pourras charger à ton tour'}
              </button>
            </div>
          )}
          {can && !c.fed && (
            <button className="btn lg" style={{ justifyContent: 'space-between' }} disabled={(hand.wheat ?? 0) < 1} onClick={() => void run({ type: 'feedConvoy' }).then((ok) => ok && onClose())}>
              <span>Nourrir l’attelage : {CONVOY_FED} étapes de plus</span>
              <Cost cost={FEED_COST} />
            </button>
          )}
          <p className="muted" style={{ margin: 0 }}>
            {can ? `Il lui reste ${stepsOf(view, me!)} étape${stepsOf(view, me!) > 1 ? 's' : ''} ce tour-ci.` : `Il avance de ${CONVOY_STEPS} routes par tour.`}
          </p>
        </>
      )}
      <h3 className="load-title">Les bourgs</h3>
      <ul className="towns">
        {towns.map((t) => {
          const list = x.delivered[t.id];
          const done = me !== null && list.includes(me);
          const pts = list.length ? NEXT_POINTS : FIRST_POINTS;
          return (
            <li key={t.id} className={done ? 'done' : ''}>
              <Swatch r={t.town!.wants} />
              <span className="grow">
                <strong>{t.town!.name}</strong>
                <span className="muted">{label(t.town!.wants)}</span>
              </span>
              <span className="who">
                {list.map((p) => (
                  <span key={p} className="dot" style={{ background: view.players[p].color }} title={`Livré par ${view.players[p].name}`} />
                ))}
              </span>
              <b>{done ? 'Livré' : `${pts} point${pts > 1 ? 's' : ''}`}</b>
            </li>
          );
        })}
        <li className={x.east !== null ? 'done' : ''}>
          <Art name="arch" />
          <span className="grow">
            <strong>Bout du monde</strong>
            <span className="muted">Premier convoi sur la côte est</span>
          </span>
          {x.east !== null && <span className="dot" style={{ background: view.players[x.east].color }} title={view.players[x.east].name} />}
          <b>{x.east !== null ? 'Atteint' : `${EAST_POINTS} points`}</b>
        </li>
      </ul>
    </Modal>
  );
}
