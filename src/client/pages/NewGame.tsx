// « Nouvelle partie » : seul contre des bots, ou à plusieurs. La table se compose, et on y est déjà assis.

import { useRef, useState, type FormEvent } from 'react';
import { BOT_LEVEL_LABEL, type BotLevel } from '../../shared/bots';
import { SCENARIOS } from '../../shared/scenarios';
import { SEASON_NAMES } from '../../shared/seasons';
import { botNames, placesFor } from '../../shared/table';
import { PLAYER_COLOR_NAMES, PLAYER_COLORS } from '../../shared/types';
import { api, creds, navigate, owners } from '../api';
import { modeName, modeOf } from '../modes';
import { Icon, initial, Modal, Robot, seatInk } from '../ui';
import { BIG_TABLE, Block, DEFAULT_RULES, FineFields, maxSeats, ModeField, PaceField, Pair, Picks, rulesBody, SeasonField, type Rules } from './RoomForm';

const LEVELS: [BotLevel, string, string][] = [
  ['easy', 'Facile', 'pour découvrir'],
  ['medium', 'Moyen', 'équilibré'],
  ['hard', 'Difficile', 'sans pitié'],
];
const RIVALS = 5;

interface Draft {
  kind: 'solo' | 'multi';
  color: number;
  /** En solo : combien de bots. */
  bots: number;
  /** À plusieurs : les joueurs, toi compris, et les bots en plus. */
  players: number;
  extra: number;
  levels: BotLevel[];
  rules: Rules;
}
const FIRST: Draft = { kind: 'solo', color: 3, bots: 3, players: 4, extra: 0, levels: Array(RIVALS).fill('medium'), rules: DEFAULT_RULES };

/** La dernière partie créée sur cet appareil : la suivante se lance d'un appui. */
const LAST = 'tanca.nouvelle';
const NAME = 'tanca.name';
function lastDraft(): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(LAST) ?? '{}') as Partial<Draft>;
    const int = (x: unknown, min: number, max: number, or: number) => (Number.isInteger(x) && (x as number) >= min && (x as number) <= max ? (x as number) : or);
    const rules = { ...DEFAULT_RULES, ...d.rules };
    // Un mode ou une saison retirés depuis : on repart des réglages de base.
    const known = (!rules.scenario || rules.scenario in SCENARIOS) && rules.season in SEASON_NAMES;
    return {
      kind: d.kind === 'multi' ? 'multi' : 'solo',
      color: int(d.color, 0, PLAYER_COLORS.length - 1, FIRST.color),
      bots: int(d.bots, 1, RIVALS, FIRST.bots),
      players: int(d.players, 2, RIVALS + 1, FIRST.players),
      extra: int(d.extra, 0, RIVALS - 1, FIRST.extra),
      levels: FIRST.levels.map((l, i) => (LEVELS.some(([k]) => k === d.levels?.[i]) ? d.levels![i] : l)),
      rules: known ? rules : DEFAULT_RULES,
    };
  } catch {
    return FIRST;
  }
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => [from + i, String(from + i)] as [number, string]);
const several = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

