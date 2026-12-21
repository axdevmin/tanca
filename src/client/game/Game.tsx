import { enablePush, localNotify, pushSupport } from '../pwa';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Ack, ChatMessage, RoomSummary, StatePayload } from '../../shared/api';
import { COSTS, movableShips, robberVictims, shipAllowed, validCities, validRoads, validSettlements, validShips, waitingOn } from '../../shared/engine';
import { isLand, isSea } from '../../shared/scenarios';
import { CARDS, RESOURCE_LABEL, RESOURCES, TERRAIN_LABEL, type Action, type GameView, type ResMap } from '../../shared/types';
import { ago, creds, navigate, remaining, turnLabel } from '../api';
import { BOT_LEVEL_LABEL } from '../../shared/bots';
import { Cost, Icon, Logo, Modal, Swatch } from '../ui';
import { RecoverSeat, ShareButton } from '../pages/Room';
import { BoardView, type Mode } from './board3d';
import { CK_COSTS, canAct, knightMoves, knightPiecesLeft, knightsOf, knightSpots } from '../../shared/ck';
import { BarbarianTrack, CityPanel, CkDialogs, CkPlayerMeta, boardRequest, ProgressPanel, promotable, wallSpots, type BoardPick } from './ck';
import { DevCardsPanel, DiscardDialog, GoldDialog, OfferPanel, RulesDialog, StatsPanel, TradeDialog, VictimDialog } from './dialogs';

type Act = (a: Action) => Promise<Ack>;
type BuildKind = 'road' | 'settlement' | 'city' | 'ship' | 'moveShip';

interface Props {
  room: RoomSummary;
  payload: StatePayload;
  chat: ChatMessage[];
  act: Act;
  say: (t: string) => Promise<Ack>;
  connected: boolean;
  pause: (paused: boolean) => Promise<Ack>;
}

function afford(hand: ResMap | null, cost: Partial<ResMap>) {
  return !!hand && CARDS.every((r) => (hand[r] ?? 0) >= (cost[r] ?? 0));
}

