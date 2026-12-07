// ============================================================
// VAULT SERVICE — NMark Pass Vault v2
// High-level vault operations: create, unlock, lock, save,
// export, verified import, recovery snapshots, and safe reset.
//
// INVARIANT: Plaintext credentials NEVER touch localStorage.
// ============================================================

import {
  deriveKey,
  encryptVault,
  decryptVault,
  generateSalt,
  base64ToBuf,
  validateBlobStructure,
  parseEncryptedBlobJson,
  getBlobRevision,
  zeroMemory,
  ARGON2_MEMORY,
  ARGON2_ITER,
  ARGON2_PARALLEL,
} from './crypto';
import { generateVaultItemId } from './urlSafety';
import { computeBlobFingerprint, sameEncryptedEnvelope } from './syncReconcile';
import type {
  PlaintextVault,
  EncryptedVaultBlob,
  EncryptedVaultBlobV2,
  VaultItem,
  VaultSettings,
  RecoverySnapshot,
  LocalSyncMetadata,
} from './types';

export const VAULT_STORAGE_KEY = 'secure_vault_blob';
export const SYNC_METADATA_KEY = 'secure_vault_sync_meta';
export const RECOVERY_SNAPSHOTS_KEY = 'secure_vault_recovery_snapshots';
export const DEVICE_ID_KEY = 'secure_vault_device_id';
const MAX_RECOVERY_SNAPSHOTS = 5;

// ----------------------------------------------------------
// Optimistic Concurrency Error for localStorage writes
// ----------------------------------------------------------

export class VaultRevisionConflictError extends Error {
  readonly expectedRevision: number;
  readonly actualRevision: number;
  readonly storedBlob: EncryptedVaultBlob;

  constructor(
    expectedRevision: number,
    actualRevision: number,
    storedBlob: EncryptedVaultBlob
  ) {
    super(
      `Vault was modified in another tab (expected revision ${expectedRevision}, found ${actualRevision}).`
    );
    this.name = 'VaultRevisionConflictError';
    this.expectedRevision = expectedRevision;
    this.actualRevision = actualRevision;
    this.storedBlob = storedBlob;
  }
}

// ----------------------------------------------------------
// Device ID (opaque random identifier per browser profile)
// ----------------------------------------------------------

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 8 && existing.length <= 128) {
      return existing;
    }
    const created = generateVaultItemId();
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return generateVaultItemId();
  }
}

// ----------------------------------------------------------
// Default vault structure for first-run
// ----------------------------------------------------------

export function defaultVault(): PlaintextVault {
  return {
    items: [],
    settings: {
      autoLockMinutes: 5,
      clipboardClearSeconds: 20,
      lockOnBlur: false,
      autoHidePasswordSeconds: 30,
    },
  };
}

// ----------------------------------------------------------
// Local Storage Blob Access
// ----------------------------------------------------------

export function hasVault(): boolean {
  if (typeof window === 'undefined') return false;
  return loadBlob() !== null;
}

export function loadBlob(): EncryptedVaultBlob | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(VAULT_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!validateBlobStructure(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function withLocalVaultWrite<T>(write: () => T): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request('nmark-pass-vault-storage', write);
  }
  return Promise.resolve().then(write);
}

export function assertLocalBlobUnchanged(expected: EncryptedVaultBlob | null): void {
  const actual = loadBlob();
  if (sameEncryptedEnvelope(actual, expected)) return;
  if (!actual) throw new Error('The local vault changed or was cleared in another tab. Reload before saving.');
  throw new VaultRevisionConflictError(expected ? getBlobRevision(expected) : 0, getBlobRevision(actual), actual);
}

