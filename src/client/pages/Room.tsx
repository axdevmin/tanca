import { syncPush } from '../pwa';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Ack, ChatMessage, ClientToServer, RoomSummary, ServerToClient, StatePayload } from '../../shared/api';
import type { Action } from '../../shared/types';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS } from '../../shared/types';
import { api, creds, listRooms, navigate, owners, roomHeaders, turnLabel } from '../api';
import { BOT_LEVEL_LABEL } from '../../shared/bots';
import { SCENARIOS } from '../../shared/scenarios';
import { Game } from '../game/Game';
import { Icon, Logo, Modal } from '../ui';
import { AdminRoom } from './AdminRoom';
import { JoinRoom } from './Lobby';

export type RoomSocket = Socket<ServerToClient, ClientToServer>;

/** Lien de reprise : /r/<id>#seat=<idx>.<jeton>, à ouvrir sur un autre appareil. */
function consumeResumeLink(roomId: string) {
  const m = location.hash.match(/^#seat=(\d+)\.([A-Za-z0-9_-]+)(?:\.(.+))?$/);
  if (!m) return;
  creds.setSeat(roomId, { seat: Number(m[1]), token: m[2], name: decodeURIComponent(m[3] ?? '') });
  history.replaceState(null, '', location.pathname);
}

export function RoomPage({ roomId }: { roomId: string }) {
  consumeResumeLink(roomId);
  const [room, setRoom] = useState<RoomSummary | null>(null);
  const [state, setState] = useState<StatePayload | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [denied, setDenied] = useState<null | 'password' | 'missing'>(null);
  const [connected, setConnected] = useState(false);
  const [gen, setGen] = useState(0);
  const sock = useRef<RoomSocket | null>(null);

  useEffect(() => {
    const seat = creds.seat(roomId);
    const access = creds.access(roomId);
    const s: RoomSocket = io({ auth: { roomId, seatToken: seat?.token, access, hidden: document.hidden ? '1' : '' }, withCredentials: true });
    sock.current = s;
    // Le serveur n'envoie de notification push que si la partie n'est pas à l'écran.
    const onVis = () => s.emit('presence', !document.hidden);
    document.addEventListener('visibilitychange', onVis);
    s.on('connect', () => {
      setConnected(true);
      onVis();
      if (seat) void syncPush(roomId);
    });
    s.on('disconnect', (why) => {
      setConnected(false);
      // Coupé par le serveur (siège repris ailleurs, salon supprimé) : on retente, et le refus dit pourquoi.
      if (why === 'io server disconnect') s.connect();
    });
    s.on('connect_error', (err) => {
      if (err.message === 'site') location.reload();
      if (err.message === 'room') {
        creds.dropSeat(roomId);
        creds.dropAccess(roomId);
        listRooms()
          .then((rs) => setDenied(rs.some((r) => r?.id === roomId) ? 'password' : 'missing'))
          .catch(() => setDenied('password'));
      }
    });
    s.on('room', setRoom);
    s.on('state', setState);
    s.on('chatHistory', setChat);
    s.on('chat', (m) => setChat((c) => [...c, m].slice(-300)));
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      s.disconnect();
      sock.current = null;
    };
  }, [roomId, gen]);

  const act = useCallback(
    (a: Action) =>
      new Promise<Ack>((resolve) => {
        if (!sock.current) return resolve({ ok: false, error: 'Hors ligne' });
        sock.current.timeout(10000).emit('action', a, (err: Error | null, r: Ack) => resolve(err ? { ok: false, error: 'Pas de réponse du serveur.' } : r));
      }),
    [],
  );
  const pause = useCallback(
    (paused: boolean) =>
      new Promise<Ack>((resolve) => {
        if (!sock.current) return resolve({ ok: false, error: 'Hors ligne' });
        sock.current.timeout(10000).emit('pause', paused, (err: Error | null, r: Ack) => resolve(err ? { ok: false, error: 'Pas de réponse du serveur.' } : r));
      }),
    [],
  );
  const say = useCallback(
    (text: string) =>
      new Promise<Ack>((resolve) => {
        if (!sock.current) return resolve({ ok: false });
        sock.current.timeout(10000).emit('chat', text, (err: Error | null, r: Ack) => resolve(err ? { ok: false } : r));
      }),
    [],
  );

  if (denied === 'missing') {
    return (
      <div className="center-screen">
        <div className="gate">
          <h1>Salon introuvable</h1>
          <button className="btn" onClick={() => navigate('/')}>
            Retour au hall
          </button>
        </div>
      </div>
    );
  }
  if (denied === 'password') return <JoinRoom room={{ id: roomId, name: 'ce salon' }} onClose={() => navigate('/')} />;
  if (!room) return <div className="center-screen muted">Connexion au salon…</div>;

  if (room.status === 'waiting' || !state) {
    return <WaitingRoom room={room} onSeat={() => setGen((g) => g + 1)} chat={chat} say={say} />;
  }
  return <Game room={room} payload={state} chat={chat} act={act} pause={pause} say={say} connected={connected} />;
}

