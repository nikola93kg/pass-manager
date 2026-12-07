// ============================================================
// VAULT STORE (Zustand) — NMark Pass Vault v2
// - In-memory only: plaintext vault & CryptoKey never persist.
// - Serialized async write queue: eliminates concurrent save races.
// - Revision-aware optimistic concurrency for multi-tab & cloud sync.
// - Persists non-sensitive sync metadata (fingerprints & dirty flag)
//   so unsynced local edits are NEVER silently overwritten on reload.
// ============================================================

import { create } from 'zustand';
import type {
  PlaintextVault,
  VaultItem,
  VaultSettings,
  SyncMode,
  SyncStatus,
  VaultConflict,
  EncryptedVaultBlob,
  EncryptedVaultBlobV2,
} from '@/lib/types';
import {
  saveVault,
  lockVault,
  addItem,
  updateItem,
  deleteItem,
  updateSettings,
  createRecoverySnapshot,
  persistBlob,
  markLocalUnsynced,
  markCloudSynced,
  loadSyncMetadata,
  loadBlob,
  withLocalVaultWrite,
  assertLocalBlobUnchanged,
  VaultRevisionConflictError,
} from '@/lib/vaultService';
import { sameEncryptedEnvelope } from '@/lib/syncReconcile';
import { getBlobRevision } from '@/lib/crypto';
import { pushCloudVault, CloudSyncConflictError } from '@/lib/cloudSync';
import { broadcastTabMessage } from '@/lib/tabSync';

// Module-level serialized FIFO write queue so concurrent mutations
// never race or overwrite newer ciphertext out of order.
let writeQueueTail: Promise<unknown> = Promise.resolve();

function enqueueSerializedWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writeQueueTail.then(task, task);
  writeQueueTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export function resetWriteQueueForTests(): void {
  writeQueueTail = Promise.resolve();
}

export interface UnlockOptions {
  legacyEnvelope?: boolean;
  pendingConflict?: VaultConflict | null;
  hasUnsavedChanges?: boolean;
  offlineCloud?: boolean;
}

interface VaultState {
  // Auth / lock state
  isUnlocked: boolean;
  lockGeneration: number;
  isFirstRun: boolean;

  // Crypto — non-extractable key & salt in memory only
  cryptoKey: CryptoKey | null;
  salt: Uint8Array | null;
  localEnvelope: EncryptedVaultBlob | null;

  // Decrypted vault & concurrency metadata — in memory only
  vault: PlaintextVault | null;
  revision: number;
  lastSavedAt: string | null;

  // Sync & durability state
  syncMode: SyncMode;
  syncStatus: SyncStatus;
  hasUnsavedChanges: boolean;
  isSaving: boolean;
  saveError: string | null;
  conflict: VaultConflict | null;
  legacyEnvelope: boolean;

  // Deep link target (Client Hub integration)
  pendingDeepLinkItemId: string | null;

  // Actions
  setFirstRun: (value: boolean) => void;
  setSyncMode: (mode: SyncMode) => void;
  setPendingDeepLinkItemId: (id: string | null) => void;
  clearSaveError: () => void;
  clearMigrationNotice: () => void;
  reportExternalConflict: (conflict: VaultConflict) => void;
  dismissConflict: () => void;

  unlock: (
    key: CryptoKey,
    vault: PlaintextVault,
    salt: Uint8Array,
    revision?: number,
    options?: UnlockOptions
  ) => void;
  lock: (options?: { broadcast?: boolean }) => void;

