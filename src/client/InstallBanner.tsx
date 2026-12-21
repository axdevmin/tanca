import { Logo } from './ui';
import { useInstall } from './pwa';

/** Propose d'installer Tanca sur l'écran d'accueil quand c'est possible. */
export function InstallBanner() {
  const { mode, install, dismiss } = useInstall();
  if (!mode) return null;
  return (
    <div className="card install-banner">
      <Logo />
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <strong>Installer Tanca</strong>
        <div className="muted" style={{ fontSize: 14 }}>
          {mode === 'prompt' ? (
            <>Ajoute Tanca à ton écran d’accueil : elle s’ouvre comme une app et te prévient quand c’est ton tour.</>
          ) : (
            <>
              Dans Safari, touche <strong>Partager</strong> puis <strong>« Sur l’écran d’accueil »</strong>. Ouvre ensuite Tanca depuis l’icône pour recevoir les
              notifications de tour.
            </>
          )}
        </div>
      </div>
      <div className="row" style={{ gap: 6, marginLeft: 'auto' }}>
        <button className="btn ghost sm" onClick={dismiss}>
          Plus tard
        </button>
        {mode === 'prompt' && (
          <button className="btn primary sm" onClick={() => void install()}>
            Installer
          </button>
        )}
      </div>
    </div>
  );
}
