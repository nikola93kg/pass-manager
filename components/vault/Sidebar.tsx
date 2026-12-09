// ============================================================
// Sidebar — NMark Pass Vault Navigation, Sync Status, Lock
// Obsidian rail & mobile drawer matching AuthShell identity.
// ============================================================

'use client';

import { useEffect } from 'react';
import { useVaultStore } from '@/store/vaultStore';
import { exportVault, triggerDownload } from '@/lib/vaultService';
import {
  LayoutList,
  Briefcase,
  FolderKanban,
  User,
  Settings,
  Download,
  Lock,
  RefreshCw,
  LogOut,
  X,
} from 'lucide-react';
import type { ActiveView } from './VaultLayout';

interface Props {
  activeView: ActiveView;
  onViewChange: (v: ActiveView) => void;
  userEmail?: string | null;
  onSignOut?: () => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

type NavItem = {
  id: ActiveView;
  label: string;
  icon: React.ReactNode;
};

const NAV_ITEMS: NavItem[] = [
  { id: 'all', label: 'All Items', icon: <LayoutList className="w-4 h-4" /> },
  { id: 'posao', label: 'Posao', icon: <Briefcase className="w-4 h-4" /> },
  { id: 'projekti', label: 'Projekti', icon: <FolderKanban className="w-4 h-4" /> },
  { id: 'licno', label: 'Lično', icon: <User className="w-4 h-4" /> },
];

export default function Sidebar({
  activeView,
  onViewChange,
  userEmail,
  onSignOut,
  mobileOpen = false,
  onMobileClose,
}: Props) {
  const { lock, vault, syncMode, syncStatus, hasUnsavedChanges, revision, retrySave } =
    useVaultStore();
  const itemCount = vault?.items?.length ?? 0;

  useEffect(() => {
    if (!mobileOpen || !onMobileClose) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onMobileClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mobileOpen, onMobileClose]);

  const countFor = (cat: string) =>
    vault?.items?.filter((i) => i.category === cat).length ?? 0;

  const getCounts = (id: ActiveView) => {
    if (id === 'all') return itemCount;
    if (id === 'settings') return null;
    return countFor(id);
  };

  const handleExport = () => {
    const json = exportVault();
    if (!json) return;
    const filename = `nmark-vault-backup-${new Date().toISOString().split('T')[0]}.json`;
    triggerDownload(json, filename);
  };

  const selectView = (view: ActiveView) => {
    onViewChange(view);
    onMobileClose?.();
  };

  const renderSyncStatus = () => {
    if (syncStatus === 'saving') {
      return (
        <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-violet-300">
          <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
          <span className="truncate">Saving...</span>
        </div>
      );
    }
    if (syncStatus === 'conflict') {
      return (
        <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-amber-300">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" aria-hidden="true" />
          <span className="truncate font-mono tabular-nums">Conflict · #{revision}</span>
        </div>
      );
    }
    if (syncStatus === 'offline_local' || hasUnsavedChanges) {
      return (
        <button
          type="button"
          onClick={() => void retrySave()}
          className="mt-2 mx-auto flex items-center justify-center gap-1.5 text-[11px] text-amber-300 hover:text-amber-200 transition-colors"
          title="Click to retry sync"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" aria-hidden="true" />
          <span className="truncate">Unsynced · Retry</span>
        </button>
      );
    }
    if (syncMode === 'cloud') {
      return (
        <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
          <span className="truncate">
            Cloud synced · <span className="font-mono tabular-nums text-zinc-500">#{revision}</span>
          </span>
        </div>
      );
    }
    return (
      <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
        <span className="w-1.5 h-1.5 rounded-full bg-violet-400 shrink-0" aria-hidden="true" />
        <span className="truncate">
          Local vault · <span className="font-mono tabular-nums text-zinc-500">#{revision}</span>
        </span>
      </div>
    );
  };

  const renderRailContent = (isDrawer: boolean) => (
    <>
      {/* Top-Left Brand Header */}
      <div className="px-5 pt-5 pb-4 flex items-center justify-between gap-2">
        <img
          src="/nmark-logo.png"
          alt="NMark Designs"
          width={114}
          height={34}
          draggable={false}
          className="h-8 w-auto object-contain brightness-0 invert opacity-90 select-none"
        />
        {isDrawer && onMobileClose ? (
          <button
            type="button"
            onClick={onMobileClose}
            aria-label="Close navigation"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <span className="font-mono text-[11px] text-zinc-600">v2</span>
        )}
      </div>

      {/* Vault Identity Showcase with Large Vault Icon */}
      <div className="px-5 py-5 border-y border-white/[0.07] flex flex-col items-center text-center relative overflow-hidden">
        <div className="relative inline-flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute w-32 h-32 rounded-full bg-[#7c3aed]/25 blur-2xl pointer-events-none"
          />
          <img
            src="/vault-icon.webp"
            alt="NMark Pass Vault"
            width={112}
            height={112}
            draggable={false}
            className="relative w-28 h-28 object-contain drop-shadow-[0_14px_28px_rgba(124,58,237,0.36)] select-none"
          />
        </div>
        <div className="mt-2.5 w-full min-w-0">
          <p className="text-[15px] font-semibold text-zinc-100 tracking-[-0.02em] leading-tight">
            Pass Vault
          </p>
          <p className="text-xs text-zinc-500 truncate mt-0.5">
            {userEmail ?? 'Zero-Knowledge v2'}
          </p>
          {renderSyncStatus()}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3.5 py-4 space-y-5 overflow-y-auto" aria-label="Vault navigation">
        <div>
          <p className="px-3 pb-1.5 text-[11px] font-medium text-zinc-500">
            Vault
          </p>
          <div className="space-y-0.5">
            {NAV_ITEMS.map((item) => {
              const count = getCounts(item.id);
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectView(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                    active
                      ? 'bg-white/[0.08] text-zinc-50 font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                      : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
                  }`}
                >
                  <span className={active ? 'text-violet-400' : 'text-zinc-500'}>
                    {item.icon}
                  </span>
                  <span className="flex-1 truncate">{item.label}</span>
                  {count !== null && count > 0 && (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active ? 'text-zinc-300' : 'text-zinc-500'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="px-3 pb-1.5 text-[11px] font-medium text-zinc-500">
            Workspace
          </p>
          <button
            type="button"
            onClick={() => selectView('settings')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
              activeView === 'settings'
                ? 'bg-white/[0.08] text-zinc-50 font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
            }`}
          >
            <span className={activeView === 'settings' ? 'text-violet-400' : 'text-zinc-500'}>
              <Settings className="w-4 h-4" />
            </span>
            <span className="truncate">Security &amp; Settings</span>
          </button>
        </div>
      </nav>

      {/* Bottom Actions */}
      <div className="px-3.5 py-3.5 border-t border-white/[0.07] space-y-1 bg-[#07070a]">
        <button
          type="button"
          onClick={handleExport}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100 transition-colors text-left"
        >
          <Download className="w-4 h-4 text-zinc-400 shrink-0" />
          <span className="truncate">Export Encrypted Backup</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onMobileClose?.();
            lock();
          }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-red-300/90 hover:bg-red-500/10 hover:text-red-200 transition-colors text-left"
        >
          <Lock className="w-4 h-4 shrink-0" />
          <span className="truncate">Lock Vault</span>
        </button>
        {syncMode === 'cloud' && onSignOut && (
          <button
            type="button"
            onClick={() => {
              onMobileClose?.();
              onSignOut();
            }}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200 transition-colors text-left"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Sign Out Session</span>
          </button>
        )}
      </div>
    </>
  );

  return (
    <>
      {/* Desktop Rail */}
      <aside className="hidden lg:flex w-[272px] bg-[#07070a] border-r border-white/[0.07] flex-col shrink-0">
        {renderRailContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Vault navigation"
        >
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={onMobileClose}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#07070a] border-r border-white/[0.08] flex flex-col shadow-2xl shadow-black/80">
            {renderRailContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
