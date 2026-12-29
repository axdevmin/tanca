// Les règles complètes de chaque mode, en toutes lettres. L'essentiel en images est dans `guide.tsx`.

import { BASE_RANGE, EXPLORER_MIN, MAX_UPGRADE } from '../shared/space';
import { BUSY_LINE, RAIL_MIN, SMOKE_MAX, SPRING_HAND } from '../shared/hanami';
import { CLEAR_MIN, POWER_MAX, POWER_PRICE, SMOG_AFTER, SMOG_MAX } from '../shared/energies';
import { CONVOY_FED, CONVOY_LOAD, CONVOY_STEPS, CROSSING_ROADS, EAST_POINTS } from '../shared/crossing';
import type { ModeKey } from './modes';

const SPACE_RULES: [string, string][] = [
  ['Le but', 'Atteindre {vp} points pendant ton tour. Base 1, station orbitale 2, pirates chassés 1, Grand explorateur 2, Escorte 2, carte point de victoire 1.'],
  ['Mise en place', 'Chacun fonde une base dans un système connu, puis, dans l’ordre inverse, une station orbitale. La station rapporte une ressource de chaque planète voisine et part avec un premier vaisseau.'],
  ['Ton tour', 'Lance les dés : chaque planète portant ce numéro produit 1 ressource par base voisine et 2 par station. Ensuite, vole, construis et échange dans l’ordre que tu veux.'],
  ['Voler', `Un vaisseau avance de ${BASE_RANGE} pas par tour, d’un point lumineux à l’autre. Il survole tout le monde, mais ne s’arrête ni sur un autre vaisseau ni chez un rival. Le trou de ver relie les deux bouts de la carte en 1 pas.`],
  ['Fonder', 'Arrivé entre deux planètes connues et sans pirates, sans base juste à côté, ton vaisseau peut devenir une base. C’est gratuit. Tu as 3 vaisseaux en vol au plus, 7 bases et 4 stations.'],
  ['Explorer', 'Le premier vaisseau qui frôle une nébuleuse dévoile tout le système et rapporte une ressource au choix. Une planète rare produit la ressource de ton choix.'],
  ['Améliorer', `Moteurs : 1 pas de plus par niveau. Boucliers : pour chasser les pirates, il faut un niveau au moins égal à leur force, et un vaisseau à côté. ${MAX_UPGRADE} niveaux chacun.`],
  ['Le 7 et le trou noir', 'Sur un 7, ceux qui ont plus de 7 cartes en défaussent la moitié. Le joueur déplace le trou noir : la planète ne produit plus, et il vole une carte à un voisin. Une patrouille fait de même.'],
  ['Titres', `Grand explorateur : le plus de systèmes habités, à partir de ${EXPLORER_MIN}. Escorte : le plus de patrouilles jouées, à partir de 3. Il faut dépasser pour prendre un titre.`],
];

