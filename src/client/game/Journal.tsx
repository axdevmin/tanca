import { Fragment, type ReactNode } from 'react';
import { CARDS, PLAYER_COLORS, type GameView, type LogEntry } from '../../shared/types';
import { artOf, inCrossing, inEnergies, inHanami, inSpace, label } from '../skin';

/** Couleur d'un nom sur fond clair : la teinte du joueur, assez foncée pour se lire. Le blanc se lit dans un cadre. */
/** Une encre par joueur, propre à chaque thème (`styles.css`) : foncée sur papier clair, claire sur fond sombre. */
const INK: Record<string, string> = { [PLAYER_COLORS[0]]: 'var(--ink-violet)', [PLAYER_COLORS[1]]: 'var(--ink-blue)', [PLAYER_COLORS[3]]: 'var(--ink-red)', [PLAYER_COLORS[5]]: 'var(--ink-pink)', [PLAYER_COLORS[4]]: 'var(--ink-black)' };
const WHITE = PLAYER_COLORS[2];

const cards = () => Object.fromEntries(CARDS.map((c) => [label(c).toLowerCase(), c]));
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Ce que raconte la ligne, en image. L'ordre compte : la première règle qui convient l'emporte. */
const PICTURES: [RegExp, string][] = [
  [/barbare|chevalier|armée la plus/, 'knight'],
  [/colonie en ville|sa ville|métropole|une ville/, 'city'],
  [/colonie/, 'settlement'],
  [/route/, 'road'],
  [/navire/, 'ship'],
  [/rempart/, 'wall'],
  [/carte développement|carte progrès|joue «|pioch|révèle|vole une carte|volée|prend 2 cartes/, 'card'],
];
const SPACE_PICTURES: [RegExp, string][] = [
  [/pirates|boucliers|Escorte/, 'shield'],
  [/moteurs/, 'engine'],
  [/station/, 'city'],
  [/base/, 'settlement'],
  [/vaisseau|système|explorateur/, 'ship'],
  [/carte|joue «|pioch|volée/, 'card'],
];
const HANAMI_PICTURES: [RegExp, string][] = [[/rail|Le train/, 'rail'], [/volcan|cendres/, 'volcano'], ...PICTURES];
const CROSSING_PICTURES: [RegExp, string][] = [[/Bout du monde/, 'arch'], [/ livre /, 'town'], [/convoi|attelage|péage/, 'convoy'], ...PICTURES];
const ENERGY_PICTURES: [RegExp, string][] = [[/centrale propre|Ciel clair/, 'wind'], [/charbon/, 'coal'], [/courant/, 'power'], [/pollution|marée/, 'smog'], ...PICTURES];
/** Ce qu'il ne faut pas manquer : points gagnés, vols, attaques, victoire. */
const BIG = /\+\d+ points?|vole une carte|volée|prend 2 cartes|la plus longue|la plus puissante|barbares attaquent|remporte|redevient une colonie|découvre un système|chasse les pirates|devient Grand explorateur|devient Maître du rail|chef de gare|éruption|Grande marée|titre Ciel clair|Bout du monde| livre /;

/** Noms à la couleur du joueur, ressources avec leur image. */
function rich(text: string, view: GameView): ReactNode[] {
  const cardOf = cards();
  const names = view.players.map((p) => p.name).sort((a, b) => b.length - a.length);
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:(${names.map(escape).join('|')})|(\\d+) (${Object.keys(cardOf).join('|')})|(\\+\\d+ points?)|(?<=: )(${CARDS.map(label).join('|')}))(?![\\p{L}\\p{N}])`, 'gu');
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(re)) {
    const between = text.slice(at, m.index);
    // Entre deux ressources, l'espace suffit.
    out.push(between === ', ' && m[3] ? ' ' : between);
    at = m.index + m[0].length;
    if (m[1]) {
      const color = view.players.find((p) => p.name === m[1])!.color;
      out.push(
        <b key={m.index} className={`name ${color === WHITE ? 'white' : ''}`} style={color === WHITE ? undefined : { color: INK[color] ?? color }}>
          {m[1]}
        </b>,
      );
    } else if (m[3] || m[5])
      out.push(
        <span key={m.index} className="got">
          <img src={artOf(cardOf[(m[3] ?? m[5]).toLowerCase()])} alt="" />
          {m[0]}
        </span>,
      );
    else out.push(<b key={m.index} className="plus">{m[0]}</b>);
  }
  out.push(text.slice(at));
  return out;
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

function Line({ l, view, me, time }: { l: LogEntry; time: string; view: GameView; me: number | null }) {
  const turn = /^Au tour d/.test(l.text);
  if (turn)
    return (
      <>
        <span>{rich(l.text.replace(/\.$/, ''), view)}</span>
        <time>{time}</time>
      </>
    );
  // Un lancer : le nombre en grand, puis un gain par ligne.
  const roll = /^(Dés|Carte) : (\d+)\. (.*?)\.?$/.exec(l.text);
  if (roll) {
    const mine = me === null ? null : view.players[me].name;
    return (
      <>
        <span className={`sum ${roll[2] === '6' || roll[2] === '8' ? 'hot' : ''}`} title={roll[1]}>
          <span className="sr-only">{roll[1]} : </span>
          {roll[2]}
        </span>
        <span className="gains">
          {roll[3].split(' · ').map((part, i) => (
            <span key={i} className={mine && part.startsWith(`${mine} reçoit`) ? 'mine' : part.startsWith('Personne') ? 'none' : ''}>
              {rich(part, view)}
            </span>
          ))}
        </span>
      </>
    );
  }
  if (/ fait 7\b/.test(l.text))
    return (
      <>
        <span className="sum seven">7</span>
        <span>{rich(l.text, view)}</span>
      </>
    );
  // Un coup annulé n'a pas l'image du coup.
  const picture = / annule (la|le|l’)/.test(l.text) ? undefined : (inSpace() ? SPACE_PICTURES : inHanami() ? HANAMI_PICTURES : inEnergies() ? ENERGY_PICTURES : inCrossing() ? CROSSING_PICTURES : PICTURES).find(([re]) => re.test(l.text))?.[1];
  return (
    <>
      <span className={`pic ${picture === 'card' ? '' : 'plain'}`}>{picture && <img src={artOf(picture)} alt="" />}</span>
      <span>{rich(l.text, view)}</span>
    </>
  );
}

/** Le journal : chaque tour ouvre un paragraphe, les gains et les coups marquants ressortent. */
export function Journal({ view, me }: { view: GameView; me: number | null }) {
  let told = 0;
  return view.log.map((l, i) => {
    const time = hhmm(l.at);
    const turn = /^Au tour d/.test(l.text);
    // L'heure suit l'ouverture d'un tour ; ailleurs, on ne la redit qu'après dix minutes.
    const show = !turn && l.at - told > 600_000;
    if (turn || show) told = l.at;
    const kind = turn ? 'turn-line' : BIG.test(l.text) ? 'big' : '';
    return (
      <Fragment key={i}>
        {show && <span className="time">{time}</span>}
        <div className={`entry ${kind} ${l.to ? 'private' : ''}`} title={time}>
          <Line l={l} view={view} me={me} time={time} />
        </div>
      </Fragment>
    );
  });
}
