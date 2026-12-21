import { CK_VP } from '../../shared/ck';
import { InstallBanner } from '../InstallBanner';
import { useEffect, useState, type FormEvent } from 'react';
import { io } from 'socket.io-client';
import type { RoomSummary } from '../../shared/api';
import { ago, api, creds, listRooms, navigate, remaining, turnLabel } from '../api';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS, type ScenarioId } from '../../shared/types';
import { SCENARIOS } from '../../shared/scenarios';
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

      <InstallBanner />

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
          {r.mode === 'live' ? 'Direct' : 'Différé'} · {STATUS[r.status]}
          {r.status === 'waiting' && ` · ${r.seats.filter((s) => s.claimed).length}/${r.seats.length} joueurs`}
          {r.status === 'playing' && r.waitingFor.length > 0 && ` · on attend ${r.waitingFor.join(', ')}`}
          {r.status === 'playing' && r.deadline && r.mode === 'async' && ` · ${remaining(r.deadline - Date.now())} restantes`}
          {' · '}
          {ago(r.updatedAt)}
        </div>
      </div>
      {myTurn ? <span className="chip accent">À toi de jouer</span> : me ? <span className="chip">{me}</span> : null}
      <Icon name="chevron" />
    </button>
  );
}

type SeatKind = 'human' | 'easy' | 'medium' | 'hard';
const SEAT_LABEL: Record<SeatKind, string> = { human: 'Joueur', easy: 'Bot facile', medium: 'Bot moyen', hard: 'Bot difficile' };
const LIVE_TIMES = [60, 90, 120, 180, 300];
const ASYNC_TIMES = [4, 12, 24, 48, 72];

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string, string?][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text, hint]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          <strong>{text}</strong>
          {hint && <span>{hint}</span>}
        </button>
      ))}
    </div>
  );
}

