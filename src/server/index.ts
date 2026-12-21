import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';
import { Server, type Socket } from 'socket.io';
import { Store, type RoomRow } from './db';
import { hashPassword, hmac, loadSecret, newToken, parseCookies, RateLimiter, safeEqual, sha256, verifyPassword } from './security';
import { actionSchema, claimSchema, createRoomSchema, passwordSchema } from './schemas';
import { applyAction, autoPlay, createGame, GameError, viewFor, waitingOn } from '../shared/engine';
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
  if (access && safeEqual(access, roomAccess(room))) return { room, seat: null };
  return null;
}

// ───────────────────────── État des parties ─────────────────────────

const cache = new Map<string, GameState>();

function loadState(room: RoomRow): GameState | null {
  if (cache.has(room.id)) return cache.get(room.id)!;
  if (!room.state) return null;
  const s = JSON.parse(room.state) as GameState;
  cache.set(room.id, s);
  return s;
}

function summary(roomId: string, mySeat: number | null = null): RoomSummary | null {
  const room = store.getRoom(roomId);
  if (!room) return null;
  const state = loadState(room);
  const online = onlineSeats(roomId);
  return {
    id: room.id,
    name: room.name,
    status: room.status,
    turnHours: room.turn_hours,
    seats: store.seats(roomId).map((s) => ({
      idx: s.idx,
      name: s.name,
      color: s.color,
      claimed: !!s.token_hash,
      online: online.includes(s.idx),
      lastSeen: s.last_seen,
    })),
    createdAt: room.created_at,
    updatedAt: room.updated_at,
    waitingFor: state ? waitingOn(state).map((i) => state.players[i].name) : [],
    turnNumber: state?.turnNumber ?? 0,
    deadline: state && state.phase !== 'ended' ? state.deadline : null,
    mySeat,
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
    { turnMs: room.turn_hours * 3600_000 },
  );
  cache.set(roomId, state);
  store.saveState(roomId, state, 'playing');
  broadcastState(roomId, state, [{ type: 'turn', player: state.current }]);
}

function commit(roomId: string, state: GameState, events: GameEvent[]) {
  cache.set(roomId, state);
  store.saveState(roomId, state, state.phase === 'ended' ? 'ended' : 'playing');
  broadcastState(roomId, state, events);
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

app.post('/api/rooms', (req, res) => {
  if (!roomLimiter.allow(`create:${req.ip}`)) return void res.status(429).json({ error: 'Trop de salons créés, patiente un peu.' });
  const body = createRoomSchema.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ error: 'Champs invalides.' });
  const id = newToken().slice(0, 10).replace(/[-_]/g, 'x');
  const now = Date.now();
  store.createRoom(
    { id, name: body.data.name, password_hash: hashPassword(body.data.password), seats_count: body.data.seats, turn_hours: body.data.turnHours, created_at: now },
    PLAYER_COLORS,
  );
  const room = store.getRoom(id)!;
  res.json({ id, access: roomAccess(room) });
  io.emit('lobby');
});

app.post('/api/rooms/:id/access', (req, res) => {
  const room = store.getRoom(req.params.id);
  if (!room) return void res.status(404).json({ error: 'Salon introuvable.' });
  if (!roomLimiter.allow(`access:${req.ip}:${room.id}`)) return void res.status(429).json({ error: 'Trop de tentatives, réessaie plus tard.' });
  const body = passwordSchema.safeParse(req.body);
  if (!body.success || !verifyPassword(body.data.password, room.password_hash)) return void res.status(401).json({ error: 'Mot de passe du salon incorrect.' });
  res.json({ access: roomAccess(room) });
});

function who(req: Request): Who | null {
  return identify(String(req.params.id), req.header('x-room-access') ?? undefined, req.header('x-seat-token') ?? undefined);
}

app.get('/api/rooms/:id', (req, res) => {
  const w = who(req);
  if (!w) return void res.status(store.getRoom(String(req.params.id)) ? 403 : 404).json({ error: 'Accès refusé.' });
  res.json(summary(w.room.id, w.seat));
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
  pushRoom(w.room.id);
  maybeStart(w.room.id);
  io.emit('lobby');
});

/** Reprendre un siège depuis un autre appareil : le mot de passe du salon suffit, l'ancien appareil perd l'accès. */
app.post('/api/rooms/:id/seats/:idx/recover', (req, res) => {
  const room = store.getRoom(String(req.params.id));
  if (!room) return void res.status(404).json({ error: 'Salon introuvable.' });
  if (!roomLimiter.allow(`recover:${req.ip}:${room.id}`)) return void res.status(429).json({ error: 'Trop de tentatives.' });
  const body = passwordSchema.safeParse(req.body);
  if (!body.success || !verifyPassword(body.data.password, room.password_hash)) return void res.status(401).json({ error: 'Mot de passe du salon incorrect.' });
  const idx = Number(req.params.idx);
  const seat = store.seats(room.id).find((s) => s.idx === idx);
  if (!seat?.token_hash) return void res.status(409).json({ error: 'Ce siège est libre.' });
  const token = newToken();
  store.resetSeatToken(room.id, idx, sha256(token));
  for (const s of socketsOf(room.id)) if (s.data.seat === idx) s.disconnect(true);
  res.json({ token, seat: idx, name: seat.name });
});

