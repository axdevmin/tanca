import { useEffect, useState, type FormEvent } from 'react';
import { io } from 'socket.io-client';
import type { RoomSummary } from '../../shared/api';
import { ago, api, creds, listRooms, navigate, remaining } from '../api';
import { Icon, Logo, Modal } from '../ui';

const STATUS: Record<RoomSummary['status'], string> = { waiting: 'En attente de joueurs', playing: 'En cours', ended: 'Terminée' };

export function Lobby() {
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState<RoomSummary | null>(null);
  const mine = creds.allSeats();

  useEffect(() => {
    const load = () => listRooms().then((r) => setRooms(r.filter(Boolean)));
    load();
    // Le hall se met à jour tout seul quand un salon bouge.
    const s = io({ withCredentials: true });
    s.on('lobby', load);
    return () => {
      s.disconnect();
    };
  }, []);

  const open = (r: RoomSummary) => {
    if (mine[r.id] || creds.access(r.id)) navigate(`/r/${r.id}`);
    else setJoining(r);
  };

  const myRooms = (rooms ?? []).filter((r) => mine[r.id]);
  const others = (rooms ?? []).filter((r) => !mine[r.id]);

  return (
    <div className="page">
      <div className="topnav">
        <div className="brand">
          <Logo />
          <div>
            <h1>Tanca</h1>
            <small>Un tour par jour, à ton rythme.</small>
          </div>
        </div>
        <div className="row">
          <button className="btn ghost" onClick={() => api('POST', '/api/logout').then(() => location.reload())}>
            Se déconnecter
          </button>
          <button className="btn primary" onClick={() => setCreating(true)}>
            <Icon name="plus" size={18} /> Créer un salon
          </button>
        </div>
      </div>

      <section className="col" style={{ gap: 12 }}>
        <h2 style={{ fontSize: 18 }}>Mes parties</h2>
        {rooms === null ? (
          <p className="muted">Chargement…</p>
        ) : myRooms.length === 0 ? (
          <div className="card muted">Tu n'as pas encore de siège. Crée un salon ou rejoins celui d'un ami.</div>
        ) : (
          myRooms.map((r) => <RoomItem key={r.id} r={r} me={mine[r.id]?.name} onOpen={() => open(r)} />)
        )}
      </section>

      {others.length > 0 && (
        <section className="col" style={{ gap: 12 }}>
          <h2 style={{ fontSize: 18 }}>Autres salons</h2>
          {others.map((r) => (
            <RoomItem key={r.id} r={r} onOpen={() => open(r)} />
          ))}
        </section>
      )}

      {creating && <CreateRoom onClose={() => setCreating(false)} />}
      {joining && <JoinRoom room={joining} onClose={() => setJoining(null)} />}
    </div>
  );
}

function RoomItem({ r, me, onOpen }: { r: RoomSummary; me?: string; onOpen: () => void }) {
  const myTurn = me && r.waitingFor.includes(me);
  return (
    <button className="room-item" onClick={onOpen}>
      <div className="seat-dots">
        {r.seats.map((s) => (
          <span key={s.idx} className="dot" style={{ background: s.claimed ? s.color : 'transparent', border: s.claimed ? 0 : '1.5px dashed #555' }} />
        ))}
      </div>
      <div className="grow">
        <div style={{ fontWeight: 600 }}>{r.name}</div>
        <div className="muted" style={{ fontSize: 13.5 }}>
          {STATUS[r.status]}
          {r.status === 'waiting' && ` · ${r.seats.filter((s) => s.claimed).length}/${r.seats.length} joueurs`}
          {r.status === 'playing' && r.waitingFor.length > 0 && ` · on attend ${r.waitingFor.join(', ')}`}
          {r.status === 'playing' && r.deadline && ` · ${remaining(r.deadline - Date.now())} restantes`}
          {' · '}
          {ago(r.updatedAt)}
        </div>
      </div>
      {myTurn ? <span className="chip accent">À toi de jouer</span> : me ? <span className="chip">{me}</span> : null}
      <Icon name="chevron" />
    </button>
  );
}

function CreateRoom({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [seats, setSeats] = useState(4);
  const [hours, setHours] = useState(24);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ id: string; access: string }>('POST', '/api/rooms', { name, password: pw, seats, turnHours: hours });
      creds.setAccess(r.id, r.access);
      navigate(`/r/${r.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Nouveau salon" onClose={onClose}>
      <form className="col" style={{ gap: 14 }} onSubmit={submit}>
        <div className="field">
          <label htmlFor="rn">Nom du salon</label>
          <input id="rn" className="input" autoFocus maxLength={40} placeholder="Partie du jeudi" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="rp">Mot de passe du salon</label>
          <input id="rp" className="input" type="text" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} />
          <span className="faint" style={{ fontSize: 12.5 }}>À transmettre aux joueurs. Il sert aussi à récupérer un siège depuis un autre appareil.</span>
        </div>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="field grow">
            <label htmlFor="rs">Joueurs</label>
            <select id="rs" className="input" value={seats} onChange={(e) => setSeats(Number(e.target.value))}>
              <option value={2}>2 joueurs</option>
              <option value={3}>3 joueurs</option>
              <option value={4}>4 joueurs</option>
            </select>
          </div>
          <div className="field grow">
            <label htmlFor="rh">Temps par tour</label>
            <select id="rh" className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
              <option value={1}>1 heure</option>
              <option value={4}>4 heures</option>
              <option value={12}>12 heures</option>
              <option value={24}>24 heures</option>
              <option value={48}>48 heures</option>
              <option value={72}>72 heures</option>
            </select>
          </div>
        </div>
        {err && <div className="error">{err}</div>}
        <button className="btn primary lg" disabled={!name.trim() || pw.length < 3 || busy}>
          Créer et choisir mon siège
        </button>
      </form>
    </Modal>
  );
}

export function JoinRoom({ room, onClose }: { room: { id: string; name: string }; onClose?: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const r = await api<{ access: string }>('POST', `/api/rooms/${room.id}/access`, { password: pw });
      creds.setAccess(room.id, r.access);
      if (location.pathname === `/r/${room.id}`) location.reload();
      else navigate(`/r/${room.id}`);
    } catch (e) {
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
        {err && <div className="error">{err}</div>}
        <button className="btn primary lg" disabled={!pw}>
          Entrer dans le salon
        </button>
      </form>
    </Modal>
  );
}
