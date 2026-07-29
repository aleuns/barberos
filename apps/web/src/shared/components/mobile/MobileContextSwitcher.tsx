import { ChevronDown, X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';

type SelectOption = {
  id: string;
  nombre: string;
};

type MobileContextSwitcherProps = {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  businessLabel: string;
  businessHeading: string;
  sucursalLabel: string;
  barberias: SelectOption[];
  activeBarberiaId: string | null;
  sucursales: SelectOption[];
  activeSucursalId: string | null;
  canSwitchBarberia: boolean;
  canUseAllSucursales: boolean;
  allSucursales: boolean;
  onSelectBarberia: (barberiaId: string) => void;
  onSelectSucursal: (sucursalId: string | null) => void;
};

export function MobileContextSwitcher({
  open,
  onOpen,
  onClose,
  businessLabel,
  businessHeading,
  sucursalLabel,
  barberias,
  activeBarberiaId,
  sucursales,
  activeSucursalId,
  canSwitchBarberia,
  canUseAllSucursales,
  allSucursales,
  onSelectBarberia,
  onSelectSucursal,
}: MobileContextSwitcherProps) {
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

  const mobileSheet = open ? createPortal(
    <div className="fixed inset-0 z-[80] bg-black/40 lg:hidden" role="presentation">
      <button type="button" aria-label="Cerrar cambio de contexto" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div className="fixed inset-x-0 bottom-0 z-[90] max-h-[70vh] overflow-hidden rounded-t-[2rem] border border-stone-200 bg-white shadow-2xl lg:hidden">
        <div role="dialog" aria-modal="true" aria-label="Cambiar contexto operativo" className="flex max-h-[70vh] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-copper">Contexto operativo</p>
              <h2 className="mt-1 text-xl font-semibold text-ink">Negocio y sucursal activos</h2>
            </div>
            <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-stone-200 text-stone-600" onClick={onClose}>
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}>
            {canSwitchBarberia ? (
              <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Negocio activo</span>
                <select
                  value={activeBarberiaId ?? ''}
                  onChange={(event) => {
                    onSelectBarberia(event.target.value);
                  }}
                  className="mt-2 w-full bg-transparent text-sm font-semibold text-ink outline-none"
                >
                  {barberias.map((item) => (
                    <option key={item.id} value={item.id}>{item.nombre}</option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">{businessHeading}</span>
                <span className="mt-2 block text-sm font-semibold text-ink">{businessLabel}</span>
              </div>
            )}

            <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Sucursal activa</span>
              <select
                value={allSucursales ? '__all__' : activeSucursalId ?? ''}
                onChange={(event) => {
                  onSelectSucursal(event.target.value === '__all__' ? null : event.target.value);
                }}
                className="mt-2 w-full bg-transparent text-sm font-semibold text-ink outline-none"
              >
                {canUseAllSucursales ? <option value="__all__">Todas las sucursales</option> : null}
                {sucursales.map((item) => (
                  <option key={item.id} value={item.id}>{item.nombre}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="border-t border-stone-200 bg-white px-5 py-4" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}>
            <button type="button" className="w-full rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white" onClick={onClose}>
              Listo
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  ) : null;

  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center justify-between rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-left shadow-sm"
      >
        <span className="min-w-0 pr-3">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.2em] text-stone-500">Contexto activo</span>
          <span className="mt-1 block truncate text-sm font-semibold text-ink">{businessLabel} · {sucursalLabel}</span>
        </span>
        <ChevronDown size={18} className="shrink-0 text-stone-500" />
      </button>
        {mobileSheet}
    </>
  );
}