app.post('/api/rooms/:id/leave', (req, res) => {
  const w = who(req);
  if (!w || w.seat === null) return void res.status(403).json({ error: 'Accès refusé.' });
  if (w.room.status !== 'waiting') return void res.status(409).json({ error: 'Impossible de quitter une partie commencée.' });
  store.releaseSeat(w.room.id, w.seat);
  res.json({ ok: true });
  pushRoom(w.room.id);
  io.emit('lobby');
});

app.delete('/api/rooms/:id', (req, res) => {
  const room = store.getRoom(String(req.params.id));
  if (!room) return void res.status(404).json({ error: 'Salon introuvable.' });
  const body = passwordSchema.safeParse(req.body);
  if (!body.success || !verifyPassword(body.data.password, room.password_hash)) return void res.status(401).json({ error: 'Mot de passe du salon incorrect.' });
  for (const s of socketsOf(room.id)) s.disconnect(true);
  store.deleteRoom(room.id);
  cache.delete(room.id);
  res.json({ ok: true });
  io.emit('lobby');
});

// Fichiers du client.
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDir = [path.resolve(here, '../client'), path.resolve('dist/client')].find((d) => existsSync(path.join(d, 'index.html')));
if (clientDir) {
  app.use(express.static(clientDir, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(clientDir, 'index.html')));
}

// ───────────────────────── Temps réel ─────────────────────────

const http = createServer(app);
interface SocketData {
  roomId: string | null;
  seat: number | null;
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

function playerIndex(state: GameState, seat: number | null): number | null {
  if (seat === null) return null;
  const i = state.players.findIndex((p) => p.seat === seat);
  return i < 0 ? null : i;
}

function broadcastState(roomId: string, state: GameState, events: GameEvent[]) {
  for (const s of socketsOf(roomId)) {
    s.emit('state', { view: viewFor(state, playerIndex(state, s.data.seat)), events });
  }
  pushRoom(roomId);
  io.emit('lobby');
}

io.use((socket, next) => {
  if (!siteOk(socket.handshake.headers.cookie)) return next(new Error('site'));
  const { roomId, access, seatToken } = (socket.handshake.auth ?? {}) as Record<string, string | undefined>;
  socket.data.roomId = null;
  socket.data.seat = null;
  if (!roomId) return next(); // socket du hall : n'écoute que « lobby »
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
  if (state) socket.emit('state', { view: viewFor(state, playerIndex(state, seat)), events: [] });
  socket.emit('chatHistory', store.messages(roomId).map(toChat));
  pushRoom(roomId);

  socket.on('action', (raw, ack: (r: Ack) => void) => {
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
      commit(roomId, res.state, res.events);
      store.touchSeat(roomId, seat!);
      reply({ ok: true });
    } catch (e) {
      if (e instanceof GameError) return reply({ ok: false, error: e.message });
      console.error(e);
      reply({ ok: false, error: 'Erreur interne.' });
    }
  });

  socket.on('chat', (text, ack: (r: Ack) => void) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const clean = String(text ?? '').trim().slice(0, 500);
    if (!clean) return reply({ ok: false });
    if (!chatLimiter.allow(`${roomId}:${seat ?? socket.id}`)) return reply({ ok: false, error: 'Doucement !' });
    const author = seat === null ? 'Spectateur' : (store.seats(roomId).find((x) => x.idx === seat)?.name ?? '?');
    const msg = store.addMessage(roomId, seat, author, clean);
    for (const s of socketsOf(roomId)) s.emit('chat', toChat(msg));
    reply({ ok: true });
  });

  socket.on('disconnect', () => pushRoom(roomId));
});

function toChat(m: { id: number; seat: number | null; author: string; text: string; at: number }): ChatMessage {
  return { id: m.id, seat: m.seat, author: m.author, text: m.text, at: m.at };
}

// ───────────────────────── Délais de 24 h ─────────────────────────

function sweepDeadlines() {
  const now = Date.now();
  for (const room of store.playingRooms()) {
    const s = loadState(room);
    if (!s || s.phase === 'ended' || s.deadline > now) continue;
    try {
      const r = autoPlay(s, now);
      commit(room.id, r.state, r.events);
      console.log(`[tanca] ${room.id} : délai dépassé, jeu automatique.`);
    } catch (e) {
      console.error(`[tanca] ${room.id} : échec du jeu automatique`, e);
      s.deadline = now + 3600_000; // on réessaiera dans une heure plutôt que toutes les 30 s
    }
  }
}
setInterval(sweepDeadlines, 30_000).unref();
sweepDeadlines();

http.listen(PORT, () => console.log(`[tanca] prêt sur http://localhost:${PORT}`));
