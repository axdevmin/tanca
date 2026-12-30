import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip as gzipCb } from 'node:zlib';
import { randomInt } from 'node:crypto';
import { Server, type Socket } from 'socket.io';
import { Store, type RoomRow } from './db';
import { hashPassword, hmac, loadSecret, newToken, parseCookies, RateLimiter, safeEqual, sha256, verifyPassword } from './security';
import { actionSchema, claimSchema, createRoomSchema, editPlayingSchema, editWaitingSchema, passwordSchema, pushEndpointSchema, pushSubSchema } from './schemas';
import { endpointAllowed, Push } from './push';
import { joinRematch, openRematch, rematchOf } from './rematch';
import { Takebacks } from './takebacks';
import { remindAt, reminderText, tradeNotices } from './notices';
import { applyAction, autoPlay, createGame, GameError, publicPoints, setPaused, totalPoints, viewFor, waitingOn } from '../shared/engine';
import { BOT_MAX_ACTIONS_PER_TURN, botDelay, botMove, type BotLevel } from '../shared/bots';
import { Rng } from '../shared/board';
import { seasonFor } from '../shared/seasons';
import { botNames, isSolo, type Place } from '../shared/table';
import { PLAYER_COLORS, type GameEvent, type GameState } from '../shared/types';
import type { Ack, ChatMessage, ClientToServer, RoomSummary, ServerToClient } from '../shared/api';

const PORT = Number(process.env.PORT ?? 3000);
const DATA_DIR = process.env.DATA_DIRECTORY ?? path.resolve('data');
const SITE_PASSWORD = process.env.SITE_PASSWORD ?? '';
const PROD = process.env.NODE_ENV === 'production';
const SECRET = loadSecret(DATA_DIR);
const SITE_COOKIE = 'tanca_site';

if (!SITE_PASSWORD) console.warn('[tanca] SITE_PASSWORD absent : le site est ouvert à tous.');

const store = new Store(DATA_DIR);
const push = new Push(DATA_DIR, store);
const loginLimiter = new RateLimiter(10, 10 * 60_000);
const roomLimiter = new RateLimiter(20, 10 * 60_000);
const chatLimiter = new RateLimiter(30, 60_000);

// ───────────────────────── Jetons ─────────────────────────

const siteToken = () => hmac(SECRET, `site:${SITE_PASSWORD}`);
const roomAccess = (room: RoomRow) => hmac(SECRET, `room:${room.id}:${room.password_hash}`);

function siteOk(cookieHeader: string | undefined): boolean {
  if (!SITE_PASSWORD) return true;
  const c = parseCookies(cookieHeader)[SITE_COOKIE];
  return !!c && safeEqual(c, siteToken());
}

interface Who {
  room: RoomRow;
  seat: number | null;
}

/** Accès à un salon : jeton de siège (joueur) ou jeton d'accès (mot de passe du salon). */
function identify(roomId: string, access?: string, seatToken?: string): Who | null {
  const room = store.getRoom(roomId);
  if (!room) return null;
  if (seatToken) {
    const seat = store.seatByToken(roomId, sha256(seatToken));
    if (seat) return { room, seat: seat.idx };
  }
  if (!room.password_hash || (access && safeEqual(access, roomAccess(room)))) return { room, seat: null };
  return null;
}

// ───────────────────────── État des parties ─────────────────────────

const cache = new Map<string, GameState>();
const takebacks = new Takebacks();

function loadState(room: RoomRow): GameState | null {
  if (cache.has(room.id)) return cache.get(room.id)!;
  if (!room.state) return null;
  const s = JSON.parse(room.state) as GameState;
  cache.set(room.id, s);
  return s;
}

/** Les cartes point restent secrètes jusqu'à la fin. */
function pointsOf(state: GameState | null, seat: number): number | null {
  const i = state?.players.findIndex((p) => p.seat === seat) ?? -1;
  return state && i >= 0 ? (state.phase === 'ended' ? totalPoints(state, i) : publicPoints(state, i)) : null;
}

function summary(roomId: string, mySeat: number | null = null): RoomSummary | null {
  const room = store.getRoom(roomId);
  if (!room) return null;
  const state = loadState(room);
  const online = onlineSeats(roomId);
  const next = room.status === 'ended' ? rematchOf(store, room) : undefined;
  const seats = store.seats(roomId);
  const solo = isSolo(seats);
  return {
    id: room.id,
    name: room.name,
    status: room.status,
    mode: room.mode,
    turnSeconds: room.turn_seconds,
    board: room.seats_count > 4 ? 'random' : room.board,
    vp: room.vp,
    dice: room.dice,
    scenario: room.scenario ?? null,
    ck: !!room.ck,
    gentle: !!room.gentle,
    season: room.season,
    locked: !!room.password_hash,
    solo,
    seats: seats.map((s) => ({
      idx: s.idx,
      name: s.name,
      color: PLAYER_COLORS[s.idx] ?? s.color,
      claimed: !!s.token_hash,
      online: online.includes(s.idx) || !!s.bot,
      lastSeen: s.last_seen,
      bot: s.bot,
      points: pointsOf(state, s.idx),
    })),
    createdAt: room.created_at,
    updatedAt: room.updated_at,
    waitingFor: state ? waitingOn(state).map((i) => state.players[i].name) : [],
    turnNumber: state?.turnNumber ?? 0,
    paused: !!state?.paused,
    deadline: state && state.phase !== 'ended' && !solo ? state.deadline : null,
    mySeat,
    next: next ? { id: next.id, status: next.status, names: store.seats(next.id).flatMap((s) => (s.name && !s.bot ? [s.name] : [])) } : null,
    rematch: store.previousRoom(roomId) !== null,
  };
}

