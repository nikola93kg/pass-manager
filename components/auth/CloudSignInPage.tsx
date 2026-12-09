// ============================================================
// CloudSignInPage — Single-Admin Application Authentication
// Separate security boundary from Master Password vault unlock.
// Public sign-up is intentionally disabled.
// ============================================================

'use client';

import { useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import type { AuthSessionState } from '@/lib/types';
import AuthShell from './AuthShell';

interface Props {
  onSignedIn: (session: AuthSessionState) => void;
  deepLinkItemId?: string | null;
}

const INPUT_CLASS =
  'w-full h-11 rounded-[10px] bg-white/[0.035] border border-white/[0.10] px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 hover:border-white/[0.18] focus:outline-none focus:border-violet-400/80 focus:bg-white/[0.05] focus:ring-2 focus:ring-violet-500/20 transition-colors';

const PRIMARY_BTN_CLASS =
  'w-full h-11 rounded-[10px] bg-[#f4f2f8] hover:bg-white active:scale-[0.99] disabled:bg-white/[0.08] disabled:text-zinc-500 disabled:active:scale-100 text-[#09090b] font-medium text-sm transition-all flex items-center justify-center gap-2';

export default function CloudSignInPage({ onSignedIn, deepLinkItemId }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Authentication failed.');
        return;
      }

      onSignedIn(data as AuthSessionState);
    } catch {
      setError('Unable to reach authentication service.');
    } finally {
      setLoading(false);
      setPassword('');
    }
  };

  return (
    <AuthShell
      title="Sign in"
      subtitle="Use your private administrator account to authorize encrypted sync."
      step={1}
      footer="Single-admin instance. Public registration is disabled."
    >
      {deepLinkItemId && (
        <div className="mb-5 rounded-[10px] bg-violet-500/[0.07] border border-violet-400/20 px-3.5 py-2.5 text-xs text-zinc-300 flex items-center gap-2.5 leading-relaxed">
          <KeyRound className="w-4 h-4 text-violet-300 shrink-0" />
          <span>
            Authenticate, verify MFA, and unlock your vault to view entry{' '}
            <code className="font-mono text-violet-300 break-all">{deepLinkItemId}</code>.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="admin-email"
            className="block text-[13px] font-medium text-zinc-300 mb-2"
          >
            Admin Email
          </label>
          <input
            id="admin-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={INPUT_CLASS}
            placeholder="admin@nmarkdesigns.com"
            autoComplete="username"
            autoFocus
            required
          />
        </div>

        <div>
          <label
            htmlFor="admin-password"
            className="block text-[13px] font-medium text-zinc-300 mb-2"
          >
            Account Password
          </label>
          <div className="relative">
            <input
              id="admin-password"
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${INPUT_CLASS} pr-11`}
              placeholder="Pass Vault account password"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 transition-colors"
              aria-label={showPw ? 'Hide password' : 'Show password'}
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[10px] bg-red-500/10 border border-red-500/25 px-3.5 py-2.5 text-[13px] text-red-200 leading-relaxed"
          >
            {error}
          </div>
        )}

        <div className="pt-1">
          <button
            type="submit"
            disabled={loading || !email || !password}
            className={PRIMARY_BTN_CLASS}
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-[#09090b] border-t-transparent rounded-full animate-spin" />
                Signing in...
              </>
            ) : (
              'Continue to MFA Verification'
            )}
          </button>
        </div>
      </form>

      <p className="pt-5 mt-6 border-t border-white/[0.07] text-xs leading-relaxed text-zinc-500">
        Account sign-in only unlocks encrypted cloud sync. Your separate{' '}
        <span className="text-zinc-300 font-medium">Master Password</span> is never sent to
        the server and decrypts credentials locally.
      </p>
    </AuthShell>
  );
}
