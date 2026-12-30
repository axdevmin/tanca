import { InstallBanner } from '../InstallBanner';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { io } from 'socket.io-client';
import type { RoomSummary, SeatInfo } from '../../shared/api';
import { BOT_LEVEL_LABEL } from '../../shared/bots';
import { ago, api, creds, listRooms, owners, navigate, remaining, turnLabel } from '../api';
import { AdminRoom } from './AdminRoom';
import { NewGame } from './NewGame';
import { against, modeArt, modeName, modeOf } from '../modes';
import { useLiveShots } from '../liveShots';
import { pushOn, pushSupport, syncNewPush, togglePush, usePushChoices } from '../pwa';
import { declineRematch, listNames, rematchInvites, replay } from '../rematch';
import { ThemeDialog } from '../themes';
import { Face, Icon, Logo, Modal, Toast, Version, Wordmark } from '../ui';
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
  const active = list.filter((r) => isMine(r) && r.status !== 'ended');
  /** Seul, on ne fait attendre personne : « à toi » ne vaut que pour les parties à plusieurs. */
  const toPlay = active.filter((r) => !r.solo && !r.paused && r.waitingFor.includes(mine[r.id].name)).sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity));
  const recent = active.filter((r) => !toPlay.includes(r)).sort((a, b) => b.updatedAt - a.updatedAt);
  // Le solo d'un autre, laissé de côté depuis une semaine, n'intéresse plus que lui.
  const theirs = list.filter((r) => !isMine(r) && !(r.solo && r.status !== 'waiting' && Date.now() - r.updatedAt > STALE_SOLO));
  const joinable = theirs.filter((r) => r.status === 'waiting');
  const watch = theirs.filter((r) => r.status === 'playing' && !r.solo);
  const solos = theirs.filter((r) => r.status === 'playing' && r.solo);
  const ended = list.filter((r) => r.status === 'ended' && (isMine(r) || theirs.includes(r)));
  const invites = rematchInvites(list);
  const lists = [
    { key: 'join', label: 'À rejoindre', rooms: joinable, act: 'Rejoindre' },
    { key: 'watch', label: 'À regarder', rooms: watch, act: 'Regarder' },
    { key: 'solo', label: 'Solos', rooms: solos, act: 'Regarder' },
    { key: 'ended', label: 'Terminées', rooms: ended, act: 'Revoir' },
  ].filter((l) => l.key === 'join' || l.rooms.length > 0);
  const myIds = active
    .filter((r) => !r.solo)
    .map((r) => r.id)
    .join();
  useEffect(() => void syncNewPush(myIds ? myIds.split(',') : []), [myIds]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  const shape = useShape();
  /** Dans la fenêtre : la partie où l'on t'attend, sinon la dernière que tu as touchée. */
  const [now, ...others] = [...toPlay, ...recent];
  const groups = [
    { key: 'multi', title: 'Avec des joueurs', rooms: others.filter((r) => !r.solo) },
    { key: 'solo', title: 'En solo', rooms: others.filter((r) => r.solo) },
  ].filter((g) => g.rooms.length > 0);
  const { shot, vista } = useLiveShots([...toPlay, ...recent], now && now.status !== 'waiting' ? now.id : null, shape);
  const shown = lists.find((l) => l.key === tab) ?? lists[0];
  /** Ce qu'on peut faire d'une partie sans l'ouvrir. */
  const acts = (r: RoomSummary): Acts => ({
    onBell: r.solo || pushSupport() === 'no' ? undefined : async () => setToast(await togglePush(r)),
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

        {groups.map((g, i) => (
          <section key={g.key} className="my-games" aria-labelledby={`my-${g.key}`}>
            <div className="section-head">
              <h2 id={`my-${g.key}`}>{g.title}</h2>
              {i === 0 && make}
            </div>
            <div className="games">
              {g.rooms.map((r) => (
                <GameCard key={r.id} r={r} mine={toPlay.includes(r)} onOpen={() => open(r)} shot={shot(r.id)} {...acts(r)} />
              ))}
            </div>
          </section>
        ))}

        {rooms !== null && (
          <section className="board-list" aria-labelledby="others">
            <div className="section-head">
              <h2 id="others">Autres parties</h2>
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
                      <RoomLine key={r.id} r={r} mine={isMine(r)} act={shown.act} onOpen={() => open(r)} onAdmin={() => setAdmin({ room: r })} />
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="nobody">Aucune partie n’attend de joueur. Crée la tienne et invite tes amis.</p>
              )}
            </div>
            <InstallBanner />
          </section>
        )}
      </main>

      {toast && <Toast key={toast} text={toast} />}
      {creating && <NewGame onClose={() => setCreating(false)} />}
      {admin && <AdminRoom {...admin} onClose={() => setAdmin(null)} />}
      {joining && <JoinRoom room={joining} onClose={() => setJoining(null)} />}
    </div>
  );
}