function maybeStart(roomId: string) {
  const room = store.getRoom(roomId)!;
  if (room.status !== 'waiting') return;
  const seats = store.seats(roomId);
  if (!seats.every((s) => s.token_hash)) return;
  const now = Date.now();
  const state = createGame(
    seats.map((s) => ({ seat: s.idx, name: s.name!, color: s.color })),
    randomInt(2 ** 31),
    now,
    { turnMs: room.turn_seconds * 1000, board: room.board, vpToWin: room.vp, dice: room.dice, scenario: room.scenario ?? null, ck: !!room.ck, gentle: !!room.gentle, season: seasonFor(room.season, room.scenario ?? null, randomInt(2 ** 31)) },
  );
  cache.set(roomId, state);
  store.saveState(roomId, state, 'playing');
  broadcastState(roomId, state, [{ type: 'turn', player: state.current }]);
  notifyTurn(roomId, null, state);
  schedule(roomId);
}

/** `keep` : ce changement laisse les coups annulables tels que l'appelant les a notés. */
function commit(roomId: string, state: GameState, events: GameEvent[], keep = false) {
  const prev = cache.get(roomId) ?? null;
  cache.set(roomId, state);
  if (!keep) takebacks.forget(roomId);
  notifyTurn(roomId, prev, state);
  notifyTrade(roomId, prev, state, events);
  store.saveState(roomId, state, state.phase === 'ended' ? 'ended' : 'playing');
  broadcastState(roomId, state, events);
  // Chaque annonce recharge tous les accueils ouverts. Un solo n'en fait que quand les bots rendent la main, et à la fin.
  if (!solo(roomId) || state.phase === 'ended' || (humansDue(roomId, state) && !(prev && humansDue(roomId, prev)))) io.emit('lobby');
  schedule(roomId);
}

const solo = (roomId: string) => isSolo(store.seats(roomId));
/** Attend-on au moins un humain ? */
const humansDue = (roomId: string, s: GameState) => waitingOn(s).some((p) => humanSeat(roomId, s, p) !== null);

// ───────────────────────── Notifications push ─────────────────────────
// Le joueur qui doit agir est prévenu sur ses appareils abonnés, sauf s'il a la partie à l'écran.

function seatOnScreen(roomId: string, seat: number): boolean {
  return socketsOf(roomId).some((s) => s.data.seat === seat && s.data.visible);
}

/** Siège d'un joueur humain ; null pour un bot. */
function humanSeat(roomId: string, s: GameState, p: number): number | null {
  const row = store.seats(roomId).find((x) => x.idx === s.players[p].seat);
  return row && !row.bot ? row.idx : null;
}

/** Une notification par partie : la plus récente remplace l'ancienne. */
function tell(room: RoomRow, s: GameState, p: number, body: string, opts: { quiet?: boolean; ttl?: number } = {}) {
  const seat = humanSeat(room.id, s, p);
  if (seat === null || seatOnScreen(room.id, seat) || solo(room.id)) return;
  void push.send(room.id, seat, { title: room.name, body, url: `/r/${room.id}`, tag: `tanca-${room.id}`, quiet: opts.quiet }, opts.ttl).catch(() => {});
}

const lastOffer = new Map<string, number>();
const OFFER_PAUSE = 5 * 60_000;

function notifyTrade(roomId: string, prev: GameState | null, next: GameState, events: GameEvent[]) {
  const list = tradeNotices(prev, next, events);
  const room = list.length ? store.getRoom(roomId) : undefined;
  if (!room) return;
  const now = Date.now();
  for (const n of list) {
    const key = `${roomId}:${n.player}`;
    const quiet = n.offer && now - (lastOffer.get(key) ?? 0) < OFFER_PAUSE;
    if (n.offer && !quiet) lastOffer.set(key, now);
    // Passé la fin du tour, l'offre n'existe plus.
    tell(room, next, n.player, n.body, { quiet, ttl: (next.deadline - now) / 1000 });
  }
}

// Rappel avant la fin du délai, une fois par échéance (retenue en base, pour survivre à un redémarrage).
const reminders = new Map<string, NodeJS.Timeout>();

function armReminder(roomId: string, retry = 0) {
  clearTimeout(reminders.get(roomId));
  reminders.delete(roomId);
  const room = store.getRoom(roomId);
  const s = room && loadState(room);
  if (!room || !s || s.phase === 'ended' || s.paused || room.reminded_for === s.deadline || solo(roomId)) return;
  const at = remindAt(s, room.mode);
  if (at === null || !humansDue(roomId, s)) return;
  reminders.set(roomId, setTimeout(() => remind(roomId), Math.min(Math.max(retry, at - Date.now()), 2 ** 31 - 1)));
}

