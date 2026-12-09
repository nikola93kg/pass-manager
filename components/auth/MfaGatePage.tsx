'use client';

import { useState, type FormEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import AuthShell from './AuthShell';

interface Props {
  userEmail: string | null;
  onVerified: () => void;
  onSignOut: () => void;
}

const PRIMARY_BTN_CLASS =
  'w-full h-11 rounded-[10px] bg-[#f4f2f8] hover:bg-white active:scale-[0.99] disabled:bg-white/[0.08] disabled:text-zinc-500 disabled:active:scale-100 text-[#09090b] font-medium text-sm transition-all flex items-center justify-center gap-2';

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
      subtitle={`Enter the 6-digit code for ${userEmail ?? 'your Pass Vault account'}.`}
      step={2}
      footer="Codes refresh every 30 seconds in your authenticator app."
    >
      <form onSubmit={verify} className="space-y-4">
        <div>
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="authenticator-code"
              className="block text-[13px] font-medium text-zinc-300"
            >
              Authenticator code
            </label>
            <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
              6 digits
            </span>
          </div>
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
            className="w-full h-12 rounded-[10px] bg-white/[0.035] border border-white/[0.10] px-4 text-center text-2xl font-mono tracking-[0.38em] tabular-nums text-zinc-100 placeholder:text-zinc-600 hover:border-white/[0.18] focus:outline-none focus:border-violet-400/80 focus:bg-white/[0.05] focus:ring-2 focus:ring-violet-500/20 transition-colors"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[10px] bg-red-500/10 border border-red-500/25 px-3.5 py-2.5 text-[13px] text-red-200 leading-relaxed"
          >
            {error}
          </div>
        )}

        <div className="pt-1 space-y-2">
          <button
            type="submit"
            disabled={busy || !/^\d{6}$/.test(code)}
            className={PRIMARY_BTN_CLASS}
          >
            {busy ? (
              <>
                <div className="w-4 h-4 border-2 border-[#09090b] border-t-transparent rounded-full animate-spin" />
                Verifying…
              </>
            ) : (
              'Verify code'
            )}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full h-10 inline-flex items-center justify-center gap-2 text-xs font-medium text-zinc-400 hover:text-zinc-100 rounded-[10px] hover:bg-white/[0.04] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to sign in
          </button>
        </div>
      </form>
    </AuthShell>
  );
}
