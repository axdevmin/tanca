import { Fragment, useState } from 'react';
import { costsOf, tradeRate } from '../../shared/engine';
import { handLimit } from '../../shared/ck';
import { BASE_RANGE, EXPLORER_MIN, MAX_UPGRADE } from '../../shared/space';
import type { Ack } from '../../shared/api';
import {
  RESOURCES,
  emptyRes,
  resTotal,
  CARDS,
  type Action,
  type Card,
  type DevCard,
  type GameView,
  type ResMap,
  type Resource,
} from '../../shared/types';
import { Cost, Icon, Modal, Stepper, Swatch } from '../ui';
import { inCrossing, inEnergies } from '../skin';
import { devHelp, devName, inHanami, inSpace, label } from '../skin';

type Act = (a: Action) => Promise<Ack>;

/** Cartes en jeu dans cette partie : les marchandises n'existent qu'avec Cités et Remparts. */
const kindsOf = (view: GameView): readonly Card[] => (view.ck ? CARDS : RESOURCES);

export function ResPicker<T extends Card = Resource>({ value, onPick, disabled, kinds, note }: { note?: (r: T) => string; value: T | null; onPick: (r: T) => void; disabled?: (r: T) => boolean; kinds?: readonly T[] }) {
  const list = kinds ?? (RESOURCES as readonly Card[] as readonly T[]);
  return (
    <div className="res-pick" style={list.length === 5 ? undefined : { gridTemplateColumns: `repeat(${Math.min(4, list.length)}, 1fr)` }}>
      {list.map((r) => (
        <button key={r} type="button" aria-pressed={value === r} className={value === r ? 'on' : ''} onClick={() => onPick(r)} disabled={disabled?.(r)}>
          <Swatch r={r} />
          {label(r)}
          {note && <small>{note(r)}</small>}
        </button>
      ))}
    </div>
  );
}

export function DiscardDialog({ view, need, act }: { view: GameView; need: number; act: Act }) {
  const hand = view.players[view.me!].resources!;
  const [pick, setPick] = useState<ResMap>(emptyRes());
  const [err, setErr] = useState('');
  const total = resTotal(pick);
  return (
    <Modal title={`${inSpace() ? 'Trou noir' : 'La brume se lève'} : défausse ${need} cartes`}>
      <p className="muted" style={{ margin: 0 }}>
        Tu as plus de {handLimit(view, view.me!)} cartes en main. Choisis celles que tu rends à la banque.
      </p>
      <div>
        {kindsOf(view).map((r) => (
          <div key={r} className="res-row">
            <Swatch r={r} />
            <span className="grow">
              {label(r)} <span className="faint">({hand[r] ?? 0})</span>
            </span>
            <Stepper what={label(r)} value={pick[r] ?? 0} max={Math.min(hand[r] ?? 0, need - total + (pick[r] ?? 0))} onChange={(n) => setPick({ ...pick, [r]: n })} />
          </div>
        ))}
      </div>
      {err && <div className="error">{err}</div>}
      <button
        className="btn primary lg"
        disabled={total !== need}
        onClick={async () => {
          const r = await act({ type: 'discard', resources: pick });
          if (!r.ok) setErr(r.error ?? 'Erreur');
        }}
      >
        Défausser {total}/{need}
      </button>
    </Modal>
  );
}