function remind(roomId: string) {
  const room = store.getRoom(roomId);
  const s = room && loadState(room);
  if (!room || !s || s.phase === 'ended' || s.paused) return;
  const left = s.deadline - Date.now();
  if (left <= 0) return;
  const away = waitingOn(s).filter((p) => {
    const seat = humanSeat(roomId, s, p);
    return seat !== null && !seatOnScreen(roomId, seat);
  });
  // Il regarde la partie : on revient voir dans une minute, au cas où il la quitterait sans jouer.
  if (!away.length) return armReminder(roomId, 60_000);
  store.setReminded(roomId, s.deadline);
  for (const p of away) tell(room, s, p, reminderText(left, p === s.current), { ttl: left / 1000 });
}

function notifyTurn(roomId: string, prev: GameState | null, next: GameState) {
  const room = store.getRoom(roomId);
  if (!room) return;
  const send = (p: number, body: string) => tell(room, next, p, body);

  if (next.phase === 'ended') {
    if (prev?.phase === 'ended') return;
    const w = next.winner !== null ? next.players[next.winner].name : null;
    next.players.forEach((_, p) => send(p, w ? `Partie terminée : ${w} l’emporte.` : 'Partie terminée.'));
    return;
  }
  const before = new Set(prev ? waitingOn(prev) : []);
  // En mise en place, le dernier joueur de la première manche rejoue aussitôt : c'est un nouveau tour pour lui.
  const newTurn =
    !prev || prev.current !== next.current || prev.turnNumber !== next.turnNumber || prev.phase !== next.phase || prev.setup?.round !== next.setup?.round;
  for (const p of waitingOn(next)) {
    if (before.has(p) && !(p === next.current && newTurn)) continue;
    const pend = next.pending;
    let body: string;
    if (pend?.kind === 'discard' && pend.amounts[p] !== undefined) body = `Un 7 ! Défausse ${pend.amounts[p]} cartes.`;
    else if (pend?.kind === 'gold' && pend.amounts[p] !== undefined) body = 'Choisis ton or.';
    else if (pend?.kind === 'respond' && pend.requests[p]) body = pend.requests[p].reason;
    else if (next.phase === 'setup') body = 'À toi de placer tes pièces de départ.';
    else if (prev && prev.current !== p && prev.phase === 'main') body = `${prev.players[prev.current].name} a fini son tour : à toi de jouer !`;
    else body = "C’est à toi de jouer.";
    send(p, body);
  }
}

// ───────────────────────── Bots et délais ─────────────────────────
// Un minuteur par salon : soit le prochain coup d'un bot, soit l'échéance du tour. En solo, le joueur n'a pas d'échéance : il joue quand il veut.

const timers = new Map<string, NodeJS.Timeout>();
const botTurnCount = new Map<string, { turn: number; n: number }>();

function botLevels(roomId: string, s: GameState): (BotLevel | null)[] {
  const seats = store.seats(roomId);
  return s.players.map((p) => seats.find((x) => x.idx === p.seat)?.bot ?? null);
}

function nextBotAction(roomId: string, s: GameState) {
  const levels = botLevels(roomId, s);
  const rng = new Rng(randomInt(2 ** 31));
  // Le joueur courant d'abord, puis ceux qui doivent défausser ou répondre.
  const order = [s.current, ...s.players.map((_, i) => i).filter((i) => i !== s.current)];
  for (const p of order) {
    const level = levels[p];
    if (!level) continue;
    let action = botMove(s, p, level, rng);
    if (!action) continue;
    if (p === s.current && s.phase === 'main' && s.rolled && !s.pending) {
      const c = botTurnCount.get(roomId);
      if (c && c.turn === s.turnNumber && c.n >= BOT_MAX_ACTIONS_PER_TURN) action = { type: 'endTurn' };
    }
    return { player: p, action };
  }
  return null;
}

function schedule(roomId: string) {
  clearTimeout(timers.get(roomId));
  timers.delete(roomId);
  const room = store.getRoom(roomId);
  const s = room && loadState(room);
  armReminder(roomId);
  if (!room || !s || s.phase === 'ended' || s.paused) return;
  let wait: number | null;
  try {
    const next = nextBotAction(roomId, s);
    wait = next && botDelay(next.action);
  } catch {
    // Le bot ne sait pas quoi jouer : `runBot` le notera et laissera jouer l'automate.
    wait = 1000;
  }
  if (wait !== null) timers.set(roomId, setTimeout(() => runBot(roomId), wait));
  // L'échéance reste le filet d'un solo où l'on attendrait un bot sans coup à jouer.
  else if (!solo(roomId) || !humansDue(roomId, s)) timers.set(roomId, setTimeout(() => expire(roomId), Math.min(Math.max(0, s.deadline - Date.now()) + 100, 2 ** 31 - 1)));
}

