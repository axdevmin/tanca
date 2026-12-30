// Réglages d'une partie, partagés par la création et l'administration.

import type { RoomSummary } from '../../shared/api';
import { CK_VP } from '../../shared/ck';
import { SCENARIOS } from '../../shared/scenarios';
import { hasSeason, SEASON_NAMES, SEASON_SKIES, SEASONS, type SeasonChoice } from '../../shared/seasons';
import type { SeatKind } from '../../shared/table';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS, type ScenarioId } from '../../shared/types';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { GuideDialog } from '../guide';
import { ISLES, MODES, modeOf } from '../modes';
import { Icon } from '../ui';

const SEAT_LABEL: Record<SeatKind, string> = { human: 'Joueur', easy: 'Bot facile', medium: 'Bot moyen', hard: 'Bot difficile' };
const QUICK_VP = 7;
const LIVE_TIMES = [60, 90, 120, 180, 300];
const ASYNC_TIMES = [4, 12, 24, 48, 72];

/** Une étape du formulaire, sous son titre. */
export function Block({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="block" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  );
}

/** Deux grands choix côte à côte, chacun avec sa phrase. */
export function Pair<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented pair" role="radiogroup" aria-label={label}>
      {options.map(([v, text, hint]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          <strong>{text}</strong>
          <span>{hint}</span>
        </button>
      ))}
    </div>
  );
}

/** Un choix court, sur une ligne : un nombre, un niveau, une carte. */
export function Picks<T extends string | number>({ value, options, onChange, label }: { value: T | null; options: [T, string, string?][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="picks" role="radiogroup" aria-label={label}>
      {options.map(([v, text, hint]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          <strong className={typeof v === 'number' ? 'num' : ''}>{text}</strong>
          {hint && <span>{hint}</span>}
        </button>
      ))}
    </div>
  );
}

/** Sur téléphone, les images défilent de côté : à l'ouverture, on amène le choix en cours sous les yeux. */
function useStrip() {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // La fenêtre ne s'ouvre qu'après ce premier rendu.
    const f = requestAnimationFrame(() => {
      const el = strip.current;
      const on = el?.querySelector<HTMLElement>('.on');
      if (el && on) el.scrollLeft += on.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - on.offsetWidth) / 2;
    });
    return () => cancelAnimationFrame(f);
  }, []);
  return strip;
}

/** Tout ce qui se règle, sauf qui s'assoit. */
export interface Rules {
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
}
type Set = (p: Partial<Rules>) => void;

/** `from` : siège d'origine ; `player` : joueur déjà assis. */
export interface SeatSetting {
  from: number | null;
  color: number;
  kind: SeatKind;
  player?: string;
}

export const DEFAULT_RULES: Rules = { mode: 'async', liveTime: 90, asyncTime: 24, board: 'random', dice: 'dice', scenario: '', ck: false, gentle: false, season: 'random', vp: 10 };

export const rulesOf = (room: RoomSummary): Rules => ({
  mode: room.mode,
  liveTime: room.mode === 'live' ? room.turnSeconds : DEFAULT_RULES.liveTime,
  asyncTime: room.mode === 'async' ? room.turnSeconds / 3600 : DEFAULT_RULES.asyncTime,
  board: room.board,
  dice: room.dice,
  scenario: room.scenario ?? '',
  ck: room.ck,
  gentle: room.gentle,
  season: room.season,
  vp: room.vp,
});
export const seatsOf = (room: RoomSummary): SeatSetting[] => room.seats.map((s) => ({ from: s.idx, color: s.idx, kind: s.bot ?? 'human', player: s.claimed && !s.bot ? (s.name ?? undefined) : undefined }));

export const maxSeats = (v: Rules) => (v.scenario || v.ck || v.board === 'small' ? 4 : 6);
export const turnSecondsOf = (v: Rules) => (v.mode === 'live' ? v.liveTime : v.asyncTime * 3600);
const usualVp = (v: Rules) => (v.board === 'small' ? QUICK_VP : v.ck ? CK_VP : v.scenario ? SCENARIOS[v.scenario].vp : 10);

/** Champs communs envoyés au serveur (hors nom, mot de passe et sièges). */
export const rulesBody = (v: Rules, seats: number) => ({
  mode: v.mode,
  turnSeconds: turnSecondsOf(v),
  board: seats > 4 ? 'random' : v.board,
  vp: v.vp,
  dice: v.dice,
  scenario: v.scenario || null,
  ck: v.ck,
  gentle: v.gentle,
  season: v.season,
});

/** Garde une durée hors liste (salon réglé autrement) parmi les choix. */
const withValue = (list: number[], x: number) => (list.includes(x) ? list : [...list, x].sort((a, b) => a - b));

