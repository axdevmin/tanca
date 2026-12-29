// « Comment jouer » : l'essentiel d'un mode en quelques images, ses astuces, puis ses règles complètes.
// Les images sont de vraies parties, rendues par `drawGuides()` dans `scripts/illustrations.ts`.

import { useRef, useState } from 'react';
import { CONVOY_FED, CONVOY_LOAD, CONVOY_STEPS, EAST_POINTS, FIRST_POINTS, NEXT_POINTS } from '../shared/crossing';
import { CLEAR_MIN, PLANT_POWER, POWER_MAX, POWER_PRICE, SMOG_AFTER, SMOG_MAX } from '../shared/energies';
import { BUSY_LINE, RAIL_MIN, SMOKE_MAX, SPRING_HAND } from '../shared/hanami';
import { BASE_RANGE, SPACE_RESOURCE_LABEL } from '../shared/space';
import { RESOURCE_LABEL } from '../shared/types';
import { MODES, type ModeKey } from './modes';
import { RulesText, type RuleSet } from './rules';
import { setTips, tipsOn } from './game/tips';
import { artOf, type Skin } from './skin';
import { Icon, Modal } from './ui';

interface Card {
  title: string;
  text: string;
  /**
   * Explication en dessins : `2 wheat + 3 ore → city`. Un nom connu devient son image,
   * le reste est écrit tel quel (`_` pour une espace).
   */
  rows?: string[];
}

const WORDS: Record<string, string> = {
  ...RESOURCE_LABEL,
  road: 'route', settlement: 'colonie', city: 'ville', ship: 'navire', card: 'carte', knight: 'chevalier', wall: 'rempart',
  rail: 'rail', volcano: 'volcan', coal: 'centrale à charbon', wind: 'centrale propre', power: 'courant', smog: 'pollution',
  convoy: 'convoi', arch: 'Bout du monde', town: 'bourg', engine: 'moteurs', shield: 'boucliers',
};
const SPACE_WORDS: Record<string, string> = { ...SPACE_RESOURCE_LABEL, settlement: 'base', city: 'station', ship: 'vaisseau' };

const BUILD_ROWS = ['wood + brick → road', 'wood + brick + sheep + wheat → settlement', '2 wheat + 3 ore → city'];

