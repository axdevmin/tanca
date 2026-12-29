import { localNotify, pushOn, pushSettled, pushSupport, togglePush, usePushChoices } from '../pwa';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import type { Ack, ChatMessage, RoomSummary, StatePayload } from '../../shared/api';
import { costsOf, movableShips, robberSpots, robberVictims, sheltered, startsWithCity, shipAllowed, validCities, validRoads, validSettlements, validShips, waitingOn } from '../../shared/engine';
import { isLand, isSea } from '../../shared/scenarios';
import { takebackName } from '../../shared/takeback';
import { de, CARDS, RESOURCES, rollChance, TERRAIN_RESOURCE, type Action, type GameView, type ResMap } from '../../shared/types';
import { ago, creds, listRooms, navigate, remaining, turnLabel } from '../api';
import { listNames, REMATCH_LABEL, REMATCH_SHORT, rematchState, replay } from '../rematch';
import { BOT_LEVEL_LABEL } from '../../shared/bots';
import { Art, Cost, Icon, Logo, Modal, Toast, useCloseWatcher } from '../ui';
import { RecoverSeat, ShareButton } from '../pages/Room';
import { BoardView, sourceOf, type Mode } from './board3d';
import { moodOf } from './moods';
import { paintBar, ThemeDialog } from '../themes';
import { flightsOf, MAX_UPGRADE, shipsOf, shipyards, SPACE_COSTS, SPACE_LIMITS, spaceRange } from '../../shared/space';
import { hanamiPoints, slopes, SPRING_HAND, TRACK_COST, trackOptions, tracksOf } from '../../shared/hanami';
import { VolcanoBadge } from './hanami';
import { CLEAR_MIN, PLANT_COST, plantsOf, plantSpots, POWER_MAX, POWER_PRICE, SWITCH_COST } from '../../shared/energies';
import { EnergyBadge, PowerDialog } from './energies';
import { convoyStops, townsOf } from '../../shared/crossing';
import { ConvoyBadge, ConvoyDialog } from './crossing';
import { artOf, label, setSkin, terrainLabel } from '../skin';
import { canAct, CK_COSTS, citiesOf, handLimit, knightMoves, knightPiecesLeft, knightsOf, knightSpots } from '../../shared/ck';
import { BarbarianBadge, BarbarianTrack, CityPanel, CkDialogs, CkLevels, CkPlayerMeta, ckTitles, boardRequest, ProgressPanel, promotable, wallSpots, type BoardPick } from './ck';
import { chooseDisplay, reportSlow, simpleDisplay } from '../display';
import { keepShot } from '../shots';
import { changesFor, cuesFor, enterGame, musicOn, setMusic, setSound, sing, soundOn } from '../sound';
import { SpotCard, spotOrder } from './Spot';
import { Journal } from './Journal';
import { AbsenceDialog, useRecap } from './Absence';
import { GuideDialog } from '../guide';
import { modeOf } from '../modes';
import { markTip, seenTips, tipsFor, tipsOn } from './tips';
import { DevCardsPanel, DiscardDialog, GoldDialog, OfferPanel, StatsPanel, TradeDialog, VictimDialog } from './dialogs';

type Act = (a: Action) => Promise<Ack>;
type BuildKind = 'road' | 'settlement' | 'city' | 'ship' | 'moveShip';

interface Props {
  room: RoomSummary;
  payload: StatePayload;
  chat: ChatMessage[];
  /** L'historique est arrivé : avant, une discussion vide ne dit rien. */
  chatReady: boolean;
  act: Act;
  undo: () => Promise<Ack>;
  say: (t: string) => Promise<Ack>;
  connected: boolean;
  pause: (paused: boolean) => Promise<Ack>;
}

function afford(hand: ResMap | null, cost: Partial<ResMap>) {
  return !!hand && CARDS.every((r) => (hand[r] ?? 0) >= (cost[r] ?? 0));
}

/** Réglage activé ou non. */
interface Switch {
  icon: string;
  label: string;
  hint?: string;
  on: boolean;
  go: () => unknown;
}