export function Game({ room, payload, chat, act, pause, say, connected }: Props) {
  const view = payload.view;
  const me = view.me;
  const meP = me !== null ? view.players[me] : null;
  const hand = meP?.resources ?? null;
  const myTurn = me !== null && view.current === me && view.phase !== 'ended';
  const waiting = waitingOn(view);

  const [build, setBuild] = useState<BuildKind | null>(null);
  const [panel, setPanel] = useState<null | 'cards' | 'city' | 'stats'>(null);
  const [modal, setModal] = useState<null | 'trade' | 'rules'>(null);
  const [victims, setVictims] = useState<{ tile: number; list: number[] } | null>(null);
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);
  const [selectedTile, setSelectedTile] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);
  const [bumped, setBumped] = useState<Set<string>>(new Set());
  const [recover, setRecover] = useState<number | null>(null);
  /** Navire choisi pour un déplacement. */
  const [moveFrom, setMoveFrom] = useState<number | null>(null);
  /** Cités et Remparts : choix en cours sur le plateau (chevalier, rempart, carte). */
  const [pick, setPick] = useState<BoardPick | null>(null);

  const notify = (text: string, err = false) => {
    setToast({ text, err });
    window.clearTimeout((notify as unknown as { t?: number }).t);
    (notify as unknown as { t?: number }).t = window.setTimeout(() => setToast(null), 3200);
  };
  const run = async (a: Action) => {
    const r = await act(a);
    if (!r.ok) notify(r.error ?? 'Action refusée.', true);
    return r.ok;
  };

  // ───── Plateau 3D ─────
  const boardEl = useRef<HTMLDivElement>(null);
  const boardView = useRef<BoardView | null>(null);
  const handlers = useRef({ onVertex: (_: number) => {}, onEdge: (_: number) => {}, onTile: (_: number) => {} });

  useEffect(() => {
    const bv = new BoardView(boardEl.current!, {
      onVertex: (id) => handlers.current.onVertex(id),
      onEdge: (id) => handlers.current.onEdge(id),
      onTile: (id) => handlers.current.onTile(id),
    });
    bv.onSelectTile = setSelectedTile;
    boardView.current = bv;
    return () => bv.dispose();
  }, []);

  // Mode de pose selon la situation.
  // Une réponse attendue de moi peut se jouer sur le plateau, même hors de mon tour.
  const request = view.pending?.kind === 'respond' && me !== null ? view.pending.requests[me] : undefined;
  const boardPick: BoardPick | null = useMemo(() => {
    const onBoard = boardRequest(request);
    if (onBoard)
      return { title: onBoard.reason, kind: 'vertex', high: onBoard.ctx !== 'displace', options: onBoard.options.map((o) => o.id), onPick: (id) => void run({ type: 'respond', option: id }) };
    if (view.pending?.kind === 'placeKnight' && myTurn && me !== null)
      return { title: 'Place le chevalier déserteur sur tes routes', kind: 'vertex', options: knightSpots(view, me), onPick: (id) => void run({ type: 'placeKnight', vertex: id }) };
    return pick;
  }, [view, me, myTurn, request, pick]);

  const mode: Mode = useMemo(() => {
    if (boardPick)
      return boardPick.kind === 'vertex'
        ? { kind: 'vertex', vertices: boardPick.options, high: boardPick.high }
        : boardPick.kind === 'edge'
          ? { kind: 'road', edges: boardPick.options }
          : { kind: 'robber', tiles: boardPick.options };
    if (!myTurn || me === null) return { kind: 'none' };
    if (view.pending?.kind === 'gold') return { kind: 'none' };
    if (view.phase === 'setup') {
      return view.setup?.need === 'settlement'
        ? { kind: 'settlement', vertices: validSettlements(view, me) }
        : { kind: 'road', edges: validRoads(view, me), shipEdges: validShips(view, me) };
    }
    const p = view.pending;
    if (p?.kind === 'robber') {
      const pirate = view.pirate !== null && view.pirate !== undefined;
      return {
        kind: 'robber',
        tiles: view.board.tiles.filter((t) => (isLand(t) && t.id !== view.robber) || (pirate && isSea(t) && t.id !== view.pirate)).map((t) => t.id),
      };
    }
    if (p?.kind === 'roadBuilding') return { kind: 'road', edges: meP!.roadsLeft > 0 ? validRoads(view, me) : [], shipEdges: meP!.shipsLeft > 0 ? validShips(view, me) : [] };
    if (p || !view.rolled || !build) return { kind: 'none' };
    if (build === 'road') return { kind: 'road', edges: validRoads(view, me) };
    if (build === 'ship') return { kind: 'road', edges: [], shipEdges: validShips(view, me) };
    if (build === 'moveShip') {
      if (moveFrom === null) return { kind: 'road', edges: movableShips(view, me) };
      return { kind: 'road', edges: [], shipEdges: view.board.edges.map((e) => e.id).filter((e) => e !== moveFrom && shipAllowed(view, me, e, moveFrom)) };
    }
    if (build === 'settlement') return { kind: 'settlement', vertices: validSettlements(view, me) };
    return { kind: 'city', vertices: validCities(view, me) };
  }, [view, me, myTurn, build, moveFrom, boardPick]);

  useEffect(() => {
    if (build !== 'moveShip') setMoveFrom(null);
  }, [build]);

  useEffect(() => {
    const bv = boardView.current!;
    bv.sync(view);
    bv.playEvents(payload.events, view);
  }, [payload]);

  useEffect(() => {
    boardView.current?.setMode(mode, meP?.color === '#f7f3ea' ? '#e3b565' : (meP?.color ?? '#e3b565'));
  }, [mode, meP?.color]);

  // Fin d'un mode de construction quand il n'a plus de sens.
  useEffect(() => {
    if (!myTurn || view.pending) {
      setBuild(null);
      setPick(null);
    }
  }, [myTurn, view.pending]);
  useEffect(() => {
    if (build) setPick(null);
  }, [build]);

  handlers.current = {
    onVertex: async (id) => {
      if (boardPick) return void (boardPick.options.includes(id) && boardPick.onPick(id));
      if (mode.kind === 'settlement') {
        if (await run({ type: 'placeSettlement', vertex: id })) setBuild(null);
      } else if (mode.kind === 'city') {
        if (await run({ type: 'buildCity', vertex: id })) setBuild(null);
      }
    },
    onEdge: async (id) => {
      if (boardPick) return void (boardPick.options.includes(id) && boardPick.onPick(id));
      if (mode.kind !== 'road') return;
      if (build === 'moveShip') {
        if (moveFrom === null) return setMoveFrom(id);
        if (await run({ type: 'moveShip', from: moveFrom, to: id })) setBuild(null);
        return;
      }
      // Une arête côtière accepte route ou navire : la route l'emporte, sauf en mode navire.
      const asShip = build === 'ship' || (!mode.edges.includes(id) && (mode.shipEdges ?? []).includes(id));
      const ok = await run(asShip ? { type: 'placeShip', edge: id } : { type: 'placeRoad', edge: id });
      if (ok && view.phase === 'main' && !view.pending) setBuild(null);
    },
    onTile: (tile) => {
      if (boardPick) return void (boardPick.options.includes(tile) && boardPick.onPick(tile));
      if (mode.kind !== 'robber' || me === null) return;
      const list = robberVictims(view, tile, me);
      // L'évêque vole tous les voisins : personne à choisir.
      const bishop = view.pending?.kind === 'robber' && view.pending.reason === 'bishop';
      if (list.length <= 1 || bishop) run({ type: 'moveRobber', tile, victim: list[0] ?? null });
      else setVictims({ tile, list });
    },
  };

  // ───── Animations d'interface liées aux événements ─────
  useEffect(() => {
    for (const ev of payload.events) {
      if (ev.type === 'roll') {
        setRolling(true);
        setTimeout(() => setRolling(false), 600);
      }
      if (ev.type === 'produce' && me !== null && ev.gains[me]) {
        const keys = new Set(Object.keys(ev.gains[me]));
        setBumped(keys);
        setTimeout(() => setBumped(new Set()), 1200);
      }
      if (ev.type === 'robber' && ev.victim === me && me !== null) notify(`${view.players[ev.player].name} t'a volé une carte.`);
    }
  }, [payload]);

  // ───── Notifications « c'est à toi » ─────
  const myCall = me !== null && waiting.includes(me);
  const prevCall = useRef(myCall);
  useEffect(() => {
    document.title = myCall ? '● À toi — Tanca' : `${room.name} — Tanca`;
    // Sans push (navigateur trop ancien), on prévient depuis l'onglet ouvert.
    if (myCall && !prevCall.current && document.hidden && pushSupport() === 'no' && 'Notification' in window && Notification.permission === 'granted') {
      void localNotify(room.name, "C'est à toi de jouer.", room.id);
    }
    prevCall.current = myCall;
  }, [myCall, room.name]);

  // ───── Horloge ─────
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), room.mode === 'live' ? 1000 : 15000);
    return () => clearInterval(t);
  }, [room.mode]);
  const live = room.mode === 'live';
  const paused = view.paused ?? null;
  const left = view.deadline - (paused ? paused.at : now);
  const togglePause = () => void pause(!paused).then((r) => !r.ok && notify(r.error ?? 'Impossible.', true));

  // ───── Textes d'état ─────
  const status = useMemo(() => {
    if (view.phase === 'ended') return `${view.players[view.winner!].name} a gagné la partie !`;
    const p = view.pending;
    if (boardPick) return boardPick.title;
    if (p?.kind === 'respond') {
      if (request) return request.reason;
      return `On attend la réponse de ${waiting.map((i) => view.players[i].name).join(', ')}.`;
    }
    if (p?.kind === 'pick' && myTurn) return 'Choisis ce que tu prends';
    if (p?.kind === 'gold') {
      if (me !== null && p.amounts[me] !== undefined) return "Choisis tes ressources contre l'or";
      return `On attend le choix de l'or de ${Object.keys(p.amounts).map((i) => view.players[Number(i)].name).join(', ')}.`;
    }
    if (p?.kind === 'discard') {
      if (me !== null && p.amounts[me] !== undefined) return `Défausse ${p.amounts[me]} cartes.`;
      return `On attend la défausse de ${Object.keys(p.amounts).map((i) => view.players[Number(i)].name).join(', ')}.`;
    }
    const cur = view.players[view.current].name;
    if (view.specialBuild) {
      if (!myTurn) return `Construction spéciale : ${cur} construit`;
      if (build === 'road') return 'Choisis où poser ta route';
      if (build === 'settlement') return 'Choisis où fonder ta colonie';
      if (build === 'city') return 'Choisis la colonie à agrandir';
      return 'Construction spéciale : construis ou passe';
    }
    if (!myTurn) return `Au tour de ${cur}`;
    if (view.phase === 'setup') {
      const n = view.setup?.round === 1 ? 'première' : 'seconde';
      if (view.ck && view.setup?.round === 2 && view.setup.need === 'settlement') return 'Pose ta ville de départ';
      return view.setup?.need === 'settlement' ? `Pose ta ${n} colonie` : 'Pose une route qui part de cette colonie';
    }
    if (p?.kind === 'robber') return view.pirate !== null && view.pirate !== undefined ? 'Déplace la brume (sur terre) ou le corsaire (en mer)' : 'Choisis la case où déplacer la brume';
    if (p?.kind === 'roadBuilding') return `Pose ${view.ships ? 'ta route ou ton navire gratuit' : 'ta route gratuite'} (${p.remaining} restante${p.remaining > 1 ? 's' : ''})`;
    if (!view.rolled) return "C'est ton tour : lance les dés";
    if (build === 'road') return 'Choisis où poser ta route';
    if (build === 'ship') return 'Choisis où mettre ton navire à l’eau';
    if (build === 'moveShip') return moveFrom === null ? 'Choisis le navire à déplacer (bout de ligne)' : 'Choisis sa nouvelle place';
    if (build === 'settlement') return mode.kind === 'settlement' && mode.vertices.length === 0 ? 'Aucun emplacement : prolonge d’abord tes routes' : 'Choisis où fonder ta colonie';
    if (build === 'city') return 'Choisis la colonie à agrandir';
    return 'Construis, échange ou termine ton tour';
  }, [view, me, myTurn, build, mode, boardPick]);

  const canBuild = myTurn && view.phase === 'main' && view.rolled && !view.pending;
  const pieces = meP;
  const cityCost = view.ck?.turn.medicine && !afford(hand, COSTS.city) ? CK_COSTS.medicineCity : COSTS.city;
  const buildItems: { kind: BuildKind | 'dev'; label: string; cost: Partial<ResMap>; ok: boolean; left?: number }[] = [
    { kind: 'road', label: 'Route', cost: COSTS.road, ok: afford(hand, COSTS.road) && (pieces?.roadsLeft ?? 0) > 0 && me !== null && validRoads(view, me).length > 0, left: pieces?.roadsLeft },
    { kind: 'settlement', label: 'Colonie', cost: COSTS.settlement, ok: afford(hand, COSTS.settlement) && (pieces?.settlementsLeft ?? 0) > 0, left: pieces?.settlementsLeft },
    { kind: 'city', label: 'Ville', cost: view.ck?.turn.medicine ? CK_COSTS.medicineCity : COSTS.city, ok: afford(hand, cityCost) && (pieces?.citiesLeft ?? 0) > 0 && me !== null && validCities(view, me).length > 0, left: pieces?.citiesLeft },
    ...(view.ships
      ? [
          { kind: 'ship' as const, label: 'Navire', cost: COSTS.ship, ok: afford(hand, COSTS.ship) && (pieces?.shipsLeft ?? 0) > 0 && me !== null && validShips(view, me).length > 0, left: pieces?.shipsLeft },
        ]
      : []),
    ...(view.ck ? [] : [{ kind: 'dev' as const, label: 'Carte développement', cost: COSTS.dev, ok: afford(hand, COSTS.dev) && view.devDeckCount > 0 }]),
    ...(view.ships && !view.specialBuild
      ? [{ kind: 'moveShip' as const, label: 'Déplacer un navire', cost: {}, ok: me !== null && movableShips(view, me).length > 0 }]
      : []),
  ];
  const [menu, setMenu] = useState(false);
  const ckItems = view.ck && me !== null ? knightItems(view, me, hand, run, setPick) : [];

  const discardNeed = view.pending?.kind === 'discard' && me !== null ? view.pending.amounts[me] : undefined;
  const goldNeed = view.pending?.kind === 'gold' && me !== null ? view.pending.amounts[me] : undefined;
  const tile = selectedTile !== null ? view.board.tiles[selectedTile] : null;
  const myCred = creds.seat(room.id);

  return (
    <div className="game">
      <header className="g-top">
        <button className="btn ghost icon" onClick={() => navigate('/')} aria-label="Retour au hall">
          <Icon name="back" />
        </button>
        <Logo size={26} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="title" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {room.name}
          </div>
          <div className="faint" style={{ fontSize: 12.5, marginTop: -2 }}>
            {view.phase === 'setup' ? 'Mise en place' : `Tour ${view.turnNumber}`} · {turnLabel(room)} · {room.vp} points{!connected && ' · reconnexion…'}
          </div>
        </div>
        {me === null && <span className="chip">Spectateur</span>}
        {live && me !== null && view.phase !== 'ended' && (
          <button className="btn ghost icon" onClick={togglePause} aria-label={paused ? 'Reprendre la partie' : 'Mettre en pause'} title={paused ? 'Reprendre' : 'Pause'}>
            <Icon name={paused ? 'play' : 'pause'} />
          </button>
        )}
        <button className="btn ghost icon" onClick={() => setModal('rules')} aria-label="Règles">
          <Icon name="rules" />
        </button>
        {me !== null && (pushSupport() === 'install' || ('Notification' in window && Notification.permission === 'default')) && (
          <button
            className="btn ghost icon"
            onClick={async () => {
              if (pushSupport() === 'install') return notify('Pour les notifications sur iPhone, ajoute Tanca à l’écran d’accueil (Partager, puis « Sur l’écran d’accueil ») et ouvre-la depuis là.');
              const ok = pushSupport() === 'ok' ? await enablePush(room.id) : (await Notification.requestPermission()) === 'granted';
              notify(ok ? 'Notifications activées : tu seras prévenu quand ce sera ton tour.' : 'Notifications refusées. Tu peux les autoriser dans les réglages du navigateur.');
              setNow(Date.now());
            }}
            aria-label="Activer les notifications"
            title="Être prévenu quand c'est mon tour"
          >
            <Icon name="bell" />
          </button>
        )}
      </header>

      <main className="g-board">
        <div className="canvas" ref={boardEl} />
        {paused && (
          <div className="paused-veil">
            <div>
              <h2>Partie en pause</h2>
              <span className="muted">Mise en pause par {view.players[paused.by].name}. Le chrono et les bots attendent.</span>
              {me !== null && (
                <button className="btn primary lg" onClick={togglePause}>
                  Reprendre la partie
                </button>
              )}
            </div>
          </div>
        )}
        <div className="floating tools">
          <button className="tool" onClick={() => boardView.current?.resetCamera()} aria-label="Recentrer le plateau" title="Recentrer">
            <Icon name="board" />
          </button>
          {me !== null && (
            <button className={`tool ${panel === 'cards' ? 'on' : ''}`} onClick={() => setPanel(panel === 'cards' ? null : 'cards')} aria-label={view.ck ? 'Cartes progrès' : 'Cartes développement'} title="Cartes">
              <Icon name="cards" />
              {(view.ck ? meP!.progressCount : meP!.devCount) > 0 && <span className="badge">{view.ck ? meP!.progressCount : meP!.devCount}</span>}
            </button>
          )}
          {me !== null && view.ck && (
            <button className={`tool ${panel === 'city' ? 'on' : ''}`} onClick={() => setPanel(panel === 'city' ? null : 'city')} aria-label="Améliorations de ville" title="Améliorations">
              <Icon name="city" />
            </button>
          )}
          <button className={`tool ${panel === 'stats' ? 'on' : ''}`} onClick={() => setPanel(panel === 'stats' ? null : 'stats')} aria-label="Statistiques" title="Statistiques">
            <Icon name="stats" />
          </button>
        </div>
        <div className={`floating status-chip ${myCall ? 'mine' : ''}`} aria-live="polite">
          {myCall && <span className="dot" style={{ background: 'var(--accent)' }} />}
          {status}
          {(build || pick) && (
            <button className="btn sm ghost" onClick={() => (setBuild(null), setPick(null))}>
              Annuler
            </button>
          )}
          {view.pending?.kind === 'placeKnight' && myTurn && (
            <button className="btn sm ghost" onClick={() => run({ type: 'placeKnight', vertex: null })}>
              Renoncer
            </button>
          )}
        </div>
        {tile && (
          <div className="floating tile-info">
            <strong>{TERRAIN_LABEL[tile.terrain]}</strong>
            {tile.number && (
              <span className="muted">
                {' '}
                · {tile.number} · {6 - Math.abs(7 - tile.number)}/36
              </span>
            )}
            {tile.id === view.robber && <span className="muted"> · sous la brume</span>}
          </div>
        )}
        {panel === 'cards' && view.ck && me !== null && <ProgressPanel view={view} run={run} notify={notify} pick={setPick} onClose={() => setPanel(null)} myTurn={myTurn} />}
        {panel === 'city' && view.ck && me !== null && <CityPanel view={view} run={run} canAct={canBuild} onClose={() => setPanel(null)} />}
        {panel === 'cards' && !view.ck && <DevCardsPanel view={view} act={act} notify={notify} onClose={() => setPanel(null)} canAct={myTurn} />}
        {panel === 'stats' && <StatsPanel view={view} onClose={() => setPanel(null)} />}
      </main>

      <section className="g-hand">
        {hand ? (
          <div className={`hand-res ${view.ck ? 'ck' : ''}`} aria-label="Ta main">
            {(view.ck ? CARDS : RESOURCES).map((r) => (
              <div key={r} className={`res-card ${hand[r] ? '' : 'zero'} ${bumped.has(r) ? 'bump' : ''}`}>
                <span className="lbl">
                  <Swatch r={r} />
                  {RESOURCE_LABEL[r]}
                </span>
                <span className="n">{hand[r] ?? 0}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="row">
            <span className="muted">Tu regardes la partie.</span>
            {view.players.filter((p) => !room.seats.find((x) => x.idx === p.seat)?.bot).map((p) => (
              <button key={p.seat} className="btn sm" onClick={() => setRecover(p.seat)}>
                Je suis {p.name}
              </button>
            ))}
          </div>
        )}

        <div className="hand-actions">
          <Dice dice={view.dice} rolling={rolling} />
          {view.fateCount !== null && view.fateCount !== undefined && (
            <span className="faint" style={{ fontSize: 12.5 }} title="Paquet du destin : cartes restantes avant de rebattre (au plus tard)">
              {view.fateCount} cartes
            </span>
          )}
          {myTurn && view.phase === 'main' && !view.rolled && !view.pending && (
            <button className="btn primary lg" onClick={() => run({ type: 'roll' })}>
              {view.fateCount !== null && view.fateCount !== undefined ? 'Tirer une carte' : 'Lancer les dés'}
            </button>
          )}
          {myTurn && view.phase === 'main' && view.rolled && (
            <>
              <div className="menu-wrap">
                <button className={`btn lg ${build ? 'primary' : ''}`} disabled={!canBuild} onClick={() => setMenu(!menu)} aria-expanded={menu}>
                  Construire <Icon name="chevron" size={18} />
                </button>
                {menu && (
                  <div className="menu tall" role="menu" onMouseLeave={() => setMenu(false)}>
                    {buildItems.map((b) => (
                      <button
                        key={b.kind}
                        className="menu-item"
                        role="menuitem"
                        disabled={!b.ok}
                        onClick={() => {
                          setMenu(false);
                          if (b.kind === 'dev') run({ type: 'buyDev' }).then((ok) => ok && notify('Carte achetée : regarde tes cartes.'));
                          else setBuild(b.kind);
                        }}
                      >
                        <span>
                          {b.label}
                          {b.left !== undefined && <span className="faint"> · {b.left} en réserve</span>}
                        </span>
                        <Cost cost={b.cost} />
                      </button>
                    ))}
                    {ckItems.map((b) => (
                      <button key={b.label} className="menu-item" role="menuitem" disabled={!b.ok} title={b.hint} onClick={() => (setMenu(false), setBuild(null), b.go())}>
                        <span>
                          {b.label}
                          {b.note && <span className="faint"> · {b.note}</span>}
                        </span>
                        <Cost cost={b.cost} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {!view.specialBuild && (
                <button className="btn lg" disabled={!canBuild} onClick={() => setModal('trade')}>
                  Échanger
                </button>
              )}
              <button className="btn lg" disabled={!!view.pending} onClick={() => run({ type: 'endTurn' }).then(() => setBuild(null))}>
                {view.specialBuild ? 'Passer' : 'Fin du tour'}
              </button>
            </>
          )}
        </div>
      </section>

      <aside className="g-side">
        <div className="side-section">
          {view.phase === 'ended' ? (
            <>
              <span style={{ color: 'var(--accent)', fontWeight: 600, fontSize: 14 }}>Partie terminée</span>
              <div className="timer-big" style={{ fontSize: 28 }}>
                {view.players[view.winner!].name} gagne
              </div>
            </>
          ) : (
            <>
              <span style={{ color: myCall ? 'var(--accent)' : 'var(--text-2)', fontWeight: 600, fontSize: 14 }}>
                {paused ? 'En pause' : myCall ? "C'est à toi" : `On attend ${waiting.map((i) => view.players[i].name).join(', ')}`}
              </span>
              <div className="timer-big" style={live && !paused && left < 15000 ? { color: 'var(--danger)' } : undefined}>
                {remaining(left, live)}
              </div>
              <span className="muted" style={{ fontSize: 13.5 }}>
                {paused ? 'restantes à la reprise' : live ? 'avant le passage au joueur suivant' : 'restantes avant le jeu automatique'}
              </span>
              <div className="progress">
                <div style={{ width: `${Math.max(0, Math.min(100, (left / view.config.turnMs) * 100))}%` }} />
              </div>
            </>
          )}
        </div>

        <div className="side-section">
          <h2>Joueurs</h2>
          <div className="col" style={{ gap: 2 }}>
            {view.players.map((p, i) => {
              const seat = room.seats.find((s) => s.idx === p.seat);
              const active = waiting.includes(i);
              return (
                <div key={i} className={`player ${active ? 'active' : ''}`}>
                  <span className="dot" style={{ background: p.color, width: 14, height: 14 }} />
                  <div className="grow">
                    <div className="row" style={{ gap: 6, fontWeight: 600 }}>
                      {p.name}
                      {i === me && <span className="faint" style={{ fontWeight: 400 }}>(toi)</span>}
                      {seat?.bot && <span className="bot-chip">bot {BOT_LEVEL_LABEL[seat.bot]}</span>}
                      {seat?.online && !seat.bot && <span className="online" title="En ligne" />}
                    </div>
                    <div className="meta">
                      <span style={active ? { color: 'var(--accent)' } : undefined}>{active ? 'joue maintenant' : `a joué ${ago(p.lastActionAt, now)}`}</span>
                    </div>
                    <div className="meta">
                      <span title="Cartes ressource">{p.resourceCount} cartes</span>
                      {view.ck ? <CkPlayerMeta view={view} p={i} /> : <span title="Cartes développement">{p.devCount} dév.</span>}
                      {p.knights > 0 && <span title="Chevaliers joués">{p.knights} chev.</span>}
                      {view.longestRoad?.player === i && <span className="chip accent" style={{ height: 20 }}>Route {view.longestRoad.length}</span>}
                      {view.largestArmy?.player === i && <span className="chip accent" style={{ height: 20 }}>Armée</span>}
                    </div>
                  </div>
                  <div className="pv num" title="Points de victoire">
                    {p.points}
                    <span className="faint" style={{ fontSize: 12, fontWeight: 500 }}>
                      /{room.vp}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          {view.trade && <OfferPanel view={view} act={act} notify={notify} />}
        </div>

        {view.ck && <BarbarianTrack view={view} />}

        <Feed view={view} chat={chat} say={say} />

        <div className="side-section" style={{ borderBottom: 0, borderTop: '1px solid var(--border)', flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <ShareButton roomId={room.id} />
          {myCred && <ResumeLink roomId={room.id} />}
        </div>
      </aside>

      <CkDialogs view={view} run={run} />
      {goldNeed !== undefined && <GoldDialog view={view} need={goldNeed} act={act} />}
      {discardNeed !== undefined && <DiscardDialog view={view} need={discardNeed} act={act} />}
      {victims && (
        <VictimDialog
          view={view}
          victims={victims.list}
          onClose={() => setVictims(null)}
          onPick={(p) => {
            run({ type: 'moveRobber', tile: victims.tile, victim: p });
            setVictims(null);
          }}
        />
      )}
      {modal === 'trade' && <TradeDialog view={view} act={act} notify={notify} onClose={() => setModal(null)} defaultAuto={!live} />}
      {modal === 'rules' && <RulesDialog onClose={() => setModal(null)} />}
      {recover !== null && <RecoverSeat roomId={room.id} seat={recover} onClose={() => setRecover(null)} onDone={() => location.reload()} />}
      {view.phase === 'ended' && <Victory view={view} />}
      {toast && <div className={`toast ${toast.err ? 'err' : ''}`}>{toast.text}</div>}
    </div>
  );
}

/** Cités et Remparts : rempart et chevaliers, dans le menu Construire. */
function knightItems(view: GameView, me: number, hand: ResMap | null, run: (a: Action) => Promise<boolean>, pick: (p: BoardPick | null) => void) {
  const ck = view.ck!;
  const mine = knightsOf(ck, me);
  const ready = mine.filter(([, k]) => canAct(view, k)).map(([v]) => v);
  const walls = wallSpots(view);
  const recruits = knightPiecesLeft(ck, me, 1) > 0 ? knightSpots(view, me) : [];
  const idle = mine.filter(([, k]) => !k.active).map(([v]) => v);
  const promo = promotable(view);
  const targets = (v: number) => {
    const m = knightMoves(view, v);
    return [...m.move, ...m.displace];
  };
  const movers = ready.filter((v) => targets(v).length > 0);
  const chasers = ck.attacks > 0 ? ready.filter((v) => view.board.vertices[v].tiles.includes(view.robber)) : [];
  const one = (title: string, options: number[], high: boolean, act: (v: number) => Action) => () =>
    pick({ title, kind: 'vertex', options, high, onPick: (v) => (pick(null), void run(act(v))) });
  const rest = 'Un chevalier actif depuis un tour précédent';
  return [
    { label: 'Rempart', note: '+2 cartes sur un 7', cost: CK_COSTS.wall, ok: walls.length > 0 && afford(hand, CK_COSTS.wall), go: one('Choisis la ville à fortifier', walls, true, (vertex) => ({ type: 'buildWall', vertex })) },
    { label: 'Chevalier', note: `${knightPiecesLeft(ck, me, 1)} en réserve`, cost: CK_COSTS.knight, ok: recruits.length > 0 && afford(hand, CK_COSTS.knight), go: one('Choisis où poster ton chevalier', recruits, false, (vertex) => ({ type: 'recruitKnight', vertex })) },
    { label: 'Activer un chevalier', cost: CK_COSTS.activate, ok: idle.length > 0 && afford(hand, CK_COSTS.activate), go: one('Choisis le chevalier à activer', idle, true, (vertex) => ({ type: 'activateKnight', vertex })) },
    { label: 'Promouvoir un chevalier', cost: CK_COSTS.promote, ok: promo.length > 0 && afford(hand, CK_COSTS.promote), go: one('Choisis le chevalier à promouvoir', promo, true, (vertex) => ({ type: 'promoteKnight', vertex })) },
    {
      label: 'Déplacer un chevalier',
      hint: rest,
      cost: {},
      ok: movers.length > 0,
      go: () =>
        pick({
          title: 'Choisis le chevalier à déplacer',
          kind: 'vertex',
          high: true,
          options: movers,
          onPick: (from) =>
            pick({ title: 'Choisis sa destination (ou un chevalier plus faible à chasser)', kind: 'vertex', high: true, options: targets(from), onPick: (to) => (pick(null), void run({ type: 'moveKnight', from, to })) }),
        }),
    },
    { label: 'Chasser la brume', hint: rest, cost: {}, ok: chasers.length > 0, go: one('Choisis le chevalier qui chasse la brume', chasers, true, (vertex) => ({ type: 'chaseRobber', vertex })) },
  ] as { label: string; note?: string; hint?: string; cost: Partial<ResMap>; ok: boolean; go: () => void }[];
}

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

function Dice({ dice, rolling }: { dice: [number, number] | null; rolling: boolean }) {
  const [shown, setShown] = useState(dice ?? [5, 2]);
  useEffect(() => {
    if (!rolling) {
      if (dice) setShown(dice);
      return;
    }
    const t = setInterval(() => setShown([1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]), 70);
    return () => clearInterval(t);
  }, [rolling, dice]);
  return (
    <div className="dice" aria-label={dice ? `Dés : ${dice[0]} et ${dice[1]}` : 'Pas encore de lancer'}>
      {shown.map((v, i) => (
        <div key={i} className={`die ${rolling ? 'rolling' : ''}`} style={{ opacity: dice ? 1 : 0.35, transform: rolling ? undefined : `rotate(${i ? 6 : -5}deg)` }}>
          {PIPS[v].map(([x, y], j) => (
            <i key={j} style={{ left: `${x}%`, top: `${y}%` }} />
          ))}
        </div>
      ))}
      {dice && !rolling && <span className="dice-sum">{dice[0] + dice[1]}</span>}
    </div>
  );
}

function Feed({ view, chat, say }: { view: GameView; chat: ChatMessage[]; say: (t: string) => Promise<Ack> }) {
  const [tab, setTab] = useState<'log' | 'chat'>('log');
  const [text, setText] = useState('');
  const seen = useRef(chat.length);
  const [unread, setUnread] = useState(0);
  const feed = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tab === 'chat') {
      seen.current = chat.length;
      setUnread(0);
    } else setUnread(chat.length - seen.current);
  }, [chat.length, tab]);

  useEffect(() => {
    // Défilement du seul journal : scrollIntoView ferait sauter toute la page sur mobile.
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [tab, chat.length, view.log.length]);

  const colorOf = (seat: number | null) => view.players.find((p) => p.seat === seat)?.color;
  const hhmm = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="col side-feed" style={{ gap: 0 }}>
      <div className="tabs" role="tablist">
        <button className={`tab ${tab === 'log' ? 'on' : ''}`} role="tab" aria-selected={tab === 'log'} onClick={() => setTab('log')}>
          Journal
        </button>
        <button className={`tab ${tab === 'chat' ? 'on' : ''}`} role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>
          Discussion
          {unread > 0 && <span className="badge">{unread}</span>}
        </button>
      </div>
      <div className="feed" ref={feed}>
        {tab === 'log'
          ? view.log.map((l, i) => (
              <div key={i} className={`entry ${l.to ? 'private' : ''}`}>
                <span className="time">{hhmm(l.at)}</span>
                {l.text}
              </div>
            ))
          : chat.map((m) => (
              <div key={m.id} className="msg">
                <span className="who">
                  <span style={{ color: colorOf(m.seat) }}>{m.author}</span>
                  <span className="faint" style={{ fontWeight: 400 }}>
                    {hhmm(m.at)}
                  </span>
                </span>
                <span className="txt">{m.text}</span>
              </div>
            ))}
        {tab === 'chat' && chat.length === 0 && <span className="faint">Personne n'a encore rien dit.</span>}
      </div>
      {tab === 'chat' && (
        <form
          className="chat-form"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (text.trim()) say(text).then((r) => r.ok && setText(''));
          }}
        >
          <input className="input grow" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Message…" aria-label="Message" />
          <button className="btn">Envoyer</button>
        </form>
      )}
    </div>
  );
}

function ResumeLink({ roomId }: { roomId: string }) {
  const [open, setOpen] = useState(false);
  const c = creds.seat(roomId)!;
  const url = `${location.origin}/r/${roomId}#seat=${c.seat}.${c.token}.${encodeURIComponent(c.name)}`;
  return (
    <>
      <button className="btn ghost" onClick={() => setOpen(true)}>
        Jouer sur un autre appareil
      </button>
      {open && (
        <Modal title="Lien de reprise" onClose={() => setOpen(false)}>
          <p className="muted" style={{ margin: 0 }}>
            Ouvre ce lien sur ton téléphone ou un autre ordinateur pour y retrouver ton siège. Il est personnel : ne le partage pas.
          </p>
          <input className="input" readOnly value={url} onFocus={(e) => e.target.select()} />
          <button className="btn primary" onClick={() => navigator.clipboard?.writeText(url).then(() => setOpen(false))}>
            Copier le lien
          </button>
        </Modal>
      )}
    </>
  );
}

function Victory({ view }: { view: GameView }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  const ranking = view.players.map((p, i) => ({ ...p, i })).sort((a, b) => b.points - a.points);
  return (
    <Modal onClose={() => setOpen(false)}>
      <div className="col winner" style={{ gap: 14 }}>
        <Logo size={48} />
        <div className="crown">{view.players[view.winner!].name}</div>
        <div className="muted">remporte la partie au tour {view.turnNumber}.</div>
        <div className="col" style={{ width: '100%', gap: 6 }}>
          {ranking.map((p) => (
            <div key={p.i} className="row">
              <span className="dot" style={{ background: p.color }} />
              <span className="grow" style={{ textAlign: 'left' }}>
                {p.name}
              </span>
              <span className="num" style={{ fontWeight: 700 }}>
                {p.points} PV
              </span>
            </div>
          ))}
        </div>
        <button className="btn primary block" onClick={() => navigate('/')}>
          Retour au hall
        </button>
      </div>
    </Modal>
  );
}
