import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { Logo, Wordmark } from '../ui';
import { useShape, Vista, vistaArt } from '../vista';

export function Gate({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const shape = useShape();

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
    <div className="windowed entrance">
      <Vista art={vistaArt(null, shape, true)} />
      <header>
        <h1>
          <Logo size={96} />
          <Wordmark height={46} />
        </h1>
      </header>
      <form className="sheet" onSubmit={submit}>
        <div>
          <h2>L’île t’attend</h2>
          <p>Entre le mot de passe de ta bande.</p>
        </div>
        <div className="field">
          <label htmlFor="pw">Mot de passe du site</label>
          <input id="pw" className="input" type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </div>
        {err && (
          <div className="error" role="alert">
            {err}
          </div>
        )}
        <button className="btn primary big" disabled={!pw || busy}>
          Entrer
        </button>
      </form>
    </div>
  );
}
