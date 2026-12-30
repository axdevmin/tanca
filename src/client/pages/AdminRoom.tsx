import { useState, type FormEvent } from 'react';
import type { RoomSummary } from '../../shared/api';
import { api, creds, navigate, owners } from '../api';
import { trimSeats } from '../../shared/table';
import { modeName } from '../modes';
import { Modal } from '../ui';
import { FineFields, maxSeats, ModeField, PaceField, rulesBody, rulesOf, SeasonField, SeatsField, seatsOf, TurnTimeSelect, turnSecondsOf } from './RoomForm';

/** Administrer un salon : réglages et suppression, avec le mot de passe du salon. */
export function AdminRoom({ room, onClose, removing = false }: { room: RoomSummary; onClose: () => void; removing?: boolean }) {
  const [password, setPassword] = useState('');
  const [name, setName] = useState(room.name);
  const [newPassword, setNewPassword] = useState('');
  const [v, setV] = useState(() => rulesOf(room));
  const [all, setSeats] = useState(() => seatsOf(room));
  const [confirm, setConfirm] = useState(removing);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  /** Le créateur est reconnu à son appareil ; les autres donnent le mot de passe. */
  const owner = owners.has(room.id);
  const [open, setOpen] = useState(false);
  const allowed = owner || !!password;
  const waiting = room.status === 'waiting';
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const seats = trimSeats(all, maxSeats(v));
  // Joueurs assis dont le siège disparaît ou passe à un bot.
  const evicted = waiting ? room.seats.filter((s) => s.claimed && !s.bot && !seats.some((x) => x.from === s.idx && x.kind === 'human')).map((s) => s.name) : [];

  async function run(f: () => Promise<void>) {
    setBusy(true);
    setErr('');
    try {
      await f();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }
  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const base = { name, ...(open ? { newPassword: null } : newPassword ? { newPassword } : {}) };
      const settings = waiting ? { ...base, ...rulesBody(v, seats.length), seats: seats.map(({ from, color, kind }) => ({ from, color, kind })) } : { ...base, turnSeconds: turnSecondsOf(v) };
      const r = await api<{ access: string }>('PATCH', `/api/rooms/${room.id}`, { password, settings }, owners.headers(room.id));
      creds.setAccess(room.id, r.access);
      onClose();
    });
  };
  const remove = () =>
    run(async () => {
      await api('DELETE', `/api/rooms/${room.id}`, { password }, owners.headers(room.id));
      owners.drop(room.id);
      creds.dropSeat(room.id);
      creds.dropAccess(room.id);
      onClose();
      navigate('/');
    });

  const back = () => (removing ? onClose() : setConfirm(false));

  if (confirm)
    return (
      <Modal title={room.solo ? `Supprimer ton solo « ${modeName(room)} » ?` : `Supprimer « ${room.name} » ?`} onClose={back}>
        <p className="muted" style={{ margin: 0 }}>
          {room.solo ? 'La partie et son journal seront effacés.' : `${room.status === 'playing' ? 'La partie en cours, son journal' : 'Le salon, son journal'} et sa discussion seront effacés pour tous les joueurs.`} C’est définitif.
        </p>
        {removing && !owner && (
          <div className="field">
            <label htmlFor="dp">Mot de passe du salon</label>
            <input id="dp" className="input" autoFocus autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
            <span className="faint">Demandé car tu n’as pas créé ce salon depuis cet appareil.</span>
          </div>
        )}
        {err && <div className="error" role="alert">{err}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={back}>
            {room.solo ? 'Garder la partie' : 'Garder le salon'}
          </button>
          <button className="btn danger" disabled={busy || !allowed} onClick={remove}>
            Supprimer définitivement
          </button>
        </div>
      </Modal>
    );

  return (
    <Modal title="Administrer le salon" onClose={onClose} wide>
      <form className="col make" onSubmit={save}>
        {!owner && (
          <div className="field">
            <label htmlFor="ap">Mot de passe actuel</label>
            <input id="ap" className="input" autoFocus autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
            <span className="faint">Demandé pour enregistrer ou supprimer : tu n’as pas créé ce salon depuis cet appareil.</span>
          </div>
        )}
        {room.status !== 'ended' && (
          <>
            <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <div className="field grow" style={{ minWidth: 200 }}>
                <label htmlFor="an">Nom du salon</label>
                <input id="an" className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="field grow" style={{ minWidth: 200 }}>
                <label htmlFor="aw">{room.locked ? 'Nouveau mot de passe' : 'Mot de passe'}</label>
                <input id="aw" className="input" autoComplete="off" placeholder={room.locked ? 'Inchangé' : 'Aucun, salon ouvert'} disabled={open} value={open ? '' : newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                {!open && newPassword.length > 0 && newPassword.length < 3 && <span className="faint">3 caractères au moins.</span>}
                {room.locked && owner && (
                  <label className="row" style={{ gap: 8, fontWeight: 400 }}>
                    <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /> Retirer le mot de passe
                  </label>
                )}
              </div>
            </div>
            {waiting ? (
              <>
                <ModeField v={v} set={set} />
                <SeatsField v={v} seats={seats} onChange={setSeats} />
                <PaceField v={v} set={set} />
                <SeasonField v={v} set={set} />
                <FineFields v={v} set={set} seats={seats.length} />
              </>
            ) : (
              <div className="field">
                <label htmlFor="at">Temps par tour</label>
                <TurnTimeSelect id="at" v={v} set={set} />
                <span className="faint" style={{ fontSize: 15 }}>
                  La partie a commencé : les règles et les sièges ne changent plus.
                </span>
              </div>
            )}
          </>
        )}
        {evicted.length > 0 && <div className="error">En enregistrant, tu retires son siège à {evicted.join(', ')}.</div>}
        {err && <div className="error">{err}</div>}
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn danger" disabled={!allowed} onClick={() => setConfirm(true)}>
            Supprimer le salon
          </button>
          <span className="grow" />
          {room.status !== 'ended' && (
            <button className="btn primary" disabled={!allowed || !name.trim() || (!open && newPassword.length > 0 && newPassword.length < 3) || busy}>
              Enregistrer
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
