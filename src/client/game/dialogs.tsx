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
import { BUSY_LINE, RAIL_MIN, SMOKE_MAX, SPRING_HAND } from '../../shared/hanami';
import { CLEAR_MIN, POWER_MAX, POWER_PRICE, SMOG_AFTER, SMOG_MAX } from '../../shared/energies';
import { CONVOY_FED, CONVOY_LOAD, CONVOY_STEPS, CROSSING_ROADS, EAST_POINTS } from '../../shared/crossing';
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
    <Modal title={`${inHanami() ? 'Le train arrive !' : "De l'or !"} Choisis ${want} ressource${want > 1 ? 's' : ''}`}>
      <p className="muted" style={{ margin: 0 }}>
        {inHanami() ? 'Tu as posé un rail sur ce trajet : prends la ressource de ton choix à la banque.' : 'Chaque pépite se change contre la ressource de ton choix, prise à la banque.'}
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
  const [give, setGive] = useState<Card | null>(null);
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
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} style={{ marginTop: 3, accentColor: 'var(--accent)' }} />
            <span>
              <strong style={{ fontWeight: 600 }}>Conclure avec le premier qui accepte</strong>
              <span className="faint" style={{ display: 'block', fontSize: 15 }}>
                {auto
                  ? "L'échange se fait dès qu'un joueur accepte, même si tu n'es plus là. Pratique en différé."
                  : 'Tu choisiras toi-même avec qui conclure parmi ceux qui acceptent.'}{' '}
                L'offre reste ouverte jusqu'à la fin de ton tour.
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
            {!resTotal(offerGive) || !resTotal(offerGet) ? 'Choisis ce que tu donnes et veux' : "Proposer l'échange"}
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
            Retirer l'offre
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

const SPACE_RULES: [string, string][] = [
  ['Le but', 'Atteindre {vp} points pendant ton tour. Base 1, station orbitale 2, pirates chassés 1, Grand explorateur 2, Escorte 2, carte point de victoire 1.'],
  ['Mise en place', 'Chacun fonde une base dans un système connu, puis, dans l’ordre inverse, une station orbitale. La station rapporte une ressource de chaque planète voisine et part avec un premier vaisseau.'],
  ['Ton tour', 'Lance les dés : chaque planète portant ce numéro produit 1 ressource par base voisine et 2 par station. Ensuite, vole, construis et échange dans l’ordre que tu veux.'],
  ['Voler', `Un vaisseau avance de ${BASE_RANGE} pas par tour, d’un point lumineux à l’autre. Il survole tout le monde, mais ne s’arrête ni sur un autre vaisseau ni chez un rival. Le trou de ver relie les deux bouts de la carte en 1 pas.`],
  ['Fonder', 'Arrivé entre deux planètes connues et sans pirates, sans base juste à côté, ton vaisseau peut devenir une base. C’est gratuit. Tu as 3 vaisseaux en vol au plus, 7 bases et 4 stations.'],
  ['Explorer', 'Le premier vaisseau qui frôle une nébuleuse dévoile tout le système et rapporte une ressource au choix. Une planète rare produit la ressource de ton choix.'],
  ['Améliorer', `Moteurs : 1 pas de plus par niveau. Boucliers : pour chasser les pirates, il faut un niveau au moins égal à leur force, et un vaisseau à côté. ${MAX_UPGRADE} niveaux chacun.`],
  ['Le 7 et le trou noir', 'Sur un 7, ceux qui ont plus de 7 cartes en défaussent la moitié. Le joueur déplace le trou noir : la planète ne produit plus, et il vole une carte à un voisin. Une patrouille fait de même.'],
  ['Titres', `Grand explorateur : le plus de systèmes habités, à partir de ${EXPLORER_MIN}. Escorte : le plus de patrouilles jouées, à partir de 3. Il faut dépasser pour prendre un titre.`],
];