export function persistBlob(
  blob: EncryptedVaultBlob,
  options?: { expectedRevision?: number; force?: boolean }
): void {
  if (!validateBlobStructure(blob)) {
    throw new Error('Refusing to persist invalid encrypted vault blob.');
  }

  if (!options?.force && options?.expectedRevision !== undefined) {
    const current = loadBlob();
    if (!current && options.expectedRevision !== 0) {
      throw new Error('The local vault was cleared in another tab. Reload before saving.');
    }
    if (current) {
      const currentRev = getBlobRevision(current);
      if (currentRev !== options.expectedRevision) {
        throw new VaultRevisionConflictError(
          options.expectedRevision,
          currentRev,
          current
        );
      }
    }
  }

  localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(blob));
}

// ----------------------------------------------------------
// Persisted Sync Metadata (non-sensitive digests & dirty flag)
// Tracks unsynced local changes across browser reloads/locks so
// cloud fetches NEVER silently overwrite diverged local edits.
// ----------------------------------------------------------

export function loadSyncMetadata(): LocalSyncMetadata | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(SYNC_METADATA_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.hasUnsavedLocalChanges !== 'boolean') return null;
    return {
      hasUnsavedLocalChanges: obj.hasUnsavedLocalChanges,
      lastSyncedRevision:
        typeof obj.lastSyncedRevision === 'number' && Number.isSafeInteger(obj.lastSyncedRevision)
          ? obj.lastSyncedRevision
          : null,
      lastSyncedFingerprint:
        typeof obj.lastSyncedFingerprint === 'string' && obj.lastSyncedFingerprint.length === 64
          ? obj.lastSyncedFingerprint
          : null,
      lastLocalFingerprint:
        typeof obj.lastLocalFingerprint === 'string' && obj.lastLocalFingerprint.length === 64
          ? obj.lastLocalFingerprint
          : null,
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveSyncMetadata(meta: LocalSyncMetadata): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SYNC_METADATA_KEY, JSON.stringify(meta));
  } catch {
    // Best-effort metadata persistence
  }
}

export function clearSyncMetadata(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SYNC_METADATA_KEY);
}

export async function markLocalUnsynced(blob: EncryptedVaultBlob): Promise<LocalSyncMetadata> {
  const fp = await computeBlobFingerprint(blob);
  return withLocalVaultWrite(() => {
    const existing = loadSyncMetadata();
    const next: LocalSyncMetadata = {
      hasUnsavedLocalChanges: true,
      lastSyncedRevision: existing?.lastSyncedRevision ?? null,
      lastSyncedFingerprint: existing?.lastSyncedFingerprint ?? null,
      lastLocalFingerprint: fp,
      updatedAt: new Date().toISOString(),
    };
    if (sameEncryptedEnvelope(loadBlob(), blob)) saveSyncMetadata(next);
    return next;
  });
}

export async function markCloudSynced(blob: EncryptedVaultBlob): Promise<LocalSyncMetadata> {
  const fp = await computeBlobFingerprint(blob);
  const next: LocalSyncMetadata = {
    hasUnsavedLocalChanges: false,
    lastSyncedRevision: getBlobRevision(blob),
    lastSyncedFingerprint: fp,
    lastLocalFingerprint: fp,
    updatedAt: new Date().toISOString(),
  };
  await withLocalVaultWrite(() => {
    // A delayed ACK from another tab cannot make a different local envelope
    // look like it descends from this newly confirmed server revision.
    if (sameEncryptedEnvelope(loadBlob(), blob)) saveSyncMetadata(next);
  });
  return next;
}

// ----------------------------------------------------------
// Encrypted Recovery Snapshots (never stores plaintext)
// ----------------------------------------------------------

export function listRecoverySnapshots(): RecoverySnapshot[] {
  if (typeof window === 'undefined') return [];
  const raw = localStorage.getItem(RECOVERY_SNAPSHOTS_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is RecoverySnapshot =>
        typeof s === 'object' &&
        s !== null &&
        typeof (s as RecoverySnapshot).createdAt === 'string' &&
        typeof (s as RecoverySnapshot).reason === 'string' &&
        validateBlobStructure((s as RecoverySnapshot).blob)
    );
  } catch {
    return [];
  }
}

