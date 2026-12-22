import { useEffect, useState } from 'react';
import { api } from './api';
import { Gate } from './pages/Gate';
import { Lobby } from './pages/Lobby';
import { RoomPage } from './pages/Room';
import { Logo } from './ui';

function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const f = () => setPath(location.pathname);
    window.addEventListener('popstate', f);
    return () => window.removeEventListener('popstate', f);
  }, []);
  return path;
}

export function App() {
  const path = usePath();
  const [auth, setAuth] = useState<boolean | null>(null);

  const [down, setDown] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setDown(false);
    api<{ authenticated: boolean }>('GET', '/api/session')
      .then((r) => setAuth(r.authenticated))
      .catch(() => setDown(true));
  }, [attempt]);

  if (auth === null)
    return (
      <div className="center-screen">
        <div className="table" />
        <div className="gate" style={{ textAlign: 'center' }}>
          <Logo size={150} />
          {down && (
            <>
              <p role="alert">Tanca ne répond pas. Vérifie ta connexion.</p>
              <button className="btn primary lg" onClick={() => setAttempt(attempt + 1)}>
                Réessayer
              </button>
            </>
          )}
        </div>
      </div>
    );
  if (!auth)
    return (
      <>
        <div className="table" />
        <Gate onDone={() => setAuth(true)} />
      </>
    );

  const m = path.match(/^\/r\/([A-Za-z0-9]+)/);
  if (m) return <RoomPage key={m[1]} roomId={m[1]} />;
  return (
    <>
      <div className="table" />
      <Lobby />
    </>
  );
}