const HANAMI_RULES: [string, string][] = [
  ['Le but', 'Atteindre {vp} points pendant ton tour. Colonie 1, ville 2, chef de gare 1 par gare, Maître du rail 2, armée la plus puissante 2, carte point de victoire 1.'],
  ['Mise en place', 'Chacun pose une colonie et une route, puis, dans l’ordre inverse, une seconde colonie et une seconde route. La seconde colonie rapporte une ressource de chaque case voisine.'],
  ['Ton tour', 'Lance les dés : chaque case portant ce numéro produit 1 ressource par colonie voisine et 2 par ville. Ensuite, construis et échange dans l’ordre que tu veux.'],
  ['Construire', 'Route : bois + argile. Colonie : bois + argile + laine + riz, à deux intersections au moins de toute autre. Ville : 2 riz + 3 minerai. Carte développement : laine + riz + minerai.'],
  ['Le train', `Une seule ligne, construite par tous. Une fois par tour, pose un rail pour 1 bois + 1 minerai, depuis un bout de la ligne ou une gare ouverte. Il peut franchir la mer entre deux îles.`],
  ['Les gares', 'Quand le rail atteint une gare, tous ceux qui ont posé un rail sur ce trajet gagnent une ressource au choix. Celui qui en a posé le plus devient chef de gare : 1 point. À égalité, le dernier rail posé l’emporte.'],
  ['Prendre le train', `Une colonie au bord d’une gare ouverte échange à 3 contre 1 avec la banque, puis à 2 contre 1 dès que ${BUSY_LINE} gares sont ouvertes. Elle permet aussi de fonder sans route au bord d’une autre gare ouverte.`],
  ['Maître du rail', `Le plus de rails posés, à partir de ${RAIL_MIN} : 2 points. Il remplace la route la plus longue. Il faut dépasser pour prendre le titre.`],
  ['Le volcan', `Chaque 7 fait monter la fumée d’un cran. Au ${SMOKE_MAX}e, c’est l’éruption : les cases voisines du volcan ne produisent plus jusqu’au 7 suivant, puis leur prochaine récolte est doublée. Rien n’est détruit.`],
  ['Le 7 et la brume', `Sur un 7, ceux qui ont plus de 7 cartes en défaussent la moitié. Une colonie au bord d’une source chaude permet d’en garder ${SPRING_HAND}. Le joueur déplace la brume, qui bloque une case, et vole une carte à un voisin.`],
];

const ENERGY_RULES: [string, string][] = [
  ['Le but', 'Atteindre {vp} points pendant ton tour. Colonie 1, ville 2, Ciel clair 2, route la plus longue 2, armée la plus puissante 2, carte point de victoire 1.'],
  ['Mise en place', 'Chacun pose une colonie et une route, puis, dans l’ordre inverse, une seconde colonie et une seconde route. La seconde colonie rapporte une ressource de chaque case voisine.'],
  ['Ton tour', 'Lance les dés : chaque case portant ce numéro produit 1 ressource par colonie voisine et 2 par ville. Ensuite, construis et échange dans l’ordre que tu veux.'],
  ['Construire', 'Route : bois + argile. Colonie : bois + argile + laine + blé, à deux intersections au moins de toute autre. Ville : 2 blé + 3 minerai. Carte développement : laine + blé + minerai.'],
  ['Les centrales', 'Une seule par colonie ou ville. Charbon : bois + argile, 2 courants par tour. Centrale propre : minerai + laine + blé, 1 courant par tour. Au bord de la mer c’est une éolienne, dans les terres des panneaux solaires : l’effet est le même.'],
  ['Le courant', `Tu le reçois au début de ton tour et tu en gardes ${POWER_MAX} au plus. ${POWER_PRICE} courants valent une ressource au choix, autant de fois que tu peux payer.`],
  ['La pollution', `La jauge est commune. Chaque centrale à charbon posée la fait monter de 1. Sur un 7, elle monte encore de 1 par joueur qui a du charbon.`],
  ['La grande marée', `À ${SMOG_MAX}, la mer recouvre une case côtière, celle qu’entourent le plus de centrales à charbon. Elle ne produit plus de toute la partie. La jauge redescend à ${SMOG_AFTER}.`],
  ['Se convertir', 'Pour minerai + laine, une de tes centrales à charbon devient propre et la pollution baisse de 1.'],
  ['Ciel clair', `Le plus de centrales propres, à partir de ${CLEAR_MIN} : 2 points. Il faut dépasser pour prendre le titre.`],
  ['Le 7 et la brume', 'Sur un 7, ceux qui ont plus de 7 cartes en défaussent la moitié. Le joueur déplace la brume, qui bloque une case, et vole une carte à un voisin.'],
];

