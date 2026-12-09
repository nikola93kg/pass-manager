// ============================================================
// LoadingScreen — NMark Pass Vault
// ============================================================

interface Props {
  label?: string;
}

export default function LoadingScreen({ label = 'Initializing encrypted vault...' }: Props) {
  return (
    <div className="bg-[#09090b] flex items-center justify-center min-h-[100dvh] p-4">
      <div className="flex flex-col items-center gap-4">
        <div className="relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute w-24 h-24 rounded-full bg-[#7c3aed]/20 blur-2xl animate-pulse pointer-events-none"
          />
          <img
            src="/vault-icon.webp"
            alt="NMark Pass Vault"
            width={56}
            height={56}
            draggable={false}
            className="relative w-14 h-14 object-contain drop-shadow-[0_10px_22px_rgba(124,58,237,0.3)] animate-pulse select-none"
          />
        </div>
        <p className="text-zinc-400 text-sm font-medium tracking-[-0.01em]">{label}</p>
      </div>
    </div>
  );
}
