import { InstallBanner } from '../InstallBanner';
import { useEffect, useState, type FormEvent } from 'react';
import { io } from 'socket.io-client';
import type { RoomSummary } from '../../shared/api';
import { ago, api, creds, listRooms, owners, navigate, remaining } from '../api';
import { AdminRoom } from './AdminRoom';
import { DEFAULT_SETTINGS, RoomFields, settingsBody, type RoomSettings } from './RoomForm';
import { boardShot } from '../shots';
import { Icon, Logo, Modal, Wordmark } from '../ui';

export function Lobby() {
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState<RoomSummary | null>(null);
  const [admin, setAdmin] = useState<RoomSummary | null>(null);
  const mine = creds.allSeats();

  useEffect(() => {
    const load = () =>
      listRooms()
        .then((r) => (setRooms(r.filter(Boolean)), setFailed(false)))
        .catch(() => setFailed(true));
    load();
    // Le hall se met à jour tout seul quand un salon bouge.
    const s = io({ withCredentials: true });
    s.on('lobby', load);
    // Après une coupure, ou au retour dans l'app, la liste a pu vieillir.
    s.io.on('reconnect', load);
    const back = () => !document.hidden && load();
    document.addEventListener('visibilitychange', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      s.disconnect();
    };
  }, []);

  const open = (r: RoomSummary) => {
    if (!r.locked || mine[r.id] || creds.access(r.id)) navigate(`/r/${r.id}`);
    else setJoining(r);
  };

  const list = rooms ?? [];
  const isMine = (r: RoomSummary) => !!mine[r.id];
  const toPlay = list.filter((r) => isMine(r) && !r.paused && r.waitingFor.includes(mine[r.id].name)).sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity));
  const running = list.filter((r) => isMine(r) && !toPlay.includes(r) && r.status !== 'ended');
  const joinable = list.filter((r) => !isMine(r) && r.status === 'waiting');
  const watch = list.filter((r) => !isMine(r) && r.status === 'playing');
  const ended = list.filter((r) => r.status === 'ended');
  const rows = (rs: RoomSummary[]) => (
    <div className="room-list">
      {rs.map((r) => (
        <RoomItem key={r.id} r={r} onOpen={() => open(r)} onAdmin={() => setAdmin(r)} />
      ))}
    </div>
  );

  return (
    <div className="page">
      <header className="topnav">
        <h1 className="brand">
          <Logo size={62} />
          <Wordmark height={32} />
        </h1>
        <button className="btn primary" onClick={() => setCreating(true)}>
          <Icon name="plus" size={18} /> Créer
        </button>
      </header>

      {failed && (
        <div className="notice" role="alert">
          Tanca ne répond pas : la liste peut être en retard. Elle se remettra à jour toute seule.
        </div>
      )}

      {rooms === null ? (
        <div className="col" aria-busy="true" aria-label="Chargement des parties">
          <div className="skeleton" style={{ height: 180 }} />
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      ) : (
        <main className="lobby">
          {toPlay.length > 0 && (
            <section className="wide" aria-label="À toi de jouer">
              <div className="turns">
                {toPlay.map((r, i) => (
                  <TurnCard small={i > 0} key={r.id} r={r} onOpen={() => open(r)} />
                ))}
              </div>
            </section>
          )}
          {(running.length > 0 || !toPlay.length) && (
          <section>
            <h2>{toPlay.length ? 'Tes autres parties' : 'Tes parties'}</h2>
            {running.length ? (
              rows(running)
            ) : (
              <div className="empty">
                <img className="view" src="/art/ile.webp" alt="" />
                <span>Aucune partie en cours. Crée un salon, choisis les sièges et complète la table avec des bots si tu veux jouer tout de suite.</span>
                                  <button className="btn" onClick={() => setCreating(true)}>
                    Créer un salon
                  </button>
              </div>
            )}
          </section>
          )}
          <section>
            <h2>Salons à rejoindre</h2>
            {joinable.length ? rows(joinable) : <div className="empty">Aucun salon n’attend de joueur.</div>}
          </section>
          {watch.length > 0 && (
            <section>
              <h2>À regarder</h2>
              {rows(watch)}
            </section>
          )}
          {ended.length > 0 && (
            <section>
              <h2>Terminées</h2>
              {rows(ended)}
            </section>
          )}
        </main>
      )}

      <InstallBanner />

      <footer>
        <button className="btn ghost sm" style={{ marginLeft: -14 }} onClick={() => api('POST', '/api/logout').then(() => location.reload())}>
          Se déconnecter
        </button>
      </footer>

      {creating && <CreateRoom onClose={() => setCreating(false)} />}
      {admin && <AdminRoom room={admin} onClose={() => setAdmin(null)} />}
      {joining && <JoinRoom room={joining} onClose={() => setJoining(null)} />}
    </div>
  );
}

const extensionOf = (r: RoomSummary) => (r.ck ? 'Cités et Remparts' : r.scenario ? 'Archipel' : null);

const SeatDots = ({ r }: { r: RoomSummary }) => (
  <span className="seat-dots" aria-hidden="true">
    {r.seats.map((s) => (
      <span key={s.idx} className={`dot ${s.claimed ? '' : 'open'}`} style={s.claimed ? { background: s.color } : undefined} />
    ))}
  </span>
);

