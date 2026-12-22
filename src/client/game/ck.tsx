// Interface de Cités et Remparts : barbares, améliorations de ville, cartes
// progrès et réponses demandées par les cartes ou les barbares.

import { useState, type ReactNode } from 'react';
import type { Ack } from '../../shared/api';
import { canImprove, citiesOf, handLimit, improveCost, isOpenRoad, knightPiecesLeft, knightsOf, knightStrength, MAX_WALLS } from '../../shared/ck';
import { publicPoints } from '../../shared/engine';
import {
  CARDS,
  COMMODITIES,
  PROGRESS_HELP,
  PROGRESS_LABEL,
  PROGRESS_TRACK,
  RESOURCE_LABEL,
  RESOURCES,
  resTotal,
  TERRAIN_RESOURCE,
  TRACK_COLOR,
  TRACK_COMMODITY,
  TRACK_LABEL,
  TRACKS,
  type Action,
  type Card,
  type CkRequest,
  type GameView,
  type ProgressCard,
  type ResMap,
  type Resource,
  type Track,
} from '../../shared/types';
import { Icon, Modal, Stepper, Swatch } from '../ui';
import { ResPicker } from './dialogs';

type Act = (a: Action) => Promise<Ack>;

/** Choix en cours sur le plateau : sommet, arête ou case. */
export interface BoardPick {
  title: string;
  kind: 'vertex' | 'edge' | 'tile';
  options: number[];
  high?: boolean;
  /** Étape intermédiaire : rien n'est encore joué, inutile de confirmer. */
  step?: boolean;
  onPick: (id: number) => void;
}

/** Réponses « option » dont les choix sont des sommets : on les montre sur le plateau. */
export const boardRequest = (r: CkRequest | undefined) =>
  r?.type === 'option' && ['loseCity', 'deserter', 'displace', 'metropolis'].includes(r.ctx) ? r : null;

const TRACK_PERK: Record<Track, string> = {
  science: 'Aqueduc : quand un lancer ne te rapporte rien, prends une ressource au choix.',
  trade: 'Maison de commerce : échange tes marchandises à 2:1.',
  politics: 'Forteresse : tu peux promouvoir des chevaliers au niveau 3.',
};

// ───────────────────────── Barbares ─────────────────────────

export function BarbarianTrack({ view }: { view: GameView }) {
  const ck = view.ck!;
  const cities = Object.values(view.buildings).filter((b) => b.kind === 'city').length;
  const force = view.players.reduce((n, _, i) => n + knightStrength(ck, i), 0);
  const safe = force >= cities;
  const event = ck.event === null ? null : ck.event === 'barbarian' ? 'le navire avance' : `porte ${TRACK_LABEL[ck.event].toLowerCase()}, dé rouge ${ck.red}`;
  return (
    <div className="side-section">
      <div className="row">
        <h2 className="grow">Barbares</h2>
        <span className="muted" style={{ fontSize: 15 }}>
          {7 - ck.barbarian} pas avant l’attaque
        </span>
      </div>
      <div className="barb-track" role="img" aria-label={`Navire barbare : ${ck.barbarian} sur 7`}>
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className={i < ck.barbarian ? 'on' : ''} />
        ))}
      </div>
      <div className="row" style={{ fontSize: 15 }}>
        <span className="grow">
          <strong style={{ color: safe ? 'var(--success)' : 'var(--danger)' }}>Défense {force}</strong>
          <span className="muted"> contre {cities} ville{cities > 1 ? 's' : ''}</span>
        </span>
        {ck.attacks === 0 && <span className="faint">brume endormie</span>}
      </div>
      {event && (
        <span className="muted" style={{ fontSize: 15 }}>
          <span className="dot" style={{ background: ck.event === 'barbarian' ? '#55545c' : TRACK_COLOR[ck.event as Track], display: 'inline-block', marginRight: 6 }} />
          Dé événement : {event}
        </span>
      )}
    </div>
  );
}

