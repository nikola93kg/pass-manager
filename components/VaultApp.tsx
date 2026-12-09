'use client';

import { useEffect, useState, useCallback } from 'react';
import { useVaultStore } from '@/store/vaultStore';
import {
  hasVault,
  loadBlob,
  loadSyncMetadata,
  persistBlob,
  assertLocalBlobUnchanged,
  withLocalVaultWrite,
  markCloudSynced,
  exportVault,
  triggerDownload,
  createRecoverySnapshot,
} from '@/lib/vaultService';
import { reconcileLocalAndCloudBlobs } from '@/lib/syncReconcile';
import { fetchCloudVault, pushCloudVault, CloudAuthError, createCloudSnapshot } from '@/lib/cloudSync';
import { subscribeTabSync } from '@/lib/tabSync';
import { isValidVaultItemId } from '@/lib/urlSafety';
import type { AuthSessionState, VaultConflict } from '@/lib/types';

import LoadingScreen from '@/components/ui/LoadingScreen';
import CloudSignInPage from '@/components/auth/CloudSignInPage';
import MfaGatePage from '@/components/auth/MfaGatePage';
import SetupPage from '@/components/auth/SetupPage';
import UnlockPage from '@/components/auth/UnlockPage';
import VaultLayout from '@/components/vault/VaultLayout';
import { ShieldAlert, Download, CloudUpload, LogOut, RefreshCw } from 'lucide-react';

interface Props {
  initialItemId?: string | null;
}

