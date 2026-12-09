// ============================================================
// SetupPage — First-run: Create Master Password OR Restore Backup
// Branded for NMark Pass Vault.
// ============================================================

'use client';

import { useState, useRef } from 'react';
import {
  createVault,
  verifyBackupImport,
  commitVerifiedBackupImport,
  lockVault,
  markLocalUnsynced,
} from '@/lib/vaultService';
import { MAX_VAULT_JSON_BYTES } from '@/lib/crypto';
import { useVaultStore } from '@/store/vaultStore';
import { Eye, EyeOff, Upload, LogOut } from 'lucide-react';
import AuthShell from './AuthShell';

interface Props {
  requireActiveSession: () => Promise<boolean>;
  onComplete: () => void;
  cloudEnabled?: boolean;
  onSignOut?: () => void;
}

const STRENGTH_LABELS = ['Very Weak', 'Weak', 'Fair', 'Strong', 'Very Strong'];
const STRENGTH_COLORS = [
  'bg-red-500',
  'bg-orange-500',
  'bg-amber-400',
  'bg-violet-400',
  'bg-emerald-400',
];

const INPUT_CLASS =
  'w-full h-11 rounded-[10px] bg-white/[0.035] border border-white/[0.10] px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 hover:border-white/[0.18] focus:outline-none focus:border-violet-400/80 focus:bg-white/[0.05] focus:ring-2 focus:ring-violet-500/20 transition-colors';

const PRIMARY_BTN_CLASS =
  'w-full h-11 rounded-[10px] bg-[#f4f2f8] hover:bg-white active:scale-[0.99] disabled:bg-white/[0.08] disabled:text-zinc-500 disabled:active:scale-100 text-[#09090b] font-medium text-sm transition-all flex items-center justify-center gap-2';

function getStrength(pw: string): number {
  let score = 0;
  if (pw.length >= 12) score++;
  if (pw.length >= 16) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return Math.min(score, 4);
}

