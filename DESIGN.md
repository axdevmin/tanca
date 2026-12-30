# Design de Tanca : « Les saisons »

Une île cosy par plateau, chacune à son moment de l'année, comme une illustration de carnet : couleurs de gouache, grain doux, lumière de fenêtre. L'interface est faite de papier crème et de bois clair, posée sur la mer. Pensé pour un téléphone qu'on sort par à-coups : ce qui t'attend se voit d'abord, et se joue au pouce.

## Règles

- **Le jaune soleil (`--sun`) veut dire « à toi » ou « vas-y »** : en-tête de partie à ton tour, étiquette « À toi » de l'accueil, action principale. Rien d'autre ne l'utilise.
- **Le rouge (`--accent`) alerte** : erreur, joueur proche de la victoire, message non lu. Un choix sélectionné, une case cochée, un nombre de choix possibles prennent `--pick`.
- L'accueil montre tes vraies parties : la vue de l'île est prise sur l'appareil après chaque coup (`shots.ts`), et l'image du mode la remplace tant qu'il n'y en a pas.
- Une partie tient sur un écran de téléphone : en-tête, scores, plateau, main, trois actions. Le reste (journal, discussion, réglages) est dans le volet ouvert par le menu ou les scores.
- La consigne vit sur le plateau (`board-call`) ; quand elle y est, l'en-tête ne la répète pas et donne le tour et le nom du salon. Il tient toujours sur deux lignes, sans changer de hauteur.
- Fenêtres, menu Construire et panneaux montent du bas sur téléphone, flottent sur grand écran.
- Un bouton désactivé dit pourquoi quand la raison n'est pas évidente (« Il manque 1 blé »).
- Un réglage activé ou non garde toujours le même nom ; c'est l'interrupteur (`.switch`) qui montre l'état, ou un cadre bleu autour de l'icône sur ordinateur.
- Texte : 14 px au minimum, contraste d'au moins 4,5:1. Cibles tactiles : 40 px au minimum.
- La couleur ne parle jamais seule : une ressource a toujours son nom, un joueur aussi.

## Thèmes et jetons

Six thèmes au choix, gardés par appareil (`src/client/themes.tsx`, bloc `[data-theme]` de `src/client/styles.css`) : **Saisons** (papier crème, teinté par le plateau en cours), **Grand large**, **Matcha**, **Cerisier**, et deux sombres, **Veillée** et **Minuit**. Un thème ne change que l'interface : le plateau garde sa saison et les joueurs leurs couleurs. `index.html` le pose avant le premier affichage, pour éviter un éclair clair.

Un composant ne contient jamais de couleur en dur : il lit un jeton, donc il marche dans les six thèmes. Valeurs du thème Saisons :

| Rôle | Jetons | Valeur |
| --- | --- | --- |
| Page, surface, champ | `--paper`, `--surface`, `--raised` | `#f8f0e2`, `#fffaf0`, `#fffefa` |
| Encre, discrète, légende | `--text`, `--text-2`, `--text-3` | `#3a2a20`, `#654f3d`, `#705a47` |
| Bouton, bord | `--button`, `--border-strong` | `#f3e6cd`, `#a08a68` |
| À toi, action, texte dessus | `--sun`, `--on-sun` | `#ffc94f`, `#3b2503` |
| Choix, alerte | `--pick`, `--accent` | `#0b7083`, `#b93a20` |
| Fonds : à toi, alerte, gain | `--mine`, `--warn`, `--gain` | `#fff0c6`, `#ffe0cd`, `#d6efd8` |
| Cartes | `--r-wood`, `--r-brick`, `--r-sheep`, `--r-wheat`, `--r-ore`, `--r-paper`, `--r-cloth`, `--r-coin` | une par ressource |

Un nouveau jeton se règle dans les six thèmes, puis on vérifie ses contrastes. En partie, `data-place` sur `.game` décline Saisons ; les autres thèmes ne changent pas d'un plateau à l'autre.