export function createRecoverySnapshot(
  reason: RecoverySnapshot['reason'],
  explicitBlob?: EncryptedVaultBlob
): RecoverySnapshot | null {
  if (typeof window === 'undefined') return null;
  const blob = explicitBlob ?? loadBlob();
  if (!blob || !validateBlobStructure(blob)) return null;

  const snapshot: RecoverySnapshot = {
    createdAt: new Date().toISOString(),
    reason,
    blob,
  };

  const existing = listRecoverySnapshots();
  const updated = [snapshot, ...existing].slice(0, MAX_RECOVERY_SNAPSHOTS);
  try {
    localStorage.setItem(RECOVERY_SNAPSHOTS_KEY, JSON.stringify(updated));
  } catch {
    // If storage is tight, try saving just the latest snapshot
    try {
      localStorage.setItem(RECOVERY_SNAPSHOTS_KEY, JSON.stringify([snapshot]));
    } catch {
      return null;
    }
  }
  return snapshot;
}

export function clearRecoverySnapshots(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(RECOVERY_SNAPSHOTS_KEY);
}

// ----------------------------------------------------------
// createVault — First-run vault creation (Envelope v2, rev 1)
// ----------------------------------------------------------

export async function createVault(masterPassword: string): Promise<{
  key: CryptoKey;
  vault: PlaintextVault;
  salt: Uint8Array;
  revision: number;
  blob: EncryptedVaultBlobV2;
}> {
  const salt = generateSalt();
  const key = await deriveKey(masterPassword, salt);
  const vault = defaultVault();
  const revision = 1;
  const blob = await encryptVault(vault, key, salt, {
    revision,
    updatedByDevice: getOrCreateDeviceId(),
  });
  await withLocalVaultWrite(() => {
    assertLocalBlobUnchanged(null);
    persistBlob(blob, { expectedRevision: 0 });
  });
  return { key, vault, salt, revision, blob };
}

// ----------------------------------------------------------
// unlockVault — Read v1 and v2 without rewriting the stored envelope
// ----------------------------------------------------------

export async function unlockVault(
  masterPassword: string,
  explicitBlob?: EncryptedVaultBlob
): Promise<{
  key: CryptoKey;
  vault: PlaintextVault;
  salt: Uint8Array;
  revision: number;
  blob: EncryptedVaultBlob;
}> {
  const blob = explicitBlob ?? loadBlob();
  if (!blob) throw new Error('No vault found.');

  const salt = base64ToBuf(blob.kdf.salt);
  let key: CryptoKey;
  let vault: PlaintextVault;

  try {
    key = await deriveKey(masterPassword, salt, {
      memory: blob.kdf.memory,
      iterations: blob.kdf.iterations,
      parallelism: blob.kdf.parallelism,
    });
    vault = await decryptVault(blob, key);
  } catch (err) {
    zeroMemory(salt);
    throw err;
  }

  return {
    key,
    vault,
    salt,
    revision: getBlobRevision(blob),
    blob,
  };
}

// ----------------------------------------------------------
// verifyMasterPassword — Verify password decrypts current blob
// ----------------------------------------------------------

export async function verifyMasterPassword(masterPassword: string): Promise<boolean> {
  const blob = loadBlob();
  if (!blob) return false;

  const salt = base64ToBuf(blob.kdf.salt);
  try {
    const key = await deriveKey(masterPassword, salt, {
      memory: blob.kdf.memory,
      iterations: blob.kdf.iterations,
      parallelism: blob.kdf.parallelism,
    });
    await decryptVault(blob, key);
    return true;
  } catch {
    return false;
  } finally {
    zeroMemory(salt);
  }
}

// ----------------------------------------------------------
// saveVault — Re-encrypt as v2 with incremented revision + OCC
// ----------------------------------------------------------

