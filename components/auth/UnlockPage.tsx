// ============================================================
// UnlockPage — Enter Master Password to Decrypt Vault Locally
// Separate boundary from application auth & MFA.
// Preserves unsynced local state and surfaces pre-unlock conflicts.
// ============================================================

'use client';

import { useState } from 'react';
import { unlockVault, loadBlob, loadSyncMetadata, lockVault } from '@/lib/vaultService';
import { sameEncryptedEnvelope } from '@/lib/syncReconcile';
import { useVaultStore } from '@/store/vaultStore';
import {
  Eye,
  EyeOff,
  Cloud,
  CloudOff,
  HardDrive,
  KeyRound,
  LogOut,
  AlertTriangle,
} from 'lucide-react';
import type { VaultConflict } from '@/lib/types';
import AuthShell from './AuthShell';

interface Props {
  requireActiveSession: () => Promise<boolean>;
  cloudEnabled?: boolean;
  userEmail?: string | null;
  pendingConflict?: VaultConflict | null;
  cloudOfflineWarning?: string | null;
  deepLinkItemId?: string | null;
  onSignOut?: () => void;
}

export default function UnlockPage({
  cloudEnabled,
  userEmail,
  requireActiveSession,
  pendingConflict,
  cloudOfflineWarning,
  deepLinkItemId,
  onSignOut,
}: Props) {
  const unlock = useVaultStore((s) => s.unlock);
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const generation = useVaultStore.getState().lockGeneration;
      if (!await requireActiveSession()) return;
      const result = await unlockVault(password);
      if (!await requireActiveSession() || useVaultStore.getState().lockGeneration !== generation) {
        lockVault(result.salt);
        return;
      }
      if (!sameEncryptedEnvelope(loadBlob(), result.blob)) {
        lockVault(result.salt);
        throw new Error('The local vault changed while unlocking. Try unlocking the current revision again.');
      }
      const syncMeta = loadSyncMetadata();

      unlock(result.key, result.vault, result.salt, result.revision, {
        legacyEnvelope: result.blob.version === 1,
        pendingConflict: pendingConflict ?? null,
        hasUnsavedChanges: Boolean(syncMeta?.hasUnsavedLocalChanges),
        offlineCloud: Boolean(cloudOfflineWarning),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to unlock vault.';
      if (msg.toLowerCase().includes('decryption')) {
        setError('Incorrect master password or tampered vault envelope.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
      setPassword('');
    }
  };

  const statusBadge = (
    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-vault-surface border border-vault-border text-xs text-vault-muted max-w-full">
      {cloudEnabled ? (
        cloudOfflineWarning ? (
          <>
            <CloudOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">Cloud Unreachable · Local Cache</span>
          </>
        ) : (
          <>
            <Cloud className="w-3.5 h-3.5 text-vault-accent shrink-0" />
            <span className="truncate">MFA Verified · {userEmail ?? 'Cloud Sync'}</span>
          </>
        )
      ) : (
        <>
          <HardDrive className="w-3.5 h-3.5 text-vault-accent shrink-0" />
          <span className="truncate">Local Encrypted Vault</span>
        </>
      )}
    </div>
  );

  return (
    <AuthShell
      step={cloudEnabled ? 3 : undefined}
      maxWidth="sm"
      subtitle="Enter your master password to decrypt locally"
      badge={statusBadge}
      footer="AES-256-GCM (AAD) + Argon2id (64 MiB) · Zero-Knowledge"
    >
      {pendingConflict && (
        <div
          role="alert"
          className="mb-4 bg-amber-950/50 border border-amber-500/50 rounded-xl px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5 leading-relaxed"
        >
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Local vault (rev #{pendingConflict.localRevision}) and cloud vault (rev #
            {pendingConflict.remoteRevision}) have diverged. Unlock with your local master
            password to resolve safely without losing changes.
          </span>
        </div>
      )}

      {cloudOfflineWarning && !pendingConflict && (
        <div
          role="status"
          className="mb-4 bg-amber-950/30 border border-amber-600/40 rounded-xl px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5 leading-relaxed"
        >
          <CloudOff className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>{cloudOfflineWarning}</span>
        </div>
      )}

      {deepLinkItemId && (
        <div className="mb-4 bg-vault-surface/90 border border-vault-accent/35 rounded-xl px-4 py-3 text-xs text-vault-soft flex items-center gap-2.5">
          <KeyRound className="w-4 h-4 text-vault-accent shrink-0" />
          <span className="leading-relaxed">
            Unlock your vault to open entry{' '}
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
            htmlFor="vault-master-password"
            className="block text-sm font-medium text-vault-soft/90 mb-1.5"
          >
            Master Password
          </label>
          <div className="relative">
            <input
              id="vault-master-password"
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-[44px] bg-vault-bg border border-vault-border rounded-xl px-4 py-2.5 pr-11 text-vault-soft placeholder-vault-muted/50 focus:outline-none focus:border-vault-accent focus:ring-1 focus:ring-vault-accent text-sm transition-colors"
              placeholder="Master password"
              autoComplete="current-password"
              autoFocus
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

        <button
          type="submit"
          disabled={loading || password.length === 0}
          className="w-full min-h-[44px] bg-vault-accent hover:bg-vault-accent-hover disabled:bg-vault-elevated disabled:text-vault-muted text-vault-bg font-semibold py-2.5 px-4 rounded-xl transition-colors flex items-center justify-center gap-2 text-sm"
        >
          {loading ? (
            <>
              <div className="w-4 h-4 border-2 border-vault-bg border-t-transparent rounded-full animate-spin" />
              Deriving key &amp; unlocking...
            </>
          ) : (
            'Unlock Vault'
          )}
        </button>

        {cloudEnabled && onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[38px] flex items-center justify-center gap-2 text-xs font-medium text-vault-muted hover:text-vault-soft rounded-xl hover:bg-vault-elevated/60 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out of cloud session
          </button>
        )}
      </form>
    </AuthShell>
  );
}