Polices hébergées sur place : **Nunito** pour l'interface, **Fredoka** pour les titres et les chiffres, rondes comme les tuiles. Rayons : 14 px (boutons, champs), 20 px (surfaces), 26 px (fenêtres et fiche posée sur l'image). Mouvements de 150 à 300 ms, coupés si le système demande moins d'animation.

## Épaisseur

L'interface est faite des mêmes objets que le plateau : boutons, cartes et panneaux ont un ourlet plus sombre en bas et une ombre portée sur l'eau (`--thick`, `--slab`, `--afloat`), et s'enfoncent quand on appuie. Une carte de ressource est une petite tuile : dessus clair, socle à la couleur de la ressource. Un élément inactif est à plat, sans épaisseur.

## La fenêtre

L'accueil, l'entrée et le salon s'ouvrent sur le jeu : un plateau en grand (`Vista`, `src/client/vista.tsx`), puis une feuille de papier au bord ondulé, avec un titre et une seule action. Sur grand écran ou téléphone couché, la feuille devient une fiche posée sur l'image, à gauche.

- Une seule action jaune par écran : « Jouer mon tour » quand c'est à toi, « Reprendre » quand la fenêtre montre un solo, « Nouvelle partie » si tu n'as aucune partie, « Copier le lien » une fois assis au salon. Exception : au salon, tous les sièges libres portent le leur, c'est le même choix.
- Sur l'image, rien que le logo et des boutons pleins (`.btn.paper`) : jamais de texte courant.
- Sans partie à montrer, l'image est celle du mode à la saison choisie ; hors partie, le Classique à la saison du calendrier (`seasonOf`).
- La barre du téléphone prend la couleur du haut de l'image.
- Les images (`art/vues/<plateau>-<saison>`, en hauteur ; `-large` ; `-entree`, avec du ciel pour le logo) sont rendues par `drawVistas()` dans `scripts/illustrations.ts`, à relancer si les modèles changent. Le cadrage est dans `BoardView.pose()`. Un écran n'en charge qu'une.

## L'accueil

- Dans la fenêtre, la partie à plusieurs qui t'attend avec le moins de temps, sinon la dernière qui a bougé, solo compris. L'étiquette « À toi de jouer » est réservée aux parties à plusieurs : un solo ne fait attendre personne. Sa grande vue est la vraie, prise sur l'appareil (`liveShots.ts`), et apparaît par-dessus l'image du mode dès qu'elle est prête.
- Dessous, tes autres parties en deux groupes, « Avec des joueurs » puis « En solo » (un groupe vide disparaît) : lignes sur téléphone (carte à gauche, initiales dans les pastilles), fiches sur grand écran. Celle qui t'attend porte une étiquette jaune et passe devant. Un solo porte le nom de son mode, dit où tu en es et contre qui, et n'a qu'une action : supprimer.
- **Joueur ou bot, d'un coup d'œil** : un joueur est un disque à son initiale, un bot une tête de robot, une place libre un cercle en pointillé (`Face`, `Robot` dans `src/client/ui.tsx`). La forme les sépare, jamais la couleur seule, et l'ordre est toujours joueurs, places libres, bots. La même tête de robot sert à la création et au salon.
- Sans vue de la partie : l'image du mode, jamais celle d'un autre mode.
- « Nouvelle partie » reste sous le pouce sur téléphone, en tête de liste ailleurs. Thème et déconnexion sont dans le menu rond.
- « Autres parties » est une liste à onglets, avec la vignette du mode : à rejoindre, à regarder, solos des autres (au nom de leur joueur), terminées.

## Nouvelle partie

Première question : **Solo** ou **À plusieurs** (`src/client/pages/NewGame.tsx`). Le reste en découle, et l'appareil retient la dernière réponse avec ses réglages : la partie suivante se lance d'un appui.