export async function saveVault(
  vault: PlaintextVault,
  key: CryptoKey,
  salt: Uint8Array,
  options?: {
    expectedRevision?: number;
    nextRevision?: number;
    force?: boolean;
    kdfParams?: EncryptedVaultBlob['kdf'];
    expectedBlob?: EncryptedVaultBlob | null;
  }
): Promise<EncryptedVaultBlobV2> {
  const expectedRevision = options?.expectedRevision;
  const nextRevision =
    options?.nextRevision ?? (expectedRevision !== undefined ? expectedRevision + 1 : 1);

  const previous = options?.expectedBlob === undefined ? loadBlob() : options.expectedBlob;
  const blob = await encryptVault(vault, key, salt, {
    revision: nextRevision,
    kdfParams: options?.kdfParams ?? previous?.kdf,
    updatedByDevice: getOrCreateDeviceId(),
  });

  await withLocalVaultWrite(() => {
    assertLocalBlobUnchanged(previous);
    if (previous?.version === 1 && !createRecoverySnapshot('v1_migration', previous)) {
      throw new Error('Could not preserve the legacy encrypted vault. Export it before making changes.');
    }
    persistBlob(blob, { expectedRevision, force: options?.force });
  });
  return blob;
}

// ----------------------------------------------------------
// lockVault — Zero temporary salt buffer (best-effort)
// ----------------------------------------------------------

export function lockVault(salt: Uint8Array | null | undefined): void {
  zeroMemory(salt);
}

// ----------------------------------------------------------
// exportVault — Return raw encrypted blob JSON (NEVER plaintext)
// ----------------------------------------------------------

export function exportVault(): string | null {
  if (typeof window === 'undefined') return null;
  const blob = loadBlob();
  if (!blob) return null;
  return JSON.stringify(blob, null, 2);
}

// ----------------------------------------------------------
// Verified Import Flow — NEVER destroys an existing vault if
// validation or decryption fails.
// ----------------------------------------------------------

export interface VerifiedBackupResult {
  sourceVersion: 1 | 2;
  blob: EncryptedVaultBlob;
  vault: PlaintextVault;
  key: CryptoKey;
  salt: Uint8Array;
  itemCount: number;
}

export async function verifyBackupImport(
  jsonString: string,
  backupMasterPassword: string
): Promise<VerifiedBackupResult> {
  const parsed = parseEncryptedBlobJson(jsonString);
  const salt = base64ToBuf(parsed.kdf.salt);

  try {
    const key = await deriveKey(backupMasterPassword, salt, {
      memory: parsed.kdf.memory,
      iterations: parsed.kdf.iterations,
      parallelism: parsed.kdf.parallelism,
    });
    const vault = await decryptVault(parsed, key);
    return {
      sourceVersion: parsed.version,
      blob: parsed,
      vault,
      key,
      salt,
      itemCount: vault.items.length,
    };
  } catch (err) {
    zeroMemory(salt);
    throw err;
  }
}

export async function commitVerifiedBackupImport(
  verified: VerifiedBackupResult,
  options?: { nextRevision?: number; requireEmpty?: boolean }
): Promise<{
  blob: EncryptedVaultBlobV2;
  revision: number;
}> {
  const current = options?.requireEmpty ? null : loadBlob();
  const baseRevision = Math.max(
    current ? getBlobRevision(current) : 0,
    getBlobRevision(verified.blob)
  );
  const nextRevision = options?.nextRevision ?? baseRevision + 1;

  // Persist in hardened v2 format while preserving the verified key & salt
  const upgraded = await encryptVault(verified.vault, verified.key, verified.salt, {
    revision: nextRevision,
    updatedByDevice: getOrCreateDeviceId(),
    kdfParams: {
      memory: verified.blob.kdf.memory,
      iterations: verified.blob.kdf.iterations,
      parallelism: verified.blob.kdf.parallelism,
    },
  });

  await withLocalVaultWrite(() => {
    assertLocalBlobUnchanged(current);
    if (current && !createRecoverySnapshot('import', current)) {
      throw new Error('Could not preserve the current vault in an encrypted recovery snapshot.');
    }
    persistBlob(upgraded, { expectedRevision: current ? getBlobRevision(current) : 0 });
  });
  return { blob: upgraded, revision: nextRevision };
}