const CROSSING_RULES: [string, string][] = [
  ['Le but', 'Atteindre {vp} points pendant ton tour. Colonie 1, ville 2, bourg livré 2 si tu es le premier, 1 sinon, Bout du monde 2, route la plus longue 2, armée la plus puissante 2, carte point de victoire 1.'],
  ['Mise en place', 'Tout le monde part de l’ouest. Chacun pose une colonie et une route, puis, dans l’ordre inverse, une seconde colonie et une seconde route. Ton convoi attend devant ta première colonie.'],
  ['Ton tour', 'Lance les dés : chaque case portant ce numéro produit 1 ressource par colonie voisine et 2 par ville. Ensuite, construis, roule et échange dans l’ordre que tu veux.'],
  ['Construire', `Route : 1 bois seulement, et tu en as ${CROSSING_ROADS}. Elle part de ton réseau, ou de l’endroit où se trouve ton convoi. Colonie : bois + argile + laine + blé. Ville : 2 blé + 3 minerai. Carte développement : laine + blé + minerai.`],
  ['Découvrir', 'L’est est sous la brume. La première route qui touche une case la dévoile et rapporte une ressource de cette case.'],
  ['Le convoi', `Il roule sur les routes, les tiennes et celles des autres : ${CONVOY_STEPS} par tour, en une ou plusieurs fois. Pour 1 blé, ${CONVOY_FED} de plus, une fois par tour.`],
  ['Charger', `Le convoi porte ${CONVOY_LOAD} ressources de ta main. On le charge dans une de tes colonies ou villes de l’ouest, ou à un relais : une de tes colonies ou villes au bord d’un bourg.`],
  ['Livrer', 'Chaque bourg attend une ressource précise. Dès que ton convoi le touche avec elle, la livraison est faite. Une seule par bourg et par joueur.'],
  ['Le péage', 'Rouler sur la route d’un autre joueur lui donne une carte, une seule fois par tour et par joueur. Le jeu prend la ressource que tu as en plus grand nombre.'],
  ['Le Bout du monde', `Le premier convoi à toucher la côte est gagne ${EAST_POINTS} points.`],
  ['Le 7 et la brume', 'Sur un 7, ceux qui ont plus de 7 cartes en main en défaussent la moitié ; le chargement du convoi est à l’abri. Le joueur déplace la brume, qui bloque une case, et vole une carte à un voisin.'],
];

const WORLDS: Partial<Record<ModeKey, [string, string][]>> = { stars: SPACE_RULES, hanami: HANAMI_RULES, energies: ENERGY_RULES, crossing: CROSSING_RULES };

export interface RuleSet {
  mode: ModeKey;
  vp: number;
  /** Partie éclair. */
  quick?: boolean;
  gentle?: boolean;
}