/** Archipel : l'or s'échange contre des ressources au choix. */
export function GoldDialog({ view, need, act }: { view: GameView; need: number; act: Act }) {
  const bankTotal = RESOURCES.reduce((n, r) => n + view.bank[r], 0);
  const want = Math.min(need, bankTotal);
  const [pick, setPick] = useState<ResMap>(emptyRes());
  const [err, setErr] = useState('');
  const total = resTotal(pick);
  return (
    <Modal title={`${inHanami() ? 'Le train arrive !' : inSpace() ? 'Système découvert !' : 'De l’or !'} Choisis ${want} ressource${want > 1 ? 's' : ''}`}>
      <p className="muted" style={{ margin: 0 }}>
        {inHanami() ? 'Tu as posé un rail sur ce trajet : prends la ressource de ton choix à la banque.' : inSpace() ? 'Ta découverte rapporte : prends la ressource de ton choix à la banque.' : 'Chaque pépite se change contre la ressource de ton choix, prise à la banque.'}
      </p>
      <div>
        {RESOURCES.map((r) => (
          <div key={r} className="res-row">
            <Swatch r={r} />
            <span className="grow">
              {label(r)} <span className="faint">(banque : {view.bank[r]})</span>
            </span>
            <Stepper what={label(r)} value={pick[r]} max={Math.min(view.bank[r], want - total + pick[r])} onChange={(n) => setPick({ ...pick, [r]: n })} />
          </div>
        ))}
      </div>
      {err && <div className="error">{err}</div>}
      <button
        className="btn primary lg"
        disabled={total !== want}
        onClick={async () => {
          const r = await act({ type: 'pickGold', resources: pick });
          if (!r.ok) setErr(r.error ?? 'Erreur');
        }}
      >
        Prendre {total}/{want}
      </button>
    </Modal>
  );
}

