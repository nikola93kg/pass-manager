// ============================================================
// VaultLayout — Main Shell: Responsive Sidebar, Status Banners, ConflictModal
// ============================================================

'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  X,
  ShieldCheck,
  RefreshCw,
  Menu,
  Lock,
} from 'lucide-react';
import { useInactivityLock } from '@/hooks/useInactivityLock';
import { useVaultStore } from '@/store/vaultStore';
import Sidebar from './Sidebar';
import ItemList from './ItemList';
import SettingsPanel from './SettingsPanel';
import ConflictModal from './ConflictModal';
import type { VaultCategory } from '@/lib/types';

export type ActiveView = 'all' | VaultCategory | 'settings';

const MOBILE_VIEW_TITLES: Record<ActiveView, string> = {
  all: 'All Credentials',
  posao: 'Posao',
  projekti: 'Projekti',
  licno: 'Lično',
  settings: 'Security & Settings',
};

interface Props {
  userEmail?: string | null;
  onSignOut?: () => void;
}

export default function VaultLayout({ userEmail, onSignOut }: Props) {
  // Activate wall-clock auto-lock & multi-tab sync
  useInactivityLock();

  const {
    saveError,
    clearSaveError,
    hasUnsavedChanges,
    syncStatus,
    syncMode,
    retrySave,
    legacyEnvelope,
    clearMigrationNotice,
    lock,
  } = useVaultStore();

  const [activeView, setActiveView] = useState<ActiveView>('all');
  const [search, setSearch] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const syncDotClass =
    syncStatus === 'conflict' || syncStatus === 'offline_local' || hasUnsavedChanges
      ? 'bg-amber-400'
      : syncStatus === 'saving'
        ? 'bg-vault-accent animate-pulse'
        : syncMode === 'cloud'
          ? 'bg-emerald-400'
          : 'bg-vault-muted';

  const syncTitle =
    syncStatus === 'saving'
      ? 'Encrypting & saving'
      : syncStatus === 'conflict'
        ? 'Sync conflict'
        : syncStatus === 'offline_local' || hasUnsavedChanges
          ? 'Unsynced local changes'
          : syncMode === 'cloud'
            ? 'Cloud synced'
            : 'Local vault';

  return (
    <div className="flex flex-col lg:flex-row h-[100dvh] bg-vault-bg overflow-hidden">
      {/* Mobile Top Bar */}
      <header className="lg:hidden flex items-center justify-between gap-3 px-4 py-3 border-b border-vault-border bg-vault-surface/95 backdrop-blur-md shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl bg-vault-elevated/80 border border-vault-border text-vault-soft hover:border-vault-accent/40 transition-colors shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
          <img
            src="/vault-icon.webp"
            alt="NMark Pass Vault"
            width={28}
            height={28}
            draggable={false}
            className="w-7 h-7 object-contain shrink-0 select-none"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-vault-soft truncate leading-tight">
              {MOBILE_VIEW_TITLES[activeView]}
            </p>
            <p className="text-[11px] text-vault-muted truncate leading-tight">
              NMark Pass Vault
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            title={syncTitle}
            aria-label={syncTitle}
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-vault-bg/80 border border-vault-border"
          >
            <span className={`w-2 h-2 rounded-full ${syncDotClass}`} />
          </span>
          <button
            type="button"
            onClick={() => lock()}
            aria-label="Lock Vault"
            title="Lock Vault"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl bg-red-950/40 border border-red-900/50 text-red-300 hover:bg-red-950/70 hover:text-red-200 transition-colors"
          >
            <Lock className="w-4 h-4" />
          </button>
        </div>
      </header>

      <Sidebar
        activeView={activeView}
        onViewChange={(v) => {
          setActiveView(v);
          setSearch('');
        }}
        userEmail={userEmail}
        onSignOut={onSignOut}
        mobileOpen={mobileNavOpen}
        onMobileClose={() => setMobileNavOpen(false)}
      />

      <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-vault-bg">
        {/* Legacy envelope notice */}
        {legacyEnvelope && (
          <div className="flex items-center justify-between gap-3 bg-vault-elevated/90 border-b border-vault-accent/35 px-4 sm:px-6 py-2.5 text-xs text-vault-soft">
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-vault-accent shrink-0" />
              <span className="leading-relaxed">
                This vault uses the legacy encrypted format. Saving an edit creates a v2 vault
                and preserves a v1 recovery snapshot in Settings.
              </span>
            </div>
            <button
              type="button"
              onClick={clearMigrationNotice}
              className="p-1.5 text-vault-muted hover:text-vault-soft rounded-lg transition-colors shrink-0"
              aria-label="Dismiss migration notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Save / Sync Error Banner */}
        {saveError && (
          <div
            role="alert"
            className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 bg-red-950/70 border-b border-red-800/60 px-4 sm:px-6 py-2.5 text-xs text-red-200"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span className="break-words">{saveError}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {hasUnsavedChanges && syncStatus !== 'conflict' && (
                <button
                  type="button"
                  onClick={() => void retrySave()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-900/70 hover:bg-red-800 text-red-100 font-medium transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={clearSaveError}
                className="p-1 text-red-300 hover:text-white rounded-lg transition-colors"
                aria-label="Dismiss error"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {activeView === 'settings' ? (
          <SettingsPanel />
        ) : (
          <ItemList
            activeView={activeView}
            search={search}
            onSearchChange={setSearch}
          />
        )}
      </main>

      <ConflictModal />
    </div>
  );
}
