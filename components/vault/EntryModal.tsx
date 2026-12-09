// ============================================================
// EntryModal — View / Edit / Create Vault Entry
// Features: tags chips, stable item ID + Client Hub deep-link
// copy, safe https/http URL launch, inline CSPRNG generator.
// ============================================================

'use client';

import { useState, useEffect } from 'react';
import type { VaultItem, VaultCategory } from '@/lib/types';
import {
  Eye,
  EyeOff,
  X,
  Trash2,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Link2,
  Tag,
  Briefcase,
  FolderKanban,
  User,
} from 'lucide-react';
import PasswordGenerator from './PasswordGenerator';
import { useClipboard } from '@/hooks/useClipboard';
import { getSafeExternalUrl, getVaultItemLink } from '@/lib/urlSafety';

interface Props {
  item: VaultItem | null;
  onSave: (item: VaultItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}

const CATEGORIES: VaultCategory[] = ['posao', 'projekti', 'licno'];
const CATEGORY_LABELS: Record<VaultCategory, string> = {
  posao: 'Posao',
  projekti: 'Projekti',
  licno: 'Lično',
};

const CATEGORY_ICONS: Record<VaultCategory, React.ReactNode> = {
  posao: <Briefcase className="w-3.5 h-3.5" />,
  projekti: <FolderKanban className="w-3.5 h-3.5" />,
  licno: <User className="w-3.5 h-3.5" />,
};

const EMPTY_ITEM: Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'> = {
  category: 'licno',
  title: '',
  username: '',
  password: '',
  url: '',
  notes: '',
  tags: [],
};

const INPUT_CLASS =
  'w-full min-h-[42px] bg-white/[0.035] border border-white/[0.10] hover:border-white/[0.18] rounded-[10px] px-3.5 py-2 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-400/80 focus:bg-white/[0.05] focus:ring-2 focus:ring-violet-500/20 text-sm transition-colors';

