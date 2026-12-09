// ============================================================
// AuthShell — Asymmetric Obsidian Split Shell for Sign-In, MFA,
// Setup, and Master Password Unlock.
// ============================================================

interface Props {
  title: string;
  subtitle?: string;
  step?: 1 | 2 | 3;
  badge?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const STEPS = [
  { num: 1, code: '01', label: 'Admin sign-in' },
  { num: 2, code: '02', label: 'Authenticator' },
  { num: 3, code: '03', label: 'Master key' },
] as const;

export default function AuthShell({
  title,
  subtitle,
  step,
  badge,
  footer,
  children,
}: Props) {
  return (
    <div className="lg:grid lg:grid-cols-[minmax(380px,44%)_1fr] min-h-[100dvh] bg-[#0c0c10] text-zinc-100">
      {/* Left Showcase Pane */}
      <aside className="hidden lg:flex flex-col justify-between p-10 xl:p-14 bg-[#07070a] border-r border-white/[0.07] relative overflow-hidden">
        <div className="flex items-center justify-between gap-4">
          <img
            src="/nmark-logo.png"
            alt="NMark Designs"
            width={134}
            height={40}
            draggable={false}
            className="h-9 xl:h-10 w-auto object-contain brightness-0 invert opacity-90 select-none"
          />
          <span className="font-mono text-[11px] text-zinc-600">v2</span>
        </div>

        <div className="my-auto py-12 flex flex-col items-center text-center">
          <div className="relative inline-flex items-center justify-center">
            <div
              aria-hidden="true"
              className="absolute w-72 h-72 xl:w-80 xl:h-80 rounded-full bg-[#7c3aed]/25 blur-3xl pointer-events-none"
            />
            <img
              src="/vault-icon.webp"
              alt="NMark Pass Vault"
              width={288}
              height={288}
              draggable={false}
              className="relative w-56 h-56 xl:w-72 xl:h-72 object-contain drop-shadow-[0_28px_56px_rgba(124,58,237,0.38)] select-none"
            />
          </div>

          <div className="mt-6 max-w-sm mx-auto">
            <p className="text-[32px] xl:text-[36px] font-semibold tracking-[-0.035em] leading-[1.1] text-zinc-50 text-balance">
              Private vault, decrypted only on your device.
            </p>
            <p className="mt-3.5 text-sm leading-relaxed text-zinc-400">
              Separate admin sign-in and master key boundaries. Plaintext credentials
              never leave this browser.
            </p>
          </div>
        </div>

        {step ? (
          <ol
            aria-label="Authentication boundaries"
            className="grid grid-cols-3 gap-4 border-t border-white/[0.07]"
          >
            {STEPS.map((s) => {
              const isActive = s.num === step;
              const isDone = s.num < step;
              return (
                <li
                  key={s.num}
                  className={`pt-4 -mt-px border-t transition-colors ${
                    isActive
                      ? 'border-violet-400 text-zinc-100'
                      : isDone
                        ? 'border-emerald-400/60 text-zinc-400'
                        : 'border-transparent text-zinc-600'
                  }`}
                >
                  <span className="block font-mono text-[11px] tabular-nums opacity-80">
                    {s.code}
                  </span>
                  <span className="mt-1 block text-xs font-medium leading-snug">
                    {s.label}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="h-4" />
        )}
      </aside>

      {/* Right Action Pane */}
      <main className="flex flex-col justify-between min-h-[100dvh] lg:min-h-0 px-6 py-7 sm:px-10 lg:px-14 xl:px-20 bg-[#0c0c10]">
        {/* Mobile Header */}
        <div className="lg:hidden flex items-center justify-between pb-8 max-w-[380px] w-full mx-auto">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/vault-icon.webp"
              alt="NMark Pass Vault"
              width={48}
              height={48}
              draggable={false}
              className="w-12 h-12 object-contain drop-shadow-[0_8px_18px_rgba(124,58,237,0.32)] shrink-0 select-none"
            />
            <img
              src="/nmark-logo.png"
              alt="NMark Designs"
              width={108}
              height={32}
              draggable={false}
              className="h-8 w-auto object-contain brightness-0 invert opacity-90 select-none"
            />
          </div>
          {step && (
            <span className="font-mono text-xs tabular-nums text-zinc-500 shrink-0">
              Step {step} / 3
            </span>
          )}
        </div>

        {/* Main Form Column */}
        <div className="flex-1 flex items-center justify-center">
          <div className="w-full max-w-[380px]">
            <h1 className="text-[26px] sm:text-[28px] font-semibold tracking-[-0.03em] leading-tight text-zinc-50">
              {title}
            </h1>

            {subtitle && (
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                {subtitle}
              </p>
            )}

            {badge && <div className="mt-4">{badge}</div>}

            <div className="mt-7">{children}</div>
          </div>
        </div>

        {/* Footer */}
        <footer className="pt-8 max-w-[380px] w-full mx-auto">
          {footer && (
            <p className="text-xs text-zinc-500 leading-relaxed">{footer}</p>
          )}
        </footer>
      </main>
    </div>
  );
}
