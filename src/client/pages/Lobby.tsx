import { InstallBanner } from '../InstallBanner';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { io } from 'socket.io-client';
import type { RoomSummary } from '../../shared/api';
import { PLAYER_COLORS } from '../../shared/types';
import { ago, api, creds, listRooms, owners, navigate, remaining, turnLabel } from '../api';
import { AdminRoom } from './AdminRoom';
import { DEFAULT_SETTINGS, ModeField, RoomFields, settingsBody, type RoomSettings } from './RoomForm';
import { modeArt, modeName, modeOf } from '../modes';
import { useLiveShots } from '../liveShots';
import { pushOn, pushSupport, syncNewPush, togglePush, usePushChoices } from '../pwa';
import { declineRematch, listNames, rematchInvites, replay } from '../rematch';
import { ThemeDialog } from '../themes';
import { Icon, Logo, Modal, Toast, Version, Wordmark } from '../ui';
import { useShape, Vista, vistaArt } from '../vista';

export function Lobby() {
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState('join');
  const [joining, setJoining] = useState<RoomSummary | null>(null);
  const [admin, setAdmin] = useState<{ room: RoomSummary; removing?: boolean } | null>(null);
  const [toast, setToast] = useState('');
  const [theming, setTheming] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const mine = creds.allSeats();
  usePushChoices();

  useEffect(() => {
    const load = () =>
      listRooms()
        .then((r) => (setRooms(r.filter(Boolean)), setFailed(false)))
        .catch(() => setFailed(true));
    load();
    // L'accueil se met à jour tout seul quand un salon bouge.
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
  const invites = rematchInvites(list);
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
  const shape = useShape();
  /** Dans la fenêtre : la partie la plus urgente, sinon la première en cours. */
  const [now, ...others] = [...toPlay, ...running];
  const { shot, vista } = useLiveShots([...toPlay, ...running], now && now.status !== 'waiting' ? now.id : null, shape);
  const shown = lists.find((l) => l.key === tab) ?? lists[0];
  /** Ce qu'on peut faire d'une partie sans l'ouvrir. */
  const acts = (r: RoomSummary): Acts => ({
    onBell: pushSupport() === 'no' ? undefined : async () => setToast(await togglePush(r)),
    onAdmin: r.locked || owners.has(r.id) ? (removing) => setAdmin({ room: r, removing }) : undefined,
  });
  const create = () => setCreating(true);
  const make = (
    <div className="make-bar">
      <button className="btn" onClick={create}>
        <Icon name="plus" size={18} /> Nouvelle partie
      </button>
    </div>
  );

  return (
    <div className="windowed home">
      <Vista key={now?.id ?? 'none'} art={rooms ? vistaArt(now ?? null, shape) : null} shot={vista} onClick={now && (() => open(now))} />
      <header className="topnav">
        <div className="brand">
          <h1 className="brand">
            <Logo size={56} />
            <Wordmark height={30} />
          </h1>
          <Version />
        </div>
        <button className="btn icon paper narrow-only" popoverTarget="home-menu" aria-label="Menu" title="Menu">
          <Icon name="menu" />
        </button>
        <div id="home-menu" popover="auto" ref={menu}>
          <button className="btn paper" onClick={() => (menu.current?.hidePopover?.(), setTheming(true))}>
            <Icon name="palette" /> Thème
          </button>
          <button className="btn paper" onClick={() => api('POST', '/api/logout').then(() => location.reload())}>
            <Icon name="logout" /> Se déconnecter
          </button>
        </div>
      </header>

      {theming && <ThemeDialog inGame onClose={() => setTheming(false)} />}

      <main className="page">
        {rooms === null ? (
          <section className="now" aria-busy="true" aria-label="Chargement des parties">
            <div className="sheet">
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          </section>
        ) : now ? (
          <Now r={now} mine={toPlay.includes(now)} onOpen={() => open(now)} {...acts(now)} />
        ) : (
          <section className="now" aria-labelledby="now">
            <div className="sheet">
              <h2 id="now">Ton île t’attend</h2>
              <p>Tu n’as pas de partie en cours. Crée la tienne, avec des amis ou contre des bots.</p>
              <button className="btn primary big" onClick={create}>
                <Icon name="plus" size={20} /> Nouvelle partie
              </button>
            </div>
          </section>
        )}

        {failed && (
          <div className="notice" role="alert">
            Tanca ne répond pas : la liste peut être en retard. Elle se remettra à jour toute seule.
          </div>
        )}

        {invites.map((r) => (
          <Invite key={r.id} r={r} onError={setToast} onPass={() => (declineRematch(r.next!.id), setRooms([...list]))} />
        ))}

        {others.length > 0 && (
          <section className="my-games" aria-labelledby="mine">
            <div className="section-head">
              <h2 id="mine">Tes autres parties</h2>
              {make}
            </div>
            <div className="games">
              {others.map((r) => (
                <GameCard key={r.id} r={r} mine={toPlay.includes(r)} onOpen={() => open(r)} shot={shot(r.id)} {...acts(r)} />
              ))}
            </div>
          </section>
        )}

        {rooms !== null && (
          <section className="board-list" aria-labelledby="others">
            <div className="section-head">
              <h2 id="others">Autres salons</h2>
              {now && !others.length && make}
            </div>
            <div className="tabs">
              {lists.map((l) => (
                <button key={l.key} className={`tab ${l === shown ? 'on' : ''}`} aria-pressed={l === shown} onClick={() => setTab(l.key)}>
                  {l.label} <span className="count">{l.rooms.length}</span>
                </button>
              ))}
            </div>
            <div className="scroll" key={shown.key}>
              {shown.rooms.length ? (
                <table>
                  <thead>
                    <tr>
                      <th scope="col" colSpan={2}>
                        Partie
                      </th>
                      <th scope="col" className="wide-only">
                        Joueurs
                      </th>
                      <th scope="col" className="wide-only">
                        Rythme
                      </th>
                      <th scope="col" className="wide-only">
                        Mode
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
                <p className="nobody">Aucun salon n’attend de joueur. Crée une partie et invite tes amis.</p>
              )}
            </div>
            <InstallBanner />
          </section>
        )}
      </main>

      {toast && <Toast key={toast} text={toast} />}
      {creating && <CreateRoom onClose={() => setCreating(false)} />}
      {admin && <AdminRoom {...admin} onClose={() => setAdmin(null)} />}
      {joining && <JoinRoom room={joining} onClose={() => setJoining(null)} />}
    </div>
  );
}

const SeatDots = ({ r }: { r: RoomSummary }) => (
  <span className="seat-dots" aria-hidden="true">
    {r.seats.map((s) => (
      <span key={s.idx} className={`dot ${s.claimed ? '' : 'open'}`} style={s.claimed ? { background: s.color } : undefined} />
    ))}
  </span>
);

/** Quelqu'un relance une table où tu as joué : une touche pour te rasseoir. */
function Invite({ r, onError, onPass }: { r: RoomSummary; onError: (m: string) => void; onPass: () => void }) {
  const [busy, setBusy] = useState(false);
  const names = r.next!.names;
  return (
    <div className="invite">
      <p>
        <strong>{names.length ? `${listNames(names)} ${names.length > 1 ? 'veulent' : 'veut'} rejouer` : 'La table est relancée'}</strong>
        <span className="clip">Suite de « {r.name} »</span>
      </p>
      <button
        className="btn"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          replay(r).catch((e: Error) => (setBusy(false), onError(e.message)));
        }}
      >
        Reprendre ma place
      </button>
      <button className="btn ghost icon" onClick={onPass} aria-label={`Sans moi : ${r.name}`} title="Sans moi">
        <Icon name="x" />
      </button>
    </div>
  );
}