- **Solo** : le mode, toi (nom et couleur), tes adversaires (combien, quel niveau), la saison. « Jouer contre 3 bots » ouvre la partie.
- **À plusieurs** : le mode, toi, la table (joueurs, bots en plus), le rythme, la saison, puis nom et mot de passe repliés. « Créer et envoyer le lien » ouvre le salon, où tu es déjà assis.
- La table se dessine à mesure : ton pion, les places à inviter, les bots avec leur prénom et leur niveau. Chaque bot garde le prénom de sa couleur ; il en change si un joueur le porte.
- Un choix court tient sur une ligne (`.picks`), un choix entre deux chemins sur deux grandes touches (`.pair`). Les deux se marquent avec `--pick`.
- Le reste est replié sous « Réglages fins », dont la ligne de résumé dit les valeurs choisies.

**Le mode** se choisit sur une carte en image (`art/modes/`, de vraies parties de bots rendues par `drawModes()` dans `scripts/illustrations.ts`), avec le nombre de bots ou de joueurs ; sa phrase est dessous. Archipel ouvre le choix de sa carte. Sur téléphone, modes et saisons défilent de côté, et le choix en cours est amené sous les yeux à l'ouverture. Les modes sont décrits dans `src/client/modes.ts`. L'administration d'un salon reprend les mêmes champs (`RoomForm.tsx`), avec les sièges un par un.

## L'aide de chaque mode

« Comment jouer » s'ouvre depuis le choix du mode, le salon et le menu de la partie (« Aide et règles »). Elle ne parle que du mode choisi, en trois onglets (`src/client/guide.tsx`) :

- **En images** : cinq étapes, une idée chacune. Une vraie scène de jeu, deux ou trois phrases, puis l'explication en dessins (`2 wheat + 3 ore → city`).
- **Astuces** : trois à cinq conseils, et le réglage des conseils en partie.
- **Règles** : le texte complet (`src/client/rules.tsx`).

Pendant la partie, un conseil peut apparaître en bas du plateau (`src/client/game/tips.ts`) : un seul par tour, au moment où il sert, une seule fois par appareil. Il s'efface dès que l'écran demande autre chose, et ne répète jamais la consigne du haut.

Les scènes (`art/guide/<mode>-<étape>.webp`) sont rendues par `drawGuides()` dans `scripts/illustrations.ts`, à relancer si les modèles changent.

## Illustrations

`src/client/public/art/` : ressources, constructions et île, rendues par `scripts/illustrations.ts` avec Three.js et le code du plateau. Pour les refaire : assembler ce fichier avec esbuild (`--bundle --format=iife`), le charger dans une page servie par le jeu (il lit `/models/`), puis appeler `draw()`.

## Jouer

**Au pouce**

- Poser une pièce se fait en deux temps : viser un repère, puis « Poser ici » (ou un second appui). À la souris, un clic suffit.
- Dès qu'on vise (ou survole) un endroit, la consigne cède la place à ce qu'il vaut : ressources et numéros récoltés, part des lancers, port ; pour la brume, la case arrêtée et qui elle gêne (`Spot.tsx`).
- Pendant qu'on choisit un endroit, la barre du bas ne montre que « Annuler » : rien d'important en haut de l'écran.
- « Fin du tour » reste inerte un instant après le lancer : il arrive là où était le pouce.
- « Construire » porte le nombre de choix possibles tout de suite.
- Une réponse imposée (défausse, or, cartes progrès) ne se ferme pas, mais s'écarte : « Plateau » la range, « Revenir à mon choix » la ramène telle quelle.
- Tour fini : si une autre partie t'attend, un bouton y mène ; et une fois par appareil, on propose d'être prévenu.
- Un double appui n'envoie qu'un coup.
- La dernière action jouée reste affichée sur le plateau ; la toucher ouvre le journal.

**Au clavier**

- Flèches : d'un endroit jouable à l'autre. Entrée : confirmer. Échap : renoncer, ou fermer ce qui est ouvert, comme le geste retour d'Android quand le navigateur le permet.
- D lance les dés, C ouvre Construire, E ouvre Échanger. Ctrl ou Cmd + Z annule son dernier coup. « Fin du tour » n'a pas de raccourci, exprès.