const HANAMI_RULES: [string, string][] = [
  ['Le but', 'Atteindre {vp} points pendant ton tour. Colonie 1, ville 2, chef de gare 1 par gare, Maître du rail 2, armée la plus puissante 2, carte point de victoire 1.'],
  ['Mise en place', 'Chacun pose une colonie et une route, puis, dans l’ordre inverse, une seconde colonie et une seconde route. La seconde colonie rapporte une ressource de chaque case voisine.'],
  ['Ton tour', 'Lance les dés : chaque case portant ce numéro produit 1 ressource par colonie voisine et 2 par ville. Ensuite, construis et échange dans l’ordre que tu veux.'],
  ['Construire', 'Route : bois + argile. Colonie : bois + argile + laine + riz, à deux intersections au moins de toute autre. Ville : 2 riz + 3 minerai. Carte développement : laine + riz + minerai.'],
  ['Le train', `Une seule ligne, construite par tous. Une fois par tour, pose un rail pour 1 bois + 1 minerai, depuis un bout de la ligne ou une gare ouverte. Il peut franchir la mer entre deux îles.`],
  ['Les gares', 'Quand le rail atteint une gare, tous ceux qui ont posé un rail sur ce trajet gagnent une ressource au choix. Celui qui en a posé le plus devient chef de gare : 1 point. À égalité, le dernier rail posé l’emporte.'],
  ['Prendre le train', `Une colonie au bord d’une gare ouverte échange à 3 contre 1 avec la banque, puis à 2 contre 1 dès que ${BUSY_LINE} gares sont ouvertes. Elle permet aussi de fonder sans route au bord d’une autre gare ouverte.`],
  ['Maître du rail', `Le plus de rails posés, à partir de ${RAIL_MIN} : 2 points. Il remplace la route la plus longue. Il faut dépasser pour prendre le titre.`],
  ['Le volcan', `Chaque 7 fait monter la fumée d’un cran. Au ${SMOKE_MAX}e, c’est l’éruption : les cases voisines du volcan ne produisent plus jusqu’au 7 suivant, puis leur prochaine récolte est doublée. Rien n’est détruit.`],
  ['Le 7 et la brume', `Sur un 7, ceux qui ont plus de 7 cartes en défaussent la moitié. Une colonie au bord d’une source chaude permet d’en garder ${SPRING_HAND}. Le joueur déplace la brume, qui bloque une case, et vole une carte à un voisin.`],
];

const ENERGY_RULES: [string, string][] = [
  ['Le but', 'Atteindre {vp} points pendant ton tour. Colonie 1, ville 2, Ciel clair 2, route la plus longue 2, armée la plus puissante 2, carte point de victoire 1.'],
  ['Mise en place', 'Chacun pose une colonie et une route, puis, dans l’ordre inverse, une seconde colonie et une seconde route. La seconde colonie rapporte une ressource de chaque case voisine.'],
  ['Ton tour', 'Lance les dés : chaque case portant ce numéro produit 1 ressource par colonie voisine et 2 par ville. Ensuite, construis et échange dans l’ordre que tu veux.'],
  ['Construire', 'Route : bois + argile. Colonie : bois + argile + laine + blé, à deux intersections au moins de toute autre. Ville : 2 blé + 3 minerai. Carte développement : laine + blé + minerai.'],
  ['Les centrales', 'Une seule par colonie ou ville. Charbon : bois + argile, 2 courants par tour. Centrale propre : minerai + laine + blé, 1 courant par tour. Au bord de la mer c’est une éolienne, dans les terres des panneaux solaires : l’effet est le même.'],
  ['Le courant', `Tu le reçois au début de ton tour et tu en gardes ${POWER_MAX} au plus. ${POWER_PRICE} courants valent une ressource au choix, autant de fois que tu peux payer.`],
  ['La pollution', `La jauge est commune. Chaque centrale à charbon posée la fait monter de 1. Sur un 7, elle monte encore de 1 par joueur qui a du charbon.`],
  ['La grande marée', `À ${SMOG_MAX}, la mer recouvre une case côtière, celle qu’entourent le plus de centrales à charbon. Elle ne produit plus de toute la partie. La jauge redescend à ${SMOG_AFTER}.`],
  ['Se convertir', 'Pour minerai + laine, une de tes centrales à charbon devient propre et la pollution baisse de 1.'],
  ['Ciel clair', `Le plus de centrales propres, à partir de ${CLEAR_MIN} : 2 points. Il faut dépasser pour prendre le titre.`],
  ['Le 7 et la brume', 'Sur un 7, ceux qui ont plus de 7 cartes en défaussent la moitié. Le joueur déplace la brume, qui bloque une case, et vole une carte à un voisin.'],
];

