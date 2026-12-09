// ============================================================
// ItemList — Vault entries with search, tag filters, auto-hide
// password reveal, safe URL launch, and Client Hub deep linking.
// ============================================================

'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { useVaultStore } from '@/store/vaultStore';
import {
  Plus,
  Search,
  Globe,
  User,
  Copy,
  Eye,
  EyeOff,
  Check,
  Briefcase,
  FolderKanban,
  ExternalLink,
  Link2,
  Tag,
  AlertCircle,
  X,
  KeyRound,
} from 'lucide-react';
import type { VaultItem, VaultCategory } from '@/lib/types';
import type { ActiveView } from './VaultLayout';
import { useClipboard } from '@/hooks/useClipboard';
import {
  generateVaultItemId,
  getSafeExternalUrl,
  getVaultItemLink,
} from '@/lib/urlSafety';
import EntryModal from './EntryModal';

interface Props {
  activeView: ActiveView;
  search: string;
  onSearchChange: (v: string) => void;
}

const CATEGORY_ICONS: Record<VaultCategory, React.ReactNode> = {
  posao: <Briefcase className="w-3 h-3" />,
  projekti: <FolderKanban className="w-3 h-3" />,
  licno: <User className="w-3 h-3" />,
};

const CATEGORY_COLORS: Record<VaultCategory, string> = {
  posao: 'bg-vault-accent/15 text-vault-accent border border-vault-accent/30',
  projekti: 'bg-fuchsia-500/10 text-fuchsia-300 border border-fuchsia-500/25',
  licno: 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/25',
};

const CATEGORY_AVATAR_COLORS: Record<VaultCategory, string> = {
  posao: 'bg-vault-accent/15 border-vault-accent/30 text-vault-accent',
  projekti: 'bg-fuchsia-500/10 border-fuchsia-500/30 text-fuchsia-300',
  licno: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300',
};

const CATEGORY_LABELS: Record<VaultCategory, string> = {
  posao: 'Posao',
  projekti: 'Projekti',
  licno: 'Lično',
};

const VIEW_TITLES: Record<ActiveView, string> = {
  all: 'All Credentials',
  posao: 'Posao',
  projekti: 'Projekti',
  licno: 'Lično',
  settings: 'Settings',
};

