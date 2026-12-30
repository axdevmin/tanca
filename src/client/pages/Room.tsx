import { syncPush } from '../pwa';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Ack, ChatMessage, ClientToServer, RoomSummary, ServerToClient, StatePayload } from '../../shared/api';
import type { Action } from '../../shared/types';
import { hasSeason, SEASON_NAMES } from '../../shared/seasons';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS } from '../../shared/types';
import { api, creds, listRooms, navigate, owners, roomHeaders, turnLabel } from '../api';
import { BOT_LEVEL_LABEL } from '../../shared/bots';
import { GuideDialog } from '../guide';
import { modeName, modeOf } from '../modes';
import { Game } from '../game/Game';
import { Icon, initial, Logo, Modal, Robot, seatInk } from '../ui';
import { useShape, Vista, vistaArt } from '../vista';
import { AdminRoom } from './AdminRoom';
import { JoinRoom } from './Lobby';

const NO_CHAT: ChatMessage[] = [];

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
  /** `null` tant que le serveur n'a pas envoyé l'historique. */
  const [chat, setChat] = useState<ChatMessage[] | null>(null);
  const [denied, setDenied] = useState<null | 'password' | 'missing'>(null);
  const [connected, setConnected] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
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
      setUnreachable(false);
      onVis();
      if (seat) void syncPush(roomId);
    });
    s.on('disconnect', (why) => {
      setConnected(false);
      // Coupé par le serveur (siège repris ailleurs, salon supprimé) : on retente, et le refus dit pourquoi.
      if (why === 'io server disconnect') s.connect();
    });
    s.on('connect_error', (err) => {
      setConnected(false);
      if (err.message === 'site') location.reload();
      else if (err.message !== 'room') setUnreachable(true);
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
    s.on('chat', (m) => setChat((c) => [...(c ?? []), m].slice(-300)));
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
  const undo = useCallback(
    () =>
      new Promise<Ack>((resolve) => {
        if (!sock.current) return resolve({ ok: false, error: 'Hors ligne' });
        sock.current.timeout(10000).emit('undo', (err: Error | null, r: Ack) => resolve(err ? { ok: false, error: 'Pas de réponse du serveur.' } : r));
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
        <div className="table" />
        <div className="gate">
          <h1>Salon introuvable</h1>
          <p>Il a été supprimé, ou le lien est incomplet.</p>
          <button className="btn" onClick={() => navigate('/')}>
            Retour à l’accueil
          </button>
        </div>
      </div>
    );
  }
  if (denied === 'password') return <JoinRoom room={{ id: roomId, name: 'ce salon' }} onClose={() => navigate('/')} />;
  if (!room)
    return (
      <div className="center-screen">
        <div className="table" />
        <div className="gate" style={{ textAlign: 'center' }}>
          <Logo size={130} />
          <p role="status">{unreachable ? 'Tanca ne répond pas. On réessaie tout seul, garde cette page ouverte.' : 'Connexion au salon…'}</p>
          <button className="btn" onClick={() => navigate('/')}>
            Retour à l’accueil
          </button>
        </div>
      </div>
    );

  if (room.status === 'waiting' || !state) {
    return <WaitingRoom room={room} onSeat={() => setGen((g) => g + 1)} chat={chat ?? []} say={say} connected={connected} />;
  }
  return <Game room={room} payload={state} chat={chat ?? NO_CHAT} chatReady={chat !== null} act={act} undo={undo} pause={pause} say={say} connected={connected} />;
}

function WaitingRoom({ room, onSeat, chat, say, connected }: { connected: boolean; room: RoomSummary; onSeat: () => void; chat: ChatMessage[]; say: (t: string) => Promise<Ack> }) {
  const mine = creds.seat(room.id);
  const [name, setName] = useState(mine?.name ?? localStorage.getItem('tanca.name') ?? '');
  const [err, setErr] = useState('');
  const [recover, setRecover] = useState<number | null>(null);
  const [admin, setAdmin] = useState(false);
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const missing = room.seats.filter((s) => !s.claimed).length;
  const seated = room.mySeat !== null && room.mySeat !== undefined;
  const shape = useShape();
  const summary = [
    modeName(room),
    ...(hasSeason(room.scenario) ? [room.season === 'random' ? 'saison au hasard' : SEASON_NAMES[room.season].toLowerCase()] : []),
    `${room.mode === 'live' ? 'en direct' : 'en différé'}, ${turnLabel(room)}`,
  ];
  const facts: [string, string][] = [
    ['Victoire', `${room.vp} points`],
    ...(room.scenario || room.board === 'small' ? [] : ([['Plateau', room.board === 'classic' ? 'classique' : 'aléatoire']] as [string, string][])),
    ...(room.board === 'small' || room.gentle ? ([['Variantes', [room.board === 'small' && 'Partie éclair', room.gentle && (room.scenario === 'stars' ? 'Trou noir clément' : 'Brume clémente')].filter(Boolean).join(', ')]] as [string, string][]) : []),
    ...(room.dice === 'deck' ? ([['Production', 'Paquet du destin']] as [string, string][]) : []),
  ];

  async function claim(idx: number) {
    if (!name.trim()) {
      setErr('Écris d’abord ton nom.');
      return document.getElementById('pn')?.focus();
    }
    setErr('');
    setBusy(true);
    try {
      const r = await api<{ token: string; seat: number }>('POST', `/api/rooms/${room.id}/seats/${idx}/claim`, { name }, roomHeaders(room.id));
      creds.setSeat(room.id, { seat: r.seat, token: r.token, name: name.trim() });
      localStorage.setItem('tanca.name', name.trim());
      onSeat();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    await api('POST', `/api/rooms/${room.id}/leave`, {}, roomHeaders(room.id)).catch(() => {});
    creds.dropSeat(room.id);
    onSeat();
  }

  return (
    <div className="windowed waiting">
      <div className="table" />
      <Vista art={room.status === 'waiting' ? vistaArt(room, shape) : null} />
      <header className="topnav">
        <button className="btn paper" onClick={() => navigate('/')}>
          <Icon name="back" size={18} /> Accueil
        </button>
        {(room.locked || owners.has(room.id)) && (
          <button className="btn paper" onClick={() => setAdmin(true)}>
            <Icon name="gear" size={18} /> Administrer
          </button>
        )}
      </header>
      <main className="page">
        <section className="now" aria-labelledby="room">
          <div className="sheet">
            {!connected && (
              <div className="notice" role="alert">
                Connexion perdue, on réessaie…
              </div>
            )}
            <h1 id="room">{room.name}</h1>
            <p>{summary.join(' · ')}</p>
            <p className="lack">
              {!missing
                ? 'La partie démarre…'
                : room.rematch
                  ? `Il manque ${missing} joueur${missing > 1 ? 's' : ''}. Ceux de la dernière partie sont invités sur leur accueil ; tu peux aussi envoyer le lien.`
                  : `Il manque ${missing} joueur${missing > 1 ? 's' : ''} pour commencer. Envoie le lien du salon.`}
            </p>
            {missing > 0 && (
              <div className="make-bar">
                <ShareButton roomId={room.id} main={seated} />
              </div>
            )}
          </div>
        </section>

        <div className="lobby">
          <section>
            <h2>{seated ? 'Autour de la table' : 'Choisis ton siège'}</h2>
            {!seated && (
              <div className="field" style={{ marginBottom: 6 }}>
                <label htmlFor="pn">Ton nom dans la partie</label>
                <input id="pn" className="input" maxLength={20} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ton prénom" />
                {err && (
                  <div className="error" role="alert">
                    {err}
                  </div>
                )}
              </div>
            )}
            <div className="seats">
              {room.seats.map((s) => {
                const isMine = room.mySeat === s.idx;
                return (
                  <div key={s.idx} className={`seat ${s.claimed ? '' : 'free'} ${isMine ? 'mine' : ''}`}>
                    {s.bot ? (
                      <Robot color={s.idx} size={38} />
                    ) : (
                      <span className={`hex ${s.claimed ? '' : 'free'}`} style={seatInk(s.idx)} aria-hidden="true">
                        <i>{s.claimed && initial(s.name)}</i>
                      </span>
                    )}
                    <div className="grow">
                      <strong>{s.claimed ? s.name : 'Siège libre'}</strong>
                      <div className="muted">
                        {PLAYER_COLOR_NAMES[s.idx]}
                        {isMine && ' · toi'}
                        {s.bot && ` · bot ${BOT_LEVEL_LABEL[s.bot]}`}
                        {s.online && !s.bot && !isMine && ' · en ligne'}
                      </div>
                    </div>
                    {!s.claimed && !seated && (
                      <button className="btn primary" disabled={busy} onClick={() => claim(s.idx)}>
                        M’asseoir
                      </button>
                    )}
                    {isMine && (
                      <button className="btn sm" onClick={leave}>
                        Me lever
                      </button>
                    )}
                    {s.claimed && !s.bot && !isMine && !seated && (room.locked || owners.has(room.id)) && (
                      <button className="btn sm ghost" onClick={() => setRecover(s.idx)}>
                        C’est moi
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <span className="muted">
              {seated ? 'La partie commence dès que tous les sièges sont pris. Le plateau et l’ordre de jeu sont tirés au sort.' : 'Ton siège est lié à cet appareil. Tu pourras l’ouvrir ailleurs avec le lien de reprise.'}
            </span>
          </section>

          <section>
            <h2>La partie</h2>
            <div className="card">
              <dl className="facts">
                {facts.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <button className="btn" style={{ width: '100%', marginTop: 14 }} onClick={() => setHelp(true)}>
                <Icon name="rules" size={18} /> Comment jouer
              </button>
            </div>
            <MiniChat chat={chat} say={say} />
          </section>
        </div>
      </main>

      {help && <GuideDialog mode={modeOf(room).key} vp={room.vp} quick={room.board === 'small'} gentle={room.gentle} onClose={() => setHelp(false)} />}
      {admin && <AdminRoom room={room} onClose={() => setAdmin(false)} />}
      {recover !== null && <RecoverSeat roomId={room.id} seat={recover} onClose={() => setRecover(null)} onDone={onSeat} />}
    </div>
  );
}

function MiniChat({ chat, say }: { chat: ChatMessage[]; say: (t: string) => Promise<Ack> }) {
  const [text, setText] = useState('');
  const feed = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [chat.length]);
  return (
    <div className="card col" style={{ padding: 0, gap: 0 }}>
      <div ref={feed} className="feed" role="log" aria-label="Discussion" style={{ maxHeight: 260 }}>
        {chat.length === 0 && <span className="muted">Personne n’a encore écrit. Dis bonjour aux autres.</span>}
        {chat.map((m) => (
          <div key={m.id} className="msg">
            <span className="who">
              {m.seat !== null && <span className="dot" style={{ background: PLAYER_COLORS[m.seat] }} />}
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

/** `small` : juste l'icône, qui devient une coche une fois le lien copié. `main` : c'est ce qu'il reste à faire. */
export function ShareButton({ roomId, small, main }: { roomId: string; small?: boolean; main?: boolean }) {
  const [done, setDone] = useState('');
  const url = `${location.origin}/r/${roomId}`;
  // Sur téléphone, la feuille de partage mène droit à la messagerie.
  const canShare = !!navigator.share && matchMedia('(pointer: coarse)').matches;
  const go = async () => {
    try {
      if (canShare) return await navigator.share({ title: 'Tanca', url });
      await navigator.clipboard.writeText(url);
      setDone('Lien copié');
      setTimeout(() => setDone(''), 1800);
    } catch (e) {
      // Partage refermé : rien à dire. Copie refusée : on donne le lien à copier à la main.
      if ((e as Error).name !== 'AbortError') window.prompt('Copie ce lien :', url);
    }
  };
  const label = done || (canShare ? 'Envoyer le lien' : 'Copier le lien du salon');
  if (small)
    return (
      <button className="btn icon" onClick={() => void go()} aria-label={label} title={label}>
        <Icon name={done ? 'check' : 'link'} />
        <span className="sr-only" role="status">
          {done}
        </span>
      </button>
    );
  return (
    <button className={`btn ${main ? 'primary' : ''}`} onClick={() => void go()}>
      <Icon name={done ? 'check' : 'link'} size={18} /> {label}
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
          L’appareil qui occupait ce siège en perdra l’accès. À n’utiliser que pour ton propre siège.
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