export function Game({ room, payload, chat, chatReady, act: send, undo, pause, say, connected }: Props) {
  // Un double appui ne doit pas envoyer deux coups.
  const flying = useRef(false);
  const once = (go: () => Promise<Ack>): Promise<Ack> => {
    if (flying.current) return new Promise(() => {});
    flying.current = true;
    return go().finally(() => (flying.current = false));
  };
  const act: Act = (a) => once(() => send(a));
  const view = payload.view;
  const space = view.space;
  const hanami = view.hanami;
  const energy = view.energy;
  const world = space ? 'space' : hanami ? 'hanami' : energy ? 'energies' : view.crossing ? 'crossing' : view.ck ? 'ck' : null;
  const crossing = view.crossing;
  setSkin(world);
  const season = moodOf(view);
  useEffect(() => () => setSkin(null), []);
  const costs = costsOf(view);
  const me = view.me;
  const meP = me !== null ? view.players[me] : null;
  const hand = meP?.resources ?? null;
  const myTurn = me !== null && view.current === me && view.phase !== 'ended';
  const waiting = waitingOn(view);

  const [build, setBuild] = useState<BuildKind | null>(null);
  const [panel, setPanel] = useState<null | 'cards' | 'city' | 'stats'>(null);
  const [modal, setModal] = useState<null | 'trade' | 'rules' | 'power' | 'convoy' | 'theme'>(null);
  const [victims, setVictims] = useState<{ tile: number; list: number[] } | null>(null);
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);
  const [selectedTile, setSelectedTile] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);
  /** Juste après un lancer : « Fin du tour » arrive là où était le pouce, on le laisse inerte un instant. */
  const [settling, setSettling] = useState(false);
  const [bumped, setBumped] = useState<Set<string>>(new Set());
  const [recover, setRecover] = useState<number | null>(null);
  /** Navire choisi pour un déplacement. */
  const [moveFrom, setMoveFrom] = useState<number | null>(null);
  /** Cités et Remparts : choix en cours sur le plateau (chevalier, rempart, carte). */
  const [pick, setPick] = useState<BoardPick | null>(null);

  const notify = (text: string, err = false) => {
    setToast({ text, err });
    window.clearTimeout((notify as unknown as { t?: number }).t);
    (notify as unknown as { t?: number }).t = window.setTimeout(() => setToast(null), Math.max(3200, text.length * 65));
  };
  const run = async (a: Action) => {
    const r = await act(a);
    if (!r.ok) notify(r.error ?? 'Action refusée.', true);
    return r.ok;
  };
  /** Mon dernier coup, tant qu'il peut être annulé. */
  const back = view.phase !== 'ended' && !view.paused ? payload.undo : null;
  const takeBack = async () => {
    const r = await once(undo);
    if (!r.ok) notify(r.error ?? 'Ce coup ne peut plus être annulé.', true);
  };

  // ───── Plateau 3D ─────
  const boardEl = useRef<HTMLDivElement>(null);
  const boardView = useRef<BoardView | null>(null);
  const [simple, setSimple] = useState(simpleDisplay);
  const handlers = useRef({ onVertex: (_: number, _t?: boolean) => {}, onEdge: (_: number, _t?: boolean) => {}, onTile: (_: number, _t?: boolean) => {} });

  useEffect(() => {
    const bv = new BoardView(boardEl.current!, {
      onVertex: (id, t) => handlers.current.onVertex(id, t),
      onEdge: (id, t) => handlers.current.onEdge(id, t),
      onTile: (id, t) => handlers.current.onTile(id, t),
    }, simpleDisplay(), !!view.space);
    bv.onSlow = () => {
      if (!reportSlow()) return;
      bv.setLight(true);
      setSimple(true);
      notify('Affichage simplifié pour rester fluide. Tu peux revenir en arrière dans le menu.');
    };
    bv.onSelectTile = setSelectedTile;
    bv.onMoved = setMoved;
    if (matchMedia('(hover: hover)').matches) bv.onSpot = setSpot;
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
    if (pick || build) return pick;
    // Constellations : pendant son tour, il suffit de toucher un vaisseau pour le faire voler.
    if (view.space && myTurn && me !== null && view.phase === 'main' && view.rolled && !view.pending) {
      const ready = shipsOf(view, me).filter((x) => flightsOf(view, x).length);
      if (ready.length)
        return {
          title: 'À toi de voler',
          hint: 'Touche un vaisseau fléché.',
          kind: 'vertex',
          high: true,
          step: true,
          idle: true,
          options: [...new Set(ready.map((x) => x.at))],
          onPick: (at) => {
            const ship = ready.find((x) => x.at === at)!;
            setPick({ title: 'Où voler ?', hint: 'Touche un des ronds.', kind: 'vertex', go: 'Voler ici', options: flightsOf(view, ship), onPick: (to) => void run({ type: 'flyShip', ship: ship.id, to }).then(() => setPick(null)) });
          },
        };
    }
    // Grande traversée : toucher son convoi le fait rouler.
    if (view.crossing && myTurn && me !== null && view.phase === 'main' && view.rolled && !view.pending) {
      const stops = convoyStops(view, me, view.players[me].resourceCount);
      if (stops.length)
        return {
          title: 'Ton convoi peut rouler',
          hint: 'Touche-le pour choisir l’étape.',
          kind: 'vertex',
          high: true,
          step: true,
          idle: true,
          options: [view.crossing.convoys[me].at],
          onPick: () => {
            const owners = [...new Set(stops.flatMap((x) => x.tolls))].map((o) => view.players[o].name);
            setPick({
              title: 'Où rouler ?',
              hint: owners.length ? `Péage : 1 carte à ${owners.join(' ou ')} pour passer sur ses routes.` : 'Touche un des ronds.',
              kind: 'vertex',
              high: true,
              go: 'Rouler ici',
              options: stops.map((x) => x.v),
              onPick: (to) => void run({ type: 'moveConvoy', to }).then(() => setPick(null)),
            });
          },
        };
    }
    return null;
  }, [view, me, myTurn, request, pick, build]);

  const mode: Mode = useMemo(() => {
    if (boardPick)
      return boardPick.kind === 'vertex'
        ? { kind: 'vertex', vertices: boardPick.options, high: boardPick.high, idle: boardPick.idle }
        : boardPick.kind === 'edge'
          ? { kind: 'road', edges: boardPick.options }
          : { kind: 'robber', tiles: boardPick.options };
    if (!myTurn || me === null) return { kind: 'none' };
    if (view.pending?.kind === 'gold') return { kind: 'none' };
    if (view.phase === 'setup') {
      return view.setup?.need === 'settlement'
        ? { kind: 'settlement', vertices: validSettlements(view, me), city: startsWithCity(view) && view.setup.round === 2 }
        : { kind: 'road', lay: true, edges: validRoads(view, me), shipEdges: validShips(view, me) };
    }
    const p = view.pending;
    if (p?.kind === 'robber') return { kind: 'robber', carry: true, tiles: robberSpots(view, me) };
    if (p?.kind === 'roadBuilding') return { kind: 'road', lay: true, edges: meP!.roadsLeft > 0 ? validRoads(view, me) : [], shipEdges: meP!.shipsLeft > 0 ? validShips(view, me) : [] };
    if (p || !view.rolled || !build) return { kind: 'none' };
    if (build === 'road') return { kind: 'road', lay: true, edges: validRoads(view, me) };
    if (build === 'ship') return { kind: 'road', lay: true, edges: [], shipEdges: validShips(view, me) };
    if (build === 'moveShip') {
      if (moveFrom === null) return { kind: 'road', edges: movableShips(view, me) };
      return { kind: 'road', lay: true, edges: [], shipEdges: view.board.edges.map((e) => e.id).filter((e) => e !== moveFrom && shipAllowed(view, me, e, moveFrom)) };
    }
    if (build === 'settlement') return { kind: 'settlement', vertices: validSettlements(view, me) };
    return { kind: 'city', vertices: validCities(view, me) };
  }, [view, me, myTurn, build, moveFrom, boardPick]);

  useEffect(() => {
    if (build !== 'moveShip') setMoveFrom(null);
  }, [build]);

  const updated = useRef(0);
  updated.current = room.updatedAt;
  useEffect(() => {
    const bv = boardView.current!;
    bv.sync(view);
    bv.playEvents(payload.events, view);
    // Une fois les animations finies, on garde la vue pour l'accueil.
    const t = setTimeout(() => {
      const url = me !== null && !document.hidden ? bv.snapshot() : null;
      if (url) keepShot(room.id, url, updated.current);
    }, 3400);
    return () => clearTimeout(t);
  }, [payload]);

  useEffect(() => {
    boardView.current?.setMode(mode, meP?.color === '#f7f3ea' ? '#e3b565' : (meP?.color ?? '#e3b565'), meP?.color);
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

  /** À la souris : l'endroit survolé. */
  const [spot, setSpot] = useState<number | null>(null);
  /** Au doigt, on vise d'abord : le coup ne part qu'une fois confirmé, ou au second appui. */
  const [aim, setAim] = useState<{ on: 'onVertex' | 'onEdge' | 'onTile'; id: number } | null>(null);
  useEffect(() => setAim(null), [mode]);
  useEffect(() => boardView.current?.setAim(aim?.id ?? null), [aim]);
  const confirmAim = () => {
    if (!aim) return;
    setAim(null);
    handlers.current[aim.on](aim.id);
  };
  const aimFirst = (on: 'onVertex' | 'onEdge' | 'onTile', id: number, touch?: boolean) => {
    if (!touch || boardPick?.step || (build === 'moveShip' && moveFrom === null)) return false;
    if (aim?.id === id) confirmAim();
    else setAim({ on, id });
    return true;
  };

  handlers.current = {
    onVertex: async (id, touch) => {
      if (aimFirst('onVertex', id, touch)) return;
      if (boardPick) return void (boardPick.options.includes(id) && boardPick.onPick(id));
      if (mode.kind === 'settlement') {
        if (await run({ type: 'placeSettlement', vertex: id })) setBuild(null);
      } else if (mode.kind === 'city') {
        if (await run({ type: 'buildCity', vertex: id })) setBuild(null);
      }
    },
    onEdge: async (id, touch) => {
      if (aimFirst('onEdge', id, touch)) return;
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
    onTile: (tile, touch) => {
      if (aimFirst('onTile', tile, touch)) return;
      if (boardPick) return void (boardPick.options.includes(tile) && boardPick.onPick(tile));
      if (mode.kind !== 'robber' || me === null) return;
      const list = robberVictims(view, tile, me);
      // L'évêque vole tous les voisins : personne à choisir.
      const bishop = view.pending?.kind === 'robber' && view.pending.reason === 'bishop';
      if (list.length <= 1 || bishop) run({ type: 'moveRobber', tile, victim: list[0] ?? null });
      else setVictims({ tile, list });
    },
  };

  const cancel = () => (setAim(null), setBuild(null), setPick(null));
  const canCancel = !!(build || pick);
  /** Une pose en cours a déjà son « Annuler ». */
  const canTakeBack = !!back && !canCancel && !aim && !victims;
  // ───── Clavier : les flèches passent d'un endroit jouable à l'autre, Entrée confirme, Échap renonce ─────
  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    const at = e.target as HTMLElement;
    if (at.closest('input, textarea, select, .feed, [role=tablist]') || document.querySelector('dialog[open]')) return;
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && canTakeBack) {
      e.preventDefault();
      if (!e.repeat) void takeBack();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && !menu && !panel && !details) return aim ? setAim(null) : cancel();
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step && mode.kind !== 'none' && !menu) {
      const { on, ids } = spotOrder(view, mode);
      if (!ids.length) return;
      e.preventDefault();
      const i = aim?.on === on ? ids.indexOf(aim.id) : -1;
      return setAim({ on, id: ids[i < 0 ? (step > 0 ? 0 : ids.length - 1) : (i + step + ids.length) % ids.length] });
    }
    if (e.key === 'Enter' && aim && !at.closest('button, a')) return confirmAim();
    if (e.repeat || !myTurn || view.phase !== 'main' || view.pending || paused) return;
    const k = e.key.toLowerCase();
    if (k === 'd' && !view.rolled) void run({ type: 'roll' });
    else if (k === 'c' && canBuild && !canCancel) setMenu(!menu);
    else if (k === 'e' && canBuild && !view.specialBuild) (setMenu(false), setModal('trade'));
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  // ───── Animations d'interface liées aux événements ─────
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Les ressources gagnées volent de leur case jusqu'à la main. */
  const flyHome = (gains: Partial<Record<string, number>>, tiles: number[]) => {
    let i = 0;
    // Les cartes d'une même case s'ouvrent en éventail, sous les étiquettes, au lieu de s'empiler.
    const total: Record<number, number> = {};
    for (const [res, n] of Object.entries(gains)) {
      const t = sourceOf(view, tiles, me!, res);
      if (t !== undefined) total[t] = (total[t] ?? 0) + Math.min(n ?? 0, 4);
    }
    const placed: Record<number, number> = {};
    for (const [res, n] of Object.entries(gains)) {
      const from = sourceOf(view, tiles, me!, res);
      const card = document.querySelector(`.res-card.${res}`)?.getBoundingClientRect();
      if (from === undefined || !card || !boardView.current) continue;
      const a = boardView.current.screenOf(from);
      const b = { x: card.left + card.width / 2, y: card.top + card.height / 2 };
      for (let k = 0; k < Math.min(n ?? 0, 4); k++, i++) {
        const img = Object.assign(new Image(), { src: artOf(res), alt: '', className: 'flying' });
        document.body.append(img);
        const rank = (placed[from] = (placed[from] ?? -1) + 1);
        const fan = (rank - (total[from] - 1) / 2) * 46;
        const at = (x: number, y: number, s: number) => `translate(${x}px, ${y}px) scale(${s})`;
        img
          .animate(
            [
              { transform: at(a.x, a.y, 0.2), opacity: 0 },
              { transform: at(a.x + fan, a.y + 34, 1.15), opacity: 1, offset: 0.3, easing: 'cubic-bezier(.6, 0, .8, .6)' },
              { transform: at(b.x, b.y, 0.7), opacity: 1 },
            ],
            { duration: 820, delay: i * 90, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'both' },
          )
          .finished.finally(() => img.remove());
      }
    }
  };
  // ───── Sons ─────
  const [sound, setSoundState] = useState(soundOn);
  const toggleSound = () => {
    setSound(!sound);
    setSoundState(!sound);
  };
  const [music, setMusicState] = useState(musicOn);
  const toggleMusic = () => {
    setMusic(!music);
    setMusicState(!music);
  };
  useEffect(() => enterGame(season.place, season.name), []);
  const heard = useRef(view);
  useEffect(() => {
    if (heard.current !== view) sing([...cuesFor(payload.events, me, calm), ...changesFor(heard.current, view)]);
    heard.current = view;
  }, [payload]);

  useEffect(() => {
    for (const ev of payload.events) {
      if (ev.type === 'roll') {
        setRolling(true);
        setTimeout(() => setRolling(false), 600);
        setSettling(true);
        setTimeout(() => setSettling(false), 1400);
      }
      if (ev.type === 'produce' && me !== null && ev.gains[me]) {
        const gains = ev.gains[me];
        // Après un lancer, on attend que les dés soient posés.
        const wait = calm || !payload.events.some((e) => e.type === 'roll') ? 0 : 600;
        setTimeout(() => {
          setBumped(new Set(Object.keys(gains)));
          setTimeout(() => setBumped(new Set()), 1200);
        }, wait + (calm ? 0 : 650));
        if (!calm) setTimeout(() => flyHome(gains, ev.tiles), wait);
      }
      if (ev.type === 'robber' && ev.victim === me && me !== null) notify(`${view.players[ev.player].name} t’a volé une carte.`);
    }
  }, [payload]);

  // ───── Notifications « c'est à toi » ─────
  usePushChoices();
  const myCall = me !== null && waiting.includes(me);
  const prevCall = useRef(myCall);
  useEffect(() => {
    document.title = myCall ? '● À toi — Tanca' : `${room.name} — Tanca`;
    // Sans push (navigateur trop ancien), on prévient depuis l'onglet ouvert.
    if (myCall && !prevCall.current && document.hidden && pushSupport() === 'no' && 'Notification' in window && Notification.permission === 'granted') {
      void localNotify(room.name, "C’est à toi de jouer.", room.id);
    }
    if (myCall && !prevCall.current) sing([{ effect: 'turn', at: 0.5, level: 0.9 }]);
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
    if (view.space && myTurn && view.phase === 'setup') return view.setup?.round === 1 ? 'Fonde ta première base' : 'Pose ta station orbitale';
    if (boardPick && !boardPick.idle) return boardPick.title;
    if (p?.kind === 'respond') {
      if (request) return request.reason;
      return `On attend la réponse de ${waiting.map((i) => view.players[i].name).join(', ')}.`;
    }
    if (p?.kind === 'pick' && myTurn) return 'Choisis ce que tu prends';
    if (p?.kind === 'gold') {
      if (me !== null && p.amounts[me] !== undefined) return space || hanami ? 'Choisis ta ressource' : "Choisis tes ressources contre l’or";
      return `On attend le choix ${space || hanami ? '' : "de l’or "}de ${Object.keys(p.amounts).map((i) => view.players[Number(i)].name).join(', ')}.`;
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
    if (!myTurn) return `Au tour ${de(cur)}`;
    if (view.phase === 'setup') {
      const n = view.setup?.round === 1 ? 'première' : 'seconde';
      if (startsWithCity(view) && !view.space && view.setup?.round === 2 && view.setup.need === 'settlement') return 'Pose ta ville de départ';
      return view.setup?.need === 'settlement' ? `Pose ta ${n} colonie` : 'Pose une route qui part de cette colonie';
    }
    if (p?.kind === 'robber' && view.space) return 'Choisis où déplacer le trou noir';
    if (p?.kind === 'robber') return view.pirate !== null && view.pirate !== undefined ? 'Déplace la brume (sur terre) ou le corsaire (en mer)' : 'Choisis où déplacer la brume';
    if (p?.kind === 'roadBuilding') return `Pose ${view.ships ? 'ta route ou ton navire gratuit' : 'ta route gratuite'} (${p.remaining} restante${p.remaining > 1 ? 's' : ''})`;
    if (!view.rolled) return view.fateCount !== null && view.fateCount !== undefined ? 'Tire une carte du destin' : 'Lance les dés';
    if (build === 'road') return 'Choisis où poser ta route';
    if (build === 'ship') return 'Choisis où mettre ton navire à l’eau';
    if (build === 'moveShip') return moveFrom === null ? 'Choisis le navire à déplacer (bout de ligne)' : 'Choisis sa nouvelle place';
    if (build === 'settlement') return mode.kind === 'settlement' && mode.vertices.length === 0 ? 'Aucun emplacement : prolonge d’abord tes routes' : 'Choisis où fonder ta colonie';
    if (build === 'city') return view.space ? 'Choisis la base à agrandir' : 'Choisis la colonie à agrandir';
    const limit = handLimit(view, me!);
    if (meP!.resourceCount > limit) return `${meP!.resourceCount} cartes : gare au 7`;
    return view.space ? 'Vole, bâtis ou échange' : 'Construis ou échange';
  }, [view, me, myTurn, build, mode, boardPick]);

  /** Consigne posée sur le plateau dès qu'un endroit est à choisir : quoi faire, et quoi toucher. */
  const call = useMemo(() => {
    if (mode.kind === 'none' || me === null) return null;
    if (mode.kind === 'robber') {
      if (boardPick) return { title: boardPick.title, hint: 'Touche une case entourée.' };
      const safe = sheltered(view, me).map((i) => view.players[i].name);
      if (safe.length) return { title: view.space ? 'À toi de déplacer le trou noir' : 'À toi de déplacer la brume', hint: `Touche une case entourée. ${safe.join(', ')}\u00a0: ${safe.length > 1 ? 'protégés' : 'protégé'} pour l’instant.` };
      if (view.space) return { title: 'À toi de déplacer le trou noir', hint: 'Touche une planète\u00a0: elle ne produira plus.' };
      return view.pirate !== null && view.pirate !== undefined
        ? { title: 'À toi\u00a0: la brume ou le corsaire', hint: 'Touche une case entourée.' }
        : { title: 'À toi de déplacer la brume', hint: 'Touche une case entourée\u00a0: elle ne produira plus.' };
    }
    if (boardPick?.hint) return { title: boardPick.title, hint: boardPick.hint };
    const none = mode.kind === 'road' ? !mode.edges.length && !mode.shipEdges?.length : !mode.vertices.length;
    if (none) return { title: status, hint: '' };
    if (mode.kind === 'road') return { title: status, hint: mode.lay ? 'Touche un des traits.' : 'Touche un de ceux qui sont marqués.' };
    if (mode.kind === 'city') return { title: status, hint: 'Touche une flèche.' };
    return { title: status, hint: mode.kind === 'vertex' && mode.high ? 'Touche une flèche.' : 'Touche un des ronds.' };
  }, [mode, me, boardPick, status, view.pirate]);

  const canBuild = myTurn && view.phase === 'main' && view.rolled && !view.pending;
  const pieces = meP;
  const cityCost = view.ck?.turn.medicine && !afford(hand, costs.city) ? CK_COSTS.medicineCity : costs.city;
  /** Constellations : ce qui se paie d'un appui, sans rien choisir sur le plateau. */
  const upgradeItem = (kind: 'engine' | 'shield') => {
    const lvl = me === null || !space ? 0 : ((kind === 'engine' ? space.engines : space.shields)[me] ?? 0);
    const full = lvl >= MAX_UPGRADE;
    return {
      art: kind,
      label: kind === 'engine' ? 'Moteurs' : 'Boucliers',
      note: full ? 'Niveau maximum' : kind === 'engine' ? `Niveau ${lvl} : passe à ${spaceRange({ ...view, space: { ...space!, hyper: false } }, me ?? 0) + 1} pas par tour` : `Niveau ${lvl} : chasse les pirates de force ${lvl + 1}`,
      cost: SPACE_COSTS[kind],
      ok: !full && afford(hand, SPACE_COSTS[kind]),
      go: () => void run({ type: 'upgrade', kind }),
    };
  };
  const flying3 = me !== null && space ? shipsOf(view, me).length : 0;
  const yards = me !== null && space ? shipyards(view, me) : [];
  /** Hanami : prolonger la ligne commune, d'une case à la fois. */
  const rails = hanami && me !== null ? trackOptions(view) : [];
  const layRail = () =>
    setPick({
      title: 'Où va le rail ?',
      kind: 'tile',
      go: 'Poser ici',
      options: [...new Set(rails.map((r) => r.to))],
      onPick: (to) => {
        const starts = rails.filter((r) => r.to === to).map((r) => r.from);
        const lay = (from: number) => void run({ type: 'layTrack', from, to }).then(() => setPick(null));
        if (starts.length === 1) lay(starts[0]);
        else setPick({ title: 'D’où part-il ?', kind: 'tile', go: 'Partir d’ici', options: starts, onPick: lay });
      },
    });
  /** Énergies : poser ou convertir une centrale, au pied d'une construction choisie sur le plateau. */
  const mySpots = energy && me !== null ? plantSpots(view, me) : [];
  const myCoal = energy && me !== null ? plantsOf(energy, me, 'coal') : [];
  const myPower = energy && me !== null ? (energy.power[me] ?? 0) : 0;
  const plantItem = (kind: 'coal' | 'clean') => ({
    art: kind === 'coal' ? 'coal' : 'wind',
    label: kind === 'coal' ? 'Centrale à charbon' : 'Centrale propre',
    note: !mySpots.length ? 'Une par colonie ou ville : toutes en ont une' : kind === 'coal' ? '2 courants par tour, pollution +1' : `1 courant par tour, Ciel clair dès ${CLEAR_MIN}`,
    cost: PLANT_COST[kind] as Partial<ResMap>,
    ok: mySpots.length > 0 && afford(hand, PLANT_COST[kind]),
    go: () => setPick({ title: 'Près de quelle construction ?', kind: 'vertex', high: true, go: 'Poser ici', options: mySpots, onPick: (vertex) => void run({ type: 'buildPlant', vertex, kind }).then(() => setPick(null)) }),
  });
  const modeItems = energy
    ? [
        plantItem('clean'),
        plantItem('coal'),
        ...(myCoal.length
          ? [
              {
                art: 'smog',
                label: 'Remplacer du charbon',
                note: 'Par une centrale propre, pollution −1',
                cost: SWITCH_COST as Partial<ResMap>,
                ok: afford(hand, SWITCH_COST),
                go: () => setPick({ title: 'Quelle centrale remplacer ?', kind: 'vertex', high: true, go: 'Remplacer', options: myCoal, onPick: (vertex) => void run({ type: 'cleanPlant', vertex }).then(() => setPick(null)) }),
              },
            ]
          : []),
        ...(myPower >= POWER_PRICE ? [{ art: 'power', label: 'Dépenser du courant', note: `${POWER_PRICE} contre une ressource, tu en as ${myPower} sur ${POWER_MAX}`, cost: {} as Partial<ResMap>, ok: true, go: () => setModal('power') }] : []),
      ]
    : hanami
    ? [
        {
          art: 'rail',
          label: 'Rail',
          note: hanami.laid ? 'Déjà posé ce tour' : !rails.length ? 'La ligne est terminée' : 'Un par tour, sur la ligne de tous',
          cost: TRACK_COST as Partial<ResMap>,
          ok: !hanami.laid && rails.length > 0 && afford(hand, TRACK_COST),
          go: layRail,
        },
      ]
    : space
    ? [
        {
          art: 'ship',
          label: 'Vaisseau',
          note: flying3 >= SPACE_LIMITS.ship ? 'Déjà 3 en vol : fonde une base' : `${SPACE_LIMITS.ship - flying3} en réserve`,
          cost: SPACE_COSTS.ship,
          ok: flying3 < SPACE_LIMITS.ship && afford(hand, SPACE_COSTS.ship),
          go: () =>
            yards.length === 1
              ? void run({ type: 'buildShip', vertex: yards[0] })
              : setPick({ title: 'De quelle base part-il ?', kind: 'vertex', high: true, go: 'Lancer ici', options: yards, onPick: (vertex) => void run({ type: 'buildShip', vertex }).then(() => setPick(null)) }),
        },
        upgradeItem('engine'),
        upgradeItem('shield'),
      ]
    : [];
  /** Vaisseaux arrivés à un endroit où fonder. */
  const landings = space && canBuild && me !== null && !build && !pick ? validSettlements(view, me) : [];
  const buildItems: { kind: BuildKind | 'dev'; label: string; cost: Partial<ResMap>; ok: boolean; left?: number }[] = [
    ...(space ? [] : [
    { kind: 'road' as const, label: 'Route', cost: costs.road, ok: afford(hand, costs.road) && (pieces?.roadsLeft ?? 0) > 0 && me !== null && validRoads(view, me).length > 0, left: pieces?.roadsLeft },
    { kind: 'settlement' as const, label: 'Colonie', cost: costs.settlement, ok: afford(hand, costs.settlement) && (pieces?.settlementsLeft ?? 0) > 0, left: pieces?.settlementsLeft }]),
    { kind: 'city', label: space ? 'Station orbitale' : 'Ville', cost: view.ck?.turn.medicine ? CK_COSTS.medicineCity : costs.city, ok: afford(hand, cityCost) && (pieces?.citiesLeft ?? 0) > 0 && me !== null && validCities(view, me).length > 0, left: pieces?.citiesLeft },
    ...(view.ships
      ? [
          { kind: 'ship' as const, label: 'Navire', cost: costs.ship, ok: afford(hand, costs.ship) && (pieces?.shipsLeft ?? 0) > 0 && me !== null && validShips(view, me).length > 0, left: pieces?.shipsLeft },
        ]
      : []),
    ...(view.ck ? [] : [{ kind: 'dev' as const, label: space ? 'Carte mission' : 'Carte développement', cost: costs.dev, ok: afford(hand, costs.dev) && view.devDeckCount > 0 }]),
    ...(view.ships && !view.specialBuild
      ? [{ kind: 'moveShip' as const, label: 'Déplacer un navire', cost: {}, ok: me !== null && movableShips(view, me).length > 0 }]
      : []),
  ];
  const [menu, setMenu] = useState(false);
  /** Téléphone : volet des joueurs, du journal et de la discussion. */
  const [details, setDetails] = useState(false);
  const [moved, setMoved] = useState(false);
  const closer = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (details) closer.current?.focus();
    else if (wasOpen.current) opener.current?.focus();
    wasOpen.current = details;
  }, [details]);
  useCloseWatcher(details, () => setDetails(false));
  useCloseWatcher(menu, () => setMenu(false));
  useCloseWatcher(!!panel, () => setPanel(null));
  const [absence, closeAbsence] = useRecap(room.id, view, me);
  const [result, setResult] = useState(true);
  const [reopening, setReopening] = useState(false);
  const again = () => {
    setReopening(true);
    replay(room).catch((e: Error) => (setReopening(false), notify(e.message, true)));
  };
  const [tab, setTab] = useState<SideTab>('crew');
  const show = (t: SideTab) => (setTab(t), setDetails(true));
  /** Messages des autres pas encore lus, même arrivés pendant une absence. */
  const readKey = `tanca.lu.${room.id}`;
  const [readUpTo, setReadUpTo] = useState(() => Number(localStorage.getItem(readKey) ?? -1));
  const lastMsg = chat.at(-1)?.id ?? 0;
  const reading = tab === 'chat' && (details || matchMedia('(min-width: 901px)').matches);
  useEffect(() => {
    // À la première visite, ce qui a déjà été dit compte pour lu ; ensuite, seul ce qu'on affiche.
    if (!chatReady || (readUpTo >= 0 && (!reading || lastMsg <= readUpTo))) return;
    setReadUpTo(lastMsg);
    localStorage.setItem(readKey, String(lastMsg));
  }, [reading, lastMsg, chatReady]);
  const unread = readUpTo < 0 ? 0 : chat.filter((m) => m.id > readUpTo && m.seat !== meP?.seat).length;
  useEffect(() => {
    // La barre du téléphone suit l'en-tête.
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', space ? '#1d1b47' : season.water[2]);
    return paintBar;
  }, [myCall, view.paused]);
  const next = useNextGame(room.id, me !== null && !myCall);
  const ckItems = view.ck && me !== null ? knightItems(view, me, hand, run, setPick) : [];

  /** Ce qu'on peut faire tout de suite dans « Construire ». */
  const options = [...modeItems, ...buildItems, ...ckItems].filter((b) => b.ok).length;

  const discardNeed = view.pending?.kind === 'discard' && me !== null ? view.pending.amounts[me] : undefined;
  const goldNeed = view.pending?.kind === 'gold' && me !== null ? view.pending.amounts[me] : undefined;
  const tile = selectedTile !== null ? view.board.tiles[selectedTile] : null;
  const myCred = creds.seat(room.id);

  const names = (l: number[]) => l.map((i) => view.players[i].name).join(', ');
  const who = view.phase === 'ended' ? `${view.players[view.winner!].name} a gagné` : paused ? 'Partie en pause' : myCall ? `À toi, ${meP!.name}` : waiting.length === 1 ? `${names(waiting)} joue` : `On attend ${waiting.length} joueurs`;
  const turnText = view.phase === 'setup' ? 'Mise en place' : `Tour ${view.turnNumber}`;
  const where = `${turnText} · ${room.name}`;
  // Ce qu'on attend des autres, quand ce n'est pas un tour ordinaire.
  const owed = view.phase === 'ended' || !view.pending ? '' : ({ discard: 'Défausse', gold: 'Choix', respond: 'Réponse' } as Record<string, string>)[view.pending.kind];
  // Quand la consigne est posée sur le plateau, l'en-tête ne la répète pas.
  const what = !connected ? 'Connexion perdue, on réessaie…' : paused ? 'Le chrono est arrêté.' : myCall ? (call && !boardPick?.idle ? where : status) : owed ? `${owed} ${de(names(waiting))}` : where;
  // L'en-tête dit déjà à qui c'est : on montre le dernier vrai coup.
  const lastMove = [...view.log].reverse().find((e) => !e.text.startsWith('Au tour d'));
  const mine = myCall && !paused && view.phase !== 'ended';
  const game = modeOf({ ck: !!view.ck, scenario: room.scenario });
  /** Tour où un conseil a été lu : un seul par tour. */
  const [advised, setAdvised] = useState(-1);
  const quiet = !aim && !back && !victims && !paused && !tile && !modal && !panel && !menu && !build && !pick && !view.trade && !rolling && !absence && !moved && !landings.length;
  const tip = quiet && tipsOn() && (advised !== view.turnNumber || view.phase === 'setup') ? tipsFor(view, game.key, game.name).find((t) => !seenTips().has(t.id)) : undefined;
  const closeTip = () => {
    markTip(tip!.id);
    // La présentation du mode ne compte pas : un vrai conseil peut suivre.
    setAdvised(tip!.hello ? -2 : view.turnNumber);
  };
  /** En différé, tout repose sur la notification : on la propose dès qu'on attend les autres, une fois par appareil. */
  const [belled, setBelled] = useState(() => localStorage.getItem('tanca.cloche') === '1');
  const askBell = quiet && !tip && !belled && me !== null && !myCall && !live && view.phase !== 'ended' && pushSupport() !== 'no' && !pushOn(room.id) && !pushSettled(room.id) && room.seats.some((s) => !s.bot && s.idx !== meP!.seat);
  const closeBell = () => (localStorage.setItem('tanca.cloche', '1'), setBelled(true));
  const local = pushSupport() === 'no' && 'Notification' in window && Notification.permission === 'default';
  const bell = me !== null && view.phase !== 'ended' && (pushSupport() !== 'no' || local);
  const told = pushOn(room.id);
  /** Réglages à deux états : le nom ne change pas, c'est l'interrupteur qui dit où on en est. */
  const looks: Switch = {
    icon: 'leaf',
    label: 'Affichage simple',
    hint: 'Plus fluide, ménage la batterie',
    on: simple,
    go: () => {
      chooseDisplay(!simple);
      boardView.current?.setLight(!simple);
      setSimple(!simple);
      notify(simple ? (space ? 'Affichage complet.' : 'Affichage complet : mer animée, oiseaux et fumée.') : 'Affichage simple : plus fluide, et la batterie dure plus longtemps.');
    },
  };
  const speaker: Switch = { icon: sound ? 'sound' : 'soundOff', label: 'Son', on: sound, go: toggleSound };
  const alerts: Switch = {
    icon: told ? 'bell' : 'bellOff',
    label: 'Me prévenir',
    hint: 'Une notification quand c’est à toi',
    on: told,
    go: async () => {
      // Sans push, l'onglet ouvert peut encore prévenir lui-même.
      notify(local ? ((await Notification.requestPermission()) === 'granted' ? 'Notifications activées tant que l’onglet reste ouvert.' : 'Notifications refusées. Tu peux les autoriser dans les réglages du navigateur.') : await togglePush(room));
      setNow(Date.now());
    },
  };
  const player: Switch = { icon: music ? 'music' : 'musicOff', label: 'Musique', on: music, go: toggleMusic };
  const switches = [speaker, ...(sound ? [player] : []), ...(bell ? [alerts] : []), looks];
  const quick = [
    ...(live && me !== null && view.phase !== 'ended' ? [{ icon: paused ? 'play' : 'pause', label: paused ? 'Reprendre' : 'Mettre en pause', go: togglePause }] : []),
    { icon: 'stats', label: 'Statistiques', go: () => (setDetails(false), setPanel(panel === 'stats' ? null : 'stats')) },
    { icon: 'rules', label: 'Aide et règles', go: () => setModal('rules') },
    { icon: 'palette', label: 'Thème', go: () => setModal('theme') },
  ];

  return (
    <div className={`game ${world ?? ''}`} data-place={season.place} style={{ '--sea': season.water[2] } as CSSProperties}>
      <header className={`g-top ${mine ? 'mine' : ''}`}>
        <button className="btn ghost icon" onClick={() => navigate('/')} aria-label="Retour à l’accueil">
          <Icon name="back" />
        </button>
        <div className="grow" aria-live="polite">
          <div className="who">
            {waiting.length === 1 && !paused && <span className="dot" style={{ background: view.players[waiting[0]].color }} />}
            <span className="grow clip">{who}</span>
          </div>
          <div className="what clip">{what}</div>
        </div>
        {view.phase !== 'ended' && (
          <span className={`clock ${live && !paused && left < 15000 ? 'low' : ''}`} title={live ? 'Avant le passage au joueur suivant' : 'Avant le jeu automatique'}>
            {remaining(left, live)}
          </span>
        )}
        <div className="row wide-only" style={{ gap: 0 }}>
          {quick.map((q) => (
            <button key={q.icon} className="btn ghost icon" onClick={() => void q.go()} aria-label={q.label} title={q.label}>
              <Icon name={q.icon} />
            </button>
          ))}
          {switches.map((s) => (
            <button key={s.label} className={`btn ghost icon ${s.on ? 'on' : ''}`} onClick={() => void s.go()} aria-pressed={s.on} aria-label={s.label} title={`${s.label} : ${s.on ? 'activé' : 'désactivé'}`}>
              <Icon name={s.icon} />
            </button>
          ))}
        </div>
        {/* Sur un téléphone très étroit, il n'est que dans le volet. */}
        <button className="btn ghost icon narrow-only speaker" onClick={() => void speaker.go()} aria-pressed={speaker.on} aria-label={speaker.label}>
          <Icon name={speaker.icon} />
        </button>
        <button ref={opener} className="btn ghost icon narrow-only" style={{ position: 'relative' }} onClick={() => show(unread ? 'chat' : 'crew')} aria-label="Joueurs, journal et discussion" aria-expanded={details}>
          <Icon name="menu" size={22} />
          {unread > 0 && <span className="badge">{unread}</span>}
        </button>
      </header>

      <button className={`scores ${view.players.length > 4 ? 'many' : ''}`} onClick={() => show('crew')} aria-label={`Points : ${view.players.map((p) => `${p.name} ${p.points}`).join(', ')}. ${room.vp} pour gagner. Voir le détail.`}>
        {view.players.map((p, i) => (
          <span key={i} className={waiting.includes(i) ? 'on' : ''}>
            <i className="dot" style={{ background: p.color }} />
            <em>{p.name}</em>
            <b className={p.points >= room.vp - 2 ? 'near' : ''}>{p.points}</b>
          </span>
        ))}
      </button>

      <main className="g-board">
        <div className="canvas" ref={boardEl} />
        {paused && (
          <div className="paused-veil">
            <div>
              <h2>Partie en pause</h2>
              <span>Mise en pause par {view.players[paused.by].name}. Le chrono et les bots attendent.</span>
              {me !== null && (
                <button className="btn primary lg" onClick={togglePause}>
                  Reprendre la partie
                </button>
              )}
            </div>
          </div>
        )}
        {me !== null && (
        <div className="floating tools">
          {me !== null && (
            <button className={`tool ${panel === 'cards' ? 'on' : ''}`} onClick={() => setPanel(panel === 'cards' ? null : 'cards')} aria-label={view.ck ? 'Cartes progrès' : 'Cartes développement'} title="Cartes">
              <Art name="card" />
              {(view.ck ? meP!.progressCount : meP!.devCount) > 0 && <span className="badge">{view.ck ? meP!.progressCount : meP!.devCount}</span>}
            </button>
          )}
          {me !== null && view.ck && (
            <button className={`tool ${panel === 'city' ? 'on' : ''}`} onClick={() => setPanel(panel === 'city' ? null : 'city')} aria-label="Améliorations de ville" title="Améliorations">
              <Art name="city" />
            </button>
          )}
        </div>
        )}
        {call && !victims && !paused && !(tile && boardPick?.idle) && (
          <div className={`floating board-call ${view.ck ? 'low' : ''}`} role="status" style={{ '--c': meP!.color } as CSSProperties}>
            <SpotCard view={view} me={me!} mode={mode} id={aim?.id ?? spot}>
              <strong>{call.title}</strong>
              {call.hint && !aim && <span>{call.hint}</span>}
            </SpotCard>
          </div>
        )}
        {moved && !aim && (
          <button className="floating recenter" onClick={() => boardView.current?.resetCamera()}>
            Recentrer
          </button>
        )}
        {view.ck && <BarbarianBadge view={view} />}
        {hanami && <VolcanoBadge view={view} onTell={notify} />}
        {energy && <EnergyBadge view={view} onTell={notify} onSpend={() => setModal('power')} />}
        {crossing && <ConvoyBadge view={view} onOpen={() => setModal('convoy')} />}
        {tile && (
          <div className="floating tile-info">
            <strong>{terrainLabel(tile)}</strong>
            {tile.number && !tile.flooded && (
              <span className="muted">
                {' '}
                · {tile.number} · {rollChance(tile.number)} % de chance
              </span>
            )}
            {tile.id === view.robber && <span className="muted"> · {space ? 'trou noir' : 'sous la brume'}</span>}
            {hanami && tile.station && <span className="muted"> · gare de {tile.station}, {hanami.open.includes(tile.id) ? 'ouverte' : 'pas encore reliée'}</span>}
            {crossing && tile.town && <span className="muted"> · attend {label(tile.town.wants).toLowerCase()}{crossing.delivered[tile.id].length ? ` · livré par ${crossing.delivered[tile.id].map((p) => view.players[p].name).join(', ')}` : ', pas encore livré'}</span>}
            {tile.flooded && <span className="muted"> · sous la mer, ne produit plus</span>}
            {tile.spring && <span className="muted"> · colonie voisine : {SPRING_HAND} cartes gardées sur un 7</span>}
            {hanami?.ash && tile.number && slopes(view.board).some((t) => t.id === tile.id) && <span className="muted"> · sous les cendres</span>}
            {hanami?.rich.includes(tile.id) && <span className="muted"> · prochaine récolte doublée</span>}
            {tile.pirates && <span className="muted"> · pirates : il faut {tile.pirates} bouclier{tile.pirates > 1 ? 's' : ''}</span>}
          </div>
        )}
        {tip && (
          <div className={`floating tip ${tip.hello ? 'hello' : ''} ${view.dice && view.rolled ? 'up' : ''}`} role="status">
            <Icon name="bulb" size={22} />
            <span>{tip.text}</span>
            {tip.hello ? (
              <>
                <button className="btn sm ghost" onClick={closeTip}>
                  Non merci
                </button>
                <button className="btn sm primary" onClick={() => (closeTip(), setModal('rules'))}>
                  Voir l’essentiel
                </button>
              </>
            ) : (
              <button className="btn sm" onClick={closeTip}>
                Compris
              </button>
            )}
          </div>
        )}
        {askBell && (
          <div className="floating tip hello" role="status">
            <Icon name="bell" size={22} />
            <span>On te prévient quand c’est à toi ?</span>
            <button className="btn sm ghost" onClick={closeBell}>
              Non merci
            </button>
            <button className="btn sm primary" onClick={async () => (closeBell(), notify(await togglePush(room)))}>
              Me prévenir
            </button>
          </div>
        )}
        {landings.length > 0 && !aim && !paused && (
          <button className="btn primary landing" onClick={() => (landings.length === 1 ? void run({ type: 'placeSettlement', vertex: landings[0] }) : setBuild('settlement'))}>
            <Art name="settlement" />
            Fonder une base
          </button>
        )}
        {canTakeBack && (
          <button className="floating takeback" title="Ctrl + Z" onClick={takeBack}>
            <Icon name="undo" size={20} />
            <span>Annuler {takebackName(view, back!)}</span>
          </button>
        )}
        {lastMove && !back && !tip && !askBell && !landings.length && !paused && !view.trade && !moved && !rolling && (
          <button className="floating board-note" onClick={() => show('log')}>
            <span>{lastMove.text}</span>
          </button>
        )}
        {((view.dice && (view.rolled || view.phase === 'ended')) || rolling) && (
          <div className="floating board-dice">
            <Dice dice={view.dice} rolling={rolling} red={!!view.ck} />
            {view.fateCount !== null && view.fateCount !== undefined && (
              <span className="muted" title="Paquet du destin : cartes restantes avant de rebattre (au plus tard)">
                {view.fateCount} cartes
              </span>
            )}
          </div>
        )}
        {panel === 'cards' && view.ck && me !== null && <ProgressPanel view={view} run={run} notify={notify} pick={setPick} onClose={() => setPanel(null)} myTurn={myTurn} />}
        {panel === 'city' && view.ck && me !== null && <CityPanel view={view} run={run} canAct={canBuild} onClose={() => setPanel(null)} />}
        {panel === 'cards' && !view.ck && <DevCardsPanel view={view} act={act} notify={notify} onClose={() => setPanel(null)} canAct={myTurn} />}
        {panel === 'stats' && <StatsPanel view={view} onClose={() => setPanel(null)} />}
      </main>

      <section className="g-hand" inert={!!paused}>
        {view.trade && me !== null && (
          <div className="offer-dock">
            <OfferPanel view={view} act={act} notify={notify} />
          </div>
        )}
        {hand ? (
          <div className={`hand-res ${view.ck ? 'ck' : ''}`} aria-label="Ta main">
            {(view.ck ? CARDS : RESOURCES).map((r) => (
              <div key={r} role="img" aria-label={`${hand[r] ?? 0} ${label(r)}`} title={label(r)} className={`res-card ${r} ${hand[r] ? '' : 'zero'} ${bumped.has(r) ? 'bump' : ''}`} style={{ '--c': `var(--r-${r})` } as CSSProperties}>
                <Art name={r} />
                <span className="n">{hand[r] ?? 0}</span>
                <span className="lbl">{label(r)}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <span className="muted">Tu regardes la partie.</span>
            {view.players.filter((p) => !room.seats.find((x) => x.idx === p.seat)?.bot).map((p) => (
              <button key={p.seat} className="btn sm" onClick={() => setRecover(p.seat)}>
                Je suis {p.name}
              </button>
            ))}
          </div>
        )}

        {aim && (
          <div className="hand-actions">
            <button className="btn lg" onClick={() => setAim(null)}>
              Viser ailleurs
            </button>
            <button className="btn primary lg" onClick={confirmAim}>
              {boardPick?.go ?? (aim.on === 'onTile' ? 'Déplacer ici' : boardPick || build === 'moveShip' ? 'Choisir ici' : mode.kind === 'city' ? 'Agrandir ici' : 'Poser ici')}
            </button>
          </div>
        )}
        {!aim && canCancel && (
          <div className="hand-actions">
            <button className="btn lg" onClick={cancel}>
              Annuler
            </button>
          </div>
        )}
        {!aim && view.pending?.kind === 'placeKnight' && myTurn && (
          <div className="hand-actions">
            <button className="btn lg" onClick={() => run({ type: 'placeKnight', vertex: null })}>
              Renoncer au chevalier
            </button>
          </div>
        )}
        <div className="hand-actions" hidden={!!aim || canCancel || view.pending?.kind === 'placeKnight'}>
          {view.phase === 'ended' && !result && (
            <>
              <button className={`btn lg ${me === null ? 'primary' : ''}`} onClick={() => setResult(true)}>
                {me === null ? 'Voir le résultat' : 'Résultat'}
              </button>
              {me !== null && (
                <button className="btn primary lg" disabled={reopening} onClick={again}>
                  {REMATCH_SHORT[rematchState(room)]}
                </button>
              )}
            </>
          )}
          {next && !myCall && view.phase !== 'ended' && (
            <button className="btn lg next-game" onClick={() => navigate(`/r/${next.id}`)}>
              <span className="clip">À toi aussi : {next.name}</span>
              <Icon name="forward" />
            </button>
          )}
          {myTurn && view.phase === 'main' && !view.rolled && !view.pending && (
            <button className="btn primary lg" title="Touche D" onClick={() => run({ type: 'roll' })}>
              {view.fateCount !== null && view.fateCount !== undefined ? 'Tirer une carte' : 'Lancer les dés'}
            </button>
          )}
          {myTurn && view.phase === 'main' && view.rolled && (
            <>
              <div className="menu-wrap">
                <button className="btn lg" disabled={!canBuild} title="Touche C" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label={canBuild && options ? `Construire, ${options} choix possible${options > 1 ? 's' : ''}` : undefined}>
                  <Art name="settlement" />
                  Construire
                  {canBuild && options > 0 && <span className="count-pip">{options}</span>}
                </button>
                {menu && <button className="menu-back" onClick={() => setMenu(false)} aria-label="Fermer le menu" tabIndex={-1} />}
                {menu && (
                  <div className="menu" role="menu">
                    {modeItems.map((b) => (
                      <button key={b.art} className="menu-item" role="menuitem" disabled={!b.ok} onClick={() => (setMenu(false), setBuild(null), b.go())}>
                        <Art name={b.art} />
                        <span>
                          <strong>{b.label}</strong>
                          <small>{b.ok || (!lacking(hand, b.cost) && b.note) ? b.note : lacking(hand, b.cost)}</small>
                        </span>
                        <Cost cost={b.cost} />
                      </button>
                    ))}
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
                        <Art name={b.kind === 'dev' ? 'card' : b.kind === 'moveShip' ? 'ship' : b.kind} />
                        <span>
                          <strong>{b.label}</strong>
                          <small>{b.ok ? (b.left !== undefined ? `${b.left} en réserve` : '') : lacking(hand, b.cost) || (b.left === 0 ? 'Plus de pièces en réserve' : 'Aucun emplacement possible')}</small>
                        </span>
                        <Cost cost={b.cost} />
                      </button>
                    ))}
                    {view.ck && (
                      <button className="menu-item" role="menuitem" onClick={() => (setMenu(false), setBuild(null), setPanel('city'))}>
                        <Art name="city" />
                        <span>
                          <strong>Améliorer une ville</strong>
                          <small>Avec papier, étoffe ou pièces</small>
                        </span>
                      </button>
                    )}
                    {ckItems.length > 0 && <strong className="menu-title">Chevaliers et remparts</strong>}
                    {ckItems.map((b) => (
                      <button key={b.label} className="menu-item" role="menuitem" disabled={!b.ok} title={b.hint} onClick={() => (setMenu(false), setBuild(null), b.go())}>
                        <Art name={b.label === 'Rempart' ? 'wall' : 'knight'} />
                        <span>
                          <strong>{b.label}</strong>
                          <small>{b.ok ? b.note : lacking(hand, b.cost) || b.hint || 'Impossible pour l’instant'}</small>
                        </span>
                        <Cost cost={b.cost} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {!view.specialBuild && (
                <button className="btn lg" disabled={!canBuild} title="Touche E" onClick={() => setModal('trade')}>
                  Échanger
                </button>
              )}
              <button className="btn primary lg" disabled={!!view.pending || settling} onClick={() => run({ type: 'endTurn' }).then(() => setBuild(null))}>
                {view.specialBuild ? 'Passer' : 'Fin du tour'}
              </button>
            </>
          )}
        </div>
      </section>

      <aside className={`g-side ${details ? 'open' : ''}`} data-tab={tab} aria-label="Joueurs, journal et discussion">
        <div className="side-head">
          <h2 className="grow clip">{room.name}</h2>
          <button ref={closer} className="btn ghost icon" onClick={() => setDetails(false)} aria-label="Retour au plateau">
            <Icon name="x" />
          </button>
        </div>
        <div className="tabs narrow-only" role="tablist">
          {(['crew', 'log', 'chat'] as const).map((t) => (
            <button key={t} className={`tab ${tab === t ? 'on' : ''}`} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {TAB_LABEL[t]}
              {t === 'chat' && unread > 0 && <span className="badge">{unread}</span>}
            </button>
          ))}
        </div>
        <div className="side-section about">
          <div className="grow">
            <h2 className="wide-only clip">{room.name}</h2>
            <span className="muted">
              {turnText} · {turnLabel(room).replace('un tour toutes les ', '').replace(' par tour', '')} / tour · {room.vp} pts
            </span>
          </div>
          <ShareButton roomId={room.id} small />
          {myCred && <ResumeLink roomId={room.id} />}
        </div>

        <div className="side-section crew">
          <div className="players" role="list" aria-label="Joueurs">
            {view.players.map((p, i) => {
              const seat = room.seats.find((s) => s.idx === p.seat);
              const active = waiting.includes(i);
              const titles = titlesOf(view, i);
              return (
                <div key={i} role="listitem" className={`player ${active ? 'active' : ''}`}>
                  <span className="dot" style={{ background: p.color }} />
                  <div className="who">
                    <strong className="clip">{p.name}</strong>
                    {i === me && <span className="faint">toi</span>}
                    {seat?.bot && <span className="faint">bot {BOT_LEVEL_LABEL[seat.bot]}</span>}
                    {seat?.online && !seat.bot && i !== me && <span className="online" title="En ligne" />}
                    {active ? <span className="now">joue</span> : !seat?.bot && <span className="faint">{ago(p.lastActionAt, now)}</span>}
                    {view.ck && <CkLevels view={view} p={i} />}
                  </div>
                  <div className="pv num" title={`${p.points} points sur ${room.vp}`}>
                    {p.points}
                  </div>
                  <div className="meta">
                    <span title="Cartes ressource">{p.resourceCount} carte{p.resourceCount > 1 ? 's' : ''}</span>
                    {view.ck ? <CkPlayerMeta view={view} p={i} /> : <span title={space ? 'Cartes mission' : 'Cartes développement'}>{p.devCount} {space ? 'mission' : 'dév.'}</span>}
                    {p.knights > 0 && <span title={space ? 'Patrouilles jouées' : 'Chevaliers joués'}>{p.knights} {space ? 'patr.' : 'chev.'}</span>}
                    {crossing?.convoys[i] && <span title="Chargement du convoi">convoi : {crossing.convoys[i].load.length ? crossing.convoys[i].load.map((r) => label(r).toLowerCase()).join(', ') : 'vide'}</span>}
                    {energy && <span title="Centrales propres, à charbon, et courant en réserve">{plantsOf(energy, i, 'clean').length} propre{plantsOf(energy, i, 'clean').length > 1 ? 's' : ''} · {plantsOf(energy, i, 'coal').length} charbon · {energy.power[i] ?? 0} courant{(energy.power[i] ?? 0) > 1 ? 's' : ''}</span>}
                    {hanami && <span title="Tronçons de rail posés">{tracksOf(hanami, i)} rail{tracksOf(hanami, i) > 1 ? 's' : ''}</span>}
                    {space && <span title="Niveaux">moteurs {space.engines[i] ?? 0} · boucliers {space.shields[i] ?? 0}</span>}
                  </div>
                  {titles.length > 0 && <div className="titles">{titles.join(' · ')}</div>}
                </div>
              );
            })}
          </div>
          {view.trade && <OfferPanel view={view} act={act} notify={notify} />}
        </div>

        {view.ck && <BarbarianTrack view={view} />}

        <div className="side-section narrow-only quick">
          {switches.map((s) => (
            <button key={s.label} className="switch" role="switch" aria-checked={s.on} onClick={() => void s.go()}>
              <Icon name={s.icon} />
              <span className="grow">
                {s.label}
                {s.hint && <small>{s.hint}</small>}
              </span>
              <i aria-hidden="true" />
            </button>
          ))}
          {quick.map((q) => (
            <button key={q.icon} className="btn sm" onClick={() => void q.go()}>
              <Icon name={q.icon} size={18} /> {q.label}
            </button>
          ))}
        </div>

        <Feed view={view} me={me} chat={chat} say={say} tab={tab === 'chat' ? 'chat' : 'log'} setTab={setTab} unread={unread} open={details} />
      </aside>

      {crossing && modal === 'convoy' && <ConvoyDialog view={view} can={canBuild} run={run} onClose={() => setModal(null)} />}
      {energy && modal === 'power' && me !== null && <PowerDialog view={view} can={canBuild} onClose={() => setModal(null)} onPick={(resource) => void run({ type: 'spendPower', resource }).then(() => setModal(null))} />}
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
      {modal === 'theme' && <ThemeDialog inGame onClose={() => setModal(null)} />}
      {modal === 'rules' && <GuideDialog mode={game.key} vp={room.vp} quick={room.board === 'small'} gentle={room.gentle} onClose={() => setModal(null)} />}
      {recover !== null && <RecoverSeat roomId={room.id} seat={recover} onClose={() => setRecover(null)} onDone={() => location.reload()} />}
      {view.phase === 'ended' && result && <Victory view={view} room={room} busy={reopening} onReplay={again} onClose={() => setResult(false)} />}
      {/* Une réponse attendue tout de suite passe avant le résumé. */}
      {absence && !request && goldNeed === undefined && discardNeed === undefined && view.phase !== 'ended' && <AbsenceDialog view={view} recap={absence} myCall={myCall} onClose={closeAbsence} />}
      {toast && <Toast key={toast.text} text={toast.text} err={toast.err} />}
    </div>
  );
}

/** Ce qui rapporte des points à ce joueur, en plus de ses constructions. */
function titlesOf(view: GameView, i: number): string[] {
  const { space, hanami, energy, crossing } = view;
  const delivered = crossing ? townsOf(view.board).filter((t) => crossing.delivered[t.id].includes(i)).length : 0;
  const stations = hanami ? hanamiPoints(view, i) : 0;
  return [
    ...(view.longestRoad?.player === i ? [space ? `Grand explorateur, ${view.longestRoad.length} systèmes` : hanami ? `Maître du rail, ${view.longestRoad.length} tronçons` : `Route ${view.longestRoad.length}`] : []),
    ...(view.largestArmy?.player === i ? [space ? 'Escorte' : 'Armée'] : []),
    ...(view.ck ? ckTitles(view, i) : []),
    ...(delivered ? [`${delivered} bourg${delivered > 1 ? 's livrés' : ' livré'}`] : []),
    ...(crossing?.east === i ? ['Bout du monde'] : []),
    ...(energy?.clear?.player === i ? [`Ciel clair, ${energy.clear.size} centrales`] : []),
    ...(stations > 0 ? [`Chef de ${stations} gare${stations > 1 ? 's' : ''}`] : []),
    ...(space?.medals[i] ? [`${space.medals[i]} repaire${space.medals[i] > 1 ? 's' : ''} de pirates`] : []),
  ];
}

/** Une autre de tes parties où c'est aussi à toi : on y passe d'un appui, sans repasser par l'accueil. */
function useNextGame(here: string, idle: boolean) {
  const [next, setNext] = useState<RoomSummary | null>(null);
  useEffect(() => {
    setNext(null);
    if (!idle) return;
    let live = true;
    const look = () =>
      void (!document.hidden &&
        listRooms()
          .then((rooms) => {
            const mine = creds.allSeats();
            const ready = rooms.filter((r) => r && r.id !== here && mine[r.id] && r.status === 'playing' && !r.paused && r.waitingFor.includes(mine[r.id].name));
            if (live) setNext(ready.sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity))[0] ?? null);
          })
          .catch(() => {}));
    look();
    document.addEventListener('visibilitychange', look);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', look);
    };
  }, [here, idle]);
  return next;
}

/** Ce qui manque pour payer, en toutes lettres ; vide si tout y est. */
function lacking(hand: ResMap | null, cost: Partial<ResMap>): string {
  const miss = CARDS.filter((r) => (cost[r] ?? 0) > (hand?.[r] ?? 0)).map((r) => `${(cost[r] ?? 0) - (hand?.[r] ?? 0)} ${label(r).toLowerCase()}`);
  return miss.length ? `Il manque ${miss.join(', ')}` : '';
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
  const noWall = !citiesOf(view, me).length ? 'Il te faut une ville' : ck.walls.filter((v) => view.buildings[v]?.owner === me).length >= citiesOf(view, me).length ? 'Toutes tes villes ont leur rempart' : 'Tu as déjà tous tes remparts';
  const noKnight = knightPiecesLeft(ck, me, 1) > 0 ? 'Aucune place libre au bout de tes routes' : 'Plus de chevalier de niveau 1 en réserve';
  return [
    { label: 'Rempart', note: '+2 cartes sur un 7', hint: noWall, cost: CK_COSTS.wall, ok: walls.length > 0 && afford(hand, CK_COSTS.wall), go: one('Choisis la ville à fortifier', walls, true, (vertex) => ({ type: 'buildWall', vertex })) },
    { label: 'Chevalier', note: `${knightPiecesLeft(ck, me, 1)} en réserve`, hint: noKnight, cost: CK_COSTS.knight, ok: recruits.length > 0 && afford(hand, CK_COSTS.knight), go: one('Choisis où poster ton chevalier', recruits, false, (vertex) => ({ type: 'recruitKnight', vertex })) },
    { label: 'Activer un chevalier', note: 'Il défendra l’île', hint: mine.length ? 'Tous tes chevaliers sont déjà actifs' : 'Tu n’as pas encore de chevalier', cost: CK_COSTS.activate, ok: idle.length > 0 && afford(hand, CK_COSTS.activate), go: one('Choisis le chevalier à activer', idle, true, (vertex) => ({ type: 'activateKnight', vertex })) },
    { label: 'Promouvoir un chevalier', note: 'Un cran de force en plus', hint: mine.length ? 'Aucun ne peut monter ce tour' : 'Tu n’as pas encore de chevalier', cost: CK_COSTS.promote, ok: promo.length > 0 && afford(hand, CK_COSTS.promote), go: one('Choisis le chevalier à promouvoir', promo, true, (vertex) => ({ type: 'promoteKnight', vertex })) },
    {
      label: 'Déplacer un chevalier',
      hint: rest,
      cost: {},
      ok: movers.length > 0,
      go: () =>
        pick({
          title: 'Choisis le chevalier à déplacer',
          step: true,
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

function Dice({ dice, rolling, red }: { dice: [number, number] | null; rolling: boolean; red?: boolean }) {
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
        <div key={i} className={`die ${rolling ? 'rolling' : ''} ${red && i === 0 ? 'red' : ''}`} style={{ opacity: dice ? 1 : 0.35, transform: rolling ? undefined : `rotate(${i ? 6 : -5}deg)` }}>
          {PIPS[v].map(([x, y], j) => (
            <i key={j} style={{ left: `${x}%`, top: `${y}%` }} />
          ))}
        </div>
      ))}
      {dice && !rolling && <span className="dice-sum">{dice[0] + dice[1]}</span>}
    </div>
  );
}

/** Volet : sur téléphone, un onglet à la fois ; sur ordinateur, les joueurs restent au-dessus du journal ou de la discussion. */
type SideTab = 'crew' | 'log' | 'chat';
const TAB_LABEL: Record<SideTab, string> = { crew: 'Joueurs', log: 'Journal', chat: 'Discussion' };

function Feed({ view, me, chat, say, tab, setTab, unread, open }: { view: GameView; me: number | null; chat: ChatMessage[]; say: (t: string) => Promise<Ack>; tab: 'log' | 'chat'; setTab: (t: SideTab) => void; unread: number; open: boolean }) {
  const [text, setText] = useState('');
  const feed = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Défilement du seul journal : scrollIntoView ferait sauter toute la page sur mobile.
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [tab, chat.length, view.log.length, open]);

  const colorOf = (seat: number | null) => view.players.find((p) => p.seat === seat)?.color;
  const hhmm = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="col side-feed" style={{ gap: 0 }}>
      <div className="tabs wide-only" role="tablist">
        <button className={`tab ${tab === 'log' ? 'on' : ''}`} role="tab" aria-selected={tab === 'log'} onClick={() => setTab('log')}>
          Journal
        </button>
        <button className={`tab ${tab === 'chat' ? 'on' : ''}`} role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>
          Discussion
          {unread > 0 && <span className="badge">{unread}</span>}
        </button>
      </div>
      <div className={`feed ${tab === 'log' ? 'log' : ''}`} ref={feed}>
        {tab === 'log'
          ? <Journal view={view} me={me} />
          : chat.map((m) => (
              <div key={m.id} className="msg">
                <span className="who">
                  {m.seat !== null && <span className="dot" style={{ background: colorOf(m.seat) }} />}
                  {m.author}
                  <span className="faint" style={{ fontWeight: 400 }}>
                    {hhmm(m.at)}
                  </span>
                </span>
                <span className="txt">{m.text}</span>
              </div>
            ))}
        {tab === 'chat' && chat.length === 0 && <span className="faint">Personne n’a encore écrit. Lance la conversation.</span>}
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
      <button className="btn icon" onClick={() => setOpen(true)} aria-label="Jouer sur un autre appareil" title="Jouer sur un autre appareil">
        <Icon name="devices" />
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

const rank = (n: number) => (n === 1 ? '1er' : `${n}e`);

/** Une poignée de confettis à la couleur du gagnant, une seule fois. */
function Confetti({ color }: { color: string }) {
  const bits = useMemo(() => Array.from({ length: 34 }, (_, i) => ({ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 90}ms`, animationDuration: `${1900 + ((i * 53) % 900)}ms`, background: [color, 'var(--button-hover)', 'var(--pick)'][i % 3], '--turn': `${200 + ((i * 71) % 420)}deg`, '--sway': `${((i * 29) % 60) - 30}px` }) as CSSProperties), [color]);
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((style, i) => (
        <i key={i} style={style} />
      ))}
    </div>
  );
}

function Victory({ view, room, busy, onReplay, onClose }: { view: GameView; room: RoomSummary; busy: boolean; onReplay: () => void; onClose: () => void }) {
  const rematch = rematchState(room);
  const others = room.next?.names ?? [];
  const note = {
    none: 'Même table, mêmes réglages, nouvelle île.',
    invited: others.length ? `${listNames(others)} ${others.length > 1 ? 'veulent' : 'veut'} rejouer avec toi.` : 'La table est relancée.',
    seated: 'Ta place est prise dans la nouvelle partie.',
    missed: 'La nouvelle partie a commencé sans toi.',
  }[rematch];
  const ranking = view.players.map((p, i) => ({ ...p, i })).sort((a, b) => Number(b.i === view.winner) - Number(a.i === view.winner) || b.points - a.points);
  return (
    <Modal onClose={onClose}>
      <Confetti color={view.players[view.winner!].color} />
      <div className="col winner" style={{ gap: 14 }}>
        <span className="logo-end">
          <Logo size={96} />
        </span>
        <h2 className="crown">{view.winner === view.me ? 'Tu as gagné !' : `${view.players[view.winner!].name} gagne`}</h2>
        <div className="muted">En {view.turnNumber} tours{view.me !== null && view.winner !== view.me ? `, et tu finis ${rank(ranking.findIndex((p) => p.i === view.me) + 1)}` : ''}.</div>
        <ol className="podium">
          {ranking.map((p) => {
            const mine = Object.values(view.buildings).filter((b) => b.owner === p.i);
            const cities = mine.filter((b) => b.kind === 'city').length;
            const homes = mine.length - cities;
            const [home, city] = view.space ? ['base', 'station'] : ['colonie', 'ville'];
            return (
              <li key={p.i} className={p.i === view.winner ? 'first' : ''}>
                <span className="dot" style={{ background: p.color }} />
                <span className="grow">
                  <strong>{p.name}</strong>
                  <small>{[homes && `${homes} ${home}${homes > 1 ? 's' : ''}`, cities && `${cities} ${city}${cities > 1 ? 's' : ''}`, ...titlesOf(view, p.i)].filter(Boolean).join(' · ')}</small>
                </span>
                <b className="num">{p.points}</b>
              </li>
            );
          })}
        </ol>
        {view.me !== null && (
          <div className="replay">
            <button className="btn primary lg block" disabled={busy} onClick={onReplay}>
              {REMATCH_LABEL[rematch]}
            </button>
            <p className="muted" role="status">
              {note}
            </p>
          </div>
        )}
        <div className="after">
          <button className={`btn ${view.me === null ? 'primary' : ''}`} onClick={() => navigate('/')}>
            Retour à l’accueil
          </button>
          <button className="btn" onClick={onClose}>
            Regarder le plateau
          </button>
        </div>
      </div>
    </Modal>
  );
}