const STALE_SOLO = 7 * 24 * 3600_000;

/** Les joueurs d'abord, puis les places libres, puis les bots : on compte chacun d'un coup d'œil. */
const rank = (s: SeatInfo) => (s.bot ? 2 : s.claimed ? 0 : 1);
const seatsOrder = (r: RoomSummary) => [...r.seats].sort((a, b) => rank(a) - rank(b));

function SeatDots({ r }: { r: RoomSummary }) {
  const count = (k: number, one: string, many = `${one}s`) => {
    const n = r.seats.filter((s) => rank(s) === k).length;
    return n ? [`${n} ${n > 1 ? many : one}`] : [];
  };
  return (
    <span className="seat-dots">
      {seatsOrder(r).map((s) => (
        <Face key={s.idx} seat={s} small />
      ))}
      <span className="sr-only">{[...count(0, 'joueur'), ...count(1, 'place libre', 'places libres'), ...count(2, 'bot')].join(', ')}</span>
    </span>
  );
}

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
  if (r.solo && !waiting) {
    const points = r.seats.find((s) => !s.bot)?.points;
    const turn = r.turnNumber ? `Tour ${r.turnNumber}` : 'Mise en place';
    return { left, who: [r.paused ? 'En pause' : turn, typeof points === 'number' && `${points} point${points > 1 ? 's' : ''} sur ${r.vp}`].filter(Boolean).join(' · '), where: against(r) };
  }
  return {
    left,
    who: waiting ? `Il manque ${free} joueur${free > 1 ? 's' : ''}` : r.paused ? 'En pause' : mine ? (left ? `Il te reste ${left}` : 'C’est ton tour') : `On attend ${r.waitingFor.join(', ')}${left ? ` · ${left}` : ''}`,
    where: [modeName(r), waiting ? 'pas commencée' : r.turnNumber ? `tour ${r.turnNumber}` : 'mise en place'].join(' · '),
  };
}

/** Les joueurs, puis les bots, et leurs points. Sur une fiche étroite, l'initiale dans la pastille remplace le nom. */
const Seated = ({ r }: { r: RoomSummary }) => (
  <ul className="seated" aria-label={r.status === 'waiting' ? 'Joueurs' : 'Joueurs et points'}>
    {seatsOrder(r).map((s) => (
      <li key={s.idx} className={!r.solo && s.name && r.waitingFor.includes(s.name) ? 'on' : ''}>
        <Face seat={s} />
        <span className="name clip">
          {s.claimed ? s.name : 'libre'}
          {s.bot && <span className="sr-only">, bot {BOT_LEVEL_LABEL[s.bot]}</span>}
        </span>
        {s.points !== null && <b className="num">{s.points}</b>}
      </li>
    ))}
  </ul>
);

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
              {/* Un solo n'a rien à régler en route : ni délai, ni mot de passe. */}
              {!r.solo && (
                <button className="btn ghost icon" onClick={(e) => (e.stopPropagation(), onAdmin(false))} aria-label={`Modifier ${r.name}`} title="Modifier">
                  <Icon name="pencil" />
                </button>
              )}
              <button className="btn ghost icon bin" onClick={(e) => (e.stopPropagation(), onAdmin(true))} aria-label={`Supprimer ${heading(r)}`} title="Supprimer">
                <Icon name="trash" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Un solo porte le nom de son mode ; une partie à plusieurs, celui qu'on lui a donné. */