/** L'automate joue pour ceux qu'on attend. S'il échoue, cette partie attend une heure ; les autres n'en savent rien. */
function playFor(roomId: string, s: GameState) {
  let r: ReturnType<typeof autoPlay>;
  try {
    r = autoPlay(s, Date.now());
  } catch (e) {
    console.error(`[tanca] ${roomId} : échec du jeu automatique`, e);
    s.deadline = Date.now() + 3600_000;
    clearTimeout(timers.get(roomId));
    timers.set(roomId, setTimeout(() => expire(roomId), 3600_000 + 100));
    return;
  }
  commit(roomId, r.state, r.events);
}

function runBot(roomId: string) {
  const room = store.getRoom(roomId);
  const s = room && loadState(room);
  if (!room || !s) return;
  let next: ReturnType<typeof nextBotAction> = null;
  let res: ReturnType<typeof applyAction>;
  try {
    next = nextBotAction(roomId, s);
    if (!next) return schedule(roomId);
    res = applyAction(s, next.player, next.action, Date.now());
  } catch (e) {
    // Un coup de bot refusé ne doit jamais bloquer la partie : on laisse jouer l'automate.
    console.error(`[tanca] ${roomId} : coup de bot refusé`, next?.action, e);
    return playFor(roomId, s);
  }
  if (next.player === s.current) {
    const c = botTurnCount.get(roomId);
    botTurnCount.set(roomId, c && c.turn === s.turnNumber ? { turn: c.turn, n: c.n + 1 } : { turn: s.turnNumber, n: 1 });
  }
  commit(roomId, res.state, res.events);
}

function expire(roomId: string) {
  const room = store.getRoom(roomId);
  const s = room && loadState(room);
  if (!room || !s || s.phase === 'ended') return;
  if (s.deadline > Date.now()) return schedule(roomId);
  playFor(roomId, s);
}

// ───────────────────────── HTTP ─────────────────────────

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '16kb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

app.get('/healthz', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/session', (req, res) => {
  res.json({ authenticated: siteOk(req.headers.cookie), gate: !!SITE_PASSWORD });
});

app.post('/api/login', (req, res) => {
  if (!loginLimiter.allow(`login:${req.ip}`)) return void res.status(429).json({ error: 'Trop de tentatives, réessaie plus tard.' });
  const body = passwordSchema.safeParse(req.body);
  if (!body.success || !SITE_PASSWORD || !safeEqual(sha256(body.data.password), sha256(SITE_PASSWORD))) {
    return void res.status(401).json({ error: 'Mot de passe incorrect.' });
  }
  res.cookie(SITE_COOKIE, siteToken(), { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 180 * 24 * 3600_000, path: '/' });
  res.json({ ok: true });
});

app.post('/api/logout', (_req, res) => {
  res.clearCookie(SITE_COOKIE, { path: '/' });
  res.json({ ok: true });
});

function requireSite(req: Request, res: Response, next: NextFunction) {
  if (!siteOk(req.headers.cookie)) return void res.status(401).json({ error: 'Connexion au site requise.' });
  next();
}

app.use('/api/rooms', requireSite);

app.get('/api/rooms', (_req, res) => {
  res.json(store.listRooms().map((r) => summary(r.id)));
});

/** Message d'un réglage refusé : les nôtres sont en français, ceux de zod restent génériques. */
const issue = (e: { issues: { code: string; message: string }[] }) => e.issues.find((i) => i.code === 'custom')?.message ?? 'Champs invalides.';

/** Donne son prénom à chaque bot, sans doubler celui d'un joueur. */
function withBots<T extends Place>(seats: T[], players: string[]) {
  const names = botNames(seats.filter((s) => s.kind !== 'human').map((s) => s.color), players);
  return seats.map((s) => ({ ...s, bot: s.kind === 'human' ? null : { level: s.kind, name: names.shift()! } }));
}

const newRoomId = () => newToken().slice(0, 10).replace(/[-_]/g, 'x');

app.post('/api/rooms', (req, res) => {
  if (!roomLimiter.allow(`create:${req.ip}`)) return void res.status(429).json({ error: 'Trop de salons créés, patiente un peu.' });
  const body = createRoomSchema.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: issue(body.error) });
  const id = newRoomId();
  const now = Date.now();
  const d = body.data;
  const owner = newToken();
  store.createRoom(
    {
      id,
      name: d.name,
      password_hash: d.password ? hashPassword(d.password) : '',
      owner_hash: sha256(owner),
      seats_count: d.seats.length,
      turn_hours: Math.max(1, Math.round(d.turnSeconds / 3600)),
      mode: d.mode,
      turn_seconds: d.turnSeconds,
      board: d.seats.length > 4 ? 'random' : d.board,
      vp: d.vp,
      dice: d.dice,
      scenario: d.scenario,
      ck: d.ck ? 1 : 0,
      gentle: d.gentle ? 1 : 0,
      season: d.season,
      created_at: now,
    },
    PLAYER_COLORS,
    withBots(d.seats, d.me ? [d.me.name] : []).map((s) => s.bot),
    d.seats.map((s) => s.color),
  );
  const token = newToken();
  if (d.me) store.claimSeat(id, d.me.color, d.me.name, sha256(token));
  res.json({ id, access: roomAccess(store.getRoom(id)!), owner, ...(d.me ? { seat: d.me.color, token } : {}) });
  // Seul face aux bots, tout le monde est déjà là.
  maybeStart(id);
  io.emit('lobby');
});

