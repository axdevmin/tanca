// La fenêtre : une grande vue d'un plateau en haut de l'accueil, de l'entrée et du salon.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { hasSeason, seasonOf, type SeasonChoice } from '../shared/seasons';
import type { ScenarioId } from '../shared/types';
import { modeOf } from './modes';
import type { Shape } from './shots';
import { paintBar } from './themes';

const WIDE = '(min-width: 641px)';

/** Image en hauteur sur un téléphone, en largeur ailleurs. */
export function useShape(): Shape {
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches);
  useEffect(() => {
    const m = matchMedia(WIDE);
    const f = () => setWide(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return wide ? 'wide' : 'tall';
}

/** Le plateau d'un mode, tel qu'on le montre avant d'avoir la vraie partie. Saison au hasard, ou hors partie : celle du calendrier. `entry` : avec la place du logo. */
export function vistaArt(r: { ck: boolean; scenario: ScenarioId | null; season: SeasonChoice } | null, shape: Shape, entry = false) {
  const place = r ? modeOf(r).key : 'base';
  const season = r && !hasSeason(r.scenario) ? '' : `-${!r || r.season === 'random' ? seasonOf(new Date()) : r.season}`;
  return `/art/vues/${place}${season}${shape === 'wide' ? '-large' : entry ? '-entree' : ''}.webp`;
}

/** Barre du téléphone : la couleur du haut de l'image, sous le voile qui porte le logo. */
function tintBar(img: HTMLImageElement) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight * 0.04, 0, 0, 1, 1);
    const veil = [20, 48, 62];
    const [r, v, b] = [...g.getImageData(0, 0, 1, 1).data].map((n, i) => Math.round(n * 0.42 + (veil[i] ?? 0) * 0.58));
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', `rgb(${r}, ${v}, ${b})`);
  } catch {
    // Sans mesure, la barre garde la couleur du papier.
  }
}

/** `art` : le plateau du mode ; `shot` : la vraie partie, qui apparaît par-dessus dès qu'elle est prête. */
export function Vista({ art, shot, onClick }: { art: string | null; shot?: string | null; onClick?: () => void }) {
  // La vraie vue est déjà là : inutile de charger l'autre.
  const early = useRef(!shot);
  // Avant l'affichage : l'image suivante, déjà en mémoire, peut teinter la barre aussitôt.
  useLayoutEffect(() => paintBar, []);
  return (
    <div className="vista" aria-hidden="true" onClick={onClick}>
      {early.current && art && <img src={art} alt="" fetchPriority="high" draggable={false} onLoad={(e) => !shot && tintBar(e.currentTarget)} />}
      {shot && <img src={shot} alt="" className={early.current ? 'fresh' : undefined} draggable={false} onLoad={(e) => tintBar(e.currentTarget)} />}
    </div>
  );
}
