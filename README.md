# Tanca

Jeu de colons en ligne, **au tour par tour différé** : chacun joue son coup quand il veut, dans un délai fixé par le salon (24 h par défaut). On ferme l'onglet, on revient le lendemain.

- Site protégé par un mot de passe unique, puis **salons** protégés chacun par leur propre mot de passe.
- En rejoignant un salon, on **choisit le joueur qu'on incarne** (couleur + nom). Le siège est lié à l'appareil ; un *lien de reprise* ou le mot de passe du salon permettent de le retrouver ailleurs.
- La partie démarre quand tous les sièges sont pris. Plateau, numéros, ports et ordre de jeu sont tirés au sort.
- Règles du jeu de base complètes : mise en place en serpent, production, 7 et défausse, voleur (« la brume »), routes, colonies, villes, cartes développement, ports, échanges entre joueurs, route la plus longue, armée la plus puissante, 10 points.
- **Délai dépassé** : le serveur joue à la place du retardataire (lance les dés, défausse au hasard, déplace la brume) et passe la main.
- Discussion par salon, journal de partie, statistiques de dés, notifications navigateur.

## Pile technique

| Couche | Choix | Pourquoi |
| --- | --- | --- |
| Plateau | **Three.js** | Île low-poly en vraie 3D : relief, ombres, animations (pose des pièces, production, brume), caméra orbitale. |
| Interface | React 19 + Vite | Beaucoup d'état d'interface (échanges, défausse, cartes…) ; React reste le plus simple à maintenir. |
| Temps réel | Socket.IO | Mises à jour instantanées quand deux joueurs sont en ligne ; rien ne dépend de la connexion pour le jeu différé. |
| Serveur | Node 24 + Express 5 | Un seul processus, qui sert aussi le client. |
| Données | SQLite intégré à Node (`node:sqlite`) | Aucune dépendance native : l'image se construit en amd64 comme en arm64. |
| Règles | `src/shared/engine.ts`, pur et testé | La même logique sert au serveur (autorité) et au client (où proposer de construire). |

## Développement

```bash
npm install
npm run dev        # serveur sur :3000 et client Vite sur :5173
npm test           # tests du moteur de règles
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

## Déploiement

Le workflow `.github/workflows/ci-cd.yml` vérifie chaque push et chaque PR (types, tests, build, image Docker). Sur `main` :

- **Recette — Render** : le blueprint `render.yaml` déploie dès que les vérifications passent (`autoDeployTrigger: checksPass`). Renseigner `SITE_PASSWORD` dans Render. Un hook (`RENDER_DEPLOY_HOOK_URL`) est aussi pris en charge.
- **Production — tanca.availl.fr** : le job SSH appelle `sudo /opt/stacks/tanca/deployer.sh` sur C3PO, qui construit l'image en arm64, bascule via Portainer, vérifie `/healthz` et revient en arrière seul en cas d'échec. Les fichiers de la stack sont dans `deploy/c3po/`, à reporter dans `c3po-stack/stacks/tanca/`.

Secrets GitHub attendus : `C3PO_HOST`, `C3PO_SSH_KEY` (environnement `production`), et facultativement `RENDER_DEPLOY_HOOK_URL`. Le job de production ne tourne que si la variable de dépôt `DEPLOY_PROD` vaut `true`.

## Feuille de route

Le moteur décrit le plateau comme un graphe (cases, sommets, arêtes, ports) généré à la création : les extensions s'y brancheront sans toucher au rendu.

1. Variante 5-6 joueurs (plateau élargi, phase de construction spéciale).
2. Marins : cases mer, bateaux, îles, or.
3. Villes et Chevaliers : marchandises, améliorations, barbares.
4. Notifications hors ligne (web push ou webhook Discord).