const When = ({ r }: { r: RoomSummary }) => (
  <div className="when">
    <strong>À toi de jouer</strong>
    {r.deadline && <span>{remaining(r.deadline - Date.now())} restantes</span>}
  </div>
);

function TurnCard({ r, onOpen, small }: { r: RoomSummary; onOpen: () => void; small: boolean }) {
  return (
    <article className={`turn-card ${small ? 'small' : 'big'}`} onClick={onOpen}>
      <img className="view" src={boardShot(r.id) ?? '/art/ile.webp'} alt="" />
      {!small && <When r={r} />}
      <div className="body">
        <h2>{r.name}</h2>
        {small && <When r={r} />}
        <p>{[r.turnNumber ? `Tour ${r.turnNumber}` : 'Mise en place', extensionOf(r), r.mode === 'live' ? 'en direct' : null].filter(Boolean).join(' · ')}</p>
        <SeatDots r={r} />
        <button className="btn primary" onClick={(e) => (e.stopPropagation(), onOpen())}>
          {small ? 'Jouer' : 'Jouer mon tour'}
        </button>
      </div>
    </article>
  );
}

function RoomItem({ r, onOpen, onAdmin }: { r: RoomSummary; onOpen: () => void; onAdmin: () => void }) {
  const free = r.seats.filter((s) => !s.claimed).length;
  const state =
    r.status === 'waiting'
      ? `${free} place${free > 1 ? 's' : ''} libre${free > 1 ? 's' : ''}`
      : r.status === 'ended'
        ? `Finie ${ago(r.updatedAt)}`
        : r.paused
          ? 'En pause'
          : `On attend ${r.waitingFor.join(', ')}`;
  const meta = [state, extensionOf(r), r.status === 'ended' ? null : r.mode === 'live' ? 'en direct' : 'en différé'].filter(Boolean).join(' · ');
  return (
    <div className="room-row">
      <button className="room-item" onClick={onOpen}>
        <span className="grow">
          <span className="room-name">
            {r.name}
            {r.locked && (
              <span role="img" aria-label="Protégé par un mot de passe" title="Protégé par un mot de passe">
                <Icon name="lock" size={16} />
              </span>
            )}
          </span>
          <small>{meta}</small>
        </span>
        <SeatDots r={r} />
      </button>
      {(r.locked || owners.has(r.id)) && (
        <button className="btn ghost icon sm" onClick={onAdmin} aria-label={`Administrer ${r.name}`} title="Administrer">
          <Icon name="gear" />
        </button>
      )}
    </div>
  );
}

function CreateRoom({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [v, setV] = useState<RoomSettings>(DEFAULT_SETTINGS);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ id: string; access: string; owner: string }>('POST', '/api/rooms', { name, password: pw || undefined, seats: v.seats.map((s) => s.kind), ...settingsBody(v) });
      creds.setAccess(r.id, r.access);
      owners.set(r.id, r.owner);
      navigate(`/r/${r.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Nouveau salon" onClose={onClose} wide>
      <form className="col" style={{ gap: 16 }} onSubmit={submit}>
        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div className="field grow" style={{ minWidth: 200 }}>
            <label htmlFor="rn">Nom du salon</label>
            <input id="rn" className="input" autoFocus maxLength={40} placeholder="Partie du jeudi" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field grow" style={{ minWidth: 200 }}>
            <label htmlFor="rp">Mot de passe du salon</label>
            <input id="rp" className="input" type="text" autoComplete="off" placeholder="Facultatif" value={pw} onChange={(e) => setPw(e.target.value)} />
            <span className="faint" style={{ fontSize: 15 }}>
              {pw.length === 0 ? 'Sans mot de passe, tous ceux qui ont accès au site peuvent entrer.' : pw.length < 3 ? '3 caractères au moins.' : 'Il sera demandé pour entrer dans le salon.'}
            </span>
          </div>
        </div>
        <RoomFields v={v} set={(p) => setV({ ...v, ...p })} />
        {err && <div className="error" role="alert">{err}</div>}
        <button className="btn primary lg stick" disabled={!name.trim() || (pw.length > 0 && pw.length < 3) || busy}>
          Créer et choisir mon siège
        </button>
      </form>
    </Modal>
  );
}

export function JoinRoom({ room, onClose }: { room: { id: string; name: string }; onClose?: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ access: string }>('POST', `/api/rooms/${room.id}/access`, { password: pw });
      creds.setAccess(room.id, r.access);
      if (location.pathname === `/r/${room.id}`) location.reload();
      else navigate(`/r/${room.id}`);
    } catch (e) {
      setBusy(false);
      setErr((e as Error).message);
    }
  }
  return (
    <Modal title={`Rejoindre « ${room.name} »`} onClose={onClose}>
      <form className="col" style={{ gap: 14 }} onSubmit={submit}>
        <div className="field">
          <label htmlFor="jp">Mot de passe du salon</label>
          <input id="jp" className="input" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
        </div>
        {err && <div className="error" role="alert">{err}</div>}
        <button className="btn primary lg" disabled={!pw || busy}>
          Entrer dans le salon
        </button>
      </form>
    </Modal>
  );
}