app.post('/api/rooms/:id/access', (req, res) => {
  const room = store.getRoom(req.params.id);
  if (!room) return void res.status(404).json({ error: 'Salon introuvable.' });
  if (!roomLimiter.allow(`access:${req.ip}:${room.id}`)) return void res.status(429).json({ error: 'Trop de tentatives, réessaie plus tard.' });
  const body = passwordSchema.safeParse(req.body);
  if (room.password_hash && (!body.success || !verifyPassword(body.data.password, room.password_hash))) return void res.status(401).json({ error: 'Mot de passe du salon incorrect.' });
  res.json({ access: roomAccess(room) });
});

function who(req: Request): Who | null {
  return identify(String(req.params.id), req.header('x-room-access') ?? undefined, req.header('x-seat-token') ?? undefined);
}

app.get('/api/push/key', (_req, res) => {
  res.json({ key: push.publicKey });
});

/** Abonne cet appareil aux notifications de son siège dans ce salon. */
app.post('/api/rooms/:id/push', (req, res) => {
  const w = who(req);
  if (!w || w.seat === null) return void res.status(403).json({ error: 'Seuls les joueurs assis reçoivent des notifications.' });
  const body = pushSubSchema.safeParse(req.body);
  if (!body.success || !endpointAllowed(body.data.endpoint)) return void res.status(400).json({ error: 'Abonnement invalide.' });
  push.learnOrigin(req.header('origin'));
  store.addPush(w.room.id, w.seat, body.data);
  res.json({ ok: true });
});

app.delete('/api/rooms/:id/push', (req, res) => {
  const w = who(req);
  if (!w) return void res.status(403).json({ error: 'Accès refusé.' });
  const body = pushEndpointSchema.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Champs invalides.' });
  store.removePush(body.data.endpoint, w.room.id);
  res.json({ ok: true });
});

app.get('/api/rooms/:id', (req, res) => {
  const w = who(req);
  if (!w) return void res.status(store.getRoom(String(req.params.id)) ? 403 : 404).json({ error: 'Accès refusé.' });
  res.json(summary(w.room.id, w.seat));
});

/** La partie telle que la voit ce joueur, pour en dessiner l'île sur l'accueil. */
app.get('/api/rooms/:id/view', (req, res) => {
  const w = who(req);
  if (!w) return void res.status(403).json({ error: 'Accès refusé.' });
  const state = loadState(w.room);
  if (!state) return void res.status(409).json({ error: 'La partie n’a pas commencé.' });
  res.json(viewFor(state, playerIndex(state, w.seat)));
});

app.post('/api/rooms/:id/seats/:idx/claim', (req, res) => {
  const w = who(req);
  if (!w) return void res.status(403).json({ error: 'Accès refusé.' });
  if (w.room.status !== 'waiting') return void res.status(409).json({ error: 'La partie a déjà commencé.' });
  if (w.seat !== null) return void res.status(409).json({ error: 'Tu occupes déjà un siège dans ce salon.' });
  const body = claimSchema.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Choisis un nom (20 caractères max).' });
  const idx = Number(req.params.idx);
  const taken = store.seats(w.room.id).some((s) => s.token_hash && s.name?.toLowerCase() === body.data.name.toLowerCase());
  if (taken) return void res.status(409).json({ error: 'Ce nom est déjà pris dans ce salon.' });
  const token = newToken();
  if (!store.claimSeat(w.room.id, idx, body.data.name, sha256(token))) return void res.status(409).json({ error: 'Ce siège vient d’être pris.' });
  res.json({ token, seat: idx });
  maybeStart(w.room.id);
  pushTable(w.room.id);
  io.emit('lobby');
});

/**
 * Droits d'administration : l'appareil qui a créé le salon, ou le mot de passe du salon.
 * Un salon ouvert n'a pas de mot de passe : seul son créateur l'administre. Essais limités.
 */
function adminRoom(req: Request, res: Response): RoomRow | null {
  const room = store.getRoom(String(req.params.id));
  if (!room) return void res.status(404).json({ error: 'Salon introuvable.' }), null;
  if (!roomLimiter.allow(`admin:${req.ip}:${room.id}`)) return void res.status(429).json({ error: 'Trop de tentatives, réessaie plus tard.' }), null;
  const owner = req.header('x-room-owner');
  if (owner && room.owner_hash && safeEqual(sha256(owner), room.owner_hash)) return room;
  if (!room.password_hash) return void res.status(403).json({ error: 'Salon ouvert : seul l’appareil qui l’a créé peut faire ça.' }), null;
  const body = passwordSchema.safeParse(req.body);
  if (!body.success || !verifyPassword(body.data.password, room.password_hash)) return void res.status(401).json({ error: 'Mot de passe du salon incorrect.' }), null;
  return room;
}

