import { InstallBanner } from '../InstallBanner';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { io } from 'socket.io-client';
import type { RoomSummary } from '../../shared/api';
import { ago, api, creds, listRooms, owners, navigate, remaining, turnLabel } from '../api';
import { AdminRoom } from './AdminRoom';
import { DEFAULT_SETTINGS, RoomFields, settingsBody, type RoomSettings } from './RoomForm';
import { useLiveShots } from '../liveShots';
import { pushOn, pushSupport, syncNewPush, togglePush, usePushChoices } from '../pwa';
import { Icon, Logo, Modal, Toast, Wordmark } from '../ui';

export function Lobby() {
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState('join');
  const [joining, setJoining] = useState<RoomSummary | null>(null);
  const [admin, setAdmin] = useState<{ room: RoomSummary; removing?: boolean } | null>(null);
  const [toast, setToast] = useState('');
  const mine = creds.allSeats();
  usePushChoices();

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
  const lists = [
    { key: 'join', label: 'À rejoindre', rooms: joinable, act: 'Rejoindre' },
    { key: 'watch', label: 'À regarder', rooms: watch, act: 'Regarder' },
    { key: 'ended', label: 'Terminées', rooms: ended, act: 'Revoir' },
  ].filter((l) => l.key === 'join' || l.rooms.length > 0);
  const myIds = [...toPlay, ...running].map((r) => r.id).join();
  useEffect(() => void syncNewPush(myIds ? myIds.split(',') : []), [myIds]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  const shot = useLiveShots([...toPlay, ...running]);
  const shown = lists.find((l) => l.key === tab) ?? lists[0];

  return (
    <div className="page hall">
      <header className="topnav">
        <h1 className="brand">
          <Logo size={62} />
          <Wordmark height={32} />
        </h1>
        <div className="row" style={{ gap: 4 }}>
          <button className="btn ghost logout" onClick={() => api('POST', '/api/logout').then(() => location.reload())} aria-label="Se déconnecter" title="Se déconnecter">
            <Icon name="logout" />
            <span className="wide-only">Se déconnecter</span>
          </button>
        </div>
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
        <main className="hall-main">
          <section aria-label="Tes parties">
            {toPlay.length + running.length > 0 ? (
              <Shelf count={toPlay.length + running.length}>
                {[...toPlay, ...running].map((r) => (
                  <GameOnTable key={r.id} r={r} mine={toPlay.includes(r)} onOpen={() => open(r)} shot={shot(r.id)} onBell={pushSupport() === 'no' ? undefined : async () => setToast(await togglePush(r))} onAdmin={r.locked || owners.has(r.id) ? (removing) => setAdmin({ room: r, removing }) : undefined} />
                ))}
              </Shelf>
            ) : (
              <article className="on-table none">
                <Tray />
                <div className="slip">
                  <h2>La table est libre</h2>
                  <p>Crée un salon, choisis les sièges et complète avec des bots si tu veux jouer tout de suite.</p>
                  <div className="acts">
                    <button className="btn primary" onClick={() => setCreating(true)}>
                      Créer un salon
                    </button>
                  </div>
                </div>
              </article>
            )}
          </section>
          <section className="board-list" aria-label="Salons">
            <div className="list-head">
            <div className="tabs">
              {lists.map((l) => (
                <button key={l.key} className={`tab ${l === shown ? 'on' : ''}`} aria-pressed={l === shown} onClick={() => setTab(l.key)}>
                  {l.label} <span className="count">{l.rooms.length}</span>
                </button>
              ))}
            </div>
              <button className="btn primary create" onClick={() => setCreating(true)} aria-label="Créer un salon">
                <Icon name="plus" size={18} /> <span className="wide-only">Créer un salon</span>
              </button>
            </div>
            <div className="scroll" key={shown.key}>
              {shown.rooms.length ? (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Partie</th>
                      <th scope="col" className="wide-only">
                        Joueurs
                      </th>
                      <th scope="col" className="wide-only">
                        Rythme
                      </th>
                      <th scope="col" className="wide-only">
                        Extension
                      </th>
                      <th scope="col" className="wide-only">
                        Victoire
                      </th>
                      <th scope="col">
                        <span className="sr-only">Action</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.rooms.map((r) => (
                      <RoomLine key={r.id} r={r} act={shown.act} onOpen={() => open(r)} onAdmin={() => setAdmin({ room: r })} />
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="nobody">Aucun salon n’attend de joueur. Crée le tien avec le bouton jaune et invite tes amis.</p>
              )}
              <InstallBanner />
            </div>
          </section>
        </main>
      )}

      {toast && <Toast key={toast} text={toast} />}
      {creating && <CreateRoom onClose={() => setCreating(false)} />}
      {admin && <AdminRoom {...admin} onClose={() => setAdmin(null)} />}
      {joining && <JoinRoom room={joining} onClose={() => setJoining(null)} />}
    </div>
  );
}

const extensionOf = (r: RoomSummary) => (r.ck ? 'Cités et Remparts' : r.scenario === 'stars' ? 'Constellations' : r.scenario ? 'Archipel' : null);

const SeatDots = ({ r }: { r: RoomSummary }) => (
  <span className="seat-dots" aria-hidden="true">
    {r.seats.map((s) => (
      <span key={s.idx} className={`dot ${s.claimed ? '' : 'open'}`} style={s.claimed ? { background: s.color } : undefined} />
    ))}
  </span>
);

/** Une partie posée sur la table : un plateau hexagonal bordé de bois, avec l'île telle qu'elle est maintenant. */
const Tray = ({ shot, soon, paused }: { shot?: string | null; soon?: boolean; paused?: boolean }) => (
  <div className={`tray ${paused ? 'paused' : ''}`}>
    <i />
    <img src={shot || '/art/ile.webp'} alt="" className={!shot && soon ? 'soon' : undefined} />
    {paused && (
      <span className="halt">
        <Icon name="pause" size={34} />
      </span>
    )}
  </div>
);

/** Tes parties défilent d'un bord à l'autre de la table : au doigt, au pavé tactile, ou par les flèches à la souris. */
function Shelf({ count, children }: { count: number; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ prev: false, next: false });
  const look = () => {
    const el = row.current!;
    setMore({ prev: el.scrollLeft > 8, next: el.scrollLeft < el.scrollWidth - el.clientWidth - 8 });
  };
  useEffect(() => {
    look();
    addEventListener('resize', look);
    return () => removeEventListener('resize', look);
  }, [count]);
  const go = (way: 1 | -1) => {
    const el = row.current!;
    const step = (el.firstElementChild as HTMLElement).offsetWidth + 28;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: way * step, behavior: calm ? 'auto' : 'smooth' });
  };
  return (
    <div className="shelf">
      <div className={`games ${count === 1 ? 'alone' : ''}`} ref={row} onScroll={look}>
        {children}
      </div>
      {more.prev && (
        <button className="btn icon prev" onClick={() => go(-1)} aria-label="Parties précédentes">
          <Icon name="back" />
        </button>
      )}
      {more.next && (
        <button className="btn icon next" onClick={() => go(1)} aria-label="Parties suivantes">
          <Icon name="back" />
        </button>
      )}
    </div>
  );
}

