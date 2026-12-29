// Thèmes de l'interface : un choix par appareil. Les couleurs sont dans `styles.css` (`[data-theme]`) ; le plateau, lui, garde les siennes.
import { useState } from 'react';
import { Icon, Modal } from './ui';

const KEY = 'tanca.theme';

export const THEMES = [
  { key: 'saisons', name: 'Saisons', text: 'Papier crème, teinté par chaque plateau' },
  { key: 'large', name: 'Grand large', text: 'Clair et frais, bleu lagon' },
  { key: 'matcha', name: 'Matcha', text: 'Vert tendre, au calme' },
  { key: 'cerisier', name: 'Cerisier', text: 'Rose poudré et prune' },
  { key: 'veillee', name: 'Veillée', text: 'Sombre et chaud, à la lampe' },
  { key: 'minuit', name: 'Minuit', text: 'Sombre et bleu, sous les étoiles' },
] as const;
export type Theme = (typeof THEMES)[number]['key'];

export function currentTheme(): Theme {
  const t = localStorage.getItem(KEY);
  return THEMES.find((x) => x.key === t)?.key ?? 'saisons';
}

/** Barre du téléphone, hors partie : la couleur du papier. */
export function paintBar() {
  const paper = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paper);
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
}

function choose(t: Theme) {
  localStorage.setItem(KEY, t);
  applyTheme(t);
}

/** Choix du thème, appliqué aussitôt : la page derrière sert d'aperçu. `inGame` : la barre du téléphone suit le plateau. */
export function ThemeDialog({ onClose, inGame }: { onClose: () => void; inGame?: boolean }) {
  const [theme, setTheme] = useState(currentTheme);
  return (
    <Modal title="Thème de l’interface" onClose={onClose}>
      <div className="themes" role="radiogroup" aria-label="Thème de l’interface">
        {THEMES.map((t) => (
          <button
            key={t.key}
            type="button"
            role="radio"
            aria-checked={theme === t.key}
            className={theme === t.key ? 'on' : ''}
            onClick={() => {
              choose(t.key);
              setTheme(t.key);
              if (!inGame) paintBar();
            }}
          >
            {/* Les vraies couleurs du thème, en miniature. */}
            <span className="theme-view" data-theme={t.key} aria-hidden="true">
              <span className="plate">
                <i /> <b /> <em />
              </span>
              <span className="keys">
                <i /> <i /> <b />
              </span>
            </span>
            <strong>
              {t.name}
              {theme === t.key && <Icon name="check" size={18} />}
            </strong>
            <span className="note">{t.text}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
