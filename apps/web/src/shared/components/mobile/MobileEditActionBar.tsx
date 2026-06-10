import type { ReactNode } from 'react';

type MobileEditActionBarProps = {
  title: string;
  primaryLabel: string;
  secondaryLabel: string;
  onPrimary: () => void;
  onSecondary: () => void;
  primaryDisabled?: boolean;
  loading?: boolean;
  children?: ReactNode;
};

export function MobileEditActionBar({
  title,
  primaryLabel,
  secondaryLabel,
  onPrimary,
  onSecondary,
  primaryDisabled = false,
  loading = false,
  children,
}: MobileEditActionBarProps) {
  return (
    <div className="sticky top-[var(--mobile-header-height,0px)] z-[58] border-b border-stone-200/80 bg-white px-4 py-3 shadow-[0_10px_24px_rgba(15,23,42,0.08)] lg:hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">{title}</p>
          {children ? <div className="mt-0.5 text-xs text-stone-500">{children}</div> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700" onClick={onSecondary}>
            {secondaryLabel}
          </button>
          <button type="button" className="rounded-2xl bg-stone-950 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60" onClick={onPrimary} disabled={primaryDisabled || loading}>
            {loading ? 'Guardando...' : primaryLabel}
          </button>
        </div>
      </div>
    </div>
  );
}