# Ressources et licences

Règle du projet : tout ce qui est livré doit permettre à la fois un code ouvert et un usage commercial. Avant d'ajouter une ressource extérieure (modèle, image, son, police, bibliothèque), noter ici son origine et sa licence. À éviter : « non commercial », « pas de modification », ou aucune licence indiquée.

| Ressource | Origine | Licence |
| --- | --- | --- |
| Modèles 3D, plateau, décor | Créés pour Tanca, dans le code (`src/client/game/`) et par des scripts Blender (`scripts/modeles/` ; Blender n'est qu'un outil, rien de lui n'est livré) | AGPL v3, celle du projet |
| Illustrations `public/art/` | Rendues avec ces modèles (`scripts/illustrations.ts`) | AGPL v3, celle du projet |
| Police Fredoka | The Fredoka Project Authors | SIL OFL 1.1 (`src/client/fonts/OFL-fredoka.txt`) |
| Police Nunito | The Nunito Project Authors | SIL OFL 1.1 (`src/client/fonts/OFL-nunito.txt`) |
| Logo et mot-symbole `public/brand/`, icônes | Composés avec les modèles de Tanca et la police Fredoka (`scripts/logo.ts`) | AGPL v3, celle du projet |
| Sons `public/sounds/` | Enregistrements libres, listés ci-dessous, découpés et allégés par `scripts/sons.mjs` | CC0 1.0 |
| Notes et sons de secours | Fabriqués par le code (`src/client/sound.ts`) | AGPL v3, celle du projet |

## Sons

Tous en CC0 1.0 (domaine public) : crédit non demandé, donné quand même. Licences relevées le 29 décembre 2026 sur chaque page.

| Fichier | Original | Auteur |
| --- | --- | --- |
| `music-base` | [Apple Cider](https://opengameart.org/content/apple-cider) | Zane Little Music |
| `music-ck` | [Medieval: The Old Tower Inn](https://opengameart.org/content/medieval-the-old-tower-inn) | RandomMind |
| `music-isles` | [Bossa Town](https://opengameart.org/content/bossa-town) | Karate Studios |
| `music-hanami` | [Hot Springs Town](https://opengameart.org/content/hot-springs-town) | Kistol |
| `music-energies` | [Chill lofi inspired](https://opengameart.org/content/chill-lofi-inspired) | omfgdude |
| `music-crossing` | [Slow Stride](https://opengameart.org/content/slow-stride) | isaiah658 |
| `music-stars` | [Sparkling Cosmic Dust](https://opengameart.org/content/sparkling-cosmic-dust) | Zane Little Music |
| `sea`, `shore`, `rain`, `wind` | [Sea: Waves](https://bigsoundbank.com/sea-waves-s0266.html), [Sea Waves with Tern Calls](https://bigsoundbank.com/sea-waves-and-seagulls-s0267.html), [Rain on puddle](https://bigsoundbank.com/rain-on-puddle-s1290.html), [Wind in tall grass](https://bigsoundbank.com/wind-in-tall-grass-s0908.html) | Joseph Sardin, BigSoundBank |
| `effects` | [Casino Audio](https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips), [RPG Audio](https://opengameart.org/content/50-rpg-sound-effects), [Sci-fi Sounds](https://opengameart.org/content/sci-fi-sounds) | Kenney |

## Bibliothèques

React, Three.js, Express, Socket.IO et Zod sont sous licence MIT. `web-push` est sous MPL 2.0 : usage commercial permis ; seules des modifications de ses propres fichiers devraient être publiées. Relevé fait sur `package-lock.json` : MIT, ISC, BSD, 0BSD, Apache 2.0 et MPL 2.0, aucune licence GPL ni non commerciale.

Toutes sont compatibles avec la licence du projet, l'AGPL v3 ([LICENSE](LICENSE)).