export const GUIDES: Record<ModeKey, { cards: Card[]; tips: string[] }> = {
  base: {
    cards: [
      { title: 'Les dés font la récolte', text: 'Quand le numéro d’une case sort, elle donne sa ressource à ceux qui la touchent. Les numéros rouges, 6 et 8, sortent le plus souvent.', rows: ['settlement → 1 wood', 'city → 2 wood'] },
      { title: 'Construis pour t’étendre', text: 'Tes routes ouvrent la voie. Une colonie se pose au bout, à deux intersections au moins de toute autre. Une ville remplace une colonie.', rows: BUILD_ROWS },
      { title: 'Échange ce que tu as en trop', text: 'Avec les autres joueurs, ou avec la banque : 4 cartes pareilles contre 1. Une colonie sur un port fait baisser le prix.', rows: ['4 brick → 1 ore', 'port : 3 brick → 1 ore', 'port brick : 2 brick → 1 ore'] },
      { title: 'Le 7 réveille la brume', text: 'Personne ne récolte. Ceux qui ont plus de 7 cartes en perdent la moitié. Le joueur déplace la brume : la case ne produit plus, et il vole une carte à un voisin.' },
      { title: 'Le premier au but gagne', text: 'Compte tes points pendant ton tour. La route la plus longue se dispute à partir de 5 tronçons, l’armée à partir de 3 chevaliers joués.', rows: ['settlement → 1 point', 'city → 2 points', 'road la_plus_longue → 2 points', 'knight armée → 2 points'] },
    ],
    tips: [
      'Au départ, vise des numéros différents et proches de 6 et 8 : tu récolteras plus souvent.',
      'Bois et argile servent surtout au début, blé et minerai ensuite.',
      'Une ville sur un bon numéro rapporte souvent plus qu’une colonie de plus sur un mauvais.',
      'Tu as plus de 7 cartes ? Construis ou échange avant de finir ton tour.',
      'Garde un chevalier en main pour chasser la brume de ta meilleure case.',
    ],
  },
  ck: {
    cards: [
      { title: 'Tes villes font des marchandises', text: 'En forêt, prairie ou montagne, une ville donne une ressource et une marchandise. Ailleurs, elle donne 2 ressources. Tu commences avec une ville.', rows: ['city forêt → wood + paper', 'city prairie → sheep + cloth', 'city montagne → ore + coin'] },
      { title: 'Améliore tes villes', text: 'Chaque marchandise a sa voie. Le niveau 1 en coûte une, le niveau 2 en coûte deux, et ainsi de suite. Au niveau 4, le premier fonde une métropole.', rows: ['3 paper → niveau_3', 'métropole → 2 points_de_plus'] },
      { title: 'Recrute des chevaliers', text: 'Ils se posent sur tes routes. Sans blé, un chevalier dort et ne défend rien : active-le.', rows: ['sheep + ore → knight', 'wheat → knight actif'] },
      { title: 'Les barbares approchent', text: 'Leur navire avance en moyenne un tour sur deux. Au 7e pas, ils attaquent avec autant de force qu’il y a de villes sur l’île. Tous les chevaliers actifs se défendent ensemble.', rows: ['défense réussie → 1 point au_meilleur', 'défense perdue → city détruite'] },
      { title: 'Les cartes progrès', text: 'Une porte de couleur sort sur le dé événement : ceux qui ont amélioré cette voie piochent une carte. Tu peux en jouer autant que tu veux pendant ton tour.', rows: ['plus_de_niveaux → plus_de card'] },
    ],
    tips: [
      'Regarde souvent le navire barbare. À son 5e pas, il est temps d’activer tes chevaliers.',
      'C’est celui qui aide le moins qui perd une ville : un seul chevalier actif peut suffire à te protéger.',
      'Choisis une voie et monte-la vite : la métropole vaut 2 points.',
      'Un rempart (2 argile) te laisse garder 2 cartes de plus sur un 7.',
    ],
  },
  isles: {
    cards: [
      { title: 'Prends la mer', text: 'Un navire est une route sur l’eau. La ligne part d’une de tes colonies au bord de la mer, ou d’un autre de tes navires.', rows: ['wood + sheep → ship'] },
      { title: 'Conquiers d’autres îles', text: 'Au bout de ta ligne, fonde une colonie sur une nouvelle île : la première te donne des points en bonus.', rows: ['settlement nouvelle_île → points_en_bonus'] },
      { title: 'Méfie-toi du corsaire', text: 'Sur un 7, tu déplaces la brume sur terre ou le corsaire en mer. Il vole un joueur dont un navire est à côté, et il bloque les navires autour de lui.' },
      { title: 'La rivière d’or', text: 'Quand son numéro sort, tu choisis ta ressource. Une ville en prend 2.', rows: ['settlement + or → 1 au_choix', 'city + or → 2 au_choix'] },
      { title: 'Lève le brouillard', text: 'Sur la carte des terres inconnues, une route ou un navire posé à côté d’une case la révèle. Une terre découverte te donne sa ressource.', rows: ['ship → découverte → 1 ressource'] },
    ],
    tips: [
      'Une fois par tour, tu peux déplacer le dernier navire d’une ligne ouverte : une ligne n’est jamais perdue.',
      'Routes et navires comptent ensemble pour la route la plus longue, s’ils se rejoignent sur une de tes colonies.',
      'Avec beaucoup de bois et de laine, pars en mer tôt : les meilleures places des îles sont vite prises.',
    ],
  },
  stars: {
    cards: [
      { title: 'Lance un vaisseau et vole', text: `Pendant ton tour, touche ton vaisseau puis un rond : il avance de ${BASE_RANGE} pas au plus, d’un point lumineux à l’autre. Le trou de ver traverse la carte en 1 pas.`, rows: [`ship → ${BASE_RANGE} pas`, `ship + engine → ${BASE_RANGE + 1} pas`] },
      { title: 'Fonde une base', text: 'Arrivé entre deux planètes connues et sans pirates, sans base juste à côté, ton vaisseau se transforme en base. C’est gratuit.', rows: ['ship → settlement', 'settlement → 1 point', 'city → 2 points'] },
      { title: 'Explore les nébuleuses', text: 'Le premier vaisseau qui frôle une nébuleuse dévoile ses planètes et gagne une ressource au choix.', rows: ['ship → nébuleuse → 1 au_choix'] },
      { title: 'Chasse les pirates', text: 'Il te faut autant de boucliers que leur force, et un vaisseau à côté. La planète redevient libre.', rows: ['ship + shield → 1 point'] },
      { title: 'Récolte et agrandis', text: 'Quand le numéro d’une planète sort, elle nourrit les bases qui la touchent. Une station récolte double, et tes vaisseaux partent de tes bases et stations.', rows: ['settlement → 1 wood', 'city → 2 wood'] },
    ],
    tips: [
      'Un premier niveau de moteurs, acheté tôt, sert à tous tes vaisseaux pendant toute la partie.',
      'Tu n’as que 3 vaisseaux en vol : fonde avant d’en construire un autre.',
      'Vise des systèmes différents : à partir de 4 systèmes habités, le titre de Grand explorateur vaut 2 points.',
    ],
  },
  hanami: {
    cards: [
      { title: 'Un seul train, construit ensemble', text: 'Une fois par tour, pose un rail au bout de la ligne ou depuis une gare ouverte. Il peut même traverser la mer.', rows: ['wood + ore → rail'] },
      { title: 'Relie une gare', text: 'Quand la ligne arrive, tous ceux qui ont posé un rail sur ce trajet reçoivent une ressource au choix. Celui qui en a posé le plus devient chef de gare.', rows: ['rail → 1 au_choix', 'chef_de_gare → 1 point'] },
      { title: 'Prends le train', text: `Ta colonie au bord d’une gare ouverte échange mieux avec la banque, et te laisse fonder sans route au bord d’une autre gare ouverte.`, rows: ['3 sheep → 1 ore', `dès_${BUSY_LINE}_gares : 2 sheep → 1 ore`] },
      { title: 'Surveille le volcan', text: `Chaque 7 fait monter la fumée. Au ${SMOKE_MAX}e, les cases autour ne produisent plus jusqu’au 7 suivant. Ensuite, leur première récolte est doublée.`, rows: [`${SMOKE_MAX} fois_7 → volcano`, 'après → récolte_×2'] },
      { title: 'Repose-toi à la source chaude', text: `Une colonie au bord d’une source garde jusqu’à ${SPRING_HAND} cartes sur un 7, au lieu de 7.`, rows: [`settlement source → ${SPRING_HAND} card`] },
    ],
    tips: [
      `Pose souvent un rail, même un seul : tu profites de la gare suivante. À partir de ${RAIL_MIN} rails, tu peux devenir Maître du rail (2 points).`,
      'À égalité, c’est le dernier rail posé qui donne la gare : garde 1 bois et 1 minerai pour la finir.',
      'Les cases près du volcan sont risquées, mais rapportent double après une éruption.',
    ],
  },
  energies: {
    cards: [
      { title: 'Charbon ou énergie propre ?', text: 'Une centrale par colonie ou par ville. Le charbon donne plus de courant, mais il pollue. Éolienne et panneaux solaires font la même chose.', rows: [`wood + brick → coal → ${PLANT_POWER.coal} power`, `ore + sheep + wheat → wind → ${PLANT_POWER.clean} power`] },
      { title: 'Le courant remplace ce qui manque', text: `Tu en reçois au début de ton tour et tu en gardes ${POWER_MAX} au plus. Touche l’éclair pour le dépenser.`, rows: [`${POWER_PRICE} power → 1 au_choix`] },
      { title: 'La pollution est commune', text: 'La jauge est la même pour tous. Elle monte à chaque centrale à charbon posée. Sur un 7, elle monte encore pour chaque joueur qui a du charbon.', rows: ['coal → + 1 smog', '7 + coal → + 1 smog'] },
      { title: 'La grande marée', text: `À ${SMOG_MAX}, la mer recouvre pour toujours la case côtière la plus entourée de charbon. La jauge redescend à ${SMOG_AFTER}.`, rows: [`${SMOG_MAX} smog → case noyée`] },
      { title: 'Vise le Ciel clair', text: `Le plus de centrales propres, à partir de ${CLEAR_MIN}, donne 2 points. Tu peux aussi convertir ton charbon.`, rows: ['coal + ore + sheep → wind', `${CLEAR_MIN} wind → 2 points`] },
    ],
    tips: [
      'Le charbon aide à démarrer. Convertis-le avant que la jauge ne soit haute.',
      `Ne laisse pas dormir ton courant : au-delà de ${POWER_MAX}, il est perdu.`,
      'Tu as une belle case au bord de la mer ? N’y mets pas de charbon, et surveille celui des voisins.',
    ],
  },
  crossing: {
    cards: [
      { title: 'Charge ton convoi', text: `Il porte ${CONVOY_LOAD} ressources de ta main. Charge-le dans une de tes colonies de l’ouest, ou dans une colonie au bord d’un bourg.`, rows: ['wood + wheat + ore → convoy'] },
      { title: 'Roule sur les routes', text: `Le convoi avance de ${CONVOY_STEPS} routes par tour. Pour 1 blé, il en fait ${CONVOY_FED} de plus. Les routes des autres te servent aussi : la première fois du tour, tu leur donnes une carte.`, rows: [`convoy → ${CONVOY_STEPS} road`, `convoy + wheat → ${CONVOY_STEPS + CONVOY_FED} road`] },
      { title: 'Livre les bourgs', text: 'Chaque bourg affiche la ressource qu’il attend. Dès que ton convoi le touche avec elle, c’est livré.', rows: [`premier_à_livrer → ${FIRST_POINTS} points`, `ensuite → ${NEXT_POINTS} point`] },
      { title: 'Ouvre la route vers l’est', text: 'Une route ne coûte qu’un bois, et peut partir de ton convoi. La première qui touche une case cachée la dévoile et te donne sa ressource.', rows: ['wood → road', 'road → case_dévoilée → 1 ressource'] },
      { title: 'Atteins le Bout du monde', text: 'Le premier convoi qui touche la côte est gagne le prix de la traversée.', rows: [`convoy → arch → ${EAST_POINTS} points`] },
    ],
    tips: [
      'Regarde ce que demandent les bourgs avant de charger : le convoi ne prend que ce qui sera livré.',
      'Suis la route d’un autre : une carte de péage coûte souvent moins que trois routes.',
      'Une colonie au bord d’un bourg devient un relais : tu peux y recharger, bien plus à l’est.',
      'Le chargement est à l’abri du 7 et du vol.',
    ],
  },
};