/** Rappel des barbares sur le plateau, pour le téléphone où le panneau est replié. */
export function BarbarianBadge({ view }: { view: GameView }) {
  const ck = view.ck!;
  const cities = Object.values(view.buildings).filter((b) => b.kind === 'city').length;
  const force = view.players.reduce((n, _, i) => n + knightStrength(ck, i), 0);
  const left = 7 - ck.barbarian;
  return (
    <div className={`floating barb-badge ${force < cities && left <= 3 ? 'alert' : ''}`}>
      <img src="/art/ship.webp" alt="" />
      <span>
        <strong>
          Barbares : {left} pas
        </strong>
        <small>
          défense {force} contre {cities}
        </small>
      </span>
    </div>
  );
}

/** Chiffres d'un joueur dans le panneau latéral : cartes progrès et force. */
export function CkPlayerMeta({ view, p }: { view: GameView; p: number }) {
  const ck = view.ck!;
  return (
    <>
      <span title="Cartes progrès">{view.players[p].progressCount} progrès</span>
      <span title="Force des chevaliers actifs">force {knightStrength(ck, p)}</span>
    </>
  );
}

export const CkLevels = ({ view, p }: { view: GameView; p: number }) => (
  <span className="lvls" title="Niveaux science, commerce, politique">
    {TRACKS.map((t) => (
      <b key={t} className="lvl" style={{ background: TRACK_COLOR[t] }} title={TRACK_LABEL[t]}>
        {view.ck!.levels[p][t]}
      </b>
    ))}
  </span>
);

/** Titres d'un joueur qui valent des points : métropoles, marchand, défenseur. */
export function ckTitles(view: GameView, p: number): string[] {
  const ck = view.ck!;
  const metro = TRACKS.filter((t) => ck.metropolis[t] !== null && view.buildings[ck.metropolis[t]!]?.owner === p);
  return [...metro.map((t) => `Métropole ${TRACK_LABEL[t].toLowerCase()}`), ...(ck.merchant?.player === p ? ['Marchand'] : []), ...((ck.defender[p] ?? 0) > 0 ? [`Défenseur ×${ck.defender[p]}`] : [])];
}

// ───────────────────────── Améliorations ─────────────────────────

export function CityPanel({ view, run, canAct, onClose }: { view: GameView; run: (a: Action) => Promise<boolean>; canAct: boolean; onClose: () => void }) {
  const me = view.me!;
  const ck = view.ck!;
  return (
    <div className="floating popover">
      <div className="row">
        <h2 className="grow" >
          Améliorations de ville
        </h2>
        <button className="btn ghost icon sm" onClick={onClose} aria-label="Fermer">
          <Icon name="x" size={18} />
        </button>
      </div>
      {TRACKS.map((t) => {
        const lvl = ck.levels[me][t];
        const why = canImprove(view, me, t);
        const at = ck.metropolis[t];
        const holder = at !== null ? view.buildings[at]?.owner : undefined;
        const com = TRACK_COMMODITY[t];
        return (
          <div key={t} className="dev-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <div className="row">
              <span className="dot" style={{ background: TRACK_COLOR[t] }} />
              <strong className="grow">
                {TRACK_LABEL[t]}
              </strong>
              <span className="muted" style={{ fontSize: 15 }}>
                niveau {lvl}/5
              </span>
            </div>
            <div className="lvl-track">
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} style={i < lvl ? { background: TRACK_COLOR[t] } : undefined} />
              ))}
            </div>
            <span className="muted" style={{ fontSize: 15 }}>
              {lvl > 0 ? `Tu pioches quand la porte sort avec un dé rouge de 1 à ${lvl + 1}. ` : ''}
              {lvl >= 3 ? TRACK_PERK[t] : `Niveau 3, ${TRACK_PERK[t]}`}
              {holder !== undefined ? ` Métropole : ${view.players[holder].name}.` : ' Métropole libre (niveau 4).'}
            </span>
            {lvl < 5 && (
              <button className="btn sm" disabled={!canAct || !!why} title={why ?? ''} onClick={() => void run({ type: 'improve', track: t })}>
                Améliorer · {improveCost(view, me, t)} <Swatch r={com} /> {RESOURCE_LABEL[com].toLowerCase()}
              </button>
            )}
          </div>
        );
      })}
      <span className="faint" style={{ fontSize: 15 }}>
        Limite de main sur un 7 : {handLimit(view, me)} cartes.
      </span>
    </div>
  );
}