  addVaultItem: (item: VaultItem) => Promise<void>;
  updateVaultItem: (item: VaultItem) => Promise<void>;
  deleteVaultItem: (id: string) => Promise<void>;
  saveSettings: (settings: VaultSettings) => Promise<void>;
  retrySave: () => Promise<void>;
  resolveConflictKeepLocal: () => Promise<void>;
  resolveConflictAcceptRemote: (
    remoteVault: PlaintextVault, remoteBlob: EncryptedVaultBlob, key: CryptoKey,
    salt: Uint8Array, reviewedLocal: EncryptedVaultBlob | null, generation: number
  ) => Promise<void>;
  syncStoredBlob: (blob: EncryptedVaultBlobV2, expectedRevision: number) => Promise<void>;
  updateCryptoMaterial: (
    key: CryptoKey,
    salt: Uint8Array,
    revision?: number,
    syncedBlob?: EncryptedVaultBlobV2
  ) => Promise<void>;
}

export const useVaultStore = create<VaultState>((set, get) => {
  async function syncStoredBlob(blob: EncryptedVaultBlobV2, expectedRevision: number) {
    const state = get();
    const current = () => get().lockGeneration === state.lockGeneration &&
      get().isUnlocked && get().revision === blob.revision;
    await markLocalUnsynced(blob);
    try {
      const result = await pushCloudVault(blob, expectedRevision);
      await markCloudSynced(blob);
      if (current()) set({
        lastSavedAt: result.updatedAt, isSaving: false, syncStatus: 'synced',
        hasUnsavedChanges: false, saveError: null, conflict: null,
      });
    } catch (error) {
      if (current()) {
        const conflict = error instanceof CloudSyncConflictError ? {
          source: 'cloud' as const, localRevision: blob.revision, remoteRevision: error.remoteRevision,
          remoteBlob: error.remoteBlob, detectedAt: new Date().toISOString(),
          reason: blob.revision === error.remoteRevision
            ? 'equal_revision_diverged' as const : 'unsaved_local_changes' as const,
        } : null;
        set({
          lastSavedAt: blob.updatedAt, isSaving: false, hasUnsavedChanges: true,
          syncStatus: conflict ? 'conflict' : 'offline_local', conflict,
          saveError: error instanceof Error ? error.message : 'Saved locally. Cloud sync failed.',
        });
      }
      if (error instanceof CloudSyncConflictError) throw error;
    }
  }

  async function persistMutation(
    mutate: (current: PlaintextVault) => PlaintextVault,
    options?: {
      forceLocal?: boolean;
      overrideCloudExpectedRevision?: number;
      overrideNextRevision?: number;
    }
  ): Promise<void> {
    return enqueueSerializedWrite(async () => {
      const state = get();
      if (!state.vault || !state.cryptoKey || !state.salt || !state.isUnlocked) {
        throw new Error('Vault is locked.');
      }

      const localExpectedRevision = state.revision;
      const stillUnlocked = () => get().lockGeneration === state.lockGeneration;
      const syncMeta = loadSyncMetadata();
      const cloudExpectedRevision =
        options?.overrideCloudExpectedRevision ??
        syncMeta?.lastSyncedRevision ??
        0;
      const nextRevision =
        options?.overrideNextRevision ??
        Math.max(localExpectedRevision, cloudExpectedRevision) + 1;
      const nextVault = mutate(state.vault);

      // Update UI optimistically for responsiveness, marking dirty until durable
      set({
        vault: nextVault,
        isSaving: true,
        syncStatus: 'saving',
        hasUnsavedChanges: true,
        saveError: null,
      });

      let encryptedBlob: EncryptedVaultBlobV2;
      try {
        encryptedBlob = await saveVault(nextVault, state.cryptoKey, state.salt, {
          expectedRevision: localExpectedRevision,
          nextRevision,
          force: options?.forceLocal,
          kdfParams: state.localEnvelope?.kdf,
          expectedBlob: options?.forceLocal ? undefined : state.localEnvelope,
        });
      } catch (err: unknown) {
        if (!stillUnlocked()) throw err;
        if (err instanceof VaultRevisionConflictError) {
          set({
            isSaving: false,
            syncStatus: 'conflict',
            hasUnsavedChanges: true,
            saveError: err.message,
            conflict: {
              source: 'tab',
              localRevision: localExpectedRevision,
              remoteRevision: err.actualRevision,
              remoteBlob: err.storedBlob,
              detectedAt: new Date().toISOString(),
              reason: 'revision_mismatch',
            },
          });
          throw err;
        }

        const message =
          err instanceof Error ? err.message : 'Failed to persist vault locally.';
        // Roll back in-memory state if local persistence failed cleanly
        set({
          vault: state.vault,
          isSaving: false,
          syncStatus: 'error',
          hasUnsavedChanges: state.hasUnsavedChanges,
          saveError: message,
        });
        throw err;
      }

      if (stillUnlocked()) set({ revision: nextRevision, localEnvelope: encryptedBlob, legacyEnvelope: false });
      broadcastTabMessage({ type: 'VAULT_REVISION_UPDATED', revision: nextRevision });

      if (state.syncMode === 'cloud') {
        await syncStoredBlob(encryptedBlob, cloudExpectedRevision);
        return;
      }
      if (!stillUnlocked()) return;

      // Local-only mode succeeded
      set({
        revision: nextRevision,
        lastSavedAt: encryptedBlob.updatedAt,
        isSaving: false,
        syncStatus: 'synced',
        hasUnsavedChanges: false,
        saveError: null,
        conflict: null,
      });
    });
  }

  return {
    isUnlocked: false,
    lockGeneration: 0,
    isFirstRun: false,
    cryptoKey: null,
    salt: null,
    localEnvelope: null,
    vault: null,
    revision: 0,
    lastSavedAt: null,
    syncMode: 'local',
    syncStatus: 'idle',
    hasUnsavedChanges: false,
    isSaving: false,
    saveError: null,
    conflict: null,
    legacyEnvelope: false,
    pendingDeepLinkItemId: null,

    setFirstRun: (value) => set({ isFirstRun: value }),
    setSyncMode: (mode) => set({ syncMode: mode }),
    setPendingDeepLinkItemId: (id) => set({ pendingDeepLinkItemId: id }),
    clearSaveError: () => set({ saveError: null }),
    clearMigrationNotice: () => set({ legacyEnvelope: false }),
    reportExternalConflict: (conflict) =>
      set({
        conflict,
        syncStatus: 'conflict',
        saveError:
          conflict.source === 'tab'
            ? `Another tab updated the vault to revision ${conflict.remoteRevision}.`
            : `Cloud vault is at revision ${conflict.remoteRevision}.`,
      }),
    dismissConflict: () => set({ conflict: null }),

    unlock: (key, vault, salt, revision = 1, options) => {
      const { salt: oldSalt } = get();
      if (oldSalt !== salt) lockVault(oldSalt);
      const pendingConflict = options?.pendingConflict ?? null;
      const hasUnsaved =
        Boolean(pendingConflict) || Boolean(options?.hasUnsavedChanges);
      const syncStatus: SyncStatus = pendingConflict
        ? 'conflict'
        : options?.offlineCloud || options?.hasUnsavedChanges
          ? 'offline_local'
          : 'synced';

      set({
        isUnlocked: true,
        cryptoKey: key,
        vault,
        salt,
        localEnvelope: loadBlob(),
        revision,
        lastSavedAt: new Date().toISOString(),
        syncStatus,
        hasUnsavedChanges: hasUnsaved,
        saveError: pendingConflict
          ? 'Local and cloud encrypted vaults have diverged. Choose how to resolve below.'
          : null,
        conflict: pendingConflict,
        legacyEnvelope: options?.legacyEnvelope ?? false,
      });
    },

    lock: (options) => {
      const { salt, lockGeneration } = get();
      if (salt) {
        lockVault(salt);
      }
      if (options?.broadcast !== false) {
        broadcastTabMessage({ type: 'LOCK_VAULT' });
      }
      set({
        isUnlocked: false,
        lockGeneration: lockGeneration + 1,
        cryptoKey: null,
        salt: null,
        localEnvelope: null,
        vault: null,
        revision: 0,
        isSaving: false,
        syncStatus: 'idle',
        hasUnsavedChanges: false,
        saveError: null,
        conflict: null,
      });
    },

    addVaultItem: (item) => persistMutation((v) => addItem(v, item)),
    updateVaultItem: (item) => persistMutation((v) => updateItem(v, item)),
    deleteVaultItem: (id) => persistMutation((v) => deleteItem(v, id)),
    saveSettings: (settings) => persistMutation((v) => updateSettings(v, settings)),

    retrySave: () => enqueueSerializedWrite(async () => {
      const state = get();
      const blob = loadBlob();
      if (!state.isUnlocked || state.syncMode !== 'cloud' || blob?.version !== 2 ||
          !sameEncryptedEnvelope(blob, state.localEnvelope) || state.conflict) return;
      await syncStoredBlob(blob, loadSyncMetadata()?.lastSyncedRevision ?? 0);
    }),

    syncStoredBlob: (blob, expectedRevision) => enqueueSerializedWrite(() => syncStoredBlob(blob, expectedRevision)),

    resolveConflictKeepLocal: async () => {
      const { conflict, revision } = get();
      if (!conflict) return;
      // Save remote version as an encrypted recovery snapshot before superseding it
      if (!createRecoverySnapshot('conflict', conflict.remoteBlob)) {
        throw new Error('Unable to preserve an encrypted copy of the other revision.');
      }
      const nextRev = Math.max(revision, conflict.localRevision, conflict.remoteRevision) + 1;
      await persistMutation((v) => v, {
        forceLocal: true,
        overrideCloudExpectedRevision: conflict.source === 'cloud' ? conflict.remoteRevision : undefined,
        overrideNextRevision: nextRev,
      });
    },

    resolveConflictAcceptRemote: async (remoteVault, remoteBlob, key, salt, reviewedLocal, generation) => {
      const conflict = get().conflict;
      if (!conflict || conflict.remoteBlob !== remoteBlob || get().lockGeneration !== generation) {
        throw new Error('The active conflict changed. Review the latest revision and try again.');
      }
      await withLocalVaultWrite(() => {
        if (get().lockGeneration !== generation || get().conflict !== conflict) {
          throw new Error('The active conflict changed.');
        }
        assertLocalBlobUnchanged(reviewedLocal);
        if (reviewedLocal && !createRecoverySnapshot('conflict', reviewedLocal)) {
          throw new Error('Unable to preserve an encrypted copy of the local revision.');
        }
        persistBlob(remoteBlob, { force: true });
      });
      if (conflict.source === 'cloud') await markCloudSynced(remoteBlob);
      else await markLocalUnsynced(remoteBlob);
      if (get().lockGeneration !== generation) return;
      lockVault(get().salt);
      set({
        vault: remoteVault, cryptoKey: key, salt, localEnvelope: remoteBlob, legacyEnvelope: remoteBlob.version === 1,
        revision: getBlobRevision(remoteBlob), lastSavedAt: new Date().toISOString(),
        syncStatus: conflict.source === 'cloud' ? 'synced' : 'offline_local',
        hasUnsavedChanges: conflict.source === 'tab', saveError: null, conflict: null,
      });
    },

    updateCryptoMaterial: async (key, salt, revision, syncedBlob) => {
      const { salt: prevSalt, syncMode, revision: currentRevision, isUnlocked } = get();
      if (!isUnlocked) {
        lockVault(salt);
        return;
      }
      if (prevSalt !== salt) lockVault(prevSalt);
      set({ cryptoKey: key, salt, revision: revision ?? currentRevision, localEnvelope: syncedBlob ?? loadBlob(), legacyEnvelope: false });
      if (syncMode === 'cloud' && syncedBlob) {
        await syncStoredBlob(syncedBlob, loadSyncMetadata()?.lastSyncedRevision ?? 0);
      }
    },
  };
});
