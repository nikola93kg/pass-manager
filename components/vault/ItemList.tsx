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
  ExternalLink,
  Link2,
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

const CATEGORY_DOTS: Record<VaultCategory, string> = {
  posao: 'bg-violet-400',
  projekti: 'bg-fuchsia-400',
  licno: 'bg-emerald-400',
};

const CATEGORY_AVATAR_COLORS: Record<VaultCategory, string> = {
  posao: 'bg-violet-500/12 border-violet-400/25 text-violet-300',
  projekti: 'bg-fuchsia-500/12 border-fuchsia-400/25 text-fuchsia-300',
  licno: 'bg-emerald-500/12 border-emerald-400/25 text-emerald-300',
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
      <div className="px-4 sm:px-6 py-4 border-b border-white/[0.07] bg-[#0c0c10]/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h2 className="text-lg font-semibold text-zinc-50 tracking-[-0.02em] truncate">
                {VIEW_TITLES[activeView]}
              </h2>
              <span className="text-xs font-mono tabular-nums text-zinc-500 shrink-0">
                {filtered.length} {filtered.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <button
              type="button"
              onClick={openCreate}
              className="md:hidden inline-flex items-center gap-1.5 bg-[#f4f2f8] hover:bg-white active:scale-[0.99] text-[#09090b] text-sm font-medium px-3.5 h-9 rounded-[10px] transition-all shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add Entry
            </button>
          </div>

          <div className="flex-1 relative md:mx-3">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              aria-label="Search vault entries"
              placeholder="Search service, username, URL, tag, or ID..."
              className="w-full h-10 bg-white/[0.035] border border-white/[0.09] hover:border-white/[0.16] rounded-[10px] pl-10 pr-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-400/70 focus:bg-white/[0.05] focus:ring-2 focus:ring-violet-500/20 transition-colors"
            />
            {search.length > 0 && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openCreate}
            className="hidden md:inline-flex items-center gap-1.5 bg-[#f4f2f8] hover:bg-white active:scale-[0.99] text-[#09090b] text-sm font-medium px-4 h-10 rounded-[10px] transition-all shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Entry
          </button>
        </div>
      </div>

      {/* Deep-Link Not Found Alert */}
      {deepLinkNotFoundId && (
        <div className="px-4 sm:px-6 pt-3">
          <div className="max-w-5xl mx-auto bg-amber-500/10 border border-amber-500/25 rounded-[10px] px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-amber-200">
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
              className="p-1 hover:text-white rounded-md transition-colors shrink-0"
              aria-label="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Tag Filter Strip */}
      {allTags.length > 0 && (
        <div className="px-4 sm:px-6 py-2.5 border-b border-white/[0.06] bg-[#0a0a0e]">
          <div className="max-w-5xl mx-auto flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="text-xs font-medium text-zinc-500 mr-1 shrink-0">
              Tags:
            </span>
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className={`px-2.5 py-1 rounded-md text-xs transition-colors shrink-0 border ${
                selectedTag === null
                  ? 'bg-white/[0.10] text-zinc-100 border-white/[0.14] font-medium'
                  : 'border-transparent text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.04]'
              }`}
            >
              All
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors shrink-0 border ${
                  selectedTag === tag
                    ? 'bg-white/[0.10] text-zinc-100 border-white/[0.14] font-medium'
                    : 'border-transparent text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.04]'
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Credential Ledger */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-5xl mx-auto h-full">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center min-h-[320px] h-full text-center px-4 py-12">
              <div className="max-w-sm w-full bg-[#0d0d12] border border-white/[0.07] rounded-xl p-6 space-y-4">
                <div className="w-11 h-11 mx-auto bg-white/[0.04] border border-white/[0.08] rounded-lg flex items-center justify-center">
                  {hasFilters ? (
                    <Search className="w-5 h-5 text-violet-400" />
                  ) : (
                    <KeyRound className="w-5 h-5 text-violet-400" />
                  )}
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-medium text-zinc-100">
                    {hasFilters ? 'No matching entries' : 'No credentials yet'}
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">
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
                    className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-[10px] bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.10] text-xs font-medium text-zinc-100 transition-colors"
                  >
                    Clear filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openCreate}
                    className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-[10px] bg-[#f4f2f8] hover:bg-white text-xs font-medium text-[#09090b] transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    Add Entry
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-white/[0.07] bg-[#0d0d12] divide-y divide-white/[0.06] overflow-hidden mb-6">
              {filtered.map((item) => {
                const isRevealed = revealedIds.has(item.id);
                const isCopied = copiedId === item.id;
                const isUserCopied = copiedId === `user-${item.id}`;
                const isLinkCopied = copiedId === `link-${item.id}`;
                const safeUrl = getSafeExternalUrl(item.url);

                return (
                  <div
                    key={item.id}
                    className="group px-4 sm:px-5 py-3.5 hover:bg-white/[0.03] cursor-pointer transition-colors"
                    onClick={() => openEdit(item)}
                  >
                    <div className="flex flex-col md:grid md:grid-cols-[minmax(0,1.35fr)_minmax(0,1.15fr)_auto] md:items-center md:gap-5">
                      {/* Column 1: Service Identity */}
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div
                          className={`w-9 h-9 border rounded-lg flex items-center justify-center shrink-0 font-semibold text-xs uppercase ${
                            CATEGORY_AVATAR_COLORS[item.category]
                          }`}
                        >
                          {item.title.slice(0, 1) || <Globe className="w-4 h-4" />}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <p className="font-medium text-zinc-100 text-sm leading-snug truncate">
                              {item.title}
                            </p>
                            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400 shrink-0">
                              <span
                                aria-hidden="true"
                                className={`w-1.5 h-1.5 rounded-full ${CATEGORY_DOTS[item.category]}`}
                              />
                              {CATEGORY_LABELS[item.category]}
                            </span>
                          </div>

                          {(item.tags ?? []).length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {(item.tags ?? []).map((t) => (
                                <span
                                  key={t}
                                  className="rounded bg-white/[0.04] px-1.5 py-0.5 text-[11px] font-mono text-zinc-500"
                                >
                                  #{t}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Column 2: Username & Domain */}
                      <div className="min-w-0 mt-2 pl-[50px] md:mt-0 md:pl-0">
                        {item.username ? (
                          <p className="text-[13px] text-zinc-300 truncate">
                            {item.username}
                          </p>
                        ) : (
                          <p className="text-[13px] text-zinc-600 truncate">—</p>
                        )}
                        {item.url && (
                          <p className="text-xs text-zinc-500 truncate mt-0.5">
                            {formatDisplayUrl(item.url)}
                          </p>
                        )}
                      </div>

                      {/* Column 3: Quick Actions */}
                      <div
                        className="flex items-center justify-end gap-1 mt-3 pt-2.5 border-t border-white/[0.06] md:mt-0 md:pt-0 md:border-t-0 md:opacity-80 md:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0"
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
                            className={`min-h-[36px] min-w-[36px] md:min-h-[34px] md:min-w-[34px] inline-flex items-center justify-center rounded-lg transition-colors ${
                              isUserCopied
                                ? 'text-emerald-400 bg-emerald-500/10'
                                : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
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
                            className="min-h-[36px] min-w-[36px] md:min-h-[34px] md:min-w-[34px] inline-flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] rounded-lg transition-colors"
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
                          className={`min-h-[36px] min-w-[36px] md:min-h-[34px] md:min-w-[34px] inline-flex items-center justify-center rounded-lg transition-colors ${
                            isLinkCopied
                              ? 'text-emerald-400 bg-emerald-500/10'
                              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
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
                          className={`min-h-[36px] min-w-[36px] md:min-h-[34px] md:min-w-[34px] inline-flex items-center justify-center rounded-lg transition-colors ${
                            isRevealed
                              ? 'text-violet-300 bg-violet-500/15'
                              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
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
                          className={`h-9 md:h-8 px-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${
                            isCopied
                              ? 'text-emerald-300 bg-emerald-500/15 border border-emerald-500/30'
                              : 'text-zinc-200 bg-white/[0.05] hover:bg-[#f4f2f8] hover:text-[#09090b] border border-white/[0.08]'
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
                        className="mt-3 md:ml-[50px] font-mono text-[13px] tracking-wide bg-[#07070a] text-emerald-300 px-3.5 py-2.5 rounded-lg border border-white/[0.08] break-all flex flex-wrap items-center justify-between gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="select-all">{item.password || '(empty)'}</span>
                        <span className="text-[11px] font-sans text-zinc-500 shrink-0">
                          Auto-hides in {autoHideSeconds}s
                        </span>
                      </div>
                    )}

                    {/* Copy countdown */}
                    {isCopied && (
                      <div className="mt-2 md:ml-[50px] text-xs text-emerald-400">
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