export function TurnTimeSelect({ v, set, id }: { v: Rules; set: Set; id: string }) {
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

/** Le mode de jeu, choisi sur sa carte. `solo` : on compte les bots plutôt que les joueurs. */
export function ModeField({ v, set, solo }: { v: Rules; set: Set; solo?: boolean }) {
  const mode = modeOf(v);
  const strip = useStrip();
  const [help, setHelp] = useState(false);
  function pick(x: ScenarioId | '' | 'ck') {
    const ck = x === 'ck';
    const scenario = ck ? '' : x;
    set({ ck, scenario, dice: ck ? 'dice' : v.dice, board: v.board === 'small' ? 'random' : v.board, vp: ck ? CK_VP : scenario ? SCENARIOS[scenario].vp : 10 });
  }
  return (
    <Block title="Le mode">
      <div ref={strip} className="modes" role="radiogroup" aria-label="Mode de jeu">
        {MODES.map((m) => (
          <button key={m.key} type="button" role="radio" aria-checked={m === mode} className={m === mode ? 'on' : ''} onClick={() => m !== mode && pick(m.pick)}>
            <img src={`/art/modes/${m.pick || 'base'}.webp`} alt="" />
            <strong>{m.name}</strong>
            <small>{solo ? `1 à ${m.max - 1} bots` : `2 à ${m.max} joueurs`}</small>
          </button>
        ))}
        <button type="button" className="help" onClick={() => setHelp(true)}>
          <Icon name="rules" />
          <strong>Comment jouer</strong>
        </button>
      </div>
      <div className="mode-say">
        <p>{mode.key === 'isles' ? SCENARIOS[v.scenario as ScenarioId].summary : mode.line}</p>
        <button type="button" className="btn sm" onClick={() => setHelp(true)} aria-label={`Comment jouer en mode ${mode.name}`}>
          <Icon name="rules" size={18} /> Aide
        </button>
      </div>
      {mode.key === 'isles' && <Picks label="Carte de l’Archipel" value={v.scenario as ScenarioId} onChange={pick} options={ISLES.map((id) => [id, SCENARIOS[id].name, `${SCENARIOS[id].vp} points`])} />}
      {help && <GuideDialog mode={mode.key} vp={v.vp} quick={v.board === 'small'} gentle={v.gentle} onClose={() => setHelp(false)} />}
    </Block>
  );
}

/** La saison, choisie sur une image du plateau. Elle ne change que le décor. */
export function SeasonField({ v, set }: { v: Rules; set: Set }) {
  const strip = useStrip();
  if (!hasSeason(v.scenario)) return null;
  const { key, always } = modeOf(v);
  return (
    <Block title="La saison">
      <div ref={strip} className="skies" role="radiogroup" aria-label="Saison">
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
      <p className="note">
        {v.season === 'random' ? 'Tirée au sort au départ. ' : 'Elle change le décor, pas les règles. '}
        {always ? `En toute saison, ce plateau garde son ambiance : ${always}.` : ''}
      </p>
    </Block>
  );
}

/** Le rythme ne concerne que les parties à plusieurs : seul, rien ne presse. */
export function PaceField({ v, set }: { v: Rules; set: Set }) {
  return (
    <Block title="Le rythme">
      <Pair
        label="Rythme de la partie"
        value={v.mode}
        onChange={(mode) => set({ mode })}
        options={[
          ['live', 'En direct', 'Tout le monde est là, tours chronométrés'],
          ['async', 'En différé', 'Chacun joue quand il peut'],
        ]}
      />
      <div className="field">
        <label htmlFor="rt">Temps par tour</label>
        <TurnTimeSelect id="rt" v={v} set={set} />
      </div>
    </Block>
  );
}

/** Siège par siège : pour retoucher une table déjà ouverte. */
export function SeatsField({ v, seats, onChange }: { v: Rules; seats: SeatSetting[]; onChange: (s: SeatSetting[]) => void }) {
  const humans = seats.filter((s) => s.kind === 'human').length;
  const spare = PLAYER_COLORS.findIndex((_, i) => !seats.some((s) => s.color === i));
  return (
    <Block title="Les sièges">
      <div className="col" style={{ gap: 6 }}>
        {seats.map(({ kind: k, color, player }, i) => (
          <div key={color} className="row">
            <span className="dot" style={{ background: PLAYER_COLORS[color] }} />
            <span style={{ width: 54 }} className="muted">
              {PLAYER_COLOR_NAMES[color]}
            </span>
            <select
              className="input grow"
              aria-label={`Siège ${PLAYER_COLOR_NAMES[color]}`}
              value={k}
              onChange={(e) => onChange(seats.map((x, j) => (j === i ? { ...x, kind: e.target.value as SeatKind } : x)))}
            >
              {(Object.keys(SEAT_LABEL) as SeatKind[]).map((o) => (
                <option key={o} value={o} disabled={o !== 'human' && humans === 1 && k === 'human'}>
                  {o === 'human' && player ? `${player} (assis)` : SEAT_LABEL[o]}
                </option>
              ))}
            </select>
            <button type="button" className="btn ghost icon sm" aria-label={`Retirer le siège ${PLAYER_COLOR_NAMES[color]}`} disabled={seats.length <= 2 || (k === 'human' && humans === 1)} onClick={() => onChange(seats.filter((_, j) => j !== i))}>
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
        {seats.length < maxSeats(v) && (
          <button type="button" className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...seats, { from: null, color: spare, kind: 'human' }])}>
            <Icon name="plus" size={16} /> Ajouter un siège
          </button>
        )}
      </div>
      <p className="note">
        {humans === 1 ? 'Un seul joueur : la partie devient un solo contre les bots, sans chrono.' : `La partie commence quand les ${humans} joueurs ont pris leur siège.`}
        {seats.length > 4 && ` ${BIG_TABLE}`}
      </p>
    </Block>
  );
}

export const BIG_TABLE = 'Grande tablée : plateau de 30 cases et phase de construction spéciale après chaque tour.';

/** Ce qu'on retouche rarement, replié sous son résumé. `seats` : combien on sera ; `children` : champs propres à la création. */
export function FineFields({ v, set, seats, children }: { v: Rules; set: Set; seats: number; children?: ReactNode }) {
  const quick = v.board === 'small';
  // Déjà réglés autrement à l'ouverture : on les montre.
  const [open] = useState(quick || v.gentle || v.dice === 'deck' || v.board === 'classic' || v.vp !== usualVp(v));
  const mist = v.scenario === 'stars' ? 'Trou noir clément' : 'Brume clémente';
  const sum = [`${v.vp} points pour gagner`, quick && 'partie éclair', v.gentle && mist.toLowerCase(), !v.scenario && !quick && (v.board === 'classic' && seats <= 4 ? 'plateau classique' : 'plateau aléatoire'), !v.ck && (v.dice === 'deck' ? 'paquet du destin' : 'dés')].filter(Boolean).join(', ');
  return (
    <details className="fine" open={open}>
      <summary>
        <span>
          <strong>Réglages fins</strong>
          <small>{sum}</small>
        </span>
        <Icon name="chevron" />
      </summary>
      <div className="col" style={{ gap: 18 }}>
        {children}
        <div className="field">
          <span className="legend">Variantes</span>
          <div className="segmented" role="group" aria-label="Variantes">
            {!v.scenario && !v.ck && (
              <button type="button" aria-pressed={quick} className={quick ? 'on' : ''} disabled={seats > 4} onClick={() => set(quick ? { board: 'random', vp: 10 } : { board: 'small', vp: QUICK_VP })}>
                <strong>Partie éclair</strong>
                <span>{seats > 4 ? 'À 4 autour de la table au plus.' : `Petite île, une ville dès le départ, ${QUICK_VP} points pour gagner.`}</span>
              </button>
            )}
            <button type="button" aria-pressed={v.gentle} className={v.gentle ? 'on' : ''} onClick={() => set({ gentle: !v.gentle })}>
              <strong>{mist}</strong>
              <span>{v.scenario === 'stars' ? 'Il' : 'Elle'} épargne ceux qui n’ont encore que leurs points de départ.</span>
            </button>
          </div>
        </div>

        <div className="two even">
          {!v.scenario && !quick && (
            <div className="field">
              <label htmlFor="rb">Plateau</label>
              <select id="rb" className="input" value={seats > 4 ? 'random' : v.board} disabled={seats > 4} onChange={(e) => set({ board: e.target.value as 'random' | 'classic' })}>
                <option value="random">Aléatoire</option>
                <option value="classic">Classique (disposition fixe)</option>
              </select>
            </div>
          )}
          {!v.ck && (
            <div className="field">
              <label htmlFor="rd">Production</label>
              <select id="rd" className="input" value={v.dice} onChange={(e) => set({ dice: e.target.value as 'dice' | 'deck' })}>
                <option value="dice">Dés</option>
                <option value="deck">Paquet du destin</option>
              </select>
              {v.dice === 'deck' && <span className="note">36 cartes réparties comme deux dés, rebattues à la carte Nouvel An.</span>}
            </div>
          )}
          <div className="field">
            <label htmlFor="rv">Points pour gagner</label>
            <select id="rv" className="input" value={v.vp} onChange={(e) => set({ vp: Number(e.target.value) })}>
              {Array.from({ length: 16 }, (_, i) => i + 5).map((n) => (
                <option key={n} value={n}>
                  {n} points
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </details>
  );
}