const CROSSING_RULES: [string, string][] = [
  ['Le but', 'Atteindre {vp} points pendant ton tour. Colonie 1, ville 2, bourg livré 2 si tu es le premier, 1 sinon, Bout du monde 2, route la plus longue 2, armée la plus puissante 2, carte point de victoire 1.'],
  ['Mise en place', 'Tout le monde part de l’ouest. Chacun pose une colonie et une route, puis, dans l’ordre inverse, une seconde colonie et une seconde route. Ton convoi attend devant ta première colonie.'],
  ['Ton tour', 'Lance les dés : chaque case portant ce numéro produit 1 ressource par colonie voisine et 2 par ville. Ensuite, construis, roule et échange dans l’ordre que tu veux.'],
  ['Construire', `Route : 1 bois seulement, et tu en as ${CROSSING_ROADS}. Elle part de ton réseau, ou de l’endroit où se trouve ton convoi. Colonie : bois + argile + laine + blé. Ville : 2 blé + 3 minerai. Carte développement : laine + blé + minerai.`],
  ['Découvrir', 'L’est est sous la brume. La première route qui touche une case la dévoile et rapporte une ressource de cette case.'],
  ['Le convoi', `Il roule sur les routes, les tiennes et celles des autres : ${CONVOY_STEPS} par tour, en une ou plusieurs fois. Pour 1 blé, ${CONVOY_FED} de plus, une fois par tour.`],
  ['Charger', `Le convoi porte ${CONVOY_LOAD} ressources de ta main. On le charge dans une de tes colonies ou villes de l’ouest, ou à un relais : une de tes colonies ou villes au bord d’un bourg.`],
  ['Livrer', 'Chaque bourg attend une ressource précise. Dès que ton convoi le touche avec elle, la livraison est faite. Une seule par bourg et par joueur.'],
  ['Le péage', 'Rouler sur la route d’un autre joueur lui donne une carte, une seule fois par tour et par joueur. Le jeu prend la ressource que tu as en plus grand nombre.'],
  ['Le Bout du monde', `Le premier convoi à toucher la côte est gagne ${EAST_POINTS} points.`],
  ['Le 7 et la brume', 'Sur un 7, ceux qui ont plus de 7 cartes en main en défaussent la moitié ; le chargement du convoi est à l’abri. Le joueur déplace la brume, qui bloque une case, et vole une carte à un voisin.'],
];

/** Brume clémente, dite avec les mots du mode. */
const GentleRule = () => (
  <p style={{ margin: 0 }}>
    <strong>{inSpace() ? 'Trou noir clément' : 'Brume clémente'}.</strong> {inSpace() ? 'Il' : 'Elle'} ne peut pas viser un joueur qui n’a encore que ses points de départ. Si aucune case ne convient, la règle s’efface.
  </p>
);