export default function SetupPage({ onComplete, cloudEnabled, onSignOut, requireActiveSession }: Props) {
  const unlock = useVaultStore((s) => s.unlock);
  const syncStoredBlob = useVaultStore((s) => s.syncStoredBlob);
  const [tab, setTab] = useState<'create' | 'restore'>('create');

  // Create vault state
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Restore verified backup state
  const fileRef = useRef<HTMLInputElement>(null);
  const [backupJson, setBackupJson] = useState<string | null>(null);
  const [backupFileName, setBackupFileName] = useState('');
  const [backupPw, setBackupPw] = useState('');
  const [showBackupPw, setShowBackupPw] = useState(false);

  const strength = getStrength(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password.length < 12) {
      setError('Master password must be at least 12 characters for production security.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    const generation = useVaultStore.getState().lockGeneration;
    try {
      if (!await requireActiveSession()) return;
      const { key, vault, salt, revision, blob } = await createVault(password);
      await markLocalUnsynced(blob);
      if (!await requireActiveSession() || useVaultStore.getState().lockGeneration !== generation) {
        lockVault(salt);
        return;
      }
      unlock(key, vault, salt, revision, { hasUnsavedChanges: cloudEnabled });
      onComplete();
      if (cloudEnabled) await syncStoredBlob(blob, 0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Vault setup failed.');
    } finally {
      setLoading(false);
      setPassword('');
      setConfirm('');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_VAULT_JSON_BYTES) {
      setError('Backup file exceeds the encrypted backup size limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target?.result;
      if (typeof content === 'string') {
        setBackupJson(content);
        setBackupFileName(file.name);
      }
    };
    reader.readAsText(file);
  };

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!backupJson || !backupPw) return;
    setError('');
    setLoading(true);
    const generation = useVaultStore.getState().lockGeneration;

    try {
      if (!await requireActiveSession()) return;
      const verified = await verifyBackupImport(backupJson, backupPw);
      const { blob, revision } = await commitVerifiedBackupImport(verified, {
        requireEmpty: true,
      });
      await markLocalUnsynced(blob);
      if (!await requireActiveSession() || useVaultStore.getState().lockGeneration !== generation) {
        lockVault(verified.salt);
        return;
      }
      unlock(verified.key, verified.vault, verified.salt, revision, { hasUnsavedChanges: cloudEnabled });
      onComplete();
      if (cloudEnabled) await syncStoredBlob(blob, 0);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not decrypt backup. Verify file integrity and master password.'
      );
    } finally {
      setLoading(false);
      setBackupPw('');
    }
  };

  return (
    <AuthShell
      title={tab === 'create' ? 'Create master password' : 'Restore encrypted backup'}
      subtitle={
        cloudEnabled
          ? 'Initialize your zero-knowledge encrypted vault.'
          : 'Create a strong master password. It cannot be recovered if lost.'
      }
      step={cloudEnabled ? 3 : undefined}
      footer="AES-256-GCM (AAD) and Argon2id (64 MiB), encrypted in this browser."
    >
      {/* Clean Underline Mode Tabs */}
      <div className="border-b border-white/[0.08] flex gap-6 mb-6">
        <button
          type="button"
          onClick={() => {
            setTab('create');
            setError('');
          }}
          className={`pb-2.5 -mb-px text-xs font-medium border-b-2 transition-colors ${
            tab === 'create'
              ? 'border-violet-400 text-zinc-100'
              : 'border-transparent text-zinc-500 hover:text-zinc-300'
          }`}
        >
          Create New Vault
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('restore');
            setError('');
          }}
          className={`pb-2.5 -mb-px text-xs font-medium border-b-2 transition-colors ${
            tab === 'restore'
              ? 'border-violet-400 text-zinc-100'
              : 'border-transparent text-zinc-500 hover:text-zinc-300'
          }`}
        >
          Restore Encrypted Backup
        </button>
      </div>

      {tab === 'create' ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="setup-master-password"
              className="block text-[13px] font-medium text-zinc-300 mb-2"
            >
              Master Password (min. 12 characters)
            </label>
            <div className="relative">
              <input
                id="setup-master-password"
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${INPUT_CLASS} pr-11`}
                placeholder="Enter a strong passphrase"
                autoComplete="new-password"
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

            {password.length > 0 && (
              <div className="mt-2.5">
                <div className="flex gap-1.5 mb-1.5">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className={`h-1 flex-1 rounded-full transition-colors ${
                        i <= strength ? STRENGTH_COLORS[strength] : 'bg-white/[0.08]'
                      }`}
                    />
                  ))}
                </div>
                <p className="text-xs text-zinc-400">
                  Strength:{' '}
                  <span className="font-medium text-zinc-200">
                    {STRENGTH_LABELS[strength]}
                  </span>
                </p>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="setup-confirm-password"
              className="block text-[13px] font-medium text-zinc-300 mb-2"
            >
              Confirm Master Password
            </label>
            <div className="relative">
              <input
                id="setup-confirm-password"
                type={showConfirm ? 'text' : 'password'}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={`${INPUT_CLASS} pr-11`}
                placeholder="Re-enter master password"
                autoComplete="new-password"
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 transition-colors"
                aria-label={showConfirm ? 'Hide password' : 'Show password'}
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {confirm.length > 0 && password !== confirm && (
              <p className="text-xs text-red-400 mt-1.5">Passwords do not match.</p>
            )}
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
              disabled={loading || password.length === 0 || confirm.length === 0}
              className={PRIMARY_BTN_CLASS}
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-[#09090b] border-t-transparent rounded-full animate-spin" />
                  Deriving key with Argon2id...
                </>
              ) : (
                'Create Encrypted Vault'
              )}
            </button>
          </div>

          <p className="pt-4 mt-2 border-t border-white/[0.07] text-xs leading-relaxed text-zinc-500">
            <span className="text-amber-300/90 font-medium">Zero-knowledge guarantee:</span>{' '}
            your master password is never stored or sent to any server. If you forget it,
            your encrypted vault cannot be recovered.
          </p>
        </form>
      ) : (
        <form onSubmit={handleRestore} className="space-y-4">
          <div>
            <input
              ref={fileRef}
              type="file"
              accept=".json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full min-h-[56px] flex items-center justify-center gap-2 bg-white/[0.03] hover:bg-white/[0.06] border border-dashed border-white/[0.18] hover:border-violet-400/50 rounded-[10px] px-4 py-4 text-sm text-zinc-200 transition-colors"
            >
              <Upload className="w-4 h-4 text-violet-300 shrink-0" />
              <span className="truncate">{backupFileName || 'Choose encrypted vault backup (.json)'}</span>
            </button>
          </div>

          <div>
            <label
              htmlFor="setup-backup-password"
              className="block text-[13px] font-medium text-zinc-300 mb-2"
            >
              Backup Master Password
            </label>
            <div className="relative">
              <input
                id="setup-backup-password"
                type={showBackupPw ? 'text' : 'password'}
                value={backupPw}
                onChange={(e) => setBackupPw(e.target.value)}
                className={`${INPUT_CLASS} pr-11`}
                placeholder="Enter master password for this backup"
                required
              />
              <button
                type="button"
                onClick={() => setShowBackupPw((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 transition-colors"
                aria-label={showBackupPw ? 'Hide password' : 'Show password'}
              >
                {showBackupPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
              disabled={loading || !backupJson || !backupPw}
              className={PRIMARY_BTN_CLASS}
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-[#09090b] border-t-transparent rounded-full animate-spin" />
                  Verifying &amp; Decrypting...
                </>
              ) : (
                'Verify & Restore Backup'
              )}
            </button>
          </div>
        </form>
      )}

      {cloudEnabled && onSignOut && (
        <button
          type="button"
          onClick={onSignOut}
          className="mt-4 w-full h-10 flex items-center justify-center gap-2 text-xs font-medium text-zinc-400 hover:text-zinc-100 rounded-[10px] hover:bg-white/[0.04] transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out of cloud account
        </button>
      )}
    </AuthShell>
  );
}