## Pièces des joueurs

Elles priment sur le décor : plus grosses que lui, avec un contour crème (brun autour du blanc). Leurs teintes n'existent sur aucun terrain et ont des clartés étagées : violet, bleu, blanc, rouge, puis noir et rose. La couleur suit le siège (`PLAYER_COLORS`).

Chaque mode a ses colonies et ses villes, modelées par des scripts Blender (`scripts/modeles/`) : colombages et tuiles (Classique), maison forte et château de pierre (Cités et Remparts), maison de thé et pagode (Hanami), maison de verre et immeuble en terrasses (Énergies), cabane en rondins et relais (Grande traversée), dôme et station (Constellations). Dans tous les cas, le toit porte la couleur du joueur. `scripts/modeles/faire.sh [mode…]` refait les fichiers de `public/models/`, lus par `models3d.ts` ; s'ils ne viennent pas, `pieces3d.ts` garde des pions de secours. Ombres des creux, reflets et fenêtres allumées sont écrits dans les sommets : rien à calculer sur le téléphone. Le contour ne cerne que la silhouette. Les navires sont dans `boats3d.ts` : coque et voile à la couleur du joueur, voile toujours tournée vers lui ; les barques des ports portent la couleur de leur ressource, le corsaire est noir. Chevaliers, marchand, rôdeur, remparts, métropoles et nappes de brume sont dans `pawns3d.ts` : un chevalier actif porte l'or et lève l'épée, un inactif est terne et l'épée basse. Une métropole garde son château, mais la tour de sa voie y prend la place du donjon (`castle` dans `scripts/modeles/remparts.py`) : elle doit rester la plus haute, pour se voir de loin.

Les pièces passent toujours devant le décor (`lifted` dans `pieces3d.ts` avance leur profondeur) : aucun arbre ne recouvre une colonie, une route ou un pion. Une route s'arrête un peu avant ce qui occupe son bout (`ROAD_GAP`), jamais sous un toit. Les étiquettes gardent une hauteur minimale à l'écran (`keepLegible`) et montrent la ressource par son dessin. Celles des ports n'ont pas de fond : chiffres blancs à contour foncé, posés sur l'eau. Ailes des moulins et fumées s'arrêtent si le joueur a demandé moins d'animations.

Le décor des tuiles reste fourni, c'est lui qui fait l'ambiance ; ses maisons ont des toits de chaume, jamais aux teintes des joueurs. Ses modèles sont dans `src/client/game/decor3d.ts` ; `board3d.ts` ne fait que les placer, sans en changer le nombre.

## Lieux et saisons

L'ambiance d'un plateau a deux couches, réglées dans `src/client/game/moods.ts` :

**Le lieu**, propre à chaque mode et toujours là : sa côte, ses modèles, le cadre de ses numéros, ses lumières, et la teinte de l'interface dans le thème Saisons (`data-place`).

| Plateau | Ce qu'il garde toute l'année | Sa saison |
| --- | --- | --- |
| Classique | campagne et sable blond : il suit simplement les saisons | été |
| Cités et Remparts | île ceinte d'une muraille (`remparts3d.ts`), quais de pierre, routes pavées, eau profonde, feux allumés ; tour de guet, chapelle et lice des chevaliers sur les cases | hiver |
| Archipel | lagon clair sans glace, récifs, palmiers | été |
| Hanami | cerisiers en fleurs, pétales, sable rosé, eau nacrée, rizières vertes | printemps |
| Énergies | quais gris, vitrines et réverbères allumés | printemps |
| Grande traversée | terres d'ocre, peupliers dorés, poussière dans la lumière | automne |
| Constellations | nuit étoilée, planètes pastel : pas de saison | |

**La saison**, choisie à la création sur une image du plateau ; « Au hasard » par défaut, tirée au départ par le serveur, donc la même pour toute la table. Elle vient avec son temps et ne change que le décor. Noms et tirage sont dans `src/shared/seasons.ts`.

