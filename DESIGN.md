# Design de Tanca : « Parchemin »

Le papier, le bois et le rouge des toits. Pensé pour un téléphone qu'on sort par à-coups : ce qui t'attend se voit d'abord, et se joue au pouce.

## Règles

- **Le bois sombre (`--wood`) veut dire « c'est à toi »** : en-tête de partie, cartes du hall. Rien d'autre ne l'utilise en grand.
- **Le rouge (`--accent`) porte l'action principale**, une par écran : Jouer mon tour, Fin du tour, Créer.
- Une partie tient sur un écran de téléphone : en-tête, scores, plateau, main, trois actions. Le reste (journal, discussion, réglages) est dans le volet ouvert par le menu ou les scores.
- Fenêtres, menu Construire et panneaux montent du bas sur téléphone, flottent sur grand écran.
- Un bouton désactivé dit pourquoi quand la raison n'est pas évidente (« Il manque 1 blé »).
- Texte : 14 px au minimum, contraste d'au moins 4,5:1. Cibles tactiles : 40 px au minimum.
- La couleur ne parle jamais seule : une ressource a toujours son nom, un joueur aussi.

## Jetons

Tous dans `:root` de `src/client/styles.css`.

| Rôle | Valeur |
| --- | --- |
| Fond, surface, champ | `#e2d2b8`, `#f3e8d4`, `#fbf4e6` |
| Encre, encre discrète | `#33281f`, `#624f3c` |
| Bois, texte sur bois | `#5b4030`, `#fbf1df` |
| Action | `#a5342a` |
| Cartes | `--r-wood`, `--r-brick`, `--r-sheep`, `--r-wheat`, `--r-ore`, `--r-paper`, `--r-cloth`, `--r-coin` |

Polices hébergées sur place : **Nunito** pour l'interface, **Fredoka** pour les titres et les chiffres, rondes comme les tuiles. Rayons : 14 px (boutons, champs), 20 px (surfaces), 26 px (fenêtres). Mouvements de 150 à 300 ms, coupés si le système demande moins d'animation.

## Épaisseur

L'interface est faite des mêmes objets que le plateau : boutons, cartes et panneaux ont un ourlet sombre en bas et une lueur en haut (`--thick`, `--slab`), et s'enfoncent quand on appuie. Une carte de ressource est une petite tuile : dessus clair, socle à la couleur de la ressource. Un élément inactif est à plat, sans épaisseur.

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

Les pièces passent toujours devant le décor (`lifted` dans `pieces3d.ts` avance leur profondeur) : aucun arbre ne recouvre une colonie, une route ou un pion. Une route s'arrête un peu avant ce qui occupe son bout (`ROAD_GAP`), jamais sous un toit. Les étiquettes gardent une hauteur minimale à l'écran (`keepLegible`) et montrent la ressource par son dessin. Ailes des moulins et fumées s'arrêtent si le joueur a demandé moins d'animations.

Le décor des tuiles reste fourni, c'est lui qui fait l'ambiance ; ses maisons ont des toits de chaume, jamais aux teintes des joueurs. Ses modèles sont dans `src/client/game/decor3d.ts` ; `board3d.ts` ne fait que les placer, sans en changer le nombre.

## Densité

Sur téléphone, le plateau passe d'abord : en-tête et points sur deux lignes fines, main en une seule rangée. Les noms des ressources y sont lus par les lecteurs d'écran et écrits dans les fenêtres. Un bouton n'apparaît que s'il sert (« Recentrer » une fois la vue déplacée), et les dés disparaissent tant que le tour n'est pas lancé.

## Plateau

`src/client/game/board3d.ts`. Une maquette cosy vue en biais, au soleil de fin de journée.

- Tuiles épaisses aux bords ronds, posées sur un socle de terre et une plage ; l'ensemble est serti dans un cadre de pierre hexagonal.
- Décors ronds et lisses, sauf la roche, à facettes. Ils sont fusionnés en un maillage par case (`bake`) : ajouter un détail ne coûte pas un appel de dessin.
- Le rôdeur se tient sur le jeton qu'il bloque, derrière le chiffre, quel que soit l'angle. Quand tu dois le déplacer, il flotte, les cases possibles sont entourées à ta couleur et un pion fantôme se montre là où il irait.
- Dès qu'un endroit est à choisir, le plateau porte une consigne (`board-call`) : quoi faire, et quoi toucher. Ronds pour un sommet libre, traits pour une route, contours pour une case, flèches pour une pièce déjà posée. Ces repères passent devant tout, et la pièce apparaît en transparence à l'endroit visé.
- Rien ne monte devant le numéro : rayon libre d'environ 0,45 autour du centre.
- Les maisons du décor ont des murs crème ; celles des joueurs sont entièrement à leur couleur.
- La mer est peinte par le GPU à partir d'une carte de distance à la côte (`mapCoast`).
- La caméra cadre les terres (`resetCamera`) et tourne d'un quart de tour quand une carte en largeur s'affiche sur un écran en hauteur.

## Logo

`Logo` et `Wordmark` dans `src/client/ui.tsx`, images dans `src/client/public/brand/`. Le médaillon est composé avec les modèles du plateau et le mot est écrit en Fredoka : tout sort de `scripts/logo.ts` (images, favicon, icônes de l'application), à n'importe quelle taille.

- Quatre éléments, bien espacés : la maison rouge, deux sapins, un champ de blé, un navire. Ne pas en ajouter : le logo doit se lire à 28 px.
- Cadre de bois et liseré clair. Le mot prend la couleur du texte.