/** Reprendre un siège depuis un autre appareil : avec les droits d'administration ; l'ancien appareil perd l'accès. */
app.post('/api/rooms/:id/seats/:idx/recover', (req, res) => {
  const room = adminRoom(req, res);
  if (!room) return;
  const idx = Number(req.params.idx);
  const seat = store.seats(room.id).find((s) => s.idx === idx);
  if (!seat?.token_hash) return void res.status(409).json({ error: 'Ce siège est libre.' });
  if (seat.bot) return void res.status(409).json({ error: 'Ce siège est tenu par un bot.' });
  const token = newToken();
  store.resetSeatToken(room.id, idx, sha256(token));
  // L'ancien appareil perd l'accès, et donc ses notifications.
  store.removeSeatPush(room.id, idx);
  for (const s of socketsOf(room.id)) if (s.data.seat === idx) s.disconnect(true);
  res.json({ token, seat: idx, name: seat.name });
});

app.post('/api/rooms/:id/leave', (req, res) => {
  const w = who(req);
  if (!w || w.seat === null) return void res.status(403).json({ error: 'Accès refusé.' });
  if (w.room.status !== 'waiting') return void res.status(409).json({ error: 'Impossible de quitter une partie commencée.' });
  store.removeSeatPush(w.room.id, w.seat);
  store.releaseSeat(w.room.id, w.seat);
  res.json({ ok: true });
  pushTable(w.room.id);
  io.emit('lobby');
});

/** « Rejouer » : ouvre la partie suivante si personne ne l'a fait, et y rassied le joueur. */
app.post('/api/rooms/:id/rematch', (req, res) => {
  const w = who(req);
  if (!w || w.seat === null) return void res.status(403).json({ error: 'Seuls les joueurs de cette partie peuvent la relancer.' });
  if (w.room.status !== 'ended') return void res.status(409).json({ error: 'La partie n’est pas finie.' });
  const was = store.seats(w.room.id).find((s) => s.idx === w.seat)!;
  let next = rematchOf(store, w.room);
  let owner: string | undefined;
  if (!next) {
    if (!roomLimiter.allow(`create:${req.ip}`)) return void res.status(429).json({ error: 'Trop de salons créés, patiente un peu.' });
    owner = newToken();
    next = openRematch(store, w.room, newRoomId(), sha256(owner), Date.now());
    // La notification ramène à la fin de partie, où une seule touche suffit pour se rasseoir.
    const s = loadState(w.room);
    s?.players.forEach((p, i) => p.seat !== was.idx && tell(w.room, s, i, `${was.name} veut rejouer : ta place t’attend.`));
  }
  const token = hmac(SECRET, `rematch:${next.id}:${was.idx}`);
  const seat = joinRematch(store, next, was, token);
  res.json({ id: next.id, access: roomAccess(next), owner, ...(seat === null ? {} : { seat, token, name: was.name }) });
  maybeStart(next.id);
  pushTable(next.id);
  io.emit('lobby');
});

app.patch('/api/rooms/:id', (req, res) => {
  const room = adminRoom(req, res);
  if (!room) return;
  const raw = (req.body as { settings?: unknown }).settings;
  if (room.status === 'waiting') {
    const body = editWaitingSchema.safeParse(raw);
    if (!body.success) return void res.status(400).json({ error: issue(body.error) });
    const d = body.data;
    const staying = store.seats(room.id).flatMap((s) => (s.name && !s.bot && d.seats.some((x) => x.from === s.idx && x.kind === 'human') ? [s.name] : []));
    const moved = store.replaceSeats(room.id, withBots(d.seats, staying), PLAYER_COLORS);
    store.updateRoom(room.id, {
      name: d.name,
      mode: d.mode,
      turn_seconds: d.turnSeconds,
      turn_hours: Math.max(1, Math.round(d.turnSeconds / 3600)),
      board: d.seats.length > 4 ? 'random' : d.board,
      vp: d.vp,
      dice: d.dice,
      scenario: d.scenario,
      ck: d.ck ? 1 : 0,
      gentle: d.gentle ? 1 : 0,
      season: d.season,
      seats_count: d.seats.length,
      ...(d.newPassword === undefined ? {} : { password_hash: d.newPassword ? hashPassword(d.newPassword) : '' }),
    });
    // Les pages déjà ouvertes suivent leur siège, ou le perdent s'il a été libéré.
    for (const s of socketsOf(room.id)) if (s.data.seat !== null) s.data.seat = moved.get(s.data.seat) ?? null;
  } else {
    const body = editPlayingSchema.safeParse(raw);
    if (!body.success) return void res.status(400).json({ error: issue(body.error) });
    const d = body.data;
    if (room.mode === 'live' ? d.turnSeconds > 600 : d.turnSeconds < 3600) return void res.status(400).json({ error: 'Durée de tour incohérente avec le mode.' });
    store.updateRoom(room.id, {
      name: d.name,
      turn_seconds: d.turnSeconds,
      turn_hours: Math.max(1, Math.round(d.turnSeconds / 3600)),
      ...(d.newPassword === undefined ? {} : { password_hash: d.newPassword ? hashPassword(d.newPassword) : '' }),
    });
    const s = loadState(room);
    if (s && s.phase !== 'ended' && s.config.turnMs !== d.turnSeconds * 1000) {
      // Le tour en cours prend la nouvelle durée, avec au moins 30 s devant lui.
      const next = structuredClone(s);
      next.config.turnMs = d.turnSeconds * 1000;
      next.deadline = Math.max(next.turnStartedAt + next.config.turnMs, (s.paused?.at ?? Date.now()) + 30_000);
      commit(room.id, next, []);
    }
  }
  res.json({ access: roomAccess(store.getRoom(room.id)!) });
  maybeStart(room.id);
  pushTable(room.id);
  io.emit('lobby');
});

