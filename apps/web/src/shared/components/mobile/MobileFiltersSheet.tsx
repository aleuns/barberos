import { X } from 'lucide-react';
import type { ReactNode } from 'react';

type MobileFiltersSheetProps = {
  open: boolean;
  title: string;
  description?: string;
  activeCount?: number;
  onClose: () => void;
  onApply?: () => void;
  onClear?: () => void;
  applyLabel?: string;
  clearLabel?: string;
  clearDisabled?: boolean;
  children: ReactNode;
};

export function MobileFiltersSheet({ open, title, description, activeCount, onClose, onApply, onClear, applyLabel = 'Aplicar', clearLabel = 'Limpiar', clearDisabled = false, children }: MobileFiltersSheetProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 lg:hidden">
      <button type="button" aria-label="Cerrar filtros" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative w-full max-w-xl overflow-hidden rounded-[2rem] border border-stone-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Filtros y acciones</p>
              {activeCount ? <span className="rounded-full bg-copper/10 px-2 py-0.5 text-[11px] font-semibold text-copper">{activeCount}</span> : null}
            </div>
            <h2 className="mt-1 text-xl font-semibold text-ink">{title}</h2>
            {description ? <p className="mt-2 text-sm text-stone-600">{description}</p> : null}
          </div>
          <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-stone-200 text-stone-600" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto px-5 py-5">{children}</div>

        <div className="flex gap-3 border-t border-stone-200 px-5 py-4">
          <button type="button" className="flex-1 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:cursor-not-allowed disabled:border-stone-200 disabled:text-stone-400" onClick={onClear} disabled={clearDisabled || !onClear}>
            {clearLabel}
          </button>
          <button type="button" className="flex-1 rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white" onClick={() => { onApply?.(); onClose(); }}>
            {applyLabel}
          </button>
        </div>
      </div>
    </div>
  );
}