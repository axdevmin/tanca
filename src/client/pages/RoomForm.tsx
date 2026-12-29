// Réglages d'un salon, partagés par la création et l'administration.

import type { RoomSummary } from '../../shared/api';
import { CK_VP } from '../../shared/ck';
import { SCENARIOS } from '../../shared/scenarios';
import { hasSeason, SEASON_NAMES, SEASON_SKIES, SEASONS, type SeasonChoice } from '../../shared/seasons';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS, type ScenarioId } from '../../shared/types';
import { useState, type ReactNode } from 'react';
import { GuideDialog } from '../guide';
import { ISLES, MODES, modeOf } from '../modes';
import { Icon } from '../ui';

export type SeatKind = 'human' | 'easy' | 'medium' | 'hard';
const SEAT_LABEL: Record<SeatKind, string> = { human: 'Joueur', easy: 'Bot facile', medium: 'Bot moyen', hard: 'Bot difficile' };
const QUICK_VP = 7;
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

export interface RoomSettings {
  mode: 'live' | 'async';
  liveTime: number;
  asyncTime: number;
  /** « small » : Partie éclair. */
  board: 'random' | 'classic' | 'small';
  dice: 'dice' | 'deck';
  scenario: ScenarioId | '';
  ck: boolean;
  gentle: boolean;
  season: SeasonChoice;
  vp: number;
  /** `from` : siège d'origine à l'administration ; `player` : joueur déjà assis. */
  seats: { from: number | null; kind: SeatKind; player?: string }[];
}

export const DEFAULT_SETTINGS: RoomSettings = {
  mode: 'async',
  liveTime: 90,
  asyncTime: 24,
  board: 'random',
  dice: 'dice',
  scenario: '',
  ck: false,
  gentle: false,
  season: 'random',
  vp: 10,
  seats: Array.from({ length: 4 }, () => ({ from: null, kind: 'human' as const })),
};

export function settingsOf(room: RoomSummary): RoomSettings {
  return {
    mode: room.mode,
    liveTime: room.mode === 'live' ? room.turnSeconds : DEFAULT_SETTINGS.liveTime,
    asyncTime: room.mode === 'async' ? room.turnSeconds / 3600 : DEFAULT_SETTINGS.asyncTime,
    board: room.board,
    dice: room.dice,
    scenario: room.scenario ?? '',
    ck: room.ck,
    gentle: room.gentle,
    season: room.season,
    vp: room.vp,
    seats: room.seats.map((s) => ({ from: s.idx, kind: s.bot ?? 'human', player: s.claimed && !s.bot ? (s.name ?? undefined) : undefined })),
  };
}

export const turnSecondsOf = (v: RoomSettings) => (v.mode === 'live' ? v.liveTime : v.asyncTime * 3600);

/** Champs communs envoyés au serveur (hors nom, mot de passe et sièges). */
export const settingsBody = (v: RoomSettings) => ({
  mode: v.mode,
  turnSeconds: turnSecondsOf(v),
  board: v.seats.length > 4 ? 'random' : v.board,
  vp: v.vp,
  dice: v.dice,
  scenario: v.scenario || null,
  ck: v.ck,
  gentle: v.gentle,
  season: v.season,
});

/** Garde une durée hors liste (salon réglé autrement) parmi les choix. */
const withValue = (list: number[], x: number) => (list.includes(x) ? list : [...list, x].sort((a, b) => a - b));

export function TurnTimeSelect({ v, set, id }: { v: RoomSettings; set: (p: Partial<RoomSettings>) => void; id: string }) {
  return v.mode === 'live' ? (
              <select id={id} className="input" value={v.liveTime} onChange={(e) => set({ liveTime: Number(e.target.value) })}>
                {withValue(LIVE_TIMES, v.liveTime).map((t) => (
                  <option key={t} value={t}>
                    {t < 60 ? `${t} s` : `${Math.floor(t / 60)} min${t % 60 ? ` ${t % 60} s` : ''}`}
                  </option>
                ))}
              </select>
            ) : (
              <select id={id} className="input" value={v.asyncTime} onChange={(e) => set({ asyncTime: Number(e.target.value) })}>
                {withValue(ASYNC_TIMES, v.asyncTime).map((t) => (
                  <option key={t} value={t}>
                    {t} heures
                  </option>
                ))}
              </select>
            );
}