app.delete('/api/rooms/:id', (req, res) => {
  const room = adminRoom(req, res);
  if (!room) return;
  clearTimeout(timers.get(room.id));
  timers.delete(room.id);
  clearTimeout(reminders.get(room.id));
  reminders.delete(room.id);
  const before = store.previousRoom(room.id);
  store.deleteRoom(room.id);
  cache.delete(room.id);
  takebacks.forget(room.id);
  for (const s of socketsOf(room.id)) s.disconnect(true);
  if (before) pushRoom(before);
  res.json({ ok: true });
  io.emit('lobby');
});

const brotli = promisify(brotliCompress);
const gzip = promisify(gzipCb);

// Fichiers du client.
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDir = [path.resolve(here, '../client'), path.resolve('dist/client')].find((d) => existsSync(path.join(d, 'index.html')));
if (clientDir) {
  // Le service worker et le manifeste doivent toujours être frais.
  app.get(['/sw.js', '/manifest.webmanifest'], (req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache');
    if (req.path === '/manifest.webmanifest') res.type('application/manifest+json');
    next();
  });
  // Code, styles et modèles des pions : compressés une fois, puis gardés en mémoire. Leur adresse change à chaque version.
  const packed = new Map<string, Promise<Buffer>>();
  app.get(/^\/(assets\/[\w.-]+\.(js|css)|models\/[\w-]+\.bin)$/, async (req, res, next) => {
    const file = path.join(clientDir, req.path);
    const coding = req.acceptsEncodings('br', 'gzip');
    if (!coding || coding === 'identity' || !existsSync(file)) return next();
    const key = `${coding} ${req.path}`;
    const body = packed.get(key) ?? readFile(file).then((b) => (coding === 'br' ? brotli(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) : gzip(b)));
    packed.set(key, body);
    try {
      res.setHeader('Content-Encoding', coding);
      res.vary('Accept-Encoding');
      res.setHeader('Cache-Control', req.path.startsWith('/models/') ? 'public, max-age=86400' : 'public, max-age=31536000, immutable');
      res.type(path.extname(file)).send(await body);
    } catch (e) {
      packed.delete(key);
      res.removeHeader('Content-Encoding');
      res.removeHeader('Cache-Control');
      next(e);
    }
  });
  app.use('/assets', express.static(path.join(clientDir, 'assets'), { index: false, maxAge: '1y', immutable: true }));
  app.use('/sounds', express.static(path.join(clientDir, 'sounds'), { index: false, maxAge: '7d' }));
  app.use(express.static(clientDir, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(clientDir, 'index.html')));
}

// ───────────────────────── Temps réel ─────────────────────────

const http = createServer(app);
interface SocketData {
  roomId: string | null;
  seat: number | null;
  visible: boolean;
}
type IoSocket = Socket<ClientToServer, ServerToClient & { lobby: () => void }, Record<string, never>, SocketData>;
const io = new Server<ClientToServer, ServerToClient & { lobby: () => void }, Record<string, never>, SocketData>(http, {
  serveClient: false,
  cors: PROD ? undefined : { origin: true, credentials: true },
});

function socketsOf(roomId: string): IoSocket[] {
  return [...io.sockets.sockets.values()].filter((s) => s.data.roomId === roomId);
}

function onlineSeats(roomId: string): number[] {
  return [...new Set(socketsOf(roomId).flatMap((s) => (s.data.seat === null ? [] : [s.data.seat])))];
}

function pushRoom(roomId: string) {
  for (const s of socketsOf(roomId)) {
    const sum = summary(roomId, s.data.seat);
    if (sum) s.emit('room', sum);
  }
}

/** Un siège a bougé dans un salon : la partie dont il est la suite l'affiche aussi. */
function pushTable(roomId: string) {
  pushRoom(roomId);
  const before = store.previousRoom(roomId);
  if (before) pushRoom(before);
}

function playerIndex(state: GameState, seat: number | null): number | null {
  if (seat === null) return null;
  const i = state.players.findIndex((p) => p.seat === seat);
  return i < 0 ? null : i;
}

function broadcastState(roomId: string, state: GameState, events: GameEvent[]) {
  for (const s of socketsOf(roomId)) {
    const p = playerIndex(state, s.data.seat);
    s.emit('state', { view: viewFor(state, p), events, undo: takebacks.last(roomId, p) });
  }
  pushRoom(roomId);
}

io.use((socket, next) => {
  if (!siteOk(socket.handshake.headers.cookie)) return next(new Error('site'));
  const { roomId, access, seatToken, hidden } = (socket.handshake.auth ?? {}) as Record<string, string | undefined>;
  socket.data.roomId = null;
  socket.data.seat = null;
  socket.data.visible = !hidden;
  if (!roomId) return next(); // socket de l'accueil : n'écoute que « lobby »
  const w = identify(roomId, access, seatToken);
  if (!w) return next(new Error('room'));
  socket.data.roomId = roomId;
  socket.data.seat = w.seat;
  next();
});

