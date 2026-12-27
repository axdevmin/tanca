# Ressources et licences

Règle du projet : tout ce qui est livré doit permettre à la fois un code ouvert et un usage commercial. Avant d'ajouter une ressource extérieure (modèle, image, son, police, bibliothèque), noter ici son origine et sa licence. À éviter : « non commercial », « pas de modification », ou aucune licence indiquée.

| Ressource | Origine | Licence |
| --- | --- | --- |
| Modèles 3D, plateau, décor | Créés pour Tanca, dans le code (`src/client/game/`) et par des scripts Blender (`scripts/modeles/` ; Blender n'est qu'un outil, rien de lui n'est livré) | AGPL v3, celle du projet |
| Illustrations `public/art/` | Rendues avec ces modèles (`scripts/illustrations.ts`) | AGPL v3, celle du projet |
| Police Fredoka | The Fredoka Project Authors | SIL OFL 1.1 (`src/client/fonts/OFL-fredoka.txt`) |
| Police Nunito | The Nunito Project Authors | SIL OFL 1.1 (`src/client/fonts/OFL-nunito.txt`) |
| Logo et mot-symbole `public/brand/`, icônes | Composés avec les modèles de Tanca et la police Fredoka (`scripts/logo.ts`) | AGPL v3, celle du projet |

## Bibliothèques

React, Three.js, Express, Socket.IO et Zod sont sous licence MIT. `web-push` est sous MPL 2.0 : usage commercial permis ; seules des modifications de ses propres fichiers devraient être publiées. Relevé fait sur `package-lock.json` : MIT, ISC, BSD, 0BSD, Apache 2.0 et MPL 2.0, aucune licence GPL ni non commerciale.

Toutes sont compatibles avec la licence du projet, l'AGPL v3 ([LICENSE](LICENSE)).