const skinOf = (m: ModeKey): Skin => (m === 'stars' ? 'space' : m === 'hanami' || m === 'energies' || m === 'crossing' || m === 'ck' ? m : null);

/** Une ligne d'explication : images et mots, à la suite. */
function Sketch({ row, mode }: { row: string; mode: ModeKey }) {
  const name = (w: string) => (mode === 'stars' && SPACE_WORDS[w]) || WORDS[w];
  const bits = row.split(' ');
  return (
    <div className="sketch" role="img" aria-label={bits.map((w) => (w === '→' ? 'donne' : w === '+' ? 'et' : (name(w)?.toLowerCase() ?? w.replaceAll('_', ' ')))).join(' ')}>
      {bits.map((w, i) => (name(w) ? <img key={i} src={artOf(w, skinOf(mode))} alt="" title={name(w)} /> : <span key={i} className={w === '→' ? 'to' : /^\d+$/.test(w) ? 'n' : ''}>{w.replaceAll('_', ' ')}</span>))}
    </div>
  );
}

const TABS = [['cards', 'En images'], ['tips', 'Astuces'], ['rules', 'Règles']] as const;

export function GuideDialog({ onClose, ...set }: RuleSet & { onClose: () => void }) {
  const { mode } = set;
  const { cards, tips } = GUIDES[mode];
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('cards');
  const [at, setAt] = useState(0);
  const [advice, setAdvice] = useState(tipsOn);
  const strip = useRef<HTMLDivElement>(null);
  const go = (i: number) => strip.current?.scrollTo({ left: i * strip.current.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  const last = at === cards.length - 1;
  return (
    <Modal title={`Comment jouer : ${MODES.find((m) => m.key === mode)!.name}`} onClose={onClose} wide>
      <div className="guide">
        <div className="tabs" role="tablist" style={{ padding: 0, border: 0 }}>
          {TABS.map(([k, name]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`btn sm ${tab === k ? 'on' : 'ghost'}`} onClick={() => (setTab(k), setAt(0))}>
              {name}
            </button>
          ))}
        </div>
        {tab === 'cards' && (
          <>
            <div className="guide-strip" ref={strip} tabIndex={0} aria-label="Explications en images" onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
              {cards.map((c, i) => (
                <section key={c.title} aria-label={`${i + 1} sur ${cards.length}`} inert={i !== at}>
                  <img className="scene" src={`/art/guide/${mode}-${i + 1}.webp`} alt="" width={720} height={405} loading={i > 1 ? 'lazy' : undefined} />
                  <h3>{c.title}</h3>
                  <p>{c.text}</p>
                  {c.rows?.map((r) => <Sketch key={r} row={r} mode={mode} />)}
                </section>
              ))}
            </div>
            <div className="guide-nav">
              <button type="button" className="btn icon" disabled={!at} onClick={() => go(at - 1)} aria-label="Précédent">
                <Icon name="back" />
              </button>
              <span className="dots" aria-hidden="true">
                {cards.map((c, i) => (
                  <i key={c.title} className={i === at ? 'on' : ''} />
                ))}
              </span>
              <button type="button" className="btn primary" onClick={() => (last ? onClose() : go(at + 1))}>
                {last ? 'J’ai compris' : 'Suivant'}
              </button>
            </div>
          </>
        )}
        {tab === 'tips' && (
          <>
            <ul className="guide-tips">
            {tips.map((t) => (
              <li key={t}>
                <Icon name="bulb" size={22} />
                <span>{t}</span>
              </li>
            ))}
          </ul>
            <label className="row" style={{ gap: 10, minHeight: 44, cursor: 'pointer' }}>
              <input type="checkbox" checked={advice} onChange={(e) => (setTips(e.target.checked), setAdvice(e.target.checked))} style={{ accentColor: 'var(--accent)' }} />
              <span>Me donner des conseils pendant la partie</span>
            </label>
          </>
        )}
        {tab === 'rules' && <RulesText {...set} />}
      </div>
    </Modal>
  );
}