export function VictimDialog({ view, victims, onPick, onClose }: { view: GameView; victims: number[]; onPick: (p: number) => void; onClose: () => void }) {
  return (
    <Modal title="À qui voler une carte ?" onClose={onClose}>
      <div className="col">
        {victims.map((p) => (
          <button key={p} className="btn lg" style={{ justifyContent: 'flex-start' }} onClick={() => onPick(p)}>
            <span className="dot" style={{ background: view.players[p].color }} />
            <span className="grow" style={{ textAlign: 'left' }}>
              {view.players[p].name}
            </span>
            <span className="muted">{view.players[p].resourceCount} cartes</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function TradeDialog({ view, act, onClose, notify, defaultAuto }: { view: GameView; act: Act; onClose: () => void; notify: (m: string, err?: boolean) => void; defaultAuto: boolean }) {
  const [auto, setAuto] = useState(defaultAuto);
  const me = view.me!;
  const hand = view.players[me].resources!;
  const [tab, setTab] = useState<'bank' | 'players'>(() => (view.players.length > 1 && !kindsOf(view).some((r) => (hand[r] ?? 0) >= tradeRate(view, me, r)) ? 'players' : 'bank'));
  // Une seule ressource se troque à la banque : elle est déjà choisie.
  const [give, setGive] = useState<Card | null>(() => {
    const able = kindsOf(view).filter((r) => (hand[r] ?? 0) >= tradeRate(view, me, r));
    return able.length === 1 ? able[0] : null;
  });
  const [get, setGet] = useState<Card | null>(null);
  const [count, setCount] = useState(1);
  const [offerGive, setOfferGive] = useState<ResMap>(emptyRes());
  const [offerGet, setOfferGet] = useState<ResMap>(emptyRes());
  const rate = give ? tradeRate(view, me, give) : 4;
  const maxCount = give ? Math.max(1, Math.floor((hand[give] ?? 0) / rate)) : 1;
  const others = view.players.length - 1;
  const kinds = kindsOf(view);

  return (
    <Modal title="Échanger" onClose={onClose} wide>
      <div className="tabs" style={{ padding: 0 }}>
        <button aria-pressed={tab === 'bank'} className={`tab ${tab === 'bank' ? 'on' : ''}`} onClick={() => setTab('bank')}>
          {inSpace() ? 'Banque' : inHanami() ? 'Banque, ports et gares' : 'Banque et ports'}
        </button>
        <button aria-pressed={tab === 'players'} className={`tab ${tab === 'players' ? 'on' : ''}`} onClick={() => setTab('players')} disabled={others === 0}>
          Avec les joueurs
        </button>
      </div>

      {tab === 'bank' ? (
        <div className="col" style={{ gap: 14 }}>
          <div className="field">
            <span className="legend">Je donne</span>
            <ResPicker note={(r) => `${tradeRate(view, me, r)} pour 1`} kinds={kinds} value={give} onPick={(r) => (setGive(r), setCount(1))} disabled={(r) => (hand[r] ?? 0) < tradeRate(view, me, r)} />
            <span className="faint" style={{ fontSize: 15 }}>
              {kinds.some((r) => (hand[r] ?? 0) >= tradeRate(view, me, r)) ? inSpace() ? '4 cartes identiques contre 1 au choix.' : inHanami() ? 'Un port ou une gare rend l’échange moins cher.' : 'Un port rend l’échange moins cher.' : 'Tu n’as pas assez de cartes identiques pour échanger avec la banque. Essaie avec les joueurs.'}
            </span>
          </div>
          <div className="field">
            <span className="legend">Je reçois</span>
            <ResPicker kinds={kinds} value={get} onPick={setGet} disabled={(r) => r === give || !view.bank[r]} />
          </div>
          <div className="row">
            <span className="grow muted">
              {give && get ? `${rate * count} ${label(give).toLowerCase()} → ${count} ${label(get).toLowerCase()}` : 'Choisis les deux ressources.'}
            </span>
            <Stepper what="nombre d’échanges" value={count} min={1} max={maxCount} onChange={setCount} />
          </div>
          <button
            className="btn primary lg"
            disabled={!give || !get || (hand[give] ?? 0) < rate * count}
            onClick={async () => {
              const r = await act({ type: 'bankTrade', give: give!, get: get!, count });
              if (r.ok) {
                notify('Échange effectué.');
                setGive(null);
                setGet(null);
              } else notify(r.error ?? 'Erreur', true);
            }}
          >
            Échanger avec la banque
          </button>
        </div>
      ) : (
        <div className="col" style={{ gap: 14 }}>
          <div className="trade-grid">
            <span />
            <strong>Je donne</strong>
            <strong>Je veux</strong>
            {kinds.map((r) => (
              <Fragment key={r}>
                <span className="name">
                  <Swatch r={r} />
                  <span>
                    {label(r)} <span className="faint">({hand[r] ?? 0})</span>
                  </span>
                </span>
                <Stepper what={`${label(r)} à donner`} value={offerGive[r] ?? 0} max={offerGet[r] ? 0 : (hand[r] ?? 0)} onChange={(n) => setOfferGive({ ...offerGive, [r]: n })} />
                <Stepper what={`${label(r)} à recevoir`} value={offerGet[r] ?? 0} max={offerGive[r] ? 0 : 9} onChange={(n) => setOfferGet({ ...offerGet, [r]: n })} />
              </Fragment>
            ))}
          </div>
          <label className="row" style={{ gap: 10, cursor: 'pointer', alignItems: 'flex-start' }}>
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} style={{ marginTop: 3 }} />
            <span>
              <strong style={{ fontWeight: 600 }}>Conclure avec le premier qui accepte</strong>
              <span className="faint" style={{ display: 'block', fontSize: 15 }}>
                {auto
                  ? "L’échange se fait dès qu’un joueur accepte, même si tu n’es plus là. Pratique en différé."
                  : 'Tu choisiras toi-même avec qui conclure parmi ceux qui acceptent.'}{' '}
                L’offre reste ouverte jusqu’à la fin de ton tour.
              </span>
            </span>
          </label>
          <button
            className="btn primary lg"
            disabled={!resTotal(offerGive) || !resTotal(offerGet) || kinds.some((r) => offerGive[r] && offerGet[r])}
            onClick={async () => {
              const r = await act({ type: 'offerTrade', give: offerGive, get: offerGet, auto });
              if (r.ok) {
                notify('Offre envoyée.');
                onClose();
              } else notify(r.error ?? 'Erreur', true);
            }}
          >
            {!resTotal(offerGive) || !resTotal(offerGet) ? 'Choisis ce que tu donnes et veux' : "Proposer l’échange"}
          </button>
        </div>
      )}
    </Modal>
  );
}

export function OfferPanel({ view, act, notify }: { view: GameView; act: Act; notify: (m: string, err?: boolean) => void }) {
  const t = view.trade;
  if (!t || view.me === null) return null;
  const me = view.me;
  const from = view.players[t.from];
  const mine = t.from === me;
  const hand = view.players[me].resources!;
  const canAccept = CARDS.every((r) => (hand[r] ?? 0) >= (t.get[r] ?? 0));
  const run = async (a: Action) => {
    const r = await act(a);
    if (!r.ok) notify(r.error ?? 'Erreur', true);
  };
  return (
    <div className="offer">
      <div className="row" style={{ fontSize: 15 }}>
        <span className="dot" style={{ background: from.color }} />
        <strong className="grow">{mine ? 'Ton offre' : `Offre de ${from.name}`}</strong>
        {t.auto && <span className="chip">au premier qui accepte</span>}
      </div>
      <div className="row" style={{ fontSize: 15 }}>
        <span className="muted">{mine ? 'Tu donnes' : 'Tu reçois'}</span>
        <Cost cost={t.give} />
      </div>
      <div className="row" style={{ fontSize: 15 }}>
        <span className="muted">{mine ? 'Tu demandes' : 'Tu donnes'}</span>
        <Cost cost={t.get} />
      </div>
      {mine ? (
        <div className="col" style={{ gap: 6 }}>
          {view.players.map((p, i) =>
            i === me ? null : (
              <div key={i} className="row" style={{ fontSize: 15 }}>
                <span className="dot" style={{ background: p.color }} />
                <span className="grow">{p.name}</span>
                {t.responses[i] === true ? (
                  <button className="btn sm primary" onClick={() => run({ type: 'confirmTrade', with: i })}>
                    Conclure
                  </button>
                ) : t.responses[i] === false ? (
                  <span className="faint">refuse</span>
                ) : (
                  <span className="faint">pas encore répondu</span>
                )}
              </div>
            ),
          )}
          <button className="btn sm ghost" onClick={() => run({ type: 'cancelTrade' })}>
            Retirer l’offre
          </button>
        </div>
      ) : (
        <div className="row">
          {t.responses[me] === undefined && !canAccept && <span className="faint grow">Il te manque des cartes.</span>}
          {t.responses[me] !== undefined && <span className="faint grow">{t.responses[me] ? 'Tu as accepté.' : 'Tu as refusé.'}</span>}
          <button className="btn sm" onClick={() => run({ type: 'respondTrade', accept: false })}>
            Refuser
          </button>
          <button className="btn sm primary" disabled={!canAccept} onClick={() => run({ type: 'respondTrade', accept: true })} title={canAccept ? '' : 'Tu n’as pas les ressources demandées'}>
            Accepter
          </button>
        </div>
      )}
    </div>
  );
}

export function DevCardsPanel({ view, act, notify, onClose, canAct }: { view: GameView; act: Act; notify: (m: string, err?: boolean) => void; onClose: () => void; canAct: boolean }) {
  const me = view.me;
  const [picking, setPicking] = useState<null | 'yearOfPlenty' | 'monopoly'>(null);
  const [yop, setYop] = useState<Resource[]>([]);
  if (me === null) return null;
  const cards = view.players[me].dev ?? [];
  const groups = new Map<DevCard, { total: number; playable: number }>();
  for (const c of cards) {
    const g = groups.get(c.card) ?? { total: 0, playable: 0 };
    g.total++;
    if (c.boughtOnTurn < view.turnNumber) g.playable++;
    groups.set(c.card, g);
  }
  const canPlay = canAct && view.phase === 'main' && !view.specialBuild && !view.devPlayedThisTurn && !view.pending;
  const play = async (a: Action) => {
    const r = await act(a);
    if (r.ok) {
      setPicking(null);
      onClose();
    } else notify(r.error ?? 'Erreur', true);
  };
  const hand = view.players[me].resources!;
  const affordable = RESOURCES.every((r) => hand[r] >= (costsOf(view).dev[r] ?? 0));

  return (
    <div className="floating popover">
      <div className="row">
        <h2 className="grow" >
          {inSpace() ? 'Cartes mission' : 'Cartes développement'}
        </h2>
        <button className="btn ghost icon sm" onClick={onClose} aria-label="Fermer">
          <Icon name="x" size={18} />
        </button>
      </div>
      {cards.length === 0 && <span className="muted">Aucune carte. Une carte coûte {RESOURCES.filter((r) => costsOf(view).dev[r]).map((r) => `1 ${label(r).toLowerCase()}`).join(', ')}.</span>}
      {[...groups.entries()].map(([card, g]) => (
        <div key={card} className="dev-card">
          <div className="grow">
            <div style={{ fontWeight: 600 }}>
              {devName(card)} {g.total > 1 && <span className="faint">×{g.total}</span>}
            </div>
            <div className="muted" style={{ fontSize: 15 }}>
              {devHelp(card)}
            </div>
          </div>
          {card !== 'victory' && (
            <button
              className="btn sm"
              disabled={!canPlay || g.playable === 0}
              title={g.playable === 0 ? 'Achetée ce tour-ci' : ''}
              onClick={() => (card === 'yearOfPlenty' || card === 'monopoly' ? setPicking(card) : play({ type: 'playDev', card }))}
            >
              Jouer
            </button>
          )}
        </div>
      ))}
      <div className="row faint" style={{ fontSize: 15 }}>
        <span className="grow">Pioche : {view.devDeckCount} cartes</span>
        <button className="btn sm" disabled={!canAct || !view.rolled || !!view.pending || !affordable || view.devDeckCount === 0} onClick={() => act({ type: 'buyDev' }).then((r) => !r.ok && notify(r.error ?? 'Erreur', true))}>
          Acheter <Cost cost={costsOf(view).dev} />
        </button>
      </div>

      {picking === 'monopoly' && (
        <Modal title="Monopole" onClose={() => setPicking(null)}>
          <p className="muted" style={{ margin: 0 }}>
            Tous les autres joueurs te donnent leurs cartes de cette ressource.
          </p>
          <ResPicker<Resource> value={null} onPick={(r) => play({ type: 'playDev', card: 'monopoly', resource: r })} />
        </Modal>
      )}
      {picking === 'yearOfPlenty' && (
        <Modal title={`${devName('yearOfPlenty')} : choisis deux ressources`} onClose={() => setPicking(null)}>
          <ResPicker<Resource> value={null} onPick={(r) => setYop((y) => [...y, r].slice(-2))} disabled={(r) => view.bank[r] === 0} />
          <div className="row">
            <span className="grow muted">{yop.length ? yop.map((r) => label(r)).join(' + ') : 'Aucune sélection'}</span>
            <button className="btn sm ghost" onClick={() => setYop([])}>
              Effacer
            </button>
          </div>
          <button className="btn primary" disabled={yop.length !== 2} onClick={() => play({ type: 'playDev', card: 'yearOfPlenty', resources: yop })}>
            Prendre
          </button>
        </Modal>
      )}
    </div>
  );
}

export function StatsPanel({ view, onClose }: { view: GameView; onClose: () => void }) {
  const hist = view.diceHistory.slice(2, 13);
  const max = Math.max(1, ...hist);
  const total = hist.reduce((a, b) => a + b, 0);
  return (
    <div className="floating popover">
      <div className="row">
        <h2 className="grow" >
          Lancers de dés
        </h2>
        <button className="btn ghost icon sm" onClick={onClose} aria-label="Fermer">
          <Icon name="x" size={18} />
        </button>
      </div>
      <div className="hist" role="img" aria-label="Répartition des lancers">
        {hist.map((n, i) => (
          <div key={i}>
            <span>{n || ''}</span>
            <div className={`bar ${i + 2 === 6 || i + 2 === 8 ? 'hot' : ''}`} style={{ height: `${(n / max) * 80}%` }} />
            <span>{i + 2}</span>
          </div>
        ))}
      </div>
      <span className="faint" style={{ fontSize: 15 }}>
        {total} lancers · banque : {kindsOf(view).map((r) => `${label(r)} ${view.bank[r] ?? 0}`).join(', ')}
      </span>
    </div>
  );
}