/** Où en est une partie, en quelques mots. */
function stage(r: RoomSummary, mine: boolean) {
  const waiting = r.status === 'waiting';
  const free = r.seats.filter((s) => !s.claimed).length;
  const left = r.deadline && !r.paused ? remaining(r.deadline - Date.now()) : null;
  return {
    left,
    who: waiting ? `Il manque ${free} joueur${free > 1 ? 's' : ''}` : r.paused ? 'En pause' : mine ? (left ? `Il te reste ${left}` : 'C’est ton tour') : `On attend ${r.waitingFor.join(', ')}${left ? ` · ${left}` : ''}`,
    where: [modeName(r), waiting ? 'pas commencée' : r.turnNumber ? `tour ${r.turnNumber}` : 'mise en place'].join(' · '),
  };
}

/** Les joueurs et leurs points. Sur une fiche étroite, l'initiale dans la pastille remplace le nom. */
const Seated = ({ r }: { r: RoomSummary }) => (
  <ul className="seated" aria-label={r.status === 'waiting' ? 'Joueurs' : 'Joueurs et points'}>
    {r.seats.map((s) => (
      <li key={s.idx} className={s.name && r.waitingFor.includes(s.name) ? 'on' : ''}>
        <span className={`dot ${s.claimed ? '' : 'open'}`} style={s.claimed ? { background: s.color, color: DARK_INK.has(PLAYER_COLORS[s.idx]) ? '#241a14' : '#fff' } : undefined}>
          <i aria-hidden="true">{s.claimed ? [...(s.name ?? '')][0]?.toUpperCase() : ''}</i>
        </span>
        <span className="name clip">{s.claimed ? s.name : 'libre'}</span>
        {s.points !== null && <b className="num">{s.points}</b>}
      </li>
    ))}
  </ul>
);
/** Couleurs de joueur assez claires pour porter une lettre sombre : bleu, blanc et rose. */
const DARK_INK = new Set([1, 2, 5].map((i) => PLAYER_COLORS[i]));