export default function VaultApp({ initialItemId = null }: Props) {
  const {
    isUnlocked,
    isFirstRun,
    setFirstRun,
    setSyncMode,
    setPendingDeepLinkItemId,
    lock,
  } = useVaultStore();

  const [session, setSession] = useState<AuthSessionState | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [vaultExists, setVaultExists] = useState(false);
  const [preUnlockConflict, setPreUnlockConflict] = useState<VaultConflict | null>(null);
  const [cloudOfflineWarning, setCloudOfflineWarning] = useState<string | null>(null);
  const [needsCloudMigration, setNeedsCloudMigration] = useState(false);
  const [backupExported, setBackupExported] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [migrationError, setMigrationError] = useState('');
  const [initializingVault, setInitializingVault] = useState(true);

  const safeDeepLinkId = isValidVaultItemId(initialItemId) ? initialItemId : null;

  useEffect(() => {
    if (safeDeepLinkId) {
      setPendingDeepLinkItemId(safeDeepLinkId);
    }
  }, [safeDeepLinkId, setPendingDeepLinkItemId]);

  useEffect(() => subscribeTabSync(message => {
    if (message.type === 'LOCK_VAULT' && !useVaultStore.getState().isUnlocked) {
      lock({ broadcast: false });
    }
  }), [lock]);

  const loadVaultAvailability = useCallback(
    async (authState: AuthSessionState) => {
      setInitializingVault(true);
      setNeedsCloudMigration(false);
      setPreUnlockConflict(null);
      setCloudOfflineWarning(null);

      if (authState.step !== 'authenticated') {
        setSyncMode('cloud');
        setInitializingVault(false);
        return;
      }

      setSyncMode('cloud');
      try {
        const cloud = await fetchCloudVault();
        const local = loadBlob();
        const syncMeta = loadSyncMetadata();

        const reconciled = await reconcileLocalAndCloudBlobs({
          localBlob: local,
          cloudBlob: cloud.exists ? cloud.blob : null,
          syncMeta,
        });

        switch (reconciled.action) {
          case 'first_run':
            setVaultExists(false);
            setFirstRun(true);
            break;

          case 'needs_cloud_migration':
            setNeedsCloudMigration(true);
            setVaultExists(true);
            setFirstRun(false);
            break;

          case 'use_cloud':
            await withLocalVaultWrite(() => {
              assertLocalBlobUnchanged(local);
              persistBlob(reconciled.cloudBlob, { force: true });
            });
            await markCloudSynced(reconciled.cloudBlob);
            setVaultExists(true);
            setFirstRun(false);
            break;

          case 'in_sync':
            await markCloudSynced(reconciled.blob);
            setVaultExists(true);
            setFirstRun(false);
            break;

          case 'fast_forward_cloud':
            // Preserve previous local encrypted blob as a safety snapshot before fast-forwarding
            await withLocalVaultWrite(() => {
              assertLocalBlobUnchanged(local);
              if (local && !createRecoverySnapshot('manual', local)) {
                throw new Error('Could not save a recovery snapshot before refreshing the local cache.');
              }
              persistBlob(reconciled.cloudBlob, { force: true });
            });
            await markCloudSynced(reconciled.cloudBlob);
            setVaultExists(true);
            setFirstRun(false);
            break;

          case 'conflict':
            // NEVER overwrite localStorage! Unlock local vault and open ConflictModal.
            setPreUnlockConflict(reconciled.conflict);
            setVaultExists(true);
            setFirstRun(false);
            break;
        }
      } catch (err: unknown) {
        if (err instanceof CloudAuthError) throw err;
        // Already authenticated + MFA-verified, but cloud sync endpoint is transiently unreachable:
        // allow unlocking existing local encrypted cache without overwriting it.
        const localExists = hasVault();
        setVaultExists(localExists);
        setFirstRun(!localExists);
        setCloudOfflineWarning(
          localExists
            ? 'Cloud sync is temporarily unreachable. Unlocking your cached local encrypted vault; changes will stay local until sync resumes.'
            : 'Cloud sync is temporarily unreachable and no local encrypted vault cache was found.'
        );
      } finally {
        setInitializingVault(false);
      }
    },
    [setFirstRun, setSyncMode]
  );

  const refreshSession = useCallback(async (interactive = true) => {
    if (interactive) {
      setSessionError(null);
      setInitializingVault(true);
    }

    try {
      const res = await fetch('/api/auth/session', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });

      if (res.status === 403) {
        lock({ broadcast: false });
        const forbidden: AuthSessionState = {
          mode: 'cloud',
          step: 'forbidden',
          userEmail: null,
          userId: null,
          aal: null,
          hasTotpFactor: false,
        };
        setSession(forbidden);
        setInitializingVault(false);
        return;
      }

      if (!res.ok) {
        lock({ broadcast: false });
        const errBody = await res.json().catch(() => ({}));
        setSession(null);
        setSessionError(
          typeof errBody.error === 'string' && errBody.error.length > 0
            ? errBody.error
            : `Authentication service returned HTTP ${res.status}.`
        );
        setInitializingVault(false);
        return;
      }

      const data = (await res.json()) as Partial<AuthSessionState>;
      if (
        data.mode !== 'cloud' ||
        !((data.step === 'sign_in' && data.aal === null) ||
          (data.step === 'mfa_challenge' && data.aal === 'aal1' && data.hasTotpFactor === true) ||
          (data.step === 'authenticated' && data.aal === 'aal2' && data.hasTotpFactor === true))
      ) {
        setSession(null);
        lock({ broadcast: false });
        setSessionError('Received an invalid authentication response from the server.');
        setInitializingVault(false);
        return;
      }

      const validSession = data as AuthSessionState;
      if (data.step !== 'authenticated') lock({ broadcast: false });
      setSession(validSession);
      await loadVaultAvailability(validSession);
    } catch {
      lock({ broadcast: false });
      setSession(null);
      setSessionError(
        'Unable to verify authentication status with the server. Check your connection and retry.'
      );
      setInitializingVault(false);
    }
  }, [loadVaultAvailability, lock]);

  useEffect(() => {
    const pending = window.setTimeout(() => void refreshSession(false), 0);
    return () => window.clearTimeout(pending);
  }, [refreshSession]);

  const requireActiveSession = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/session', {
        credentials: 'same-origin', cache: 'no-store',
      });
      const state = response.ok ? await response.json() as AuthSessionState : null;
      if (state?.mode === 'cloud' && state.step === 'authenticated' && state.aal === 'aal2' && state.hasTotpFactor) {
        return true;
      }
    } catch {
      // Re-enter the sign-in or authentication error screen below.
    }
    lock({ broadcast: false });
    await refreshSession();
    return false;
  }, [lock, refreshSession]);

  const handleSignOut = async () => {
    lock();
    try {
      const result = await fetch('/api/auth/signout', {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (!result.ok) throw new Error();
      await refreshSession();
    } catch {
      setSession(null);
      setSessionError('Sign-out could not be confirmed. Your local vault is locked.');
    }
  };

  const handleExportBeforeMigration = () => {
    const json = exportVault();
    if (!json) return;
    triggerDownload(
      json,
      `nmark-pre-cloud-migration-backup-${new Date().toISOString().split('T')[0]}.json`
    );
    setBackupExported(true);
  };

  const handleMigrateLocalToCloud = async () => {
    setMigrationError('');
    const local = loadBlob();
    if (!local) {
      setMigrationError('Local encrypted vault not found.');
      return;
    }

    if (local.version !== 2) {
      setMigrationError('This is a legacy v1 backup. Restore it explicitly from Settings, or unlock it and save an edit to create a v2 copy.');
      return;
    }

    setMigrating(true);
    try {
      if (!await requireActiveSession()) return;
      await createCloudSnapshot(local, 'cloud_migration');
      await pushCloudVault(local, 0);
      await markCloudSynced(local);
      setNeedsCloudMigration(false);
    } catch (err: unknown) {
      setMigrationError(
        err instanceof Error ? err.message : 'Failed to migrate encrypted vault to cloud.'
      );
    } finally {
      setMigrating(false);
    }
  };

  // Gate 0: Fail-closed authentication error screen (NEVER falls open to local mode)
  if (sessionError) {
    return (
      <div className="bg-[#0c0c10] flex items-center justify-center min-h-[100dvh] p-6">
        <div
          role="alert"
          className="max-w-sm w-full bg-[#07070a] border border-red-500/25 rounded-2xl p-6 text-center space-y-4"
        >
          <div className="w-11 h-11 rounded-xl bg-red-500/10 border border-red-500/25 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-5 h-5 text-red-400" />
          </div>
          <h1 className="text-lg font-semibold tracking-[-0.02em] text-zinc-50">
            Authentication Check Failed
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">{sessionError}</p>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            For security, NMark Pass Vault fails closed and will not bypass authentication
            or MFA when session verification is unavailable.
          </p>
          <button
            type="button"
            onClick={() => void refreshSession()}
            className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 rounded-[10px] bg-[#f4f2f8] hover:bg-white text-[#09090b] text-sm font-medium transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Retry Authentication Check
          </button>
        </div>
      </div>
    );
  }

  if (!session || initializingVault) {
    return <LoadingScreen />;
  }

  // Gate 1: Non-allowlisted user rejected server-side
  if (session.step === 'forbidden') {
    return (
      <div className="bg-[#0c0c10] flex items-center justify-center min-h-[100dvh] p-6">
        <div className="max-w-sm w-full bg-[#07070a] border border-red-500/25 rounded-2xl p-6 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-red-500/10 border border-red-500/25 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-5 h-5 text-red-400" />
          </div>
          <h1 className="text-lg font-semibold tracking-[-0.02em] text-zinc-50">
            Access Restricted
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            This NMark Pass Vault instance is restricted to a single authorized
            administrator.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full h-11 px-4 rounded-[10px] bg-[#f4f2f8] hover:bg-white text-[#09090b] text-sm font-medium transition-colors"
          >
            Return to Sign In
          </button>
        </div>
      </div>
    );
  }

  // Gate 2: Cloud Sign-In (single-admin allowlist)
  if (session.mode === 'cloud' && session.step === 'sign_in') {
    return (
      <CloudSignInPage
        deepLinkItemId={safeDeepLinkId}
        onSignedIn={() => void refreshSession()}
      />
    );
  }

  // Gate 3: Mandatory TOTP MFA (aal2)
  if (session.step === 'mfa_challenge') {
    return (
      <MfaGatePage
        userEmail={session.userEmail}
        onVerified={() => void refreshSession()}
        onSignOut={handleSignOut}
      />
    );
  }

  if (session.step !== 'authenticated' || session.aal !== 'aal2') return <LoadingScreen />;

  // Gate 4: Safe First-Time Migration from localStorage -> Cloud
  if (session.mode === 'cloud' && needsCloudMigration && !isUnlocked) {
    return (
      <div className="bg-[#0c0c10] flex items-center justify-center min-h-[100dvh] p-6">
        <div className="max-w-md w-full bg-[#07070a] border border-white/[0.08] rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-500/10 border border-violet-400/25 flex items-center justify-center shrink-0">
              <CloudUpload className="w-5 h-5 text-violet-300" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-[-0.02em] text-zinc-50">
                Migrate Local Vault to Cloud
              </h1>
              <p className="text-xs text-zinc-400">
                Your cloud vault is empty, and an encrypted local vault was detected.
              </p>
            </div>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            Only your <strong className="text-zinc-200">already-encrypted ciphertext</strong>{' '}
            will be uploaded. Before migrating, export a verified offline backup copy so
            local data can never be lost.
          </p>

          <button
            type="button"
            onClick={handleExportBeforeMigration}
            className="w-full h-11 flex items-center justify-center gap-2 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.10] text-zinc-100 text-sm font-medium px-4 rounded-[10px] transition-colors"
          >
            <Download className="w-4 h-4 text-violet-300" />
            {backupExported
              ? '1. Offline Encrypted Backup Exported ✓'
              : '1. Export Encrypted Local Backup (Required)'}
          </button>

          {migrationError && (
            <div className="rounded-[10px] bg-red-500/10 border border-red-500/25 text-red-200 text-xs px-3.5 py-2.5">
              {migrationError}
            </div>
          )}

          <button
            type="button"
            disabled={!backupExported || migrating}
            onClick={handleMigrateLocalToCloud}
            className="w-full h-11 bg-[#f4f2f8] hover:bg-white disabled:bg-white/[0.08] disabled:text-zinc-500 text-[#09090b] text-sm font-medium px-4 rounded-[10px] transition-colors"
          >
            {migrating ? 'Uploading Encrypted Blob...' : '2. Upload Encrypted Vault to Cloud'}
          </button>

          <button
            type="button"
            onClick={() => setNeedsCloudMigration(false)}
            className="w-full text-xs text-zinc-400 hover:text-zinc-100 py-1 transition-colors"
          >
            Unlock local copy
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </div>
    );
  }

  // Gate 5: Vault Unlocked View
  if (isUnlocked) {
    return (
      <VaultLayout
        userEmail={session.userEmail}
        onSignOut={session.mode === 'cloud' ? handleSignOut : undefined}
      />
    );
  }

  // Gate 6: First-Run Vault Creation / Backup Restore
  if (isFirstRun || !vaultExists) {
    return (
      <SetupPage
        requireActiveSession={requireActiveSession}
        cloudEnabled={session.mode === 'cloud'}
        onSignOut={session.mode === 'cloud' ? handleSignOut : undefined}
        onComplete={() => {
          setVaultExists(true);
          setFirstRun(false);
        }}
      />
    );
  }

  // Gate 7: Master Password Vault Unlock (always separate from account session)
  return (
    <UnlockPage
      requireActiveSession={requireActiveSession}
      cloudEnabled={session.mode === 'cloud'}
      userEmail={session.userEmail}
      pendingConflict={preUnlockConflict}
      cloudOfflineWarning={cloudOfflineWarning}
      deepLinkItemId={safeDeepLinkId}
      onSignOut={session.mode === 'cloud' ? handleSignOut : undefined}
    />
  );
}
