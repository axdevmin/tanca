# Design de Tanca : « Grand large »

En jeu, l'île est en pleine mer, la mer remplit l'écran et l'interface flotte dessus en plaques claires. Dans le hall, tes parties sont des plateaux posés sur une table en bois. Pensé pour un téléphone qu'on sort par à-coups : ce qui t'attend se voit d'abord, et se joue au pouce.

## Règles

- **Le jaune soleil (`--sun`) veut dire « à toi » ou « vas-y »** : en-tête de partie à ton tour, étiquette du hall, action principale. Rien d'autre ne l'utilise.
- **Le rouge (`--accent`) alerte** : erreur, joueur proche de la victoire, message non lu. Un choix sélectionné est bleu lagon (`--pick`).
- Le hall montre tes vraies parties : la vue de l'île est prise sur l'appareil après chaque coup (`shots.ts`), et une île générique la remplace tant qu'il n'y en a pas.
- Une partie tient sur un écran de téléphone : en-tête, scores, plateau, main, trois actions. Le reste (journal, discussion, réglages) est dans le volet ouvert par le menu ou les scores.
- Fenêtres, menu Construire et panneaux montent du bas sur téléphone, flottent sur grand écran.
- Un bouton désactivé dit pourquoi quand la raison n'est pas évidente (« Il manque 1 blé »).
- Texte : 14 px au minimum, contraste d'au moins 4,5:1. Cibles tactiles : 40 px au minimum.
- La couleur ne parle jamais seule : une ressource a toujours son nom, un joueur aussi.

## Jetons

Tous dans `:root` de `src/client/styles.css`.

| Rôle | Valeur |
| --- | --- |
| Mer, surface, champ | `#10748a`, `#f8fdfc`, `#ffffff` |
| Encre, encre discrète | `#12323c`, `#3f626b` |
| Table, texte dessus | `#7a4b2c`, `#fff6e6`, `#f8e4c6` |
| À toi, action, texte dessus | `#ffc83d`, `#3b2503` |
| Choix, alerte | `#0d7c93`, `#c03a1e` |
| Cartes | `--r-wood`, `--r-brick`, `--r-sheep`, `--r-wheat`, `--r-ore`, `--r-paper`, `--r-cloth`, `--r-coin` |

Polices hébergées sur place : **Nunito** pour l'interface, **Fredoka** pour les titres et les chiffres, rondes comme les tuiles. Rayons : 14 px (boutons, champs), 20 px (surfaces), 26 px (fenêtres). Mouvements de 150 à 300 ms, coupés si le système demande moins d'animation.

## Épaisseur

L'interface est faite des mêmes objets que le plateau : boutons, cartes et panneaux ont un ourlet plus sombre en bas et une ombre portée sur l'eau (`--thick`, `--slab`, `--afloat`), et s'enfoncent quand on appuie. Une carte de ressource est une petite tuile : dessus clair, socle à la couleur de la ressource. Un élément inactif est à plat, sans épaisseur.

## La table du hall

Le hall, les salons et la connexion sont une table en bois (`.table`, texture `art/table.webp` tirée de `scripts/table.html`). Tes parties y sont posées : un hexagone régulier à bord de bois, côté plat en haut comme la silhouette de l'île (`.tray`), avec la vraie vue de l'île, et sa fiche claire (`.slip`). Elles défilent sur une seule rangée, celles où c'est à toi d'abord, et la suivante dépasse toujours du bord ; les salons restent ainsi visibles dessous. Le hall tient sur un écran (`.page.hall`) : en-tête avec la déconnexion, rangée de parties, puis un tableau des salons (à rejoindre, à regarder, terminées) qui défile dans son cadre. « Créer un salon » est sur la ligne des onglets. L'île de chaque plateau montre l'état actuel : le hall redessine hors écran, une par une, celles qui ont bougé (`liveShots.ts`). Les fiches de tes parties sont en papier crème (`#fdedc9`), la liste des salons en panneau clair, pour les distinguer d'un coup d'œil. La fiche dit qui joue, le temps restant, l'objectif, l'extension et les points visibles ; toute la fiche ouvre la partie, et ses icônes, en haut à droite, règlent les notifications de cet appareil, modifient ou suppriment (les deux derniers seulement pour qui en a le droit). Sous 560 px de haut, la page défile normalement. Le bois s'arrête là : en jeu, l'interface reste claire, posée sur l'eau.