export default function EntryModal({ item, onSave, onDelete, onClose }: Props) {
  const isEdit = item !== null;
  const [form, setForm] = useState<Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'>>(
    item
      ? {
          category: item.category,
          title: item.title,
          username: item.username,
          password: item.password,
          url: item.url,
          notes: item.notes,
          tags: item.tags ?? [],
        }
      : { ...EMPTY_ITEM }
  );
  const [tagInput, setTagInput] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showGenerator, setShowGenerator] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const { copiedId, secondsLeft, copyToClipboard } = useClipboard();

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const set = <K extends keyof typeof form>(key: K, val: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const addTag = () => {
    const cleaned = tagInput.trim().toLowerCase().slice(0, 32);
    if (!cleaned) return;
    if (!form.tags.includes(cleaned) && form.tags.length < 10) {
      set('tags', [...form.tags, cleaned]);
    }
    setTagInput('');
  };

  const removeTag = (tag: string) => {
    set(
      'tags',
      form.tags.filter((t) => t !== tag)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setError('');

    if (form.url.trim() && !getSafeExternalUrl(form.url)) {
      setError('URL must start with https:// or http:// and be valid.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        id: item?.id ?? '',
        createdAt: item?.createdAt ?? '',
        updatedAt: '',
        ...form,
        title: form.title.trim(),
        url: form.url.trim(),
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!item) return;
    setError('');
    setSaving(true);
    try {
      await onDelete(item.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete entry.');
    } finally {
      setSaving(false);
    }
  };

  const safeHref = getSafeExternalUrl(form.url);
  const deepLinkUrl = item ? getVaultItemLink(item.id) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-modal-title"
    >
      <div className="bg-[#0d0d12] border border-white/[0.08] rounded-t-2xl sm:rounded-2xl w-full max-w-lg max-h-[92dvh] flex flex-col shadow-2xl shadow-black/80 overflow-hidden">
        {/* Sticky Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-white/[0.07] bg-[#0d0d12]">
          <div className="min-w-0">
            <h2 id="entry-modal-title" className="text-lg font-semibold tracking-[-0.02em] text-zinc-50 leading-tight">
              {isEdit ? 'Edit Credential' : 'New Credential'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5 truncate">
              {isEdit
                ? 'Changes are encrypted locally with AES-256-GCM before saving'
                : 'Stored encrypted in your private zero-knowledge vault'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] rounded-lg transition-colors shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form wraps scrollable body and sticky footer */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
            {/* Group 1: Credentials */}
            <div className="space-y-4">
              {/* Service / Title */}
              <div>
                <label
                  htmlFor="entry-title"
                  className="block text-[13px] font-medium text-zinc-300 mb-1.5"
                >
                  Service Name <span className="text-red-400">*</span>
                </label>
                <input
                  id="entry-title"
                  type="text"
                  value={form.title}
                  onChange={(e) => set('title', e.target.value)}
                  className={INPUT_CLASS}
                  placeholder="e.g. Cloudflare — Client Acme"
                  required
                  autoFocus
                />
              </div>

              {/* Category */}
              <div>
                <label className="block text-[13px] font-medium text-zinc-300 mb-1.5">
                  Category
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {CATEGORIES.map((cat) => {
                    const selected = form.category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => set('category', cat)}
                        className={`min-h-[40px] px-3 py-2 rounded-[10px] text-xs sm:text-sm font-medium transition-colors border inline-flex items-center justify-center gap-1.5 ${
                          selected
                            ? 'bg-white/[0.09] border-white/[0.18] text-zinc-50 font-semibold'
                            : 'bg-white/[0.025] border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:border-white/[0.15]'
                        }`}
                      >
                        <span className={selected ? 'text-violet-400' : 'text-zinc-500'}>
                          {CATEGORY_ICONS[cat]}
                        </span>
                        {CATEGORY_LABELS[cat]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Username */}
              <div>
                <label
                  htmlFor="entry-username"
                  className="block text-[13px] font-medium text-zinc-300 mb-1.5"
                >
                  Username / Email
                </label>
                <div className="flex gap-2">
                  <input
                    id="entry-username"
                    type="text"
                    value={form.username}
                    onChange={(e) => set('username', e.target.value)}
                    className={`flex-1 min-w-0 ${INPUT_CLASS}`}
                    placeholder="user@example.com"
                    autoComplete="off"
                  />
                  {form.username && (
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(form.username, 'modal-user', { autoClear: false })
                      }
                      className={`min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-[10px] border transition-colors shrink-0 ${
                        copiedId === 'modal-user'
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : 'bg-white/[0.035] border-white/[0.10] text-zinc-400 hover:text-zinc-100'
                      }`}
                      title="Copy username"
                      aria-label="Copy username"
                    >
                      {copiedId === 'modal-user' ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="entry-password"
                    className="block text-[13px] font-medium text-zinc-300"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowGenerator((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {showGenerator ? 'Hide Generator' : 'Generate'}
                  </button>
                </div>
                <div className="flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      id="entry-password"
                      type={showPw ? 'text' : 'password'}
                      value={form.password}
                      onChange={(e) => set('password', e.target.value)}
                      className={`${INPUT_CLASS} pr-11 font-mono`}
                      placeholder="Password"
                      autoComplete="new-password"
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
                  <button
                    type="button"
                    onClick={() => form.password && copyToClipboard(form.password, 'modal-pw')}
                    className={`min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-[10px] border transition-colors shrink-0 ${
                      copiedId === 'modal-pw'
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : 'bg-white/[0.035] border-white/[0.10] text-zinc-400 hover:text-zinc-100'
                    }`}
                    title={copiedId === 'modal-pw' ? `Clears in ${secondsLeft}s` : 'Copy password'}
                    aria-label="Copy password"
                  >
                    {copiedId === 'modal-pw' ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {showGenerator && (
                  <div className="mt-2.5">
                    <PasswordGenerator
                      onUse={(pw) => {
                        set('password', pw);
                        setShowGenerator(false);
                      }}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-white/[0.07]" />

            {/* Group 2: Details & Reference */}
            <div className="space-y-4">
              {/* Login URL */}
              <div>
                <label
                  htmlFor="entry-url"
                  className="block text-[13px] font-medium text-zinc-300 mb-1.5"
                >
                  Login URL
                </label>
                <div className="flex gap-2">
                  <input
                    id="entry-url"
                    type="url"
                    value={form.url}
                    onChange={(e) => set('url', e.target.value)}
                    className={`flex-1 min-w-0 ${INPUT_CLASS}`}
                    placeholder="https://dash.cloudflare.com"
                    autoComplete="off"
                  />
                  {safeHref && (
                    <a
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] min-w-[42px] rounded-[10px] bg-white/[0.035] border border-white/[0.10] text-violet-300 hover:bg-white/[0.08] transition-colors inline-flex items-center justify-center shrink-0"
                      title="Open login URL in new tab"
                      aria-label="Open login URL in new tab"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </div>

              {/* Tags */}
              <div>
                <label
                  htmlFor="entry-tags"
                  className="block text-[13px] font-medium text-zinc-300 mb-1.5"
                >
                  Tags
                </label>
                <div className="flex gap-2">
                  <input
                    id="entry-tags"
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addTag();
                      }
                    }}
                    className="flex-1 min-w-0 min-h-[40px] bg-white/[0.035] border border-white/[0.10] hover:border-white/[0.18] rounded-[10px] px-3.5 py-2 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-400/80 focus:bg-white/[0.05] focus:ring-2 focus:ring-violet-500/20 text-sm transition-colors"
                    placeholder="hosting, dns, client-acme (Enter to add)"
                  />
                  <button
                    type="button"
                    onClick={addTag}
                    className="min-h-[40px] px-3.5 text-xs font-medium bg-white/[0.06] hover:bg-white/[0.10] text-zinc-100 rounded-[10px] border border-white/[0.10] transition-colors shrink-0"
                  >
                    Add
                  </button>
                </div>
                {form.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {form.tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-mono bg-white/[0.05] border border-white/[0.10] text-zinc-200"
                      >
                        <Tag className="w-3 h-3 text-violet-400" />
                        {tag}
                        <button
                          type="button"
                          onClick={() => removeTag(tag)}
                          className="text-zinc-400 hover:text-red-300 ml-0.5"
                          aria-label={`Remove tag ${tag}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Notes */}
              <div>
                <label
                  htmlFor="entry-notes"
                  className="block text-[13px] font-medium text-zinc-300 mb-1.5"
                >
                  Notes
                </label>
                <textarea
                  id="entry-notes"
                  value={form.notes}
                  onChange={(e) => set('notes', e.target.value)}
                  rows={3}
                  className="w-full bg-white/[0.035] border border-white/[0.10] hover:border-white/[0.18] rounded-[10px] px-3.5 py-2.5 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-400/80 focus:bg-white/[0.05] focus:ring-2 focus:ring-violet-500/20 text-sm resize-y transition-colors"
                  placeholder="Recovery hints, account notes..."
                />
              </div>

              {/* Stable Entry ID & Client Hub Deep Link */}
              {isEdit && deepLinkUrl && (
                <div className="bg-[#07070a] border border-white/[0.08] rounded-[10px] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-400">
                      Stable Vault Item ID (Client Hub Reference)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(deepLinkUrl, 'modal-deeplink', { autoClear: false })
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200 transition-colors shrink-0"
                    >
                      {copiedId === 'modal-deeplink' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          Copied link
                        </>
                      ) : (
                        <>
                          <Link2 className="w-3.5 h-3.5" />
                          Copy Deep Link
                        </>
                      )}
                    </button>
                  </div>
                  <code className="block font-mono text-[11px] text-zinc-300 break-all">
                    {item.id}
                  </code>
                  <div className="text-[11px] text-zinc-500 flex flex-wrap gap-x-4 gap-y-0.5 pt-1.5 border-t border-white/[0.07]">
                    <span>Created: {new Date(item.createdAt).toLocaleString()}</span>
                    <span>Updated: {new Date(item.updatedAt).toLocaleString()}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Confirm delete dialog */}
            {confirmDelete && (
              <div className="bg-red-500/10 border border-red-500/25 rounded-[10px] p-4 space-y-3">
                <p className="text-sm text-red-200 font-medium">
                  Delete &quot;{item?.title}&quot;? This cannot be undone.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={saving}
                    className="flex-1 bg-red-600 hover:bg-red-500 text-white text-sm font-medium py-2 rounded-[10px] transition-colors"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="flex-1 bg-white/[0.06] hover:bg-white/[0.10] text-zinc-200 text-sm font-medium py-2 rounded-[10px] transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="bg-red-500/10 border border-red-500/25 text-red-200 text-sm rounded-[10px] px-4 py-2.5"
              >
                {error}
              </div>
            )}
          </div>

          {/* Sticky Footer Actions */}
          <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-white/[0.07] bg-[#0d0d12] flex items-center gap-2">
            {isEdit && !confirmDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-[10px] transition-colors"
                title="Delete entry"
                aria-label="Delete entry"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <div className="flex-1" />
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 text-sm font-medium text-zinc-400 hover:text-zinc-100 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded-[10px] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !form.title.trim()}
              className="min-h-[40px] px-5 py-2 text-sm font-medium text-[#09090b] bg-[#f4f2f8] hover:bg-white active:scale-[0.99] disabled:bg-white/[0.08] disabled:text-zinc-500 rounded-[10px] transition-all inline-flex items-center gap-2"
            >
              {saving && (
                <div className="w-4 h-4 border-2 border-[#09090b] border-t-transparent rounded-full animate-spin" />
              )}
              {isEdit ? 'Save Changes' : 'Add Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