| Saison | Ce qui la fait |
| --- | --- |
| Printemps | averses, ronds dans l'eau, arbres en fleurs, blé vert tendre |
| Été | soleil, filets de lumière dans l'eau |
| Automne | feuilles mortes, or et rouge |
| Hiver | neige posée, glace sur l'eau |

- Un choix de saison ne porte jamais le nom ni l'effet propre d'un lieu : pas de pétales de cerisier hors de Hanami, pas de palmiers hors de l'Archipel.
- Une partie sans saison choisie prend celle de son plateau, comme les images de l'accueil et de l'aide.
- Deux plateaux doivent se distinguer à la même saison, et deux saisons sur le même plateau. Tout nouveau décor se vérifie sous les quatre.
- La muraille de Cités et Remparts reste au niveau des terres et s'ouvre devant les ports : elle ne cache ni route, ni colonie, ni étal. Ses bannières sont ocre et crème, jamais à la couleur d'un joueur.
- La neige ne tient que sur les faîtes : jamais sur la couleur d'un joueur (`snowed` dans `pieces3d.ts`).
- Les vignettes (`art/seasons/<plateau>-<saison>.webp`) sont rendues par `drawSeasons()` dans `scripts/illustrations.ts`, à relancer si les teintes changent.

- Il fait toujours assez jour pour lire : jamais de lumière du soir sur un plateau, les lampes ne font que des halos.
- Le sol des cases est peint à la gouache, case par case (`ground3d.ts`) : chemins, sillons et ombres suivent le décor posé dessus.
- Chaque terrain raconte une petite histoire, et la saison en change les accessoires (`scenery3d.ts`, `scripts/modeles/decors.py`), sans aucune teinte de joueur. Le hasard ne dépend que du numéro de la case : tout le monde voit le même décor.
- Le rendu passe par une courbe de pellicule, un voile et un grain (`lofi3d.ts`). Chaque effet tient en un seul appel de dessin.
- Au départ d'une partie, les terres arrivent une à une, en un peu plus d'une seconde quelle que soit la carte.

## Volet de partie

Sur téléphone, il s'ouvre en plein écran, un onglet à la fois : Joueurs (avec les réglages en bas), Journal, Discussion. Les points ouvrent Joueurs, la dernière action ouvre Journal, un message non lu ouvre Discussion.

Sur ordinateur, il prend 27 % de la largeur (340 à 392 px). Un joueur tient en deux lignes : nom, niveaux et points, puis ses cartes ; ses titres s'ajoutent dessous seulement s'il en a.

Le journal (`Journal.tsx`) ouvre un paragraphe par tour, avec l'heure. Les noms prennent la couleur du joueur, assombrie pour rester lisible (le blanc a un cadre) ; les ressources ont leur image ; un lancer montre son nombre, un gain par ligne et le tien surligné ; points, vols et attaques sont sur fond teinté. Sur ordinateur, le volet est à 80 % : la mer se devine derrière lui ; seuls les joueurs et les boutons sont sur un fond plein. On n'affiche pas les zéros (progrès, force) et les Barbares tiennent en deux lignes.

## Densité

Sur téléphone, le plateau passe d'abord : en-tête et points sur deux lignes fines, main en une seule rangée. Couché, l'en-tête, les points et la main passent dans la colonne de droite : l'île a toute la hauteur. Les noms des ressources y sont lus par les lecteurs d'écran et écrits dans les fenêtres. Un bouton n'apparaît que s'il sert (« Recentrer » une fois la vue déplacée), et les dés disparaissent tant que le tour n'est pas lancé.

## Plateau

`src/client/game/board3d.ts`. Une île cosy vue en biais, en plein jour : soleil chaud, ombres bleutées par le ciel.

