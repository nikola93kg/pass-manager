'use client';

import { useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';

interface Props {
  userEmail: string | null;
  onVerified: () => void;
  onSignOut: () => void;
}

export default function MfaGatePage({ userEmail, onVerified, onSignOut }: Props) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await fetch('/api/auth/mfa', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      if (!result.ok) {
        const body = await result.json().catch(() => ({}));
        setError(result.status === 401 ? 'Sign-in expired. Return to sign in and try again.' :
          body.error || 'Unable to verify the code.');
        return;
      }
      onVerified();
    } catch {
      setError('Unable to reach the authentication service.');
    } finally {
      setBusy(false);
      setCode('');
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-vault-bg p-4">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-vault-border bg-vault-surface p-6">
        <ShieldCheck className="h-8 w-8 text-vault-accent" aria-hidden="true" />
        <h1 className="text-xl font-bold text-vault-soft">Verify your authenticator</h1>
        <p className="text-sm text-vault-muted">
          Enter the six-digit code for {userEmail ?? 'your Pass Vault account'}.
        </p>
        <form onSubmit={verify} className="space-y-4">
          <label htmlFor="authenticator-code" className="block text-sm text-vault-soft">Authenticator code</label>
          <input
            id="authenticator-code"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoFocus
            value={code}
            onChange={event => setCode(event.target.value)}
            className="w-full rounded-lg border border-vault-border bg-vault-bg px-3 py-2"
          />
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <button disabled={busy || !/^\d{6}$/.test(code)} className="w-full rounded-lg bg-vault-accent py-2 font-semibold text-vault-bg disabled:opacity-50">
            {busy ? 'Verifying…' : 'Verify code'}
          </button>
        </form>
        <button type="button" onClick={onSignOut} className="text-sm text-vault-muted hover:text-vault-soft">
          Return to sign in
        </button>
      </div>
    </div>
  );
}