function formatDisplayUrl(rawUrl: string): string {
  return rawUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export default function ItemList({ activeView, search, onSearchChange }: Props) {
  const {
    vault,
    addVaultItem,
    updateVaultItem,
    deleteVaultItem,
    pendingDeepLinkItemId,
    setPendingDeepLinkItemId,
  } = useVaultStore();
  const { copiedId, secondsLeft, copyToClipboard } = useClipboard();

  const [manualModalOpen, setModalOpen] = useState(false);
  const [manualSelection, setSelectedItem] = useState<VaultItem | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const revealTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const autoHideSeconds = vault?.settings?.autoHidePasswordSeconds ?? 30;

  const deepLinkedItem = pendingDeepLinkItemId
    ? vault?.items.find((item) => item.id === pendingDeepLinkItemId)
    : undefined;
  const deepLinkNotFoundId = deepLinkedItem ? null : pendingDeepLinkItemId;
  const selectedItem = manualModalOpen ? manualSelection : deepLinkedItem ?? null;
  const modalOpen = manualModalOpen || Boolean(deepLinkedItem);

  const closeModal = () => {
    setPendingDeepLinkItemId(null);
    setModalOpen(false);
  };

  // Clean up reveal auto-hide timers on unmount
  useEffect(() => {
    const timers = revealTimersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const item of vault?.items ?? []) {
      for (const tag of item.tags ?? []) {
        set.add(tag);
      }
    }
    return Array.from(set).sort();
  }, [vault?.items]);

  const filtered = useMemo(() => {
    const items = vault?.items ?? [];
    let list = items;
    if (activeView !== 'all') {
      list = list.filter((i) => i.category === activeView);
    }
    if (selectedTag) {
      list = list.filter((i) => (i.tags ?? []).includes(selectedTag));
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          i.username.toLowerCase().includes(q) ||
          i.url.toLowerCase().includes(q) ||
          i.id.toLowerCase().includes(q) ||
          (i.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    }
    return list;
  }, [vault?.items, activeView, selectedTag, search]);

  const toggleReveal = (id: string) => {
    const timers = revealTimersRef.current;
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        const existing = timers.get(id);
        if (existing) {
          clearTimeout(existing);
          timers.delete(id);
        }
      } else {
        next.add(id);
        const existing = timers.get(id);
        if (existing) clearTimeout(existing);
        const timeout = setTimeout(() => {
          setRevealedIds((cur) => {
            const updated = new Set(cur);
            updated.delete(id);
            return updated;
          });
          timers.delete(id);
        }, autoHideSeconds * 1000);
        timers.set(id, timeout);
      }
      return next;
    });
  };

  const openCreate = () => {
    setSelectedItem(null);
    setModalOpen(true);
  };

  const openEdit = (item: VaultItem) => {
    setSelectedItem(item);
    setModalOpen(true);
  };

  const handleSave = async (item: VaultItem) => {
    if (selectedItem) {
      await updateVaultItem({ ...item, updatedAt: new Date().toISOString() });
    } else {
      await addVaultItem({
        ...item,
        id: generateVaultItemId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
    closeModal();
  };

  const handleDelete = async (id: string) => {
    await deleteVaultItem(id);
    closeModal();
  };

  const hasFilters = Boolean(search.trim() || selectedTag);

  return (
    <div className="flex flex-col h-full">
      {/* Header Toolbar */}
      <div className="px-4 sm:px-6 py-4 border-b border-vault-border bg-vault-surface/50 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h2 className="text-lg font-semibold text-vault-soft tracking-tight truncate">
                {VIEW_TITLES[activeView]}
              </h2>
              <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded-full bg-vault-elevated border border-vault-border text-vault-muted shrink-0">
                {filtered.length} {filtered.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <button
              type="button"
              onClick={openCreate}
              className="md:hidden inline-flex items-center gap-1.5 bg-vault-accent hover:bg-vault-accent-hover text-vault-bg text-sm font-semibold px-3.5 py-2 rounded-xl transition-colors shrink-0 shadow-sm shadow-vault-accent/20"
            >
              <Plus className="w-4 h-4" />
              Add Entry
            </button>
          </div>

          <div className="flex-1 relative md:mx-2">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-vault-muted pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              aria-label="Search vault entries"
              placeholder="Search service, username, URL, tag, or ID..."
              className="w-full h-10 bg-vault-bg border border-vault-border rounded-xl pl-10 pr-9 text-sm text-vault-soft placeholder-vault-muted/60 focus:outline-none focus:border-vault-accent focus:ring-1 focus:ring-vault-accent transition-colors"
            />
            {search.length > 0 && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-vault-muted hover:text-vault-soft hover:bg-vault-elevated transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="hidden md:inline-flex items-center gap-1.5 bg-vault-accent hover:bg-vault-accent-hover text-vault-bg text-sm font-semibold px-4 h-10 rounded-xl transition-colors shrink-0 shadow-sm shadow-vault-accent/20"
          >
            <Plus className="w-4 h-4" />
            Add Entry
          </button>
        </div>
      </div>

      {/* Deep-Link Not Found Alert */}
      {deepLinkNotFoundId && (
        <div className="px-4 sm:px-6 pt-3">
          <div className="max-w-5xl mx-auto bg-amber-950/40 border border-amber-600/40 rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="truncate">
                Vault entry{' '}
                <code className="font-mono text-amber-300">{deepLinkNotFoundId}</code> was
                not found in this vault.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPendingDeepLinkItemId(null)}
              className="p-1 hover:text-white rounded-lg transition-colors shrink-0"
              aria-label="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Tag Filter Bar */}
      {allTags.length > 0 && (
        <div className="px-4 sm:px-6 py-2.5 border-b border-vault-border/70 bg-vault-bg/60">
          <div className="max-w-5xl mx-auto flex items-center gap-2 overflow-x-auto pb-0.5">
            <span className="text-xs font-medium text-vault-muted shrink-0">
              Tags:
            </span>
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className={`px-3 py-1 rounded-full text-xs transition-colors shrink-0 border ${
                selectedTag === null
                  ? 'bg-vault-accent text-vault-bg border-vault-accent font-semibold'
                  : 'bg-vault-surface text-vault-muted hover:text-vault-soft border-vault-border'
              }`}
            >
              All
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                className={`px-3 py-1 rounded-full text-xs transition-colors shrink-0 inline-flex items-center gap-1 border ${
                  selectedTag === tag
                    ? 'bg-vault-accent text-vault-bg border-vault-accent font-semibold'
                    : 'bg-vault-surface text-vault-muted hover:text-vault-soft border-vault-border'
                }`}
              >
                <Tag className="w-3 h-3" />
                {tag}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Entry List */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
        <div className="max-w-5xl mx-auto h-full">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center min-h-[320px] h-full text-center px-4 py-12">
              <div className="max-w-sm w-full bg-vault-surface/70 border border-vault-border rounded-2xl p-6 space-y-4">
                <div className="w-12 h-12 mx-auto bg-vault-elevated border border-vault-border rounded-xl flex items-center justify-center">
                  {hasFilters ? (
                    <Search className="w-5 h-5 text-vault-accent" />
                  ) : (
                    <KeyRound className="w-5 h-5 text-vault-accent" />
                  )}
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-vault-soft">
                    {hasFilters ? 'No matching entries' : 'No credentials yet'}
                  </h3>
                  <p className="text-xs text-vault-muted leading-relaxed">
                    {hasFilters
                      ? 'No credentials match your current search or tag filter.'
                      : 'Add your first credential to encrypt and store it in this vault.'}
                  </p>
                </div>
                {hasFilters ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSearchChange('');
                      setSelectedTag(null);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-vault-elevated hover:bg-vault-border border border-vault-border text-xs font-medium text-vault-soft transition-colors"
                  >
                    Clear filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openCreate}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-vault-accent hover:bg-vault-accent-hover text-xs font-semibold text-vault-bg transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    Add Entry
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 pb-6">
              {filtered.map((item) => {
                const isRevealed = revealedIds.has(item.id);
                const isCopied = copiedId === item.id;
                const isUserCopied = copiedId === `user-${item.id}`;
                const isLinkCopied = copiedId === `link-${item.id}`;
                const safeUrl = getSafeExternalUrl(item.url);

                return (
                  <div
                    key={item.id}
                    className="group bg-vault-surface hover:bg-vault-elevated/75 border border-vault-border hover:border-vault-accent/40 rounded-2xl p-4 cursor-pointer transition-colors"
                    onClick={() => openEdit(item)}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        {/* Category-tinted Avatar Monogram */}
                        <div
                          className={`w-10 h-10 border rounded-xl flex items-center justify-center shrink-0 font-semibold text-sm uppercase ${
                            CATEGORY_AVATAR_COLORS[item.category]
                          }`}
                        >
                          {item.title.slice(0, 1) || <Globe className="w-4 h-4" />}
                        </div>

                        {/* Main info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <p className="font-semibold text-vault-soft text-[15px] leading-snug truncate">
                              {item.title}
                            </p>
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-full inline-flex items-center gap-1 shrink-0 font-medium ${
                                CATEGORY_COLORS[item.category]
                              }`}
                            >
                              {CATEGORY_ICONS[item.category]}
                              {CATEGORY_LABELS[item.category]}
                            </span>
                          </div>

                          <div className="space-y-0.5">
                            {item.username && (
                              <p className="text-xs text-vault-muted truncate flex items-center gap-1.5">
                                <User className="w-3.5 h-3.5 shrink-0 text-vault-muted/80" />
                                <span className="truncate">{item.username}</span>
                              </p>
                            )}

                            {item.url && (
                              <p className="text-xs text-vault-muted/75 truncate flex items-center gap-1.5">
                                <Globe className="w-3.5 h-3.5 shrink-0 text-vault-muted/65" />
                                <span className="truncate">{formatDisplayUrl(item.url)}</span>
                              </p>
                            )}
                          </div>

                          {(item.tags ?? []).length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-2.5">
                              {(item.tags ?? []).map((t) => (
                                <span
                                  key={t}
                                  className="text-[11px] px-2 py-0.5 rounded-full bg-vault-bg/85 border border-vault-border text-vault-muted"
                                >
                                  #{t}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Quick Actions */}
                      <div
                        className="flex items-center justify-end sm:justify-start gap-1 mt-1 pt-2.5 border-t border-vault-border/60 sm:mt-0 sm:pt-0 sm:border-t-0 sm:opacity-75 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {item.username && (
                          <button
                            type="button"
                            title={isUserCopied ? 'Username copied' : 'Copy username'}
                            aria-label="Copy username"
                            onClick={() =>
                              copyToClipboard(item.username, `user-${item.id}`, {
                                autoClear: false,
                              })
                            }
                            className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl transition-colors ${
                              isUserCopied
                                ? 'text-emerald-400 bg-emerald-950/40'
                                : 'text-vault-muted hover:text-vault-soft hover:bg-vault-bg/80'
                            }`}
                          >
                            {isUserCopied ? (
                              <Check className="w-4 h-4" />
                            ) : (
                              <User className="w-4 h-4" />
                            )}
                          </button>
                        )}
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open login URL"
                            aria-label="Open login URL"
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-vault-muted hover:text-vault-accent hover:bg-vault-bg/80 rounded-xl transition-colors"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        )}
                        <button
                          type="button"
                          title={
                            isLinkCopied ? 'Deep link copied' : 'Copy Client Hub deep link'
                          }
                          aria-label="Copy Client Hub deep link"
                          onClick={() =>
                            copyToClipboard(
                              getVaultItemLink(item.id),
                              `link-${item.id}`,
                              { autoClear: false }
                            )
                          }
                          className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl transition-colors ${
                            isLinkCopied
                              ? 'text-emerald-400 bg-emerald-950/40'
                              : 'text-vault-muted hover:text-vault-accent hover:bg-vault-bg/80'
                          }`}
                        >
                          {isLinkCopied ? (
                            <Check className="w-4 h-4" />
                          ) : (
                            <Link2 className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          title={
                            isRevealed
                              ? 'Hide password'
                              : `Reveal password (auto-hides in ${autoHideSeconds}s)`
                          }
                          aria-label={isRevealed ? 'Hide password' : 'Reveal password'}
                          onClick={() => toggleReveal(item.id)}
                          className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl transition-colors ${
                            isRevealed
                              ? 'text-vault-accent bg-vault-accent/15'
                              : 'text-vault-muted hover:text-vault-soft hover:bg-vault-bg/80'
                          }`}
                        >
                          {isRevealed ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          title={isCopied ? `Clears in ${secondsLeft}s` : 'Copy password'}
                          aria-label="Copy password"
                          onClick={() => copyToClipboard(item.password, item.id)}
                          className={`min-h-[36px] px-2.5 inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition-colors ${
                            isCopied
                              ? 'text-emerald-300 bg-emerald-950/50 border border-emerald-700/50'
                              : 'text-vault-soft bg-vault-bg/80 hover:bg-vault-accent hover:text-vault-bg border border-vault-border'
                          }`}
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span className="hidden md:inline">
                            {isCopied ? `${secondsLeft}s` : 'Copy'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Revealed password */}
                    {isRevealed && (
                      <div
                        className="mt-3 sm:ml-[52px] font-mono text-[13px] tracking-wide bg-vault-bg text-emerald-300 px-3.5 py-2.5 rounded-xl border border-vault-border break-all flex flex-wrap items-center justify-between gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="select-all">{item.password || '(empty)'}</span>
                        <span className="text-[11px] font-sans text-vault-muted bg-vault-surface px-2 py-0.5 rounded-full border border-vault-border shrink-0">
                          Auto-hides in {autoHideSeconds}s
                        </span>
                      </div>
                    )}

                    {/* Copy countdown */}
                    {isCopied && (
                      <div className="mt-2 sm:ml-[52px] text-xs text-emerald-400">
                        Copied password · Best-effort clipboard clear in {secondsLeft}s
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Entry modal */}
      {modalOpen && (
        <EntryModal
          item={selectedItem}
          onSave={handleSave}
          onDelete={handleDelete}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