/** Le mode de jeu, choisi sur sa carte. */
export function ModeField({ v, set }: { v: RoomSettings; set: (p: Partial<RoomSettings>) => void }) {
  const mode = modeOf(v);
  const [help, setHelp] = useState(false);
  function pick(x: ScenarioId | '' | 'ck') {
    const ck = x === 'ck';
    const scenario = ck ? '' : (x as ScenarioId | '');
    set({
      ck,
      scenario,
      dice: ck ? 'dice' : v.dice,
      board: v.board === 'small' ? 'random' : v.board,
      vp: ck ? CK_VP : scenario ? SCENARIOS[scenario].vp : 10,
      seats: x && v.seats.length > 4 ? v.seats.slice(0, 4) : v.seats,
    });
  }
  return (
    <div className="field">
      <span className="legend">Mode de jeu</span>
      <div className="modes" role="radiogroup" aria-label="Mode de jeu">
        {MODES.map((m) => (
          <button key={m.key} type="button" role="radio" aria-checked={m === mode} className={m === mode ? 'on' : ''} onClick={() => m !== mode && pick(m.pick)}>
            <img src={`/art/modes/${m.pick || 'base'}.webp`} alt="" />
            <strong>{m.name}</strong>
            <span>{m.line}</span>
            <small>2 à {m.max} joueurs</small>
          </button>
        ))}
      </div>
      <button type="button" className="btn" onClick={() => setHelp(true)}>
        <Icon name="rules" size={18} /> Comment jouer en mode {mode.name}
      </button>
      {help && <GuideDialog mode={mode.key} vp={v.vp} quick={v.board === 'small'} gentle={v.gentle} onClose={() => setHelp(false)} />}
      {mode.key === 'isles' && (
        <div className="maps" role="radiogroup" aria-label="Carte de l’Archipel">
          {ISLES.map((id) => (
            <button key={id} type="button" role="radio" aria-checked={v.scenario === id} className={v.scenario === id ? 'on' : ''} onClick={() => pick(id)}>
              <img src={`/art/modes/${id}.webp`} alt="" />
              <span>
                <strong>{SCENARIOS[id].name}</strong>
                <span>{SCENARIOS[id].summary}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** La saison, choisie sur une image du plateau. Elle ne change que le décor. */
function SeasonField({ v, set }: { v: RoomSettings; set: (p: Partial<RoomSettings>) => void }) {
  const { key, always } = modeOf(v);
  return (
    <div className="field">
      <span className="legend">Saison</span>
      <div className="skies" role="radiogroup" aria-label="Saison">
        {(['random', ...SEASONS] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={v.season === s} className={v.season === s ? 'on' : ''} onClick={() => set({ season: s })}>
            <img src={`/art/seasons/${key}-${s}.webp`} alt="" />
            <span>
              {SEASON_NAMES[s]}
              <small>{SEASON_SKIES[s]}</small>
            </span>
          </button>
        ))}
      </div>
      <span className="faint" style={{ fontSize: 15 }}>
        {v.season === 'random' ? 'Tirée au sort au départ. ' : 'Elle change le décor, pas les règles. '}
        {always ? `En toute saison, ce plateau garde son ambiance : ${always}.` : ''}
      </span>
    </div>
  );
}

/** `children` : champs glissés avant les réglages fins. */
export function RoomFields({ v, set, children }: { v: RoomSettings; set: (p: Partial<RoomSettings>) => void; children?: ReactNode }) {
  const seats = v.seats;
  const setSeats = (s: RoomSettings['seats']) => set({ seats: s });
  const quick = v.board === 'small';
  const maxSeats = v.scenario || v.ck || quick ? 4 : 6;
  const humans = seats.filter((s) => s.kind === 'human').length;
  const tuned = quick || v.gentle || v.dice === 'deck' || v.board === 'classic' || v.vp !== (v.ck ? CK_VP : v.scenario ? SCENARIOS[v.scenario].vp : 10);
  // Déjà réglés autrement à l'ouverture : on les montre.
  const [fine] = useState(tuned);
  const sum = [`${v.vp} points pour gagner`, quick && 'partie éclair', v.gentle && (v.scenario === 'stars' ? 'trou noir clément' : 'brume clémente'), !v.scenario && !quick && (v.board === 'classic' && seats.length <= 4 ? 'plateau classique' : 'plateau aléatoire'), !v.ck && (v.dice === 'deck' ? 'paquet du destin' : 'dés')].filter(Boolean).join(', ');
  return (
    <>
        {hasSeason(v.scenario) && <SeasonField v={v} set={set} />}

        <div className="field">
          <span className="legend">Sièges</span>
          <div className="col" style={{ gap: 6 }}>
            {seats.map(({ kind: k, player }, i) => (
              <div key={i} className="row">
                <span className="dot" style={{ background: PLAYER_COLORS[i], }} />
                <span style={{ width: 54 }} className="muted">
                  {PLAYER_COLOR_NAMES[i]}
                </span>
                <select
                  className="input grow"
                  aria-label={`Siège ${PLAYER_COLOR_NAMES[i]}`}
                  value={k}
                  onChange={(e) => setSeats(seats.map((x, j) => (j === i ? { ...x, kind: e.target.value as SeatKind } : x)))}
                >
                  {(Object.keys(SEAT_LABEL) as SeatKind[]).map((o) => (
                    <option key={o} value={o} disabled={o !== 'human' && humans === 1 && k === 'human'}>
                      {o === 'human' && player ? `${player} (assis)` : SEAT_LABEL[o]}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn ghost icon sm" aria-label="Retirer ce siège" disabled={seats.length <= 2 || (k === 'human' && humans === 1)} onClick={() => setSeats(seats.filter((_, j) => j !== i))}>
                  <Icon name="x" size={16} />
                </button>
              </div>
            ))}
            {seats.length < maxSeats && (
              <button type="button" className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setSeats([...seats, { from: null, kind: 'human' }])}>
                <Icon name="plus" size={16} /> Ajouter un siège
              </button>
            )}
          </div>
          <span className="faint" style={{ fontSize: 15 }}>
            {humans === 1 ? 'Partie en solo contre les bots : elle démarre dès que tu prends ton siège.' : `La partie démarre quand les ${humans} joueurs ont pris leur siège.`}
            {seats.length > 4 && ' Grande tablée : plateau de 30 cases et phase de construction spéciale après chaque tour.'}
            {v.dice === 'deck' && ' Paquet du destin : 36 cartes réparties comme deux dés, rebattues à la carte Nouvel An.'}
          </span>
        </div>

        <div className="field">
          <span className="legend">Rythme</span>
          <Segmented
            label="Rythme de la partie"
            value={v.mode}
            onChange={(mode) => set({ mode })}
            options={[
              ['live', 'En direct', 'Tout le monde est là ; tours chronométrés'],
              ['async', 'En différé', 'Chacun joue quand il peut'],
            ]}
          />
        </div>

        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div className="field grow" style={{ minWidth: 160 }}>
            <label htmlFor="rt">Temps par tour</label>
            <TurnTimeSelect id="rt" v={v} set={set} />
          </div>
        </div>

        {children}

        <details className="fine" open={fine}>
          <summary>
            <span>
              <strong>Réglages fins</strong>
              <small>{sum}</small>
            </span>
            <Icon name="chevron" />
          </summary>
        <div className="field">
          <span className="legend">Variantes</span>
          <div className="segmented" role="group" aria-label="Variantes">
            {!v.scenario && !v.ck && (
              <button type="button" aria-pressed={quick} className={quick ? 'on' : ''} disabled={seats.length > 4} onClick={() => set(quick ? { board: 'random', vp: 10 } : { board: 'small', vp: QUICK_VP })}>
                <strong>Partie éclair</strong>
                <span>{seats.length > 4 ? 'À 4 joueurs au plus.' : `Petite île, une ville dès le départ, ${QUICK_VP} points pour gagner.`}</span>
              </button>
            )}
            <button type="button" aria-pressed={v.gentle} className={v.gentle ? 'on' : ''} onClick={() => set({ gentle: !v.gentle })}>
              <strong>{v.scenario === 'stars' ? 'Trou noir clément' : 'Brume clémente'}</strong>
              <span>{v.scenario === 'stars' ? 'Il' : 'Elle'} épargne ceux qui n’ont encore que leurs points de départ.</span>
            </button>
          </div>
        </div>

        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {!v.scenario && !quick && (
          <div className="field grow" style={{ minWidth: 160 }}>
            <label htmlFor="rb">Plateau</label>
            <select id="rb" className="input" value={seats.length > 4 ? 'random' : v.board} disabled={seats.length > 4} onChange={(e) => set({ board: e.target.value as 'random' | 'classic' })}>
              <option value="random">Aléatoire</option>
              <option value="classic">Classique (disposition fixe)</option>
            </select>
          </div>
          )}
          {!v.ck && (
          <div className="field grow" style={{ minWidth: 160 }}>
            <label htmlFor="rd">Production</label>
            <select id="rd" className="input" value={v.dice} onChange={(e) => set({ dice: e.target.value as 'dice' | 'deck' })}>
              <option value="dice">Dés</option>
              <option value="deck">Paquet du destin</option>
            </select>
          </div>
          )}
          <div className="field" style={{ width: 160 }}>
            <label htmlFor="rv">Points pour gagner</label>
            <input id="rv" className="input" type="number" min={5} max={20} value={v.vp} onChange={(e) => set({ vp: Math.max(5, Math.min(20, Number(e.target.value) || 10)) })} />
          </div>
        </div>
        </details>
    </>
  );
}