## Illustrations

`src/client/public/art/` : ressources, constructions et île, rendues par `scripts/illustrations.ts` avec Three.js et le code du plateau. Pour les refaire : assembler ce fichier avec esbuild (`--bundle --format=iife`), le charger dans une page vide, puis appeler `draw()` et `drawIsland()`.

## Au doigt

- Poser une pièce se fait en deux temps : viser un repère, puis « Poser ici » (ou un second appui). À la souris, un clic suffit.
- Un double appui n'envoie qu'un coup.
- Échap ferme ce qui est ouvert, comme le geste retour d'Android quand le navigateur le permet.
- La dernière action jouée reste affichée sur le plateau ; la toucher ouvre le journal.

## Pièces des joueurs

Elles priment sur le décor : plus grosses que lui, avec un contour crème (brun autour du blanc). Leurs teintes n'existent sur aucun terrain et ont des clartés étagées : violet, bleu, blanc, rouge, puis noir et rose. La couleur suit le siège (`PLAYER_COLORS`).

Colonies et villes sont modelées dans `src/client/game/pieces3d.ts` : toit courbe à bardeaux, colombages, fenêtres éclairées, tour ronde pour la ville. Le contour ne cerne que la silhouette. Les navires sont dans `boats3d.ts` : coque et voile à la couleur du joueur, voile toujours tournée vers lui ; les barques des ports portent la couleur de leur ressource, le corsaire est noir. Chevaliers, marchand, rôdeur, remparts, métropoles et nappes de brume sont dans `pawns3d.ts` : un chevalier actif porte l'or et lève l'épée, un inactif est terne et l'épée basse.

Les pièces passent toujours devant le décor (`lifted` dans `pieces3d.ts` avance leur profondeur) : aucun arbre ne recouvre une colonie, une route ou un pion. Une route s'arrête un peu avant ce qui occupe son bout (`ROAD_GAP`), jamais sous un toit. Les étiquettes gardent une hauteur minimale à l'écran (`keepLegible`) et montrent la ressource par son dessin. Celles des ports n'ont pas de fond : chiffres blancs à contour foncé, posés sur l'eau. Ailes des moulins et fumées s'arrêtent si le joueur a demandé moins d'animations.

Le décor des tuiles reste fourni, c'est lui qui fait l'ambiance ; ses maisons ont des toits de chaume, jamais aux teintes des joueurs. Ses modèles sont dans `src/client/game/decor3d.ts` ; `board3d.ts` ne fait que les placer, sans en changer le nombre.

## Volet de partie

Sur ordinateur, il prend 27 % de la largeur (340 à 392 px). Un joueur tient en deux lignes : nom, niveaux et points, puis ses cartes ; ses titres s'ajoutent dessous seulement s'il en a.

Le journal (`Journal.tsx`) ouvre un paragraphe par tour, avec l'heure. Les noms prennent la couleur du joueur, assombrie pour rester lisible (le blanc a un cadre) ; les ressources ont leur image ; un lancer montre son nombre, un gain par ligne et le tien surligné ; points, vols et attaques sont sur fond teinté. Sur ordinateur, le volet est à 80 % : la mer se devine derrière lui ; seuls les joueurs et les boutons sont sur un fond plein. On n'affiche pas les zéros (progrès, force) et les Barbares tiennent en deux lignes.

## Densité

Sur téléphone, le plateau passe d'abord : en-tête et points sur deux lignes fines, main en une seule rangée. Les noms des ressources y sont lus par les lecteurs d'écran et écrits dans les fenêtres. Un bouton n'apparaît que s'il sert (« Recentrer » une fois la vue déplacée), et les dés disparaissent tant que le tour n'est pas lancé.

## Plateau

`src/client/game/board3d.ts`. Une île cosy vue en biais, en plein jour : soleil chaud, ombres bleutées par le ciel.