// ───────────────────────── Cartes progrès ─────────────────────────

type Ask =
  | { card: 'alchemist' }
  | { card: 'commercialHarbor' }
  | { card: 'merchantFleet' | 'resourceMonopoly' | 'tradeMonopoly' }
  | { card: 'masterMerchant' | 'deserter' | 'spy'; players: number[] };

export function ProgressPanel({
  view,
  run,
  notify,
  pick,
  onClose,
  myTurn,
}: {
  view: GameView;
  run: (a: Action) => Promise<boolean>;
  notify: (m: string, err?: boolean) => void;
  pick: (p: BoardPick | null) => void;
  onClose: () => void;
  myTurn: boolean;
}) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const me = view.me!;
  const ck = view.ck!;
  const cards = view.players[me].progress ?? [];
  const others = view.players.map((_, i) => i).filter((i) => i !== me);
  const mine = publicPoints(view, me);

  const send = async (a: Extract<Action, { type: 'playProgress' }>) => {
    if (await run(a)) {
      setAsk(null);
      onClose();
    }
  };
  /** Demande un choix sur le plateau, ou dit pourquoi la carte ne sert à rien. */
  const board = (p: BoardPick, none: string) => {
    if (!p.options.length) return notify(none, true);
    onClose();
    pick(p);
  };
  const choosePlayer = (card: 'masterMerchant' | 'deserter' | 'spy', players: number[], none: string) => (players.length ? setAsk({ card, players }) : notify(none, true));

  const play = (card: ProgressCard) => {
    const onMine = (v: number) => view.buildings[v]?.owner === me;
    switch (card) {
      case 'alchemist':
      case 'commercialHarbor':
      case 'merchantFleet':
      case 'resourceMonopoly':
      case 'tradeMonopoly':
        return setAsk({ card } as Ask);
      case 'masterMerchant':
        return choosePlayer(card, others.filter((o) => publicPoints(view, o) > mine && view.players[o].resourceCount > 0), 'Personne n’a plus de points que toi avec des cartes en main.');
      case 'deserter':
        return choosePlayer(card, others.filter((o) => knightsOf(ck, o).length > 0), 'Aucun adversaire n’a de chevalier.');
      case 'spy':
        return choosePlayer(card, others.filter((o) => view.players[o].progressCount > 0), 'Aucun adversaire n’a de carte progrès.');
      case 'inventor': {
        const ok = view.board.tiles.filter((t) => t.number !== null && ![2, 6, 8, 12].includes(t.number)).map((t) => t.id);
        return board(
          {
            title: 'Inventeur : choisis le premier jeton',
            step: true,
            kind: 'tile',
            options: ok,
            onPick: (a) =>
              pick({
                title: 'Inventeur : choisis le second jeton',
                kind: 'tile',
                options: ok.filter((x) => x !== a),
                onPick: (b) => (pick(null), void send({ type: 'playProgress', card, tiles: [a, b] })),
              }),
          },
          'Aucun jeton à échanger.',
        );
      }
      case 'merchant':
        return board(
          {
            title: 'Marchand : choisis une case voisine d’une de tes colonies',
            kind: 'tile',
            options: view.board.tiles.filter((t) => TERRAIN_RESOURCE[t.terrain] && t.vertices.some(onMine)).map((t) => t.id),
            onPick: (id) => (pick(null), void send({ type: 'playProgress', card, tiles: [id] })),
          },
          'Aucune case possible.',
        );
      case 'engineer':
        return board(
          { title: 'Ingénieur : choisis la ville à fortifier', kind: 'vertex', high: true, options: wallSpots(view), onPick: (v) => (pick(null), void send({ type: 'playProgress', card, vertex: v })) },
          'Aucune ville à fortifier.',
        );
      case 'intrigue':
        return board(
          {
            title: 'Intrigue : choisis le chevalier à chasser',
            kind: 'vertex',
            high: true,
            options: Object.entries(ck.knights)
              .filter(([v, k]) => k.owner !== me && view.board.vertices[Number(v)].edges.some((e) => view.roads[e] === me))
              .map(([v]) => Number(v)),
            onPick: (v) => (pick(null), void send({ type: 'playProgress', card, vertex: v })),
          },
          'Aucun chevalier adverse sur tes routes.',
        );
      case 'diplomat':
        return board(
          {
            title: 'Diplomate : choisis la route ouverte à retirer',
            kind: 'edge',
            options: Object.keys(view.roads).map(Number).filter((e) => isOpenRoad(view, e)),
            onPick: (e) => (pick(null), void send({ type: 'playProgress', card, edge: e })),
          },
          'Aucune route ouverte.',
        );
      case 'smith': {
        const spots = promotable(view);
        return board(
          {
            title: 'Forgeron : choisis un chevalier à promouvoir',
            step: spots.length > 1,
            kind: 'vertex',
            high: true,
            options: spots,
            onPick: (a) => {
              // Le second doit rester possible une fois le premier promu (deux pièces par niveau).
              const next = ck.knights[a].level + 1;
              const rest = spots.filter((v) => v !== a && !(ck.knights[v].level + 1 === next && knightPiecesLeft(ck, me, next as 2 | 3) < 2));
              if (!rest.length) return pick(null), void send({ type: 'playProgress', card, vertices: [a] });
              pick({
                title: 'Forgeron : un second chevalier (ou le même pour un seul)',
                kind: 'vertex',
                high: true,
                options: [a, ...rest],
                onPick: (b) => (pick(null), void send({ type: 'playProgress', card, vertices: a === b ? [a] : [a, b] })),
              });
            },
          },
          'Aucun chevalier à promouvoir.',
        );
      }
      default:
        return void send({ type: 'playProgress', card });
    }
  };

  return (
    <div className="floating popover">
      <div className="row">
        <h2 className="grow" >
          Cartes progrès
        </h2>
        <button className="btn ghost icon sm" onClick={onClose} aria-label="Fermer">
          <Icon name="x" size={18} />
        </button>
      </div>
      {cards.length === 0 && <span className="muted">Aucune carte. Améliore tes villes : le dé événement t’en fera piocher.</span>}
      {cards.map((card, i) => {
        const now = myTurn && view.phase === 'main' && !view.pending && (card === 'alchemist' ? !view.rolled : view.rolled);
        return (
          <div key={i} className="dev-card">
            <div className="grow">
              <div style={{ fontWeight: 600 }}>
                <span className="dot" style={{ background: TRACK_COLOR[PROGRESS_TRACK[card]], display: 'inline-block', marginRight: 8 }} />
                {PROGRESS_LABEL[card]}
              </div>
              <div className="muted" style={{ fontSize: 15 }}>
                {PROGRESS_HELP[card]}
              </div>
            </div>
            <button className="btn sm" disabled={!now} onClick={() => play(card)}>
              Jouer
            </button>
          </div>
        );
      })}
      <span className="faint" style={{ fontSize: 15 }}>
        4 cartes au plus en main · pioches : {TRACKS.map((t) => `${TRACK_LABEL[t].toLowerCase()} ${ck.deckCounts[t]}`).join(', ')}
      </span>

      {ask?.card === 'alchemist' && <AlchemistDialog onClose={() => setAsk(null)} onPick={(dice) => void send({ type: 'playProgress', card: 'alchemist', dice })} />}
      {ask?.card === 'commercialHarbor' && <HarborDialog view={view} onClose={() => setAsk(null)} onPick={(gives) => void send({ type: 'playProgress', card: 'commercialHarbor', gives })} />}
      {ask && (ask.card === 'merchantFleet' || ask.card === 'resourceMonopoly' || ask.card === 'tradeMonopoly') && (
        <Modal title={PROGRESS_LABEL[ask.card]} onClose={() => setAsk(null)}>
          <p className="muted" style={{ margin: 0 }}>
            {PROGRESS_HELP[ask.card]}
          </p>
          <ResPicker
            kinds={ask.card === 'merchantFleet' ? CARDS : ask.card === 'resourceMonopoly' ? RESOURCES : COMMODITIES}
            value={null}
            onPick={(kind) => void send({ type: 'playProgress', card: ask.card, kind })}
          />
        </Modal>
      )}
      {ask && 'players' in ask && (
        <Modal title={PROGRESS_LABEL[ask.card]} onClose={() => setAsk(null)}>
          <p className="muted" style={{ margin: 0 }}>
            {PROGRESS_HELP[ask.card]}
          </p>
          <div className="col">
            {ask.players.map((p) => (
              <button key={p} className="btn lg" style={{ justifyContent: 'flex-start' }} onClick={() => void send({ type: 'playProgress', card: ask.card, player: p })}>
                <span className="dot" style={{ background: view.players[p].color }} />
                <span className="grow" style={{ textAlign: 'left' }}>
                  {view.players[p].name}
                </span>
                <span className="muted">
                  {ask.card === 'spy' ? `${view.players[p].progressCount} progrès` : ask.card === 'deserter' ? `${knightsOf(ck, p).length} chevalier(s)` : `${view.players[p].resourceCount} cartes`}
                </span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

function AlchemistDialog({ onPick, onClose }: { onPick: (d: [number, number]) => void; onClose: () => void }) {
  const [d, setD] = useState<[number, number]>([3, 3]);
  return (
    <Modal title="Alchimiste : choisis les dés" onClose={onClose}>
      <div className="res-row">
        <span className="grow">Dé rouge (compte aussi pour les portes)</span>
        <Stepper what="dé rouge" value={d[0]} min={1} max={6} onChange={(n) => setD([n, d[1]])} />
      </div>
      <div className="res-row">
        <span className="grow">Dé jaune</span>
        <Stepper what="dé jaune" value={d[1]} min={1} max={6} onChange={(n) => setD([d[0], n])} />
      </div>
      <button className="btn primary lg" onClick={() => onPick(d)}>
        Lancer {d[0] + d[1]}
      </button>
    </Modal>
  );
}

function HarborDialog({ view, onPick, onClose }: { view: GameView; onPick: (g: Record<number, Resource>) => void; onClose: () => void }) {
  const me = view.me!;
  const hand = view.players[me].resources!;
  const [gives, setGives] = useState<Record<number, Resource>>({});
  const used = (r: Resource) => Object.values(gives).filter((x) => x === r).length;
  return (
    <Modal title="Port marchand" onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>
        Choisis la ressource donnée à chacun. Celui qui n’a pas de marchandise n’échange pas, et tu gardes ta carte.
      </p>
      {view.players.map((p, i) =>
        i === me ? null : (
          <div key={i} className="res-row">
            <span className="dot" style={{ background: p.color }} />
            <label className="grow" htmlFor={`harbor${i}`}>
              {p.name}
            </label>
            <select
              id={`harbor${i}`}
              className="input"
              value={gives[i] ?? ''}
              onChange={(e) => {
                const { [i]: _, ...rest } = gives;
                setGives(e.target.value ? { ...rest, [i]: e.target.value as Resource } : rest);
              }}
            >
              <option value="">Rien</option>
              {RESOURCES.map((r) => (
                <option key={r} value={r} disabled={gives[i] !== r && hand[r] - used(r) <= 0}>
                  {RESOURCE_LABEL[r]}
                </option>
              ))}
            </select>
          </div>
        ),
      )}
      <button className="btn primary lg" disabled={!Object.keys(gives).length} onClick={() => onPick(gives)}>
        Proposer
      </button>
    </Modal>
  );
}

// ───────────────────────── Réponses ─────────────────────────

/** Choix de `want` cartes parmi celles disponibles. */
function CardChooser({ title, text, kinds, from, want, action, onDone }: { title: string; text?: ReactNode; kinds: readonly Card[]; from: Partial<ResMap>; want: number; action: string; onDone: (c: Partial<ResMap>) => Promise<unknown> }) {
  const [sel, setSel] = useState<Partial<ResMap>>({});
  const total = resTotal(sel);
  return (
    <Modal title={title}>
      {text && (
        <p className="muted" style={{ margin: 0 }}>
          {text}
        </p>
      )}
      <div>
        {kinds
          .filter((k) => (from[k] ?? 0) > 0)
          .map((k) => (
            <div key={k} className="res-row">
              <Swatch r={k} />
              <span className="grow">
                {RESOURCE_LABEL[k]} <span className="faint">({from[k]})</span>
              </span>
              <Stepper what={RESOURCE_LABEL[k]} value={sel[k] ?? 0} max={Math.min(from[k] ?? 0, want - total + (sel[k] ?? 0))} onChange={(n) => setSel({ ...sel, [k]: n })} />
            </div>
          ))}
      </div>
      <button className="btn primary lg" disabled={total !== want} onClick={() => void onDone(sel)}>
        {action} {total}/{want}
      </button>
    </Modal>
  );
}

/** Fenêtres imposées : répondre à une carte ou prendre chez un adversaire. */
export function CkDialogs({ view, run }: { view: GameView; run: (a: Action) => Promise<boolean> }) {
  const me = view.me;
  const p = view.pending;
  if (me === null || !view.ck) return null;
  if (p?.kind === 'respond') {
    const req = p.requests[me];
    if (!req || boardRequest(req)) return null;
    if (req.type === 'option')
      return (
        <Modal title="À toi de choisir">
          <p className="muted" style={{ margin: 0 }}>
            {req.reason}
          </p>
          <div className="col">
            {req.options.map((o) => (
              <button key={o.id} className="btn lg" onClick={() => void run({ type: 'respond', option: o.id })}>
                {o.label}
              </button>
            ))}
          </div>
        </Modal>
      );
    const from = req.take ? view.bank : view.players[me].resources!;
    const want = Math.min(req.count, req.kinds.reduce((n, k) => n + (from[k] ?? 0), 0));
    return (
      <CardChooser
        key={req.reason}
        title={req.take ? 'Prends à la banque' : req.to === null ? 'Défausse' : `Donne à ${view.players[req.to].name}`}
        text={req.reason}
        kinds={req.kinds}
        from={from}
        want={want}
        action={req.take ? 'Prendre' : req.to === null ? 'Défausser' : 'Donner'}
        onDone={(cards) => run({ type: 'respond', cards })}
      />
    );
  }
  if (p?.kind === 'pick' && view.current === me) {
    const who = view.players[p.target].name;
    const hand = view.ck.reveal?.hand;
    if (hand)
      return <CardChooser title={`La main de ${who}`} text="Prends 2 cartes de ton choix." kinds={CARDS} from={hand} want={Math.min(2, resTotal(hand))} action="Prendre" onDone={(cards) => run({ type: 'pickFrom', cards })} />;
    return (
      <Modal title={`Les cartes progrès de ${who}`}>
        <div className="col">
          {(view.ck.reveal?.progress ?? []).map((c, i) => (
            <button key={i} className="btn lg" style={{ height: 'auto', padding: 12, flexDirection: 'column', alignItems: 'flex-start', gap: 2 }} onClick={() => void run({ type: 'pickFrom', progress: i })}>
              <strong>{PROGRESS_LABEL[c]}</strong>
              <span className="muted" style={{ fontSize: 15, whiteSpace: 'normal', textAlign: 'left' }}>
                {PROGRESS_HELP[c]}
              </span>
            </button>
          ))}
        </div>
      </Modal>
    );
  }
  return null;
}

// ───────────────────────── Emplacements possibles ─────────────────────────

/** Villes à fortifier (vide si les trois remparts sont posés). */
export function wallSpots(view: GameView): number[] {
  const me = view.me!;
  const walls = view.ck!.walls.filter((v) => view.buildings[v]?.owner === me);
  return walls.length >= MAX_WALLS ? [] : citiesOf(view, me).filter((v) => !walls.includes(v));
}

/** Chevaliers qui peuvent encore monter ce tour. */
export function promotable(view: GameView): number[] {
  const me = view.me!;
  const ck = view.ck!;
  return knightsOf(ck, me)
    .filter(([, k]) => k.level < 3 && k.promotedOn !== view.turnNumber && knightPiecesLeft(ck, me, (k.level + 1) as 2 | 3) > 0 && (k.level === 1 || ck.levels[me].politics >= 3))
    .map(([v]) => v);
}
