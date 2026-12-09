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
        ? 'bg-violet-400 animate-pulse'
        : syncMode === 'cloud'
          ? 'bg-emerald-400'
          : 'bg-zinc-400';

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
    <div className="flex flex-col lg:flex-row h-[100dvh] bg-[#0c0c10] text-zinc-100 overflow-hidden">
      {/* Mobile Top Bar */}
      <header className="lg:hidden flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.07] bg-[#07070a]/95 backdrop-blur-md shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg bg-white/[0.04] border border-white/[0.08] text-zinc-200 hover:border-white/[0.16] transition-colors shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
          <img
            src="/vault-icon.webp"
            alt="NMark Pass Vault"
            width={44}
            height={44}
            draggable={false}
            className="w-11 h-11 object-contain shrink-0 drop-shadow-[0_6px_14px_rgba(124,58,237,0.34)] select-none"
          />
          <div className="min-w-0">
            <img
              src="/nmark-logo.png"
              alt="NMark Designs"
              width={86}
              height={24}
              draggable={false}
              className="h-5 w-auto object-contain brightness-0 invert opacity-90 select-none"
            />
            <p className="text-[11px] text-zinc-400 truncate leading-tight mt-0.5">
              {MOBILE_VIEW_TITLES[activeView]}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            title={syncTitle}
            aria-label={syncTitle}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/[0.03] border border-white/[0.07]"
          >
            <span className={`w-2 h-2 rounded-full ${syncDotClass}`} />
          </span>
          <button
            type="button"
            onClick={() => lock()}
            aria-label="Lock Vault"
            title="Lock Vault"
            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg bg-red-500/10 border border-red-500/25 text-red-300 hover:bg-red-500/20 hover:text-red-200 transition-colors"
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

      <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#0c0c10]">
        {/* Legacy envelope notice */}
        {legacyEnvelope && (
          <div className="flex items-center justify-between gap-3 bg-violet-500/[0.08] border-b border-violet-400/25 px-4 sm:px-6 py-2.5 text-xs text-zinc-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-violet-300 shrink-0" />
              <span className="leading-relaxed">
                This vault uses the legacy encrypted format. Saving an edit creates a v2 vault
                and preserves a v1 recovery snapshot in Settings.
              </span>
            </div>
            <button
              type="button"
              onClick={clearMigrationNotice}
              className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-lg transition-colors shrink-0"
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
            className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 bg-red-500/10 border-b border-red-500/25 px-4 sm:px-6 py-2.5 text-xs text-red-200"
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
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-100 font-medium transition-colors"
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