- Tuiles épaisses aux bords ronds, posées sur un socle de terre et une plage, en pleine mer. Ni table ni cadre : le plateau 3D couvre tout l'écran, sous l'interface, et l'île se cadre dans la place libre (`resize`).
- Décors ronds et lisses, sauf la roche, à facettes. Ils sont fusionnés en un maillage par case (`bake`) : ajouter un détail ne coûte pas un appel de dessin.
- Le rôdeur se tient sur le jeton qu'il bloque, derrière le chiffre, quel que soit l'angle. Quand tu dois le déplacer, il flotte, les cases possibles sont entourées à ta couleur et un pion fantôme se montre là où il irait.
- Dès qu'un endroit est à choisir, le plateau porte une consigne (`board-call`) : quoi faire, et quoi toucher. Ronds pour un sommet libre, traits pour une route, contours pour une case, flèches pour une pièce déjà posée. Ces repères passent devant tout, et la pièce apparaît en transparence à l'endroit visé.
- Rien ne monte devant le numéro : rayon libre d'environ 0,45 autour du centre.
- Les maisons du décor ont des murs crème ; celles des joueurs sont entièrement à leur couleur.
- La mer est peinte par le GPU (`seaGlsl.ts`) à partir d'une carte de distance à la côte (`mapCoast`).
- Gains : chaque étiquette « +1 Blé » se pose au-dessus de celles déjà affichées (`floatText`), jamais dessus ; les ressources qui volent vers la main s'ouvrent en éventail.
- Rivière d'or : une source jaillit d'un rocher veiné, contourne le jeton et finit en bassin ; brouette et pépites à droite. Une seule composition, toujours tournée vers le joueur.
- Un port : deux pontons, un petit quai, et le bateau amarré derrière. `berth` calcule la distance selon l'orientation de la coque, qui ne touche jamais le quai.
- Autour de l'île (`life3d.ts`), des ombres de nuages et cinq mouettes. Elles restent au large et ne cachent jamais un numéro.
- Au lancer, les dés tournent dans leur plaque, puis le numéro sorti saute et les ressources volent jusqu'à la main. Pas de dés sur le plateau : essayés, jugés inutiles. Tout cela est coupé si le système demande moins d'animation.
- La caméra cadre les terres (`resetCamera`) et tourne d'un quart de tour quand une carte en largeur s'affiche sur un écran en hauteur.

## Logo

`Logo` et `Wordmark` dans `src/client/ui.tsx`, images dans `src/client/public/brand/`. Le médaillon est composé avec les modèles du plateau et le mot est écrit en Fredoka : tout sort de `scripts/logo.ts` (images, favicon, icônes de l'application), à n'importe quelle taille.

- Quatre éléments, bien espacés : la maison rouge, deux sapins, un champ de blé, un navire. Ne pas en ajouter : le logo doit se lire à 28 px.
- Cadre de bois et liseré clair. Le mot prend la couleur du texte.

## Sons
Tous fabriqués par `src/client/sound.ts` (aucun fichier audio, donc aucune licence). Au fond : la mer, quelques mouettes et un kalimba doux qui se tait régulièrement. Par-dessus : du bois pour les constructions et les dés, des notes de kalimba pour les gains (une par carte) et « à toi », du métal pour pièces et chevaliers, des sons graves pour la brume et les Barbares. Les coups des autres sont plus discrets. Coupé par défaut ; le haut-parleur de l'en-tête l'allume, et l'appareil s'en souvient.

## Affichage simple

Pour les téléphones qui peinent : même plateau, mêmes couleurs, mais la mer est une image fixe, sans oiseaux, nuages ni fumée, et rien n'est redessiné tant que rien ne bouge (une image par seconde au repos). Il s'active seul quand le plateau descend durablement sous 25 images par seconde ; le bouton « Affichage simple / complet » du menu l'emporte toujours, et le choix est gardé par appareil (`src/client/display.ts`). Un nouveau décor animé doit s'éteindre dans `BoardView.setLight`.

## Constellations

- Même interface claire que les autres modes ; seuls les couleurs des ressources, les icônes (`art/space/`) et les noms changent (`src/client/skin.ts`, classe `.game.space`).
- Le ciel est calculé une fois au départ (voiles violets, turquoise et roses sur bleu nuit), puis à peine animé. Les planètes gardent chacune une teinte et un décor : forêts, îlots, géante à anneaux, cristaux, mines, vestiges.
- La vie autour du plateau (raies stellaires, comètes) passe sous les planètes et ne couvre jamais un numéro. L'affichage simple la retire.
