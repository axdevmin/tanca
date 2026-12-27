// Hanami : ce que l'écran de jeu ajoute au classique.

import { SMOKE_MAX } from '../../shared/hanami';
import type { GameView } from '../../shared/types';
import { Art } from '../ui';

/** La fumée du volcan, toujours visible ; un appui l'explique. */
export function VolcanoBadge({ view, onTell }: { view: GameView; onTell: (text: string) => void }) {
  const { smoke, ash } = view.hanami!;
  const left = SMOKE_MAX - smoke;
  const text = ash
    ? 'Éruption : autour du volcan, plus rien ne produit jusqu’au prochain 7. La récolte suivante sera doublée.'
    : `Volcan : fumée ${smoke} sur ${SMOKE_MAX}. Encore ${left} fois 7 avant l’éruption.`;
  return (
    <button className={`floating smoke-badge ${ash ? 'ash' : ''}`} onClick={() => onTell(text)} aria-label={text}>
      <Art name="volcano" />
      <span className="notches">
        {Array.from({ length: SMOKE_MAX }, (_, i) => (
          <i key={i} className={ash || i < smoke ? 'on' : ''} />
        ))}
      </span>
    </button>
  );
}
