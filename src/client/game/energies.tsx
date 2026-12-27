// Énergies : ce que l'écran de jeu ajoute au classique.

import { powerIncome, POWER_MAX, POWER_PRICE, SMOG_MAX } from '../../shared/energies';
import { RESOURCES, type GameView, type Resource } from '../../shared/types';
import { Art, Modal, Swatch } from '../ui';
import { label } from '../skin';

/** Pollution de tous et courant du joueur, toujours visibles ; un appui les explique. */
export function EnergyBadge({ view, onTell, onSpend }: { view: GameView; onTell: (text: string) => void; onSpend: () => void }) {
  const e = view.energy!;
  const me = view.me;
  const power = me === null ? 0 : (e.power[me] ?? 0);
  const smog = `Pollution : ${e.smog} sur ${SMOG_MAX}. Pleine, elle fait monter la mer sur la case côtière la plus entourée de charbon.`;
  const stock = me === null ? '' : `Courant : ${power} sur ${POWER_MAX}, et ${powerIncome(e, me)} de plus à chacun de tes tours. ${POWER_PRICE} courants valent une ressource au choix.`;
  return (
    <div className="energy-badges">
      <button className={`floating smog-badge ${e.smog >= SMOG_MAX - 2 ? 'high' : ''}`} onClick={() => onTell(smog)} aria-label={smog}>
        <Art name="smog" />
        <span className="gauge">
          <i style={{ height: `${(e.smog / SMOG_MAX) * 100}%` }} />
        </span>
        <b>{e.smog}<small>/{SMOG_MAX}</small></b>
      </button>
      {me !== null && (
        <button className={`floating power-badge ${power >= POWER_PRICE ? 'ready' : ''}`} onClick={onSpend} aria-label={stock}>
          <Art name="power" />
          <b>{power}<small>/{POWER_MAX}</small></b>
        </button>
      )}
    </div>
  );
}

export function PowerDialog({ view, onPick, onClose, can }: { view: GameView; onPick: (r: Resource) => void; onClose: () => void; can: boolean }) {
  const e = view.energy!;
  const power = e.power[view.me!] ?? 0;
  const income = powerIncome(e, view.me!);
  return (
    <Modal title="Ton courant" onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>
        Tu as {power} courant{power > 1 ? 's' : ''} sur {POWER_MAX}, et tes centrales en donnent {income} au début de chacun de tes tours. {POWER_PRICE} courants valent une ressource au choix.
      </p>
      {can && power >= POWER_PRICE ? (
        <div className="col" style={{ gap: 8 }}>
          {RESOURCES.map((r) => (
            <button key={r} className="btn lg" style={{ justifyContent: 'flex-start' }} disabled={!view.bank[r]} onClick={() => onPick(r)}>
              <Swatch r={r} /> {label(r)}
            </button>
          ))}
        </div>
      ) : (
        <p style={{ margin: 0 }}>{power >= POWER_PRICE ? 'Tu pourras le dépenser pendant ton tour, après les dés.' : `Il t’en faut ${POWER_PRICE} pour une ressource.`}</p>
      )}
    </Modal>
  );
}
