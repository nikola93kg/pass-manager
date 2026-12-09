'use client';

import { useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound } from 'lucide-react';
import AuthShell from './AuthShell';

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
        setError(
          result.status === 401
            ? 'Sign-in expired. Return to sign in and try again.'
            : body.error || 'Unable to verify the code.'
        );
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
    <AuthShell
      title="Verify your authenticator"
      subtitle={`Enter the six-digit code for ${userEmail ?? 'your Pass Vault account'}.`}
      step={2}
      maxWidth="sm"
      footer="Time-based one-time password · Codes refresh every 30 seconds"
    >
      <div className="bg-vault-surface/95 border border-vault-border rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl shadow-black/50">
        <form onSubmit={verify} className="space-y-4">
          <div>
            <label
              htmlFor="authenticator-code"
              className="flex items-center justify-between text-sm font-medium text-vault-soft/90 mb-2"
            >
              <span>Authenticator code</span>
              <span className="inline-flex items-center gap-1 text-xs text-vault-muted font-normal">
                <KeyRound className="w-3.5 h-3.5 text-vault-accent" />
                6 digits
              </span>
            </label>
            <input
              id="authenticator-code"
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoFocus
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="000000"
              className="w-full rounded-xl border border-vault-border bg-vault-bg px-4 py-3 text-center text-2xl font-mono tracking-[0.35em] tabular-nums text-vault-soft placeholder-vault-muted/35 focus:outline-none focus:border-vault-accent focus:ring-1 focus:ring-vault-accent transition-colors"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="bg-red-950/60 border border-red-700/70 text-red-200 text-sm rounded-xl px-4 py-3"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !/^\d{6}$/.test(code)}
            className="w-full min-h-[44px] rounded-xl bg-vault-accent hover:bg-vault-accent-hover disabled:bg-vault-elevated disabled:text-vault-muted py-2.5 px-4 text-sm font-semibold text-vault-bg transition-colors flex items-center justify-center gap-2"
          >
            {busy ? (
              <>
                <div className="w-4 h-4 border-2 border-vault-bg border-t-transparent rounded-full animate-spin" />
                Verifying…
              </>
            ) : (
              'Verify code'
            )}
          </button>
        </form>

        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 text-xs font-medium text-vault-muted hover:text-vault-soft rounded-xl hover:bg-vault-elevated/60 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Return to sign in
        </button>
      </div>
    </AuthShell>
  );
}
