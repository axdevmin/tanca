# Tanca

![L'île de Tanca](src/client/public/art/ile.webp)

Jeu de colons en ligne, **en direct ou au tour par tour différé**. En différé, chacun joue son coup quand il veut, dans un délai fixé par le salon (24 h par défaut) : on ferme l'onglet, on revient le lendemain. En direct, chaque tour est chronométré (1 à 5 min) et passe au joueur suivant à la fin du temps.

- Site protégé par un mot de passe unique, puis **salons** ouverts à tous ou protégés par leur propre mot de passe (marqués d'un cadenas sur l'accueil). Un salon ouvert ne s'administre que depuis l'appareil qui l'a créé.
- **Solo ou à plusieurs** : c'est la première question de « Nouvelle partie ». En **solo**, on choisit son nom, sa couleur, le nombre de bots et leur niveau, et la partie s'ouvre aussitôt ; rien ne presse, donc ni chrono, ni pause, ni notification, ni discussion. **À plusieurs**, on dit combien de joueurs et de bots en plus, et il ne reste qu'à envoyer le lien. Un solo est simplement une table où une seule place n'est pas tenue par un bot (`src/shared/table.ts`) : les parties d'avant se rangent donc toutes seules.
- En rejoignant un salon, on **choisit le joueur qu'on incarne** (couleur + nom). Le siège est lié à l'appareil ; un *lien de reprise* ou le mot de passe du salon permettent de le retrouver ailleurs.
- À la création : rythme (direct ou différé) et temps par tour d'une partie à plusieurs, plateau **aléatoire** ou **classique** (disposition fixe des règles), nombre de points pour gagner (5 à 20), et des **bots** faciles, moyens ou difficiles, tous au même niveau ou chacun au sien. L'appareil retient les derniers réglages.
- **Partie éclair** (option du mode Classique, 4 joueurs au plus) : petite île de 14 cases, sans 2 ni 12, la seconde pièce de départ est une ville, victoire à 7 points. Entre bots, elle dure environ deux fois moins de tours.
- **Brume clémente** (option, tous les modes) : la brume, ou le corsaire, ne peut pas viser un joueur qui n'a encore que ses points de départ. Si aucune case ne convient, la règle s'efface.
- **Paquet du destin** (option) : 36 cartes réparties exactement comme les résultats de deux dés remplacent le lancer ; la carte Nouvel An, glissée parmi les 5 dernières, fait rebattre le paquet. Les événements imprimés sur certaines cartes de la variante officielle ne sont pas repris.
- **Grande tablée** (5 ou 6 sièges) : plateau de 30 cases (2 cratères, 28 jetons, 11 ports), banque de 24 cartes par ressource, 34 cartes développement, et phase de construction spéciale après chaque tour : chacun à son tour peut construire ou acheter une carte, sans échanger ni jouer de carte. Ceux qui ne peuvent rien construire passent d'office ; chaque constructeur dispose de 30 s en direct, 2 h en différé. Le plateau classique n'existe pas en Grande tablée.
- **Archipel** (3 scénarios, 4 joueurs au plus) : règles de l'extension maritime officielle sur des cartes propres à Tanca. Navires (bois + laine), déplacement d'un navire par tour au bout ouvert d'une ligne, route commerciale qui mêle routes et navires (relais seulement sur une colonie), corsaire en mer qui bloque les navires voisins et vole, rivières d'or (ressource au choix), bonus de nouvelle île, terres sous le brouillard révélées au passage. Scénarios : *Nouvelles rives* (14 points, +2 par nouvelle île), *Quatre îles* (13 points, +2 par île hors îles de départ), *Terres inconnues* (12 points, découverte récompensée). Les cartes et leurs réserves de cases sont de conception Tanca.
- **Hanami** (4 joueurs au plus, 12 points) : mode propre à Tanca, dans un archipel de cerisiers et de rizières. Tout le monde construit la même ligne de train ; un volcan fume à chaque 7 ; les sources chaudes protègent les cartes. Code dans `src/shared/hanami.ts`.
- **Énergies** (4 joueurs au plus, 10 points) : mode propre à Tanca, sur une île autour d'une baie. Chaque colonie ou ville peut avoir une centrale : à charbon (bois + argile, 2 courants par tour) ou propre (minerai + laine + blé, 1 courant par tour). 3 courants valent une ressource au choix. Le charbon fait monter une pollution commune ; pleine, elle fait recouvrir par la mer la case côtière la plus entourée de charbon. Le plus de centrales propres (3 au moins) donne 2 points. Règles dans `src/shared/energies.ts`.
- **Grande traversée** (4 joueurs au plus, 14 points) : mode propre à Tanca, sur une longue terre dont l'est se découvre en avançant. Une route coûte 1 bois et peut partir de son convoi. Chaque joueur mène un convoi (3 routes par tour, 2 de plus contre 1 blé, péage d'une carte chez les autres) et livre six bourgs qui attendent chacun une ressource : 2 points au premier, 1 aux suivants. Une colonie au bord d'un bourg sert de relais pour recharger. Le premier convoi sur la côte est gagne 2 points. Règles dans `src/shared/crossing.ts`.
- **Constellations** (4 joueurs au plus, 12 points) : mode spatial propre à Tanca. Pas de routes : des vaisseaux volent de point en point, dévoilent des systèmes cachés par des nébuleuses et y fondent des bases, puis des stations orbitales. Moteurs, boucliers, pirates à chasser, trou de ver et trou noir. Règles dans `src/shared/space.ts`, décor dans `src/client/game/space3d.ts`.
- **Cités et Remparts** (4 joueurs au plus, 13 points) : règles de l'extension officielle des villes et des chevaliers. Marchandises (papier, étoffe, pièces), dé événement, navire barbare et défense commune, chevaliers à trois niveaux, remparts, trois voies d'amélioration avec métropoles, 54 cartes progrès en trois paquets. Elle remplace les cartes développement et l'armée la plus puissante, et ne se combine pas avec l'Archipel ni le Paquet du destin. Quand une carte ou les barbares demandent une réponse à un autre joueur, il a un délai complet pour répondre ; passé ce délai, le serveur répond pour lui et le joueur actif garde son tour. Règles dans `src/shared/ck.ts`, interface dans `src/client/game/ck.tsx`.
- Une partie à plusieurs démarre quand tous les sièges humains sont pris ; l'ordre de jeu est tiré au sort.
- Les bots (`src/shared/bots.ts`) ne voient que ce qu'un humain verrait. Sur des parties simulées à trois, le difficile gagne environ 60 % des parties, le moyen 37 %, le facile très rarement.
- Échanges en différé : une offre peut être « conclue avec le premier qui accepte », pour que l'échange se fasse sans que l'auteur ait à revenir.
- Règles du jeu de base complètes : mise en place en serpent, production, 7 et défausse, voleur (« la brume »), routes, colonies, villes, cartes développement, ports, échanges entre joueurs, route la plus longue, armée la plus puissante.
- **Délai dépassé** (jamais en solo) : le serveur joue à la place du retardataire (lance les dés, défausse au hasard, déplace la brume) et passe la main.
- **Administrer un salon** (bouton à côté de chaque salon, ou dans la salle d'attente), depuis l'appareil qui l'a créé ou avec son mot de passe : tout se règle avant le départ, y compris les sièges ; ensuite, seulement le nom, le mot de passe et le temps par tour. Le même écran supprime le salon, définitivement.
- **Pause** des parties en direct : n'importe quel joueur assis met en pause ou relance ; le chrono et les bots s'arrêtent, le temps restant du tour est conservé.
- **Pendant ton absence** : après plus de 10 minutes sans ouvrir la partie, un résumé montre ce qui a changé dans sa main, les points, ce qui nous concerne et les coups des autres.
- **L'accueil** sépare tes parties « Avec des joueurs » et « En solo ». Les solos des autres se regardent dans leur propre onglet, tant qu'ils ont bougé depuis moins d'une semaine. Un joueur y est une pastille ronde à son initiale, un bot une tête de robot.
- Discussion par salon, journal de partie, statistiques de dés, notifications navigateur.
- **Quatre saisons au choix**, au hasard par défaut : averses et arbres en fleurs au printemps, soleil l'été, feuilles mortes l'automne, neige l'hiver. Chaque plateau garde son ambiance en toute saison : pétales et sable rosé de Hanami, lagon de l'Archipel, terres d'ocre de la Traversée… Constellations garde sa nuit étoilée. Et **six thèmes d'interface** au choix, dont deux sombres.
- **Rejouer** : à la fin, la même table repart avec les mêmes réglages ; chacun reprend sa place d'une touche, depuis la fin de partie ou l'accueil.
- **Jouable au pouce ou au clavier** : viser un endroit montre ce qu'il rapporte avant de poser ; flèches, Entrée et Échap suffisent sans souris.
- **Annuler un coup** : pendant son tour, on reprend ses coups un par un, tant qu'ils n'ont rien révélé et n'ont touché personne d'autre.

## Pile technique

| Couche | Choix | Pourquoi |
| --- | --- | --- |
| Plateau | **Three.js** | Île façon maquette en vraie 3D : relief, ombres, animations (pose des pièces, production, brume), caméra orbitale. |
| Interface | React 19 + Vite | Beaucoup d'état d'interface (échanges, défausse, cartes…) ; React reste le plus simple à maintenir. |
| Temps réel | Socket.IO | Mises à jour instantanées quand deux joueurs sont en ligne ; rien ne dépend de la connexion pour le jeu différé. |
| Serveur | Node 24 + Express 5 | Un seul processus, qui sert aussi le client. |
| Données | SQLite intégré à Node (`node:sqlite`) | Aucune dépendance native : l'image se construit en amd64 comme en arm64. |
| Règles | `src/shared/engine.ts`, pur et testé | La même logique sert au serveur (autorité) et au client (où proposer de construire). |

L'identité visuelle et ses règles sont décrites dans [DESIGN.md](DESIGN.md), l'intention du produit dans [PRODUCT.md](PRODUCT.md).

### Où trouver quoi

| Dossier | Contenu |
| --- | --- |
| `src/shared/` | Règles du jeu, extensions, bots, résumé d'absence : code pur, sans réseau ni affichage. |
| `src/server/` | API, temps réel, délais, base de données, notifications. |
| `src/client/` | Interface React ; `game/` contient le plateau et ses modèles 3D, tous écrits en code. `public/models/` : les pions, produits par `scripts/modeles/`. |
| `scripts/` | Rendu des illustrations et du logo à partir de ces modèles. `modeles/` fabrique les pions avec Blender (utile seulement pour les modifier). |
| `tests/` | Tests des règles et du serveur. |

Le moteur décrit le plateau comme un graphe (cases, sommets, arêtes, ports) généré à la création de la partie.

## Développement

```bash
npm install
npm run dev        # serveur sur :3000 et client Vite sur :5173
npm test           # tests
npm run typecheck
```

Sans `SITE_PASSWORD`, le site est ouvert (pratique en local).

### Variables d'environnement

| Variable | Rôle |
| --- | --- |
| `SITE_PASSWORD` | Mot de passe d'entrée du site. |
| `SESSION_SECRET` | Signe les cookies et les jetons de salon. Généré et conservé dans le dossier de données s'il est absent. |
| `DATA_DIRECTORY` | Dossier de la base SQLite (`./data` par défaut). |
| `PORT` | 3000 par défaut. |

## Application et notifications

Tanca est une application web installable (PWA) :

- sur Android et sur ordinateur (Chrome, Edge), l'accueil propose **Installer** ; sur iPhone, il explique comment l'ajouter depuis Safari (Partager, puis « Sur l'écran d'accueil ») ;
- installée, elle s'ouvre en plein écran, sans barre d'adresse ;
- dans une partie, la cloche active les **notifications push** pour ce siège et cet appareil. Le joueur qui doit agir est prévenu (début de son tour, défausse sur un 7, choix de l'or, fin de partie), sauf s'il a la partie à l'écran ; un clic sur la notification ouvre directement la partie. Une offre d'échange prévient ceux qui peuvent la payer, et son auteur quand elle est acceptée. En différé, un rappel part 2 h avant la fin du délai (au dernier quart d'un délai plus court). Sur iPhone, il faut iOS 16.4 ou plus et ouvrir Tanca depuis l'icône de l'écran d'accueil.

Les clés VAPID sont générées au premier démarrage et gardées dans le dossier de données (`.vapid.json`) ; on peut aussi les fournir par `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY`. `VAPID_SUBJECT` (une adresse `mailto:` ou l'URL du site) est facultatif : par défaut, l'adresse publique du site vue à l'abonnement.

## Déploiement

Le workflow `.github/workflows/ci-cd.yml` vérifie chaque push et chaque PR (types, tests, build, image Docker). Sur `main` :

- **Recette — Render** : le blueprint `render.yaml` déploie dès que les vérifications passent (`autoDeployTrigger: checksPass`). Renseigner `SITE_PASSWORD` dans Render. Un hook (`RENDER_DEPLOY_HOOK_URL`) est aussi pris en charge.
- **Production — tanca.availl.fr** : le job SSH appelle `sudo /opt/stacks/tanca/deployer.sh` sur C3PO, qui construit l'image en arm64, bascule via Portainer, vérifie `/healthz` et revient en arrière seul en cas d'échec. Les fichiers de la stack sont dans `deploy/c3po/`, à reporter dans `c3po-stack/stacks/tanca/`.

Le numéro de version affiché à côté du logo est calculé d'après l'historique Git (`scripts/version.mjs`) : un commit de plus sur `main`, un cran de plus. Une fois la production à jour, le workflow pose le tag du même nom (`v2.35`…). Pour changer de version majeure, modifier le point de départ dans ce script.

Secrets GitHub attendus : `C3PO_HOST`, `C3PO_SSH_KEY` (environnement `production`), et facultativement `RENDER_DEPLOY_HOOK_URL`. Le job de production ne tourne que si la variable de dépôt `DEPLOY_PROD` vaut `true`.

## Licence

Tanca est un logiciel libre, sous licence [GNU AGPL v3](LICENSE) (`AGPL-3.0-only`). © 2026 Axel.

- Chacun peut l'utiliser, l'étudier, le modifier et le redistribuer, y compris à des fins commerciales.
- Qui distribue Tanca ou met en ligne une version modifiée doit en proposer le code source, sous la même licence.
- L'auteur garde ses droits sur son propre code et peut aussi le proposer sous une autre licence.

Le logo, les illustrations et tous les modèles 3D sont propres à Tanca : ils sont construits par le code du dépôt (`src/client/game/`, `scripts/`), sans image ni modèle extérieur. Les musiques et bruitages enregistrés sont en CC0 (domaine public). L'origine et la licence de chaque ressource sont dans [CREDITS.md](CREDITS.md).