export function RulesText({ mode, vp, quick, gentle }: RuleSet) {
  const world = WORLDS[mode];
  // Brume clémente, dite avec les mots du mode.
  const GentleRule = () => (
    <p>
      <strong>{mode === 'stars' ? 'Trou noir clément' : 'Brume clémente'}.</strong> {mode === 'stars' ? 'Il' : 'Elle'} ne peut pas viser un joueur qui n’a encore que ses points de départ. Si aucune case ne convient, la règle s’efface.
    </p>
  );
  if (world)
    return (
      <div className="rules">
        {world.map(([title, text]) => (
          <p key={title}>
            <strong>{title}.</strong> {text.replace('{vp}', String(vp))}
          </p>
        ))}
        {gentle && <GentleRule />}
      </div>
    );
  return (
      <div className="rules">
        <p>
          Les règles sont celles du jeu de colons classique, en différé : chacun dispose d'un temps limité (24 h par défaut) pour jouer son tour. Passé ce délai, le serveur
          joue à sa place : il lance les dés, défausse au hasard si besoin et passe la main.
        </p>
        <p>
          <strong>Mise en place.</strong> Chacun pose une colonie et une route, puis dans l'ordre inverse {quick ? 'une ville' : 'une seconde colonie'} et une seconde route.{' '}
          {quick ? 'La ville' : 'La seconde colonie'} rapporte une ressource de chaque case voisine.
        </p>
        {gentle && <GentleRule />}
        <p>
          <strong>Ton tour.</strong> Lance les dés : chaque case portant ce numéro produit pour les colonies (1) et villes (2) qui la touchent. Ensuite construis, échange avec la
          banque (4:1, 3:1 ou 2:1 avec un port) ou avec les joueurs, puis termine ton tour.
        </p>
        <p>
          <strong>Constructions.</strong> Route : bois + argile. Colonie : bois + argile + laine + blé, à deux intersections au moins de toute autre. Ville : 2 blé + 3 minerai, à la
          place d'une colonie. Carte développement : laine + blé + minerai.
        </p>
        <p>
          <strong>Le 7 et la brume.</strong> Sur un 7, ceux qui ont plus de 7 cartes en défaussent la moitié ; le joueur déplace la brume (le voleur), qui bloque la case, et vole
          une carte à un voisin. Un chevalier fait de même.
        </p>
        <p>
          <strong>Victoire.</strong> {vp} points, atteints pendant ton tour : colonie 1, ville 2, route la plus longue (5+) 2, armée la plus
          puissante (3 chevaliers+) 2, carte point de victoire 1.
        </p>
        {mode === 'base' && !quick && (
        <p>
          <strong>Grande tablée (5-6 joueurs).</strong> Après chaque tour, chacun à son tour peut construire ou acheter une carte (construction spéciale), sans échanger ni jouer de
          carte.
        </p>
        )}
        {mode === 'isles' && (
        <p>
          <strong>Archipel.</strong> Navire : bois + laine, posé le long de la mer depuis une colonie ou au bout d'un de tes navires ; une route et un navire ne se relaient que sur
          une de tes colonies. Une fois par tour, tu peux déplacer le navire au bout ouvert d'une ligne (pas celui construit ce tour). Route la plus longue : routes et navires
          comptent ensemble. Sur un 7 ou un chevalier, tu déplaces la brume sur terre ou le corsaire en mer : il vole un joueur dont un navire borde sa case et empêche d'y
          construire ou d'y déplacer des navires. Les rivières d'or donnent une ressource au choix (2 pour une ville). Première colonie sur une nouvelle île : des points en bonus.
          Sous le brouillard, une route ou un navire posé à côté révèle la case ; une terre découverte rapporte sa ressource.
        </p>
        )}
        {mode === 'ck' && (
          <>
        <p>
          <strong>Cités et Remparts : production.</strong> La seconde pièce de départ est une ville. Une ville en forêt, prairie ou montagne donne 1 ressource et 1 marchandise
          (papier, étoffe, pièces) ; en champ ou en colline, 2 ressources. Les marchandises paient les améliorations : le niveau n coûte n marchandises de sa voie. Au niveau 4, le
          premier arrivé fonde une métropole (+2 points) ; un rival peut la prendre en atteignant le niveau 5 avant lui.
        </p>
        <p>
          <strong>Dé événement et cartes progrès.</strong> Une porte de couleur fait piocher ceux dont le niveau dans cette voie est assez haut pour le dé rouge. 4 cartes au plus en
          main, autant de cartes jouées que tu veux par tour, après les dés (l’alchimiste, avant). Elles remplacent les cartes développement et l’armée.
        </p>
        <p>
          <strong>Chevaliers et barbares.</strong> Recruter : laine + minerai, sur tes routes. Activer : 1 blé. Promouvoir : laine + minerai (niveau 3 avec la forteresse). Un
          chevalier actif depuis un tour précédent peut se déplacer, chasser un plus faible ou chasser la brume, puis redevient inactif. Au 7e pas du navire, les barbares attaquent
          avec une force égale au nombre de villes : si les chevaliers actifs ne suffisent pas, ceux qui ont le moins aidé perdent une ville ; sinon, le meilleur défenseur gagne 1
          point. La brume ne bouge pas avant la première attaque. Rempart : 2 argile, +2 cartes permises en main sur un 7. Partie en 13 points.
        </p>
          </>
        )}
      </div>
  );
}