function WaitingRoom({ room, onSeat, chat, say }: { room: RoomSummary; onSeat: () => void; chat: ChatMessage[]; say: (t: string) => Promise<Ack> }) {
  const mine = creds.seat(room.id);
  const [name, setName] = useState(mine?.name ?? localStorage.getItem('tanca.name') ?? '');
  const [err, setErr] = useState('');
  const [recover, setRecover] = useState<number | null>(null);
  const [admin, setAdmin] = useState(false);
  const missing = room.seats.filter((s) => !s.claimed).length;

  async function claim(idx: number) {
    setErr('');
    try {
      const r = await api<{ token: string; seat: number }>('POST', `/api/rooms/${room.id}/seats/${idx}/claim`, { name }, roomHeaders(room.id));
      creds.setSeat(room.id, { seat: r.seat, token: r.token, name: name.trim() });
      localStorage.setItem('tanca.name', name.trim());
      onSeat();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function leave() {
    await api('POST', `/api/rooms/${room.id}/leave`, {}, roomHeaders(room.id)).catch(() => {});
    creds.dropSeat(room.id);
    onSeat();
  }

  return (
    <div className="page">
      <div className="topnav">
        <button className="btn ghost" onClick={() => navigate('/')}>
          <Icon name="back" size={18} /> Hall
        </button>
        <div className="row">
          {(room.locked || owners.has(room.id)) && (
            <button className="btn ghost" onClick={() => setAdmin(true)}>
              <Icon name="gear" size={18} /> Administrer
            </button>
          )}
          <ShareButton roomId={room.id} />
        </div>
      </div>
      <div className="brand">
        <Logo />
        <div>
          <h1>{room.name}</h1>
          <small>
            {room.seats.length} joueurs · {room.mode === 'live' ? 'en direct' : 'en différé'}, {turnLabel(room)} · {room.vp} points · plateau{' '}
            {room.board === 'classic' ? 'classique' : 'aléatoire'}
            {room.dice === 'deck' && ' · Paquet du destin'}
            {room.ck && ' · Cités et Remparts'}
            {room.scenario && ` · Archipel : ${SCENARIOS[room.scenario].name}`} ·{' '}
            {missing ? `en attente de ${missing} joueur${missing > 1 ? 's' : ''}` : 'la partie démarre…'}
          </small>
        </div>
      </div>

      {room.mySeat === null || room.mySeat === undefined ? (
        <div className="card col" style={{ gap: 12 }}>
          <div className="field">
            <label htmlFor="pn">Ton nom dans la partie</label>
            <input id="pn" className="input" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ton prénom" />
          </div>
          <span className="muted" style={{ fontSize: 14 }}>
            Choisis ensuite une couleur libre. Ton siège est lié à cet appareil ; tu pourras l'ouvrir ailleurs grâce au lien de reprise.
          </span>
          {err && <div className="error">{err}</div>}
        </div>
      ) : (
        <div className="card row">
          <span className="grow">
            Tu joues <strong>{room.seats[room.mySeat].name}</strong>. La partie commencera dès que tous les sièges seront pris ; le plateau et l'ordre de jeu seront tirés au sort.
          </span>
          <button className="btn sm ghost" onClick={leave}>
            Quitter ce siège
          </button>
        </div>
      )}

      <div className="seats">
        {room.seats.map((s) => {
          const isMine = room.mySeat === s.idx;
          return (
            <div key={s.idx} className={`seat ${s.claimed ? '' : 'free'} ${isMine ? 'mine' : ''}`}>
              <div className="row">
                <div className="seat-token" style={{ background: PLAYER_COLORS[s.idx] }} />
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{s.claimed ? s.name : 'Siège libre'}</div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {PLAYER_COLOR_NAMES[s.idx]}
                    {s.bot && ` · bot ${BOT_LEVEL_LABEL[s.bot]}`}
                    {s.online && !s.bot && (
                      <>
                        {' · '}
                        <span className="online" /> en ligne
                      </>
                    )}
                  </div>
                </div>
              </div>
              {!s.claimed && (room.mySeat === null || room.mySeat === undefined) && (
                <button className="btn primary" disabled={!name.trim()} onClick={() => claim(s.idx)}>
                  Incarner ce joueur
                </button>
              )}
              {s.claimed && !s.bot && !isMine && (room.locked || owners.has(room.id)) && (room.mySeat === null || room.mySeat === undefined) && (
                <button className="btn sm ghost" onClick={() => setRecover(s.idx)}>
                  C'est moi, sur un autre appareil
                </button>
              )}
            </div>
          );
        })}
      </div>

      <MiniChat chat={chat} say={say} />
      {admin && <AdminRoom room={room} onClose={() => setAdmin(false)} />}
      {recover !== null && <RecoverSeat roomId={room.id} seat={recover} onClose={() => setRecover(null)} onDone={onSeat} />}
    </div>
  );
}

function MiniChat({ chat, say }: { chat: ChatMessage[]; say: (t: string) => Promise<Ack> }) {
  const [text, setText] = useState('');
  return (
    <div className="card col" style={{ padding: 0, gap: 0 }}>
      <div className="side-section" style={{ borderBottom: 0, paddingBottom: 0 }}>
        <h2>Discussion</h2>
      </div>
      <div className="feed" style={{ maxHeight: 260, minHeight: 80 }}>
        {chat.length === 0 && <span className="faint">Aucun message pour l'instant.</span>}
        {chat.map((m) => (
          <div key={m.id} className="msg">
            <span className="who" style={{ color: m.seat !== null ? PLAYER_COLORS[m.seat] : undefined }}>
              {m.author}
            </span>
            <span className="txt">{m.text}</span>
          </div>
        ))}
      </div>
      <form
        className="chat-form"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (text.trim()) say(text).then((r) => r.ok && setText(''));
        }}
      >
        <input className="input grow" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Un mot pour les autres…" aria-label="Message" />
        <button className="btn">Envoyer</button>
      </form>
    </div>
  );
}

export function ShareButton({ roomId }: { roomId: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn"
      onClick={() => {
        navigator.clipboard?.writeText(`${location.origin}/r/${roomId}`);
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
    >
      <Icon name="link" size={18} /> {done ? 'Lien copié' : 'Copier le lien du salon'}
    </button>
  );
}

export function RecoverSeat({ roomId, seat, onClose, onDone }: { roomId: string; seat: number; onClose: () => void; onDone: () => void }) {
  const [pw, setPw] = useState('');
  const owner = owners.has(roomId);
  const [err, setErr] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const r = await api<{ token: string; seat: number; name: string }>('POST', `/api/rooms/${roomId}/seats/${seat}/recover`, { password: pw }, owners.headers(roomId));
      creds.setSeat(roomId, { seat: r.seat, token: r.token, name: r.name });
      onClose();
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  return (
    <Modal title="Reprendre ce siège" onClose={onClose}>
      <form className="col" style={{ gap: 14 }} onSubmit={submit}>
        <p className="muted" style={{ margin: 0 }}>
          L'appareil qui occupait ce siège en perdra l'accès. À n'utiliser que pour ton propre siège.
        </p>
        {!owner && (
          <div className="field">
            <label htmlFor="rcp">Mot de passe du salon</label>
            <input id="rcp" className="input" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
          </div>
        )}
        {err && <div className="error">{err}</div>}
        <button className="btn primary" disabled={!owner && !pw}>
          Reprendre le siège
        </button>
      </form>
    </Modal>
  );
}