const heading = (r: RoomSummary) => (r.solo ? modeName(r) : r.name);

/** La partie de la fenêtre : la seule action jaune de l'accueil, quand c'est à toi ou que tu joues seul. */
function Now({ r, mine, onOpen, ...acts }: { r: RoomSummary; mine: boolean; onOpen: () => void } & Acts) {
  const { who, where } = stage(r, mine);
  return (
    <section className="now" aria-labelledby="now">
      <div className="sheet">
        {mine && <strong className="call">À toi de jouer</strong>}
        <h2 id="now">{heading(r)}</h2>
        <p>
          <strong>{who}</strong>
          <span>{r.solo ? `En solo, ${where}` : where}</span>
        </p>
        <Foot r={r} {...acts} />
        <button className={`btn big ${mine || r.solo ? 'primary' : ''}`} onClick={onOpen}>
          {r.solo ? 'Reprendre' : mine ? 'Jouer mon tour' : r.status === 'waiting' ? 'Ouvrir le salon' : 'Voir la partie'}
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
          <button className="clip" aria-label={`${mine ? 'Jouer' : r.solo ? 'Reprendre' : 'Ouvrir'} : ${heading(r)}`} onClick={(e) => (e.stopPropagation(), onOpen())}>
            {heading(r)}
          </button>
        </h3>
        <p className="who">
          {mine && <strong className="call">À toi</strong>}
          {mine ? (left ?? 'dès que tu veux') : who}
        </p>
        <p className={r.solo ? '' : 'where'}>{r.solo ? capital(where) : where}</p>
      </div>
      <Foot r={r} {...acts} />
    </article>
  );
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

function RoomLine({ r, mine, act, onOpen, onAdmin }: { r: RoomSummary; mine: boolean; act: string; onOpen: () => void; onAdmin: () => void }) {
  const free = r.seats.filter((s) => !s.claimed).length;
  /** Le solo d'un autre se reconnaît à qui le joue. */
  const title = r.solo && !mine ? (r.seats.find((s) => !s.bot)?.name ?? r.name) : heading(r);
  const state =
    r.status === 'waiting' ? `${free} place${free > 1 ? 's' : ''} libre${free > 1 ? 's' : ''}` : r.status === 'ended' ? `Finie ${ago(r.updatedAt)}` : r.solo ? r.turnNumber ? `Tour ${r.turnNumber}` : 'Mise en place' : r.paused ? 'En pause' : `On attend ${r.waitingFor.join(', ')}`;
  return (
    <tr className="room-item" onClick={onOpen}>
      <td className="pic">
        <img src={modeArt(r)} alt="" loading="lazy" />
      </td>
      <td>
        <span className="room-name">
          {title}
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
            {r.solo && r.status === 'playing' && <span className="wide-only">, {against(r)}</span>}
            <span className="narrow-only">{['', modeOf(r).name, ...(r.mode === 'live' && !r.solo ? ['en direct'] : [])].join(' · ')}</span>
          </span>
        </small>
      </td>
      <td className="wide-only">
        <SeatDots r={r} />
      </td>
      <td className="wide-only">{r.solo ? 'En solo, sans chrono' : r.mode === 'live' ? `En direct, ${turnLabel(r)}` : `En différé, ${turnLabel(r)}`}</td>
      <td className="wide-only">{modeName(r)}</td>
      <td className="wide-only">{r.vp} points</td>
      <td>
        <div className="row" style={{ gap: 2, justifyContent: 'flex-end' }}>
          {(r.solo ? mine && owners.has(r.id) : r.locked || owners.has(r.id)) && (
            <button className="btn ghost icon sm" onClick={(e) => (e.stopPropagation(), onAdmin())} aria-label={`Administrer ${title}`} title="Administrer">
              <Icon name="gear" />
            </button>
          )}
          <button className="btn sm" onClick={(e) => (e.stopPropagation(), onOpen())} aria-label={`${act} : ${title}`}>
            {act}
          </button>
        </div>
      </td>
    </tr>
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