export function NewGame({ onClose }: { onClose: () => void }) {
  const [d, setDraft] = useState(lastDraft);
  const [name, setName] = useState(() => localStorage.getItem(NAME) ?? '');
  const [title, setTitle] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [nameless, setNameless] = useState(false);
  const [busy, setBusy] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);

  const change = (p: Partial<Draft>) => setDraft((x) => ({ ...x, ...p }));
  const v = d.rules;
  const set = (p: Partial<Rules>) => setDraft((x) => ({ ...x, rules: { ...x.rules, ...p } }));
  const solo = d.kind === 'solo';

  // Un mode à moins de places réduit la table sans oublier ce qu'on avait demandé.
  const max = maxSeats(v);
  const players = solo ? 1 : Math.min(d.players, max);
  const bots = solo ? Math.min(d.bots, max - 1) : Math.min(d.extra, max - players);
  const places = placesFor(d.color, players - 1, d.levels.slice(0, bots));
  const robots = places.flatMap((p) => (p.kind === 'human' ? [] : [{ color: p.color, level: p.kind }]));
  const names = botNames(
    robots.map((b) => b.color),
    [name],
  );
  const used = d.levels.slice(0, bots);
  const same = used.every((l) => l === used[0]) ? used[0] : null;
  const suggested = `${modeOf(v).name} du ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
  const shortPw = pw.length > 0 && pw.length < 3;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const me = name.trim();
    if (!me) {
      setNameless(true);
      nameField.current?.scrollIntoView({ block: 'center' });
      return nameField.current?.focus({ preventScroll: true });
    }
    setBusy(true);
    setErr('');
    try {
      const r = await api<{ id: string; access: string; owner: string; seat: number; token: string }>('POST', '/api/rooms', {
        name: solo ? modeName(v) : title.trim() || suggested,
        password: (!solo && pw) || undefined,
        seats: places,
        me: { name: me, color: d.color },
        // Le rythme ne se choisit pas en solo : celui de la dernière partie à plusieurs n'a rien à y faire.
        ...rulesBody(solo ? { ...v, mode: 'async' } : v, places.length),
      });
      creds.setAccess(r.id, r.access);
      creds.setSeat(r.id, { seat: r.seat, token: r.token, name: me });
      owners.set(r.id, r.owner);
      localStorage.setItem(NAME, me);
      localStorage.setItem(LAST, JSON.stringify(d));
      navigate(`/r/${r.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  const levels = bots > 0 && (
    <div className="field">
      <span className="legend">{same ? 'Leur niveau' : 'Leur niveau : chacun le sien'}</span>
      <Picks label="Niveau des bots" value={same} options={LEVELS} onChange={(l) => change({ levels: d.levels.map(() => l) })} />
    </div>
  );
  const table = (
    <ul className="party" aria-label="Autour de la table">
      {places.map((p, i) => {
        const n = robots.findIndex((b) => b.color === p.color);
        return (
          <li key={p.color}>
            {n >= 0 ? (
              <Robot color={p.color} size={38} />
            ) : (
              <span className={`hex ${i ? 'free' : ''}`} style={seatInk(p.color)} aria-hidden="true">
                <i>{i ? '' : initial(name)}</i>
              </span>
            )}
            <strong className="clip">{n >= 0 ? names[n] : i ? 'Libre' : name.trim() || 'Toi'}</strong>
            {n >= 0 ? `bot ${BOT_LEVEL_LABEL[robots[n].level]}` : i ? 'à inviter' : name.trim() ? 'toi' : 'sans nom'}
          </li>
        );
      })}
    </ul>
  );

  return (
    <Modal title="Nouvelle partie" onClose={onClose} wide>
      <form className="col make" onSubmit={submit} noValidate>
        <Pair
          label="Avec qui jouer"
          value={d.kind}
          onChange={(kind) => change({ kind })}
          options={[
            ['solo', 'Solo', 'Contre des bots, à ton rythme'],
            ['multi', 'À plusieurs', 'Avec des joueurs, et des bots'],
          ]}
        />

        <ModeField v={v} set={set} solo={solo} />

        <Block title="Toi">
          <div className="two">
            <div className="field">
              <label htmlFor="me">Ton nom</label>
              <input
                ref={nameField}
                id="me"
                className="input"
                maxLength={20}
                autoComplete="nickname"
                placeholder="Ton prénom"
                value={name}
                aria-invalid={nameless}
                aria-describedby={nameless ? 'me-err' : undefined}
                onChange={(e) => (setName(e.target.value), setNameless(false))}
              />
              {nameless && (
                <div id="me-err" className="error" role="alert">
                  Écris d’abord ton nom.
                </div>
              )}
            </div>
            <div className="field">
              <span className="legend">Ta couleur</span>
              <div className="hues" role="radiogroup" aria-label="Ta couleur">
                {PLAYER_COLOR_NAMES.map((c, i) => (
                  <button key={c} type="button" role="radio" aria-checked={i === d.color} className={i === d.color ? 'on' : ''} onClick={() => change({ color: i })}>
                    <span className="hex" style={seatInk(i)} aria-hidden="true">
                      <i>{i === d.color && initial(name)}</i>
                    </span>
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Block>

        {solo ? (
          <Block title="Tes adversaires">
            <div className="two even">
              <div className="field">
                <span className="legend">Combien de bots</span>
                <Picks label="Nombre de bots" value={bots} options={range(1, max - 1)} onChange={(n) => change({ bots: n })} />
              </div>
              {levels}
            </div>
            {table}
            {places.length > 4 && <p className="note">{BIG_TABLE}</p>}
          </Block>
        ) : (
          <>
            <Block title="La table">
              <div className="two even">
                <div className="field">
                  <span className="legend">Joueurs, toi compris</span>
                  <Picks label="Nombre de joueurs" value={players} options={range(2, max)} onChange={(n) => change({ players: n })} />
                </div>
                {players < max && (
                  <div className="field">
                    <span className="legend">Bots en plus</span>
                    <Picks label="Nombre de bots en plus" value={bots} options={range(0, max - players)} onChange={(n) => change({ extra: n })} />
                  </div>
                )}
              </div>
              {levels}
              {table}
              <p className="note">
                La partie commence dès que {players > 2 ? `les ${players - 1} places libres sont prises` : 'la place libre est prise'}.{places.length > 4 && ` ${BIG_TABLE}`}
              </p>
            </Block>
            <PaceField v={v} set={set} />
          </>
        )}

        <SeasonField v={v} set={set} />

        <div className="col">
          {!solo && (
            <details className="fine">
              <summary>
                <span>
                  <strong>Nom et mot de passe</strong>
                  <small>
                    « {title.trim() || suggested} », {pw ? 'avec mot de passe' : 'ouvert à tous'}
                  </small>
                </span>
                <Icon name="chevron" />
              </summary>
              <div className="two even">
                <div className="field">
                  <label htmlFor="rn">Nom de la partie</label>
                  <input id="rn" className="input" maxLength={40} placeholder={suggested} value={title} onChange={(e) => setTitle(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="rp">Mot de passe</label>
                  <input id="rp" className="input" type="text" autoComplete="off" placeholder="Facultatif" value={pw} onChange={(e) => setPw(e.target.value)} />
                  <span className="note">{pw.length === 0 ? 'Sans mot de passe, tous ceux qui ont accès au site peuvent entrer.' : shortPw ? '3 caractères au moins.' : 'Il sera demandé pour entrer dans la partie.'}</span>
                </div>
              </div>
            </details>
          )}
          <FineFields v={v} set={set} seats={places.length}>
            {robots.length > 1 && (
              <div className="field">
                <span className="legend">Un niveau par bot</span>
                <div className="levels">
                  {robots.map((b, n) => (
                    <div key={b.color}>
                      <Robot color={b.color} size={30} />
                      <label className="name" htmlFor={`lv${n}`}>
                        {names[n]}
                      </label>
                      <select id={`lv${n}`} className="input grow" value={b.level} onChange={(e) => change({ levels: d.levels.map((l, i) => (i === n ? (e.target.value as BotLevel) : l)) })}>
                        {LEVELS.map(([k, text]) => (
                          <option key={k} value={k}>
                            {text}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </FineFields>
        </div>

        {err && (
          <div className="error" role="alert">
            {err}
          </div>
        )}
        <button className="btn primary lg stick" disabled={busy || (!solo && shortPw)}>
          {solo ? `Jouer contre ${several(bots, 'bot')}` : 'Créer et envoyer le lien'}
        </button>
      </form>
    </Modal>
  );
}