function CreateRoom({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [mode, setMode] = useState<'live' | 'async'>('async');
  const [liveTime, setLiveTime] = useState(90);
  const [asyncTime, setAsyncTime] = useState(24);
  const [board, setBoard] = useState<'random' | 'classic'>('random');
  const [dice, setDice] = useState<'dice' | 'deck'>('dice');
  const [scenario, setScenario] = useState<ScenarioId | ''>('');
  const [ck, setCk] = useState(false);
  const maxSeats = scenario || ck ? 4 : 6;
  function pickExtension(v: ScenarioId | '' | 'ck') {
    setCk(v === 'ck');
    setScenario(v === 'ck' ? '' : v);
    if (v === 'ck') setDice('dice');
    setVp(v === 'ck' ? CK_VP : v ? SCENARIOS[v].vp : 10);
    if (v && seats.length > 4) setSeats(seats.slice(0, 4));
  }
  const [vp, setVp] = useState(10);
  const [seats, setSeats] = useState<SeatKind[]>(['human', 'human', 'human', 'human']);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const humans = seats.filter((k) => k === 'human').length;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ id: string; access: string }>('POST', '/api/rooms', {
        name,
        password: pw,
        seats,
        mode,
        turnSeconds: mode === 'live' ? liveTime : asyncTime * 3600,
        board: seats.length > 4 ? 'random' : board,
        vp,
        dice,
        scenario: scenario || null,
        ck,
      });
      creds.setAccess(r.id, r.access);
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
            <input id="rp" className="input" type="text" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label>Rythme</label>
          <Segmented
            label="Rythme de la partie"
            value={mode}
            onChange={setMode}
            options={[
              ['live', 'En direct', 'Tout le monde est là ; tours chronométrés'],
              ['async', 'En différé', 'Chacun joue quand il peut'],
            ]}
          />
        </div>

        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div className="field grow" style={{ minWidth: 160 }}>
            <label htmlFor="rt">Temps par tour</label>
            {mode === 'live' ? (
              <select id="rt" className="input" value={liveTime} onChange={(e) => setLiveTime(Number(e.target.value))}>
                {LIVE_TIMES.map((t) => (
                  <option key={t} value={t}>
                    {t < 60 ? `${t} s` : `${Math.floor(t / 60)} min${t % 60 ? ` ${t % 60} s` : ''}`}
                  </option>
                ))}
              </select>
            ) : (
              <select id="rt" className="input" value={asyncTime} onChange={(e) => setAsyncTime(Number(e.target.value))}>
                {ASYNC_TIMES.map((t) => (
                  <option key={t} value={t}>
                    {t} heures
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="field grow" style={{ minWidth: 160 }}>
            <label htmlFor="rx">Extension</label>
            <select id="rx" className="input" value={ck ? 'ck' : scenario} onChange={(e) => pickExtension(e.target.value as ScenarioId | '' | 'ck')}>
              <option value="">Jeu de base</option>
              <option value="ck">Cités et Remparts</option>
              {(Object.keys(SCENARIOS) as ScenarioId[]).map((k) => (
                <option key={k} value={k}>
                  Archipel : {SCENARIOS[k].name}
                </option>
              ))}
            </select>
          </div>
          {!scenario && (
          <div className="field grow" style={{ minWidth: 160 }}>
            <label htmlFor="rb">Plateau</label>
            <select id="rb" className="input" value={seats.length > 4 ? 'random' : board} disabled={seats.length > 4} onChange={(e) => setBoard(e.target.value as 'random' | 'classic')}>
              <option value="random">Aléatoire</option>
              <option value="classic">Classique (disposition fixe)</option>
            </select>
          </div>
          )}
          {!ck && (
          <div className="field grow" style={{ minWidth: 160 }}>
            <label htmlFor="rd">Production</label>
            <select id="rd" className="input" value={dice} onChange={(e) => setDice(e.target.value as 'dice' | 'deck')}>
              <option value="dice">Dés</option>
              <option value="deck">Paquet du destin</option>
            </select>
          </div>
          )}
          <div className="field" style={{ width: 130 }}>
            <label htmlFor="rv">Points pour gagner</label>
            <input id="rv" className="input" type="number" min={5} max={20} value={vp} onChange={(e) => setVp(Math.max(5, Math.min(20, Number(e.target.value) || 10)))} />
          </div>
        </div>

        <div className="field">
          <label>Sièges</label>
          <div className="col" style={{ gap: 6 }}>
            {seats.map((k, i) => (
              <div key={i} className="row">
                <span className="dot" style={{ background: PLAYER_COLORS[i], width: 14, height: 14 }} />
                <span style={{ width: 60 }} className="muted">
                  {PLAYER_COLOR_NAMES[i]}
                </span>
                <select
                  className="input grow"
                  aria-label={`Siège ${PLAYER_COLOR_NAMES[i]}`}
                  value={k}
                  onChange={(e) => setSeats(seats.map((x, j) => (j === i ? (e.target.value as SeatKind) : x)))}
                >
                  {(Object.keys(SEAT_LABEL) as SeatKind[]).map((v) => (
                    <option key={v} value={v} disabled={v !== 'human' && humans === 1 && k === 'human'}>
                      {SEAT_LABEL[v]}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn ghost icon sm" aria-label="Retirer ce siège" disabled={seats.length <= 2} onClick={() => setSeats(seats.filter((_, j) => j !== i))}>
                  <Icon name="x" size={16} />
                </button>
              </div>
            ))}
            {seats.length < maxSeats && (
              <button type="button" className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setSeats([...seats, 'human'])}>
                <Icon name="plus" size={16} /> Ajouter un siège
              </button>
            )}
          </div>
          <span className="faint" style={{ fontSize: 12.5 }}>
            {humans === 1 ? 'Partie en solo contre les bots : elle démarre dès que tu prends ton siège.' : `La partie démarre quand les ${humans} joueurs ont pris leur siège.`}
            {seats.length > 4 && ' Grande tablée : plateau de 30 cases et phase de construction spéciale après chaque tour.'}
            {dice === 'deck' && ' Paquet du destin : 36 cartes réparties comme deux dés, rebattues à la carte Nouvel An.'}
            {ck && ' Cités et Remparts : marchandises, chevaliers contre les barbares, améliorations de ville et cartes progrès (4 joueurs au plus).'}
            {scenario && ` Archipel, ${SCENARIOS[scenario].name} : ${SCENARIOS[scenario].summary} (4 joueurs au plus)`}
          </span>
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
