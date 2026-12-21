import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { Logo } from '../ui';

export function Gate({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await api('POST', '/api/login', { password: pw });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center-screen">
      <form className="gate" onSubmit={submit}>
        <div className="brand">
          <Logo size={40} />
          <div>
            <h1>Tanca</h1>
            <small>Des colonies, une île, un coup par jour.</small>
          </div>
        </div>
        <div className="card col" style={{ gap: 14 }}>
          <div className="field">
            <label htmlFor="pw">Mot de passe du site</label>
            <input id="pw" className="input" type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </div>
          {err && <div className="error">{err}</div>}
          <button className="btn primary lg" disabled={!pw || busy}>
            Entrer
          </button>
        </div>
      </form>
    </div>
  );
}