/** Une de tes parties : le plateau, et sa fiche glissée dessous. */
function GameOnTable({ r, mine, shot, onBell, onOpen, onAdmin }: { r: RoomSummary; mine: boolean; shot: string | null; onBell?: () => Promise<void>; onOpen: () => void; onAdmin?: (removing: boolean) => void }) {
  const waiting = r.status === 'waiting';
  const free = r.seats.filter((s) => !s.claimed).length;
  const left = r.deadline && !r.paused ? remaining(r.deadline - Date.now()) : null;
  const who = waiting ? `Il manque ${free} joueur${free > 1 ? 's' : ''}` : r.paused ? 'En pause' : mine ? (left ? `Il te reste ${left}` : 'C’est ton tour') : `On attend ${r.waitingFor.join(', ')}${left ? ` · ${left}` : ''}`;
  const act = mine ? 'Jouer' : 'Ouvrir';
  const told = pushOn(r.id);
  const [busy, setBusy] = useState(false);
  return (
    <article className={`on-table ${mine ? 'mine' : ''}`} onClick={onOpen}>
      <Tray shot={shot} soon={!waiting} paused={r.paused} />
      <div className="slip">
        {mine && <strong className="call">À toi de jouer</strong>}
        <div className="slip-head">
          {/* Toute la fiche ouvre la partie ; le nom est un bouton pour le clavier et les lecteurs d'écran. */}
          <h2>
            <button className="clip" aria-label={`${act} : ${r.name}`} onClick={(e) => (e.stopPropagation(), onOpen())}>
              {r.name}
            </button>
          </h2>
          <div className="acts">
            {onBell && (
              <button
                className={`btn ghost icon bell ${told ? 'on' : ''}`}
                disabled={busy}
                aria-pressed={told}
                aria-label={`Notifications : ${r.name}`}
                title={told ? 'Notifications activées, appuie pour les couper' : 'Notifications coupées, appuie pour les activer'}
                onClick={(e) => {
                  e.stopPropagation();
                  setBusy(true);
                  void onBell().finally(() => setBusy(false));
                }}
              >
                <Icon name={told ? 'bell' : 'bellOff'} />
              </button>
            )}
            {onAdmin && (
              <>
                <button className="btn ghost icon" onClick={(e) => (e.stopPropagation(), onAdmin(false))} aria-label={`Modifier ${r.name}`} title="Modifier">
                  <Icon name="pencil" />
                </button>
                <button className="btn ghost icon bin" onClick={(e) => (e.stopPropagation(), onAdmin(true))} aria-label={`Supprimer ${r.name}`} title="Supprimer">
                  <Icon name="trash" />
                </button>
              </>
            )}
          </div>
        </div>
        <p className="who">{who}</p>
        <p>
          {[waiting ? 'Pas commencée' : `Tour ${r.turnNumber}`, `${r.vp} pts`, extensionOf(r)].filter(Boolean).join(' · ')}
        </p>
        <ul className="seated" aria-label={waiting ? 'Joueurs' : 'Joueurs et points'}>
          {r.seats.map((s) => (
            <li key={s.idx} className={s.name && r.waitingFor.includes(s.name) ? 'on' : ''}>
              <span className={`dot ${s.claimed ? '' : 'open'}`} style={s.claimed ? { background: s.color } : undefined} />
              <span className="clip">{s.claimed ? s.name : 'libre'}</span>
              {s.points !== null && <b className="num">{s.points}</b>}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

function RoomLine({ r, act, onOpen, onAdmin }: { r: RoomSummary; act: string; onOpen: () => void; onAdmin: () => void }) {
  const taken = r.seats.filter((s) => s.claimed).length;
  const free = r.seats.length - taken;
  const state =
    r.status === 'waiting' ? `${free} place${free > 1 ? 's' : ''} libre${free > 1 ? 's' : ''}` : r.status === 'ended' ? `Finie ${ago(r.updatedAt)}` : r.paused ? 'En pause' : `On attend ${r.waitingFor.join(', ')}`;
  return (
    <tr className="room-item" onClick={onOpen}>
      <td>
        <span className="room-name">
          {r.name}
          {r.locked && (
            <span role="img" aria-label="Protégé par un mot de passe" title="Protégé par un mot de passe">
              <Icon name="lock" size={16} />
            </span>
          )}
        </span>
        <small>
          <span className="narrow-only">
            <SeatDots r={r} />
          </span>
          {state}
          <span className="narrow-only">{[null, extensionOf(r), r.mode === 'live' ? 'en direct' : null].filter((x, i) => !i || x).join(' · ')}</span>
        </small>
      </td>
      <td className="wide-only">
        <SeatDots r={r} />
        <span className="sr-only">
          {taken} sur {r.seats.length}
        </span>
      </td>
      <td className="wide-only">{r.mode === 'live' ? `En direct, ${turnLabel(r)}` : `En différé, ${turnLabel(r)}`}</td>
      <td className="wide-only">{extensionOf(r) ?? 'Aucune'}</td>
      <td className="wide-only">{r.vp} points</td>
      <td>
        <div className="row" style={{ gap: 2, justifyContent: 'flex-end' }}>
          {(r.locked || owners.has(r.id)) && (
            <button className="btn ghost icon sm" onClick={(e) => (e.stopPropagation(), onAdmin())} aria-label={`Administrer ${r.name}`} title="Administrer">
              <Icon name="gear" />
            </button>
          )}
          <button className="btn sm" onClick={(e) => (e.stopPropagation(), onOpen())} aria-label={`${act} : ${r.name}`}>
            {act}
          </button>
        </div>
      </td>
    </tr>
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
