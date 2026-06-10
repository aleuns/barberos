import type { ReactNode } from 'react';

type MobileEditActionBarProps = {
  primaryLabel: string;
  secondaryLabel: string;
  onPrimary: () => void;
  onSecondary: () => void;
  primaryDisabled?: boolean;
  loading?: boolean;
  children?: ReactNode;
  fixedBottom?: boolean;
};

export function MobileEditActionBar({
  primaryLabel,
  secondaryLabel,
  onPrimary,
  onSecondary,
  primaryDisabled = false,
  loading = false,
  children,
  fixedBottom = false,
}: MobileEditActionBarProps) {
  return (
    <div className={`${fixedBottom ? 'fixed inset-x-0 bottom-0' : 'shrink-0'} z-[58] border-t border-stone-200/80 bg-white px-4 py-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] shadow-[0_-12px_24px_rgba(15,23,42,0.08)] lg:hidden`}>
      {children ? <div className="mb-3 text-xs text-stone-500">{children}</div> : null}
      <div className="flex items-center gap-3">
        <button type="button" className="min-w-0 flex-1 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" onClick={onSecondary}>
          {secondaryLabel}
        </button>
        <button type="button" className="min-w-0 flex-1 rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={onPrimary} disabled={primaryDisabled || loading}>
          {loading ? 'Guardando...' : primaryLabel}
        </button>
      </div>
      {children ? (
        <div className="sr-only" aria-hidden="true">
          {children}
        </div>
      ) : null}
    </div>
  );
}