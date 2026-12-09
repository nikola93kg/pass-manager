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
  KeyRound,
  LogOut,
  AlertTriangle,
  CloudOff,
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

const INPUT_CLASS =
  'w-full h-11 rounded-[10px] bg-white/[0.035] border border-white/[0.10] px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 hover:border-white/[0.18] focus:outline-none focus:border-violet-400/80 focus:bg-white/[0.05] focus:ring-2 focus:ring-violet-500/20 transition-colors';

const PRIMARY_BTN_CLASS =
  'w-full h-11 rounded-[10px] bg-[#f4f2f8] hover:bg-white active:scale-[0.99] disabled:bg-white/[0.08] disabled:text-zinc-500 disabled:active:scale-100 text-[#09090b] font-medium text-sm transition-all flex items-center justify-center gap-2';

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

  const statusLine = (
    <div className="inline-flex items-center gap-2 text-xs text-zinc-400 max-w-full">
      <span
        aria-hidden="true"
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
          cloudEnabled && cloudOfflineWarning
            ? 'bg-amber-400'
            : cloudEnabled
              ? 'bg-emerald-400'
              : 'bg-violet-400'
        }`}
      />
      <span className="truncate">
        {cloudEnabled
          ? cloudOfflineWarning
            ? 'Cloud unreachable — local cache'
            : `MFA verified — ${userEmail ?? 'Cloud Sync'}`
          : 'Local encrypted vault'}
      </span>
    </div>
  );

  return (
    <AuthShell
      title="Decrypt vault"
      subtitle="Enter your master password to decrypt credentials locally."
      step={cloudEnabled ? 3 : undefined}
      badge={statusLine}
      footer="AES-256-GCM (AAD) and Argon2id (64 MiB), decrypted locally."
    >
      {pendingConflict && (
        <div
          role="alert"
          className="mb-5 rounded-[10px] bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2.5 leading-relaxed"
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
          className="mb-5 rounded-[10px] bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2.5 leading-relaxed"
        >
          <CloudOff className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>{cloudOfflineWarning}</span>
        </div>
      )}

      {deepLinkItemId && (
        <div className="mb-5 rounded-[10px] bg-violet-500/[0.07] border border-violet-400/20 px-3.5 py-2.5 text-xs text-zinc-300 flex items-center gap-2.5 leading-relaxed">
          <KeyRound className="w-4 h-4 text-violet-300 shrink-0" />
          <span>
            Unlock your vault to open entry{' '}
            <code className="font-mono text-violet-300 break-all">{deepLinkItemId}</code>.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="vault-master-password"
            className="block text-[13px] font-medium text-zinc-300 mb-2"
          >
            Master Password
          </label>
          <div className="relative">
            <input
              id="vault-master-password"
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${INPUT_CLASS} pr-11`}
              placeholder="Master password"
              autoComplete="current-password"
              autoFocus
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

        <div className="pt-1 space-y-2">
          <button
            type="submit"
            disabled={loading || password.length === 0}
            className={PRIMARY_BTN_CLASS}
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-[#09090b] border-t-transparent rounded-full animate-spin" />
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
              className="w-full h-10 flex items-center justify-center gap-2 text-xs font-medium text-zinc-400 hover:text-zinc-100 rounded-[10px] hover:bg-white/[0.04] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out of cloud session
            </button>
          )}
        </div>
      </form>
    </AuthShell>
  );
}