export function RulesDialog({ config, onClose }: { config: GameView['config']; onClose: () => void }) {
  const quick = config.board === 'small';
  if (inSpace() || inHanami() || inEnergies() || inCrossing())
    return (
      <Modal title={inSpace() ? 'Règles de Constellations' : inHanami() ? 'Règles d’Hanami' : inCrossing() ? 'Règles de la Grande traversée' : 'Règles d’Énergies'} onClose={onClose} wide>
        <div className="rules">
          {(inSpace() ? SPACE_RULES : inHanami() ? HANAMI_RULES : inCrossing() ? CROSSING_RULES : ENERGY_RULES).map(([title, text]) => (
            <p key={title} style={{ margin: 0 }}>
              <strong>{title}.</strong> {text.replace('{vp}', String(config.vpToWin))}
            </p>
          ))}
          {config.gentle && <GentleRule />}
        </div>
      </Modal>
    );
  return (
    <Modal title="Règles de Tanca" onClose={onClose} wide>
      <div className="rules">
        <p style={{ margin: 0 }}>
          Les règles sont celles du jeu de colons classique, en différé : chacun dispose d'un temps limité (24 h par défaut) pour jouer son tour. Passé ce délai, le serveur
          joue à sa place : il lance les dés, défausse au hasard si besoin et passe la main.
        </p>
        <p style={{ margin: 0 }}>
          <strong>Mise en place.</strong> Chacun pose une colonie et une route, puis dans l'ordre inverse {quick ? 'une ville' : 'une seconde colonie'} et une seconde route.{' '}
          {quick ? 'La ville' : 'La seconde colonie'} rapporte une ressource de chaque case voisine.
        </p>
        {config.gentle && <GentleRule />}
        <p style={{ margin: 0 }}>
          <strong>Ton tour.</strong> Lance les dés : chaque case portant ce numéro produit pour les colonies (1) et villes (2) qui la touchent. Ensuite construis, échange avec la
          banque (4:1, 3:1 ou 2:1 avec un port) ou avec les joueurs, puis termine ton tour.
        </p>
        <p style={{ margin: 0 }}>
          <strong>Constructions.</strong> Route : bois + argile. Colonie : bois + argile + laine + blé, à deux intersections au moins de toute autre. Ville : 2 blé + 3 minerai, à la
          place d'une colonie. Carte développement : laine + blé + minerai.
        </p>
        <p style={{ margin: 0 }}>
          <strong>Le 7 et la brume.</strong> Sur un 7, ceux qui ont plus de 7 cartes en défaussent la moitié ; le joueur déplace la brume (le voleur), qui bloque la case, et vole
          une carte à un voisin. Un chevalier fait de même.
        </p>
        <p style={{ margin: 0 }}>
          <strong>Victoire.</strong> {config.vpToWin} points, atteints pendant ton tour : colonie 1, ville 2, route la plus longue (5+) 2, armée la plus
          puissante (3 chevaliers+) 2, carte point de victoire 1.
        </p>
        <p style={{ margin: 0 }}>
          <strong>Grande tablée (5-6 joueurs).</strong> Après chaque tour, chacun à son tour peut construire ou acheter une carte (construction spéciale), sans échanger ni jouer de
          carte.
        </p>
        <p style={{ margin: 0 }}>
          <strong>Archipel.</strong> Navire : bois + laine, posé le long de la mer depuis une colonie ou au bout d'un de tes navires ; une route et un navire ne se relaient que sur
          une de tes colonies. Une fois par tour, tu peux déplacer le navire au bout ouvert d'une ligne (pas celui construit ce tour). Route la plus longue : routes et navires
          comptent ensemble. Sur un 7 ou un chevalier, tu déplaces la brume sur terre ou le corsaire en mer : il vole un joueur dont un navire borde sa case et empêche d'y
          construire ou d'y déplacer des navires. Les rivières d'or donnent une ressource au choix (2 pour une ville). Première colonie sur une nouvelle île : des points en bonus.
          Sous le brouillard, une route ou un navire posé à côté révèle la case ; une terre découverte rapporte sa ressource.
        </p>
        <p style={{ margin: 0 }}>
          <strong>Cités et Remparts : production.</strong> La seconde pièce de départ est une ville. Une ville en forêt, prairie ou montagne donne 1 ressource et 1 marchandise
          (papier, étoffe, pièces) ; en champ ou en colline, 2 ressources. Les marchandises paient les améliorations : le niveau n coûte n marchandises de sa voie. Au niveau 4, le
          premier arrivé fonde une métropole (+2 points) ; un rival peut la prendre en atteignant le niveau 5 avant lui.
        </p>
        <p style={{ margin: 0 }}>
          <strong>Dé événement et cartes progrès.</strong> Une porte de couleur fait piocher ceux dont le niveau dans cette voie est assez haut pour le dé rouge. 4 cartes au plus en
          main, autant de cartes jouées que tu veux par tour, après les dés (l’alchimiste, avant). Elles remplacent les cartes développement et l’armée.
        </p>
        <p style={{ margin: 0 }}>
          <strong>Chevaliers et barbares.</strong> Recruter : laine + minerai, sur tes routes. Activer : 1 blé. Promouvoir : laine + minerai (niveau 3 avec la forteresse). Un
          chevalier actif depuis un tour précédent peut se déplacer, chasser un plus faible ou chasser la brume, puis redevient inactif. Au 7e pas du navire, les barbares attaquent
          avec une force égale au nombre de villes : si les chevaliers actifs ne suffisent pas, ceux qui ont le moins aidé perdent une ville ; sinon, le meilleur défenseur gagne 1
          point. La brume ne bouge pas avant la première attaque. Rempart : 2 argile, +2 cartes permises en main sur un 7. Partie en 13 points.
        </p>
      </div>
    </Modal>
  );
}
