// ============================================================
// PasswordGenerator — Inline CSPRNG password generator widget
// Uses crypto.getRandomValues exclusively with rejection sampling.
// ============================================================

'use client';

import { useState, useCallback } from 'react';
import { generatePassword } from '@/lib/passwordGenerator';
import { RefreshCw, Copy, Check, ArrowRight } from 'lucide-react';
import type { PasswordGenOptions } from '@/lib/types';
import { useClipboard } from '@/hooks/useClipboard';

interface Props {
  onUse: (password: string) => void;
}

const DEFAULTS: PasswordGenOptions = {
  length: 24,
  uppercase: true,
  lowercase: true,
  digits: true,
  symbols: true,
};

export default function PasswordGenerator({ onUse }: Props) {
  const [options, setOptions] = useState<PasswordGenOptions>(DEFAULTS);
  const [generated, setGenerated] = useState('');
  const [error, setError] = useState('');
  const { copiedId, secondsLeft, copyToClipboard } = useClipboard();

  const generate = useCallback(() => {
    setError('');
    try {
      const pw = generatePassword(options);
      setGenerated(pw);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Generation failed.';
      setError(msg);
    }
  }, [options]);

  const toggle = (
    key: keyof Pick<PasswordGenOptions, 'uppercase' | 'lowercase' | 'digits' | 'symbols'>
  ) => {
    setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
    setGenerated('');
  };

  const setLength = (val: number) => {
    setOptions((prev) => ({ ...prev, length: Math.min(128, Math.max(8, val)) }));
    setGenerated('');
  };

  return (
    <div className="bg-[#07070a] border border-white/[0.08] rounded-[10px] p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-zinc-200">
          Password Generator
        </p>
        <span className="text-[11px] font-mono tabular-nums text-zinc-400">
          {options.length} chars
        </span>
      </div>

      <div className="flex items-center gap-3">
        <label htmlFor="pw-gen-length" className="text-xs text-zinc-400 shrink-0">
          Length
        </label>
        <input
          id="pw-gen-length"
          type="range"
          min={8}
          max={128}
          value={options.length}
          onChange={(e) => setLength(Number(e.target.value))}
          className="flex-1 accent-violet-400"
        />
      </div>

      <div className="grid grid-cols-4 gap-2">
        {(
          [
            { key: 'uppercase', label: 'A–Z' },
            { key: 'lowercase', label: 'a–z' },
            { key: 'digits', label: '0–9' },
            { key: 'symbols', label: '!@#' },
          ] as const
        ).map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => toggle(key)}
            className={`min-h-[36px] px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
              options[key]
                ? 'bg-white/[0.09] border-white/[0.18] text-zinc-100 font-semibold'
                : 'bg-white/[0.02] border-white/[0.08] text-zinc-400 hover:text-zinc-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {generated && (
        <div className="flex items-center gap-2">
          <code className="flex-1 min-w-0 bg-white/[0.035] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-emerald-300 break-all select-all">
            {generated}
          </code>
          <button
            type="button"
            onClick={() => copyToClipboard(generated, 'gen')}
            className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border transition-colors shrink-0 ${
              copiedId === 'gen'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-white/[0.035] border-white/[0.08] text-zinc-400 hover:text-zinc-100'
            }`}
            title={copiedId === 'gen' ? `Clears in ${secondsLeft}s` : 'Copy'}
            aria-label="Copy generated password"
          >
            {copiedId === 'gen' ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      )}

      {error && <p className="text-xs text-red-400">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={generate}
          className="min-h-[36px] inline-flex items-center gap-1.5 bg-white/[0.05] hover:bg-white/[0.09] text-zinc-100 text-xs font-medium px-3.5 py-2 rounded-lg border border-white/[0.09] transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5 text-violet-300" />
          Generate
        </button>
        {generated && (
          <button
            type="button"
            onClick={() => onUse(generated)}
            className="min-h-[36px] inline-flex items-center gap-1.5 bg-[#f4f2f8] hover:bg-white text-[#09090b] text-xs font-medium px-3.5 py-2 rounded-lg transition-colors"
          >
            Use This
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