/**
 * Restore a previously saved encrypted recovery snapshot after verifying its password.
 */
export async function restoreRecoverySnapshot(
  snapshot: RecoverySnapshot,
  masterPassword: string
): Promise<{
  key: CryptoKey;
  vault: PlaintextVault;
  salt: Uint8Array;
  blob: EncryptedVaultBlobV2;
  revision: number;
}> {
  const verified = await verifyBackupImport(JSON.stringify(snapshot.blob), masterPassword);
  const { blob, revision } = await commitVerifiedBackupImport(verified);
  return {
    key: verified.key,
    vault: verified.vault,
    salt: verified.salt,
    blob,
    revision,
  };
}

// ----------------------------------------------------------
// Safe Reset — Creates recovery snapshot before wiping active vault
// ----------------------------------------------------------

export function safeResetVault(): RecoverySnapshot | null {
  if (typeof window === 'undefined') return null;
  const snapshot = createRecoverySnapshot('reset');
  if (!snapshot) return null;
  localStorage.removeItem(VAULT_STORAGE_KEY);
  clearSyncMetadata();
  return snapshot;
}

export function deleteVault(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(VAULT_STORAGE_KEY);
  clearSyncMetadata();
}

// ----------------------------------------------------------
// Pure Vault Mutations (operate on in-memory PlaintextVault only)
// ----------------------------------------------------------

export function addItem(vault: PlaintextVault, item: VaultItem): PlaintextVault {
  return { ...vault, items: [...vault.items, item] };
}

export function updateItem(vault: PlaintextVault, updated: VaultItem): PlaintextVault {
  return {
    ...vault,
    items: vault.items.map((i) => (i.id === updated.id ? updated : i)),
  };
}

export function deleteItem(vault: PlaintextVault, id: string): PlaintextVault {
  return { ...vault, items: vault.items.filter((i) => i.id !== id) };
}

export function updateSettings(
  vault: PlaintextVault,
  settings: VaultSettings
): PlaintextVault {
  return { ...vault, settings };
}

// ----------------------------------------------------------
// triggerDownload — Helper for encrypted backup export
// ----------------------------------------------------------

export function triggerDownload(json: string, filename: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ----------------------------------------------------------
// changePassword — Re-encrypt vault with fresh salt, new Argon2id key,
// and incremented revision. Creates encrypted recovery snapshot first.
// ----------------------------------------------------------

export async function changePassword(
  vault: PlaintextVault,
  newMasterPassword: string,
  expectedRevision?: number
): Promise<{
  key: CryptoKey;
  salt: Uint8Array;
  blob: EncryptedVaultBlobV2;
  revision: number;
}> {
  const current = loadBlob();
  const baseRevision = expectedRevision ?? (current ? getBlobRevision(current) : 0);
  const nextRevision = baseRevision + 1;

  const newSalt = generateSalt();
  const newKey = await deriveKey(newMasterPassword, newSalt, {
    memory: ARGON2_MEMORY,
    iterations: ARGON2_ITER,
    parallelism: ARGON2_PARALLEL,
  });

  const blob = await encryptVault(vault, newKey, newSalt, {
    revision: nextRevision,
    updatedByDevice: getOrCreateDeviceId(),
  });

  await withLocalVaultWrite(() => {
    assertLocalBlobUnchanged(current);
    if (current && !createRecoverySnapshot('password_change', current)) {
      throw new Error('Could not preserve the current vault in an encrypted recovery snapshot.');
    }
    persistBlob(blob, { expectedRevision: baseRevision });
  });

  return { key: newKey, salt: newSalt, blob, revision: nextRevision };
}
