// ============================================================
// Sidebar — NMark Pass Vault Navigation, Sync Status, Lock
// Supports fixed desktop rail and slide-over mobile drawer.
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
  Cloud,
  CloudOff,
  HardDrive,
  AlertTriangle,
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

  const renderSyncBadge = () => {
    if (syncStatus === 'saving') {
      return (
        <div className="flex items-center gap-2 text-xs text-vault-accent">
          <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span className="truncate">Encrypting &amp; saving...</span>
        </div>
      );
    }
    if (syncStatus === 'conflict') {
      return (
        <div className="flex items-center gap-2 text-xs text-amber-300">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate font-mono tabular-nums">Sync conflict · rev #{revision}</span>
        </div>
      );
    }
    if (syncStatus === 'offline_local' || hasUnsavedChanges) {
      return (
        <button
          type="button"
          onClick={() => void retrySave()}
          className="w-full flex items-center gap-2 text-xs text-amber-300 hover:text-amber-200 text-left transition-colors"
          title="Click to retry sync"
        >
          <CloudOff className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Unsynced local · Retry</span>
        </button>
      );
    }
    if (syncMode === 'cloud') {
      return (
        <div className="flex items-center gap-2 text-xs text-emerald-300">
          <Cloud className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            Cloud synced · <span className="font-mono tabular-nums">rev #{revision}</span>
          </span>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-2 text-xs text-vault-muted">
        <HardDrive className="w-3.5 h-3.5 text-vault-accent shrink-0" />
        <span className="truncate">
          Local vault · <span className="font-mono tabular-nums">rev #{revision}</span>
        </span>
      </div>
    );
  };

  const renderRailContent = (isDrawer: boolean) => (
    <>
      {/* Brand Header */}
      <div className="px-4 py-4 border-b border-vault-border flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/vault-icon.webp"
            alt="NMark Pass Vault"
            width={36}
            height={36}
            draggable={false}
            className="w-9 h-9 object-contain shrink-0 drop-shadow-[0_6px_14px_rgba(124,58,237,0.25)] select-none"
          />
          <div className="min-w-0">
            <span className="font-semibold text-vault-soft text-sm block leading-tight tracking-tight">
              NMark Pass Vault
            </span>
            <span className="text-[11px] text-vault-muted block truncate mt-0.5">
              {userEmail ?? 'Zero-Knowledge v2'}
            </span>
          </div>
        </div>

        {isDrawer && onMobileClose && (
          <button
            type="button"
            onClick={onMobileClose}
            aria-label="Close navigation"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-vault-muted hover:text-vault-soft hover:bg-vault-elevated transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Sync Status Pill */}
      <div className="mx-3 mt-3 px-3 py-2 rounded-xl bg-vault-bg/70 border border-vault-border/80">
        {renderSyncBadge()}
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto" aria-label="Vault navigation">
        <div>
          <p className="px-2.5 pb-1.5 text-[11px] font-medium text-vault-muted/80">
            Vault
          </p>
          <div className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const count = getCounts(item.id);
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectView(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors text-left border ${
                    active
                      ? 'bg-vault-accent/15 text-vault-soft border-vault-accent/30 font-semibold'
                      : 'border-transparent text-vault-muted hover:bg-vault-elevated/80 hover:text-vault-soft font-medium'
                  }`}
                >
                  <span className={active ? 'text-vault-accent' : 'text-vault-muted'}>
                    {item.icon}
                  </span>
                  <span className="flex-1 truncate">{item.label}</span>
                  {count !== null && count > 0 && (
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-mono tabular-nums ${
                        active
                          ? 'bg-vault-accent/20 text-vault-soft'
                          : 'bg-vault-elevated text-vault-muted'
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
          <p className="px-2.5 pb-1.5 text-[11px] font-medium text-vault-muted/80">
            Workspace
          </p>
          <button
            type="button"
            onClick={() => selectView('settings')}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors text-left border ${
              activeView === 'settings'
                ? 'bg-vault-accent/15 text-vault-soft border-vault-accent/30 font-semibold'
                : 'border-transparent text-vault-muted hover:bg-vault-elevated/80 hover:text-vault-soft font-medium'
            }`}
          >
            <span className={activeView === 'settings' ? 'text-vault-accent' : 'text-vault-muted'}>
              <Settings className="w-4 h-4" />
            </span>
            <span className="truncate">Security &amp; Settings</span>
          </button>
        </div>
      </nav>

      {/* Bottom Actions */}
      <div className="px-3 py-3 border-t border-vault-border space-y-1 bg-vault-surface">
        <button
          type="button"
          onClick={handleExport}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-vault-muted hover:bg-vault-elevated hover:text-vault-soft transition-colors text-left"
        >
          <Download className="w-4 h-4 text-vault-accent shrink-0" />
          <span className="truncate">Export Encrypted Backup</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onMobileClose?.();
            lock();
          }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-red-300 hover:bg-red-950/50 hover:text-red-200 transition-colors text-left"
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
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-vault-muted hover:bg-vault-elevated hover:text-vault-soft transition-colors text-left"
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
      <aside className="hidden lg:flex w-64 bg-vault-surface border-r border-vault-border flex-col shrink-0">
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
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onMobileClose}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-vault-surface border-r border-vault-border flex flex-col shadow-2xl shadow-black/70">
            {renderRailContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