io.on('connection', (socket: IoSocket) => {
  const roomId = socket.data.roomId;
  if (!roomId) return;
  const seat = socket.data.seat;
  if (seat !== null) store.touchSeat(roomId, seat);

  const room = store.getRoom(roomId)!;
  const state = loadState(room);
  const sum = summary(roomId, seat);
  if (sum) socket.emit('room', sum);
  if (state) {
    const p = playerIndex(state, seat);
    socket.emit('state', { view: viewFor(state, p), events: [], undo: takebacks.last(roomId, p) });
  }
  socket.emit('chatHistory', store.messages(roomId).map(toChat));
  pushRoom(roomId);

  // Le siège peut changer tant que la partie n'a pas commencé (administration du salon).
  socket.on('action', (raw, ack: (r: Ack) => void) => {
    const seat = socket.data.seat;
    const reply = typeof ack === 'function' ? ack : () => {};
    const parsed = actionSchema.safeParse(raw);
    if (!parsed.success) return reply({ ok: false, error: 'Action invalide.' });
    const r = store.getRoom(roomId);
    const s = r && loadState(r);
    if (!s) return reply({ ok: false, error: 'La partie n’a pas commencé.' });
    const p = playerIndex(s, seat);
    if (p === null) return reply({ ok: false, error: 'Tu regardes la partie sans y jouer.' });
    try {
      const res = applyAction(s, p, parsed.data, Date.now());
      takebacks.note(roomId, s, res.state, p, parsed.data.type);
      commit(roomId, res.state, res.events, true);
      store.touchSeat(roomId, seat!);
      reply({ ok: true });
    } catch (e) {
      if (e instanceof GameError) return reply({ ok: false, error: e.message });
      console.error(e);
      reply({ ok: false, error: 'Erreur interne.' });
    }
  });

  socket.on('undo', (ack: (r: Ack) => void) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const r = store.getRoom(roomId);
    const s = r && loadState(r);
    const p = s ? playerIndex(s, socket.data.seat) : null;
    if (p === null) return reply({ ok: false, error: 'Tu regardes la partie sans y jouer.' });
    try {
      commit(roomId, takebacks.undo(roomId, p, Date.now()), [], true);
      reply({ ok: true });
    } catch (e) {
      if (!(e instanceof GameError)) console.error(e);
      reply({ ok: false, error: e instanceof GameError ? e.message : 'Erreur interne.' });
    }
  });

  socket.on('chat', (text, ack: (r: Ack) => void) => {
    const seat = socket.data.seat;
    const reply = typeof ack === 'function' ? ack : () => {};
    const clean = String(text ?? '').trim().slice(0, 500);
    if (!clean) return reply({ ok: false });
    if (!chatLimiter.allow(`${roomId}:${seat ?? socket.id}`)) return reply({ ok: false, error: 'Doucement !' });
    const author = seat === null ? 'Spectateur' : (store.seats(roomId).find((x) => x.idx === seat)?.name ?? '?');
    const msg = store.addMessage(roomId, seat, author, clean);
    for (const s of socketsOf(roomId)) s.emit('chat', toChat(msg));
    reply({ ok: true });
  });

  socket.on('pause', (paused, ack: (r: Ack) => void) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const r = store.getRoom(roomId);
    const s = r && loadState(r);
    const p = s ? playerIndex(s, socket.data.seat) : null;
    if (!r || !s || p === null) return reply({ ok: false, error: 'Seuls les joueurs peuvent mettre en pause.' });
    if (r.mode !== 'live') return reply({ ok: false, error: 'La pause est réservée aux parties en direct.' });
    // Un solo mis en pause avant de perdre son chrono peut toujours reprendre.
    if (paused && solo(roomId)) return reply({ ok: false, error: 'En solo, rien ne presse : pas besoin de pause.' });
    try {
      commit(roomId, setPaused(s, p, !!paused, Date.now()), []);
      reply({ ok: true });
    } catch (e) {
      reply({ ok: false, error: e instanceof GameError ? e.message : 'Erreur interne.' });
    }
  });

  socket.on('presence', (visible) => {
    socket.data.visible = !!visible;
  });

  socket.on('disconnect', () => pushRoom(roomId));
});

function toChat(m: { id: number; seat: number | null; author: string; text: string; at: number }): ChatMessage {
  return { id: m.id, seat: m.seat, author: m.author, text: m.text, at: m.at };
}

// ───────────────────────── Démarrage ─────────────────────────

// Au démarrage, on rarme le minuteur de chaque partie en cours ; un balayage
// lent rattrape au besoin une échéance manquée.
for (const room of store.playingRooms()) schedule(room.id);
setInterval(() => {
  for (const room of store.playingRooms()) if (!timers.has(room.id)) schedule(room.id);
}, 60_000).unref();

http.listen(PORT, () => console.log(`[tanca] prêt sur http://localhost:${PORT}`));
