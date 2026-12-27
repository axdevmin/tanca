// Numéro de version, calculé d'après l'historique : la livraison pose le tag du même nom.
// Un commit de plus sur main, un cran de plus : personne n'a de numéro à tenir à jour.
// Pour passer à la 3.0 : mettre ici 3, 0 et le commit de départ.

import { execFileSync } from 'node:child_process';

const START = { major: 2, minor: 2, commit: 'c9968bf117f939e6f778fabe0e2fe85ca35cf411' };

/** « v2.36 », ou rien si l'historique n'est pas là (copie partielle, archive). */
export function version() {
  try {
    const n = execFileSync('git', ['rev-list', '--count', `${START.commit}..HEAD`], { stdio: ['ignore', 'pipe', 'ignore'] });
    return `v${START.major}.${START.minor + Number(n)}`;
  } catch {
    return '';
  }
}

if (process.argv[1]?.endsWith('version.mjs')) console.log(version());
