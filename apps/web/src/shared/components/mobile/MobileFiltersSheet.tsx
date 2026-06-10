import { X } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';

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
  cancelLabel?: string;
  clearDisabled?: boolean;
  children: ReactNode;
};

export function MobileFiltersSheet({ open, title, description, activeCount, onClose, onApply, onClear, applyLabel = 'Aplicar', clearLabel = 'Limpiar', cancelLabel = 'Cancelar', clearDisabled = false, children }: MobileFiltersSheetProps) {
  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-black/40 lg:hidden" role="presentation">
      <button type="button" aria-label="Cerrar filtros" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div className="fixed inset-x-0 bottom-0 z-[90] max-h-[80vh] overflow-hidden rounded-t-[2rem] border border-stone-200 bg-white shadow-2xl lg:hidden">
        <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[80vh] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-4">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Filtros de pantalla</p>
                {activeCount ? <span className="rounded-full bg-copper/10 px-2 py-0.5 text-[11px] font-semibold text-copper">{activeCount}</span> : null}
              </div>
              <h2 className="mt-1 text-xl font-semibold text-ink">{title}</h2>
              {description ? <p className="mt-2 text-sm text-stone-600">{description}</p> : null}
            </div>
            <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-stone-200 text-stone-600" onClick={onClose}>
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}>
            {children}
          </div>

          <div className="shrink-0 border-t border-stone-200 bg-white px-5 py-4" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}>
            <div className="grid grid-cols-3 gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 disabled:cursor-not-allowed disabled:border-stone-200 disabled:text-stone-400" onClick={onClear} disabled={clearDisabled || !onClear}>
                {clearLabel}
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" onClick={onClose}>
                {cancelLabel}
              </button>
              <button type="button" className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white" onClick={onApply}>
                {applyLabel}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}