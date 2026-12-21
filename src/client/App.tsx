import { useEffect, useState } from 'react';
import { api } from './api';
import { Gate } from './pages/Gate';
import { Lobby } from './pages/Lobby';
import { RoomPage } from './pages/Room';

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

  useEffect(() => {
    api<{ authenticated: boolean }>('GET', '/api/session')
      .then((r) => setAuth(r.authenticated))
      .catch(() => setAuth(false));
  }, []);

  if (auth === null) return null;
  if (!auth) return <Gate onDone={() => setAuth(true)} />;

  const m = path.match(/^\/r\/([A-Za-z0-9]+)/);
  if (m) return <RoomPage key={m[1]} roomId={m[1]} />;
  return <Lobby />;
}