- Tuiles épaisses aux bords ronds, posées sur un socle de terre et une plage, en pleine mer. Ni table ni cadre : le plateau 3D couvre tout l'écran, sous l'interface, et l'île se cadre dans la place libre (`resize`).
- Décors ronds et lisses, sauf la roche, à facettes. Ils sont fusionnés en un maillage par case (`bake`) : ajouter un détail ne coûte pas un appel de dessin.
- Le rôdeur se tient sur le jeton qu'il bloque, derrière le chiffre, quel que soit l'angle. Quand tu dois le déplacer, il flotte, les cases possibles sont entourées à ta couleur et un pion fantôme se montre là où il irait.
- Dès qu'un endroit est à choisir, le plateau porte une consigne (`board-call`) : quoi faire, et quoi toucher. Ronds pour un sommet libre, traits pour une route, contours pour une case, flèches pour une pièce déjà posée. Ces repères passent devant tout, et la pièce apparaît en transparence à l'endroit visé.
- Rien ne monte devant le numéro : rayon libre d'environ 0,45 autour du centre. Vu de loin, il perd ses points et grossit, jusqu'à moitié plus sur les cartes larges (`sizeTokens`). Sous la brume, il avance d'un pas pour rester lisible.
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

## Fin de partie

Le gagnant d'abord (« Tu as gagné ! »), une poignée de confettis à sa couleur, puis le classement avec ce qui a rapporté les points de chacun. « Regarder le plateau » laisse l'île visible.

« Rejouer » est l'action principale, toujours visible même si la liste défile. Il ouvre un nouveau salon, « Nom (2) » : les bots y sont déjà, les autres joueurs y sont invités (fin de partie, bandeau jaune de l'accueil, notification) et la partie ne démarre que quand tous ont repris leur place. Un solo garde son nom et repart aussitôt.

## Sons

Trois couches, dans `src/client/sound.ts` :

- **La musique du lieu** (`sounds/music-<plateau>.m4a`), très en retrait : un passage, quarante secondes de nature seule, puis elle reprend. Elle s'efface un instant derrière un grand moment (victoire, Barbares, éruption). Elle a son propre interrupteur.
- **La nature de la saison** : vagues et averses au printemps, vagues et sternes l'été, vent dans l'herbe l'automne, mer sourde et vent grave l'hiver. L'averse reste discrète, et Hanami n'en a pas : la mer y est lointaine, sa musique est trop feutrée pour couvrir l'eau. Rien dans l'espace.
- **Les bruitages** : bois, cartes, pièces et métal enregistrés. Les notes restent fabriquées par le code : gains (une par carte), « à toi », victoire. Les coups des autres sont plus discrets.

Coupé par défaut, et rien ne se charge tant que c'est coupé ; l'appareil se souvient du choix. Un fichier absent ou pas encore arrivé est remplacé par sa version fabriquée. Un nouveau son doit être en CC0, noté dans [CREDITS.md](CREDITS.md) et passé par `scripts/sons.mjs`, qui égalise les volumes.

## Affichage simple

Pour les téléphones qui peinent : même plateau, mêmes couleurs, mais la mer est une image fixe, sans oiseaux, nuages ni fumée, et rien n'est redessiné tant que rien ne bouge (une image par seconde au repos). Quand le plateau descend sous 25 images par seconde, la finesse baisse d'abord (de 2 à 1,5 point par pixel) ; si ça ne suffit pas, l'affichage simple s'active seul ; l'interrupteur « Affichage simple » du menu l'emporte toujours, et le choix est gardé par appareil (`src/client/display.ts`). Un nouveau décor animé doit s'éteindre dans `BoardView.setLight`.

## Constellations

- Même interface que les autres modes ; seuls les couleurs des ressources, les icônes (`art/space/`) et les noms changent (`src/client/skin.ts`, classe `.game.space`).
- Le ciel est calculé une fois au départ (voiles violets, turquoise et roses sur bleu nuit), puis à peine animé. Les planètes gardent chacune une teinte et un décor : forêts, îlots, géante à anneaux, cristaux, mines, vestiges.
- La vie autour du plateau (raies stellaires, comètes) passe sous les planètes et ne couvre jamais un numéro. L'affichage simple la retire.