interface Acts {
  onBell?: () => Promise<void>;
  onAdmin?: (removing: boolean) => void;
}

/** Les joueurs, puis la cloche et, pour qui gère le salon, modifier et supprimer. */
function Foot({ r, onBell, onAdmin }: { r: RoomSummary } & Acts) {
  const told = pushOn(r.id);
  const [busy, setBusy] = useState(false);
  return (
    <div className="foot">
      <Seated r={r} />
      {(onBell || onAdmin) && (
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
      )}
    </div>
  );
}

/** La partie de la fenêtre : la seule action jaune de l'accueil, quand c'est à toi. */
function Now({ r, mine, onOpen, ...acts }: { r: RoomSummary; mine: boolean; onOpen: () => void } & Acts) {
  const { who, where } = stage(r, mine);
  return (
    <section className="now" aria-labelledby="now">
      <div className="sheet">
        {mine && <strong className="call">À toi de jouer</strong>}
        <h2 id="now">{r.name}</h2>
        <p>
          <strong>{who}</strong>
          <span>{where}</span>
        </p>
        <Foot r={r} {...acts} />
        <button className={`btn big ${mine ? 'primary' : ''}`} onClick={onOpen}>
          {mine ? 'Jouer mon tour' : r.status === 'waiting' ? 'Ouvrir le salon' : 'Voir la partie'}
        </button>
      </div>
    </section>
  );
}

/** Une autre de tes parties : sa carte telle qu'elle est maintenant, et où elle en est. */
function GameCard({ r, mine, shot, onOpen, ...acts }: { r: RoomSummary; mine: boolean; shot: string | null; onOpen: () => void } & Acts) {
  const { who, where, left } = stage(r, mine);
  return (
    <article className="game-card" onClick={onOpen}>
      <div className={`view ${r.paused ? 'paused' : ''}`}>
        <img src={shot || modeArt(r)} alt="" />
        {r.paused && (
          <span className="halt">
            <Icon name="pause" size={26} />
          </span>
        )}
      </div>
      <div className="info">
        {/* Toute la fiche ouvre la partie ; le nom est un bouton pour le clavier et les lecteurs d'écran. */}
        <h3>
          <button className="clip" aria-label={`${mine ? 'Jouer' : 'Ouvrir'} : ${r.name}`} onClick={(e) => (e.stopPropagation(), onOpen())}>
            {r.name}
          </button>
        </h3>
        <p className="who">
          {mine && <strong className="call">À toi</strong>}
          {mine ? (left ?? 'dès que tu veux') : who}
        </p>
        <p className="where">{where}</p>
      </div>
      <Foot r={r} {...acts} />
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
      <td className="pic">
        <img src={modeArt(r)} alt="" loading="lazy" />
      </td>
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
          <span>
            {state}
            <span className="narrow-only">{['', modeOf(r).name, ...(r.mode === 'live' ? ['en direct'] : [])].join(' · ')}</span>
          </span>
        </small>
      </td>
      <td className="wide-only">
        <SeatDots r={r} />
        <span className="sr-only">
          {taken} sur {r.seats.length}
        </span>
      </td>
      <td className="wide-only">{r.mode === 'live' ? `En direct, ${turnLabel(r)}` : `En différé, ${turnLabel(r)}`}</td>
      <td className="wide-only">{modeName(r)}</td>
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
  const suggested = `${modeOf(v).name} du ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ id: string; access: string; owner: string }>('POST', '/api/rooms', { name: name.trim() || suggested, password: pw || undefined, seats: v.seats.map((s) => s.kind), ...settingsBody(v) });
      creds.setAccess(r.id, r.access);
      owners.set(r.id, r.owner);
      navigate(`/r/${r.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal title="Nouvelle partie" onClose={onClose} wide>
      <form className="col" style={{ gap: 16 }} onSubmit={submit}>
        <ModeField v={v} set={(p) => setV({ ...v, ...p })} />
        <RoomFields v={v} set={(p) => setV({ ...v, ...p })}>
        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div className="field grow" style={{ minWidth: 200 }}>
            <label htmlFor="rn">Nom du salon</label>
            <input id="rn" className="input" maxLength={40} placeholder={suggested} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field grow" style={{ minWidth: 200 }}>
            <label htmlFor="rp">Mot de passe du salon</label>
            <input id="rp" className="input" type="text" autoComplete="off" placeholder="Facultatif" value={pw} onChange={(e) => setPw(e.target.value)} />
            <span className="faint" style={{ fontSize: 15 }}>
              {pw.length === 0 ? 'Sans mot de passe, tous ceux qui ont accès au site peuvent entrer.' : pw.length < 3 ? '3 caractères au moins.' : 'Il sera demandé pour entrer dans le salon.'}
            </span>
          </div>
        </div>
        </RoomFields>
        {err && <div className="error" role="alert">{err}</div>}
        <button className="btn primary lg stick" disabled={(pw.length > 0 && pw.length < 3) || busy}>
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
