import { createRoot } from 'react-dom/client';
import { App } from './App';
import { setupPwa } from './pwa';
import { applyTheme, currentTheme, paintBar } from './themes';
import './styles.css';

applyTheme(currentTheme());
paintBar();
setupPwa();

// Les chiffres du plateau sont dessinés dans des textures : la police doit être là avant.
const font = document.fonts?.load('600 44px "Fredoka"') ?? Promise.resolve();
void Promise.race([font, new Promise((r) => setTimeout(r, 1200))]).finally(() => createRoot(document.getElementById('root')!).render(<App />));
