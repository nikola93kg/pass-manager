// ============================================================
// CloudSignInPage — Single-Admin Application Authentication
// Separate security boundary from Master Password vault unlock.
// Public sign-up is intentionally disabled.
// ============================================================

'use client';

import { useState } from 'react';
import { Eye, EyeOff, Lock, KeyRound } from 'lucide-react';
import type { AuthSessionState } from '@/lib/types';
import AuthShell from './AuthShell';

interface Props {
  onSignedIn: (session: AuthSessionState) => void;
  deepLinkItemId?: string | null;
}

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
      step={1}
      maxWidth="md"
      subtitle="Sign in to your private admin account"
      footer="Private single-admin vault · Public registration disabled"
    >
      {deepLinkItemId && (
        <div className="mb-4 bg-vault-surface/90 border border-vault-accent/35 rounded-xl px-4 py-3 text-xs text-vault-soft flex items-center gap-2.5">
          <KeyRound className="w-4 h-4 text-vault-accent shrink-0" />
          <span className="leading-relaxed">
            Authenticate, verify MFA, and unlock your vault to view entry{' '}
            <code className="font-mono text-vault-accent break-all">{deepLinkItemId}</code>.
          </span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-vault-surface/95 border border-vault-border rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl shadow-black/50"
      >
        <div>
          <label
            htmlFor="admin-email"
            className="block text-sm font-medium text-vault-soft/90 mb-1.5"
          >
            Admin Email
          </label>
          <input
            id="admin-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full min-h-[44px] bg-vault-bg border border-vault-border rounded-xl px-4 py-2.5 text-vault-soft placeholder-vault-muted/50 focus:outline-none focus:border-vault-accent focus:ring-1 focus:ring-vault-accent text-sm transition-colors"
            placeholder="admin@nmarkdesigns.com"
            autoComplete="username"
            autoFocus
            required
          />
        </div>

        <div>
          <label
            htmlFor="admin-password"
            className="block text-sm font-medium text-vault-soft/90 mb-1.5"
          >
            Account Password
          </label>
          <div className="relative">
            <input
              id="admin-password"
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-[44px] bg-vault-bg border border-vault-border rounded-xl px-4 py-2.5 pr-11 text-vault-soft placeholder-vault-muted/50 focus:outline-none focus:border-vault-accent focus:ring-1 focus:ring-vault-accent text-sm transition-colors"
              placeholder="Pass Vault account password"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-vault-muted hover:text-vault-soft transition-colors"
              aria-label={showPw ? 'Hide password' : 'Show password'}
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="bg-red-950/60 border border-red-700/70 text-red-200 text-sm rounded-xl px-4 py-3"
          >
            {error}
          </div>
        )}

        <div className="bg-vault-bg/75 border border-vault-border rounded-xl px-3.5 py-2.5 text-xs text-vault-muted flex items-start gap-2.5 leading-relaxed">
          <Lock className="w-3.5 h-3.5 text-vault-accent shrink-0 mt-0.5" />
          <span>
            Your account login only unlocks encrypted cloud sync. Your separate{' '}
            <strong className="text-vault-soft">Master Password</strong> is never sent to
            the server and is required afterward to decrypt credentials locally.
          </span>
        </div>

        <button
          type="submit"
          disabled={loading || !email || !password}
          className="w-full min-h-[44px] bg-vault-accent hover:bg-vault-accent-hover disabled:bg-vault-elevated disabled:text-vault-muted text-vault-bg font-semibold py-2.5 px-4 rounded-xl transition-colors flex items-center justify-center gap-2 text-sm"
        >
          {loading ? (
            <>
              <div className="w-4 h-4 border-2 border-vault-bg border-t-transparent rounded-full animate-spin" />
              Signing in...
            </>
          ) : (
            'Continue to MFA Verification'
          )}
        </button>
      </form>
    </AuthShell>
  );
}
