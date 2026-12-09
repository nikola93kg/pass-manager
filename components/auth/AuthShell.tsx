// ============================================================
// AuthShell — Unified presentational shell for Sign-In, MFA,
// Setup, Unlock, and pre-vault security gates.
// ============================================================

import { ShieldCheck } from 'lucide-react';

interface Props {
  title?: string;
  subtitle?: string;
  step?: 1 | 2 | 3;
  maxWidth?: 'sm' | 'md';
  badge?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const STEPS = [
  { num: 1, label: 'Sign in' },
  { num: 2, label: 'Authenticator' },
  { num: 3, label: 'Vault' },
] as const;

export default function AuthShell({
  title = 'NMark Pass Vault',
  subtitle,
  step,
  maxWidth = 'md',
  badge,
  footer,
  children,
}: Props) {
  const widthClass = maxWidth === 'sm' ? 'max-w-sm' : 'max-w-md';

  return (
    <div className="vault-backdrop min-h-[100dvh] flex items-center justify-center p-4 sm:p-6">
      <div className={`w-full ${widthClass}`}>
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 bg-vault-surface border border-vault-accent/35 rounded-2xl flex items-center justify-center mb-4 shadow-lg shadow-vault-accent/10">
            <ShieldCheck className="w-7 h-7 text-vault-accent" aria-hidden="true" />
          </div>

          {title !== 'NMark Pass Vault' && (
            <p className="text-xs font-medium text-vault-muted mb-1">
              NMark Pass Vault
            </p>
          )}

          <h1 className="text-2xl font-semibold text-vault-soft tracking-tight">
            {title}
          </h1>

          {subtitle && (
            <p className="text-vault-muted text-sm mt-1.5 leading-relaxed max-w-xs sm:max-w-sm">
              {subtitle}
            </p>
          )}

          {step && (
            <ol
              aria-label="Authentication progress"
              className="mt-4 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-vault-surface/90 border border-vault-border text-[11px]"
            >
              {STEPS.map((s, idx) => {
                const isActive = s.num === step;
                const isDone = s.num < step;
                return (
                  <li key={s.num} className="inline-flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full transition-colors ${
                        isActive
                          ? 'bg-vault-accent/20 text-vault-soft font-semibold border border-vault-accent/35'
                          : isDone
                            ? 'text-emerald-300 font-medium'
                            : 'text-vault-muted/75'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isActive
                            ? 'bg-vault-accent'
                            : isDone
                              ? 'bg-emerald-400'
                              : 'bg-vault-border'
                        }`}
                      />
                      {s.label}
                    </span>
                    {idx < STEPS.length - 1 && (
                      <span className="text-vault-border select-none" aria-hidden="true">
                        /
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          {badge && <div className="mt-3">{badge}</div>}
        </div>

        {children}

        {footer && (
          <p className="text-center text-xs text-vault-muted/75 mt-6 leading-relaxed">
            {footer}
          </p>
        )}
      </div>
    </div>
  );
}
