import { ChevronDown, X } from 'lucide-react';

type SelectOption = {
  id: string;
  nombre: string;
};

type MobileContextSwitcherProps = {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  barberiaLabel: string;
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
  barberiaLabel,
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
  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center justify-between rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-left shadow-sm"
      >
        <span className="min-w-0 pr-3">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.2em] text-stone-500">Contexto activo</span>
          <span className="mt-1 block truncate text-sm font-semibold text-ink">{barberiaLabel} · {sucursalLabel}</span>
        </span>
        <ChevronDown size={18} className="shrink-0 text-stone-500" />
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 lg:hidden">
          <button type="button" aria-label="Cerrar cambio de contexto" className="absolute inset-0 cursor-default" onClick={onClose} />
          <div role="dialog" aria-modal="true" aria-label="Cambiar contexto operativo" className="relative w-full max-w-xl overflow-hidden rounded-[2rem] border border-stone-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-copper">Contexto operativo</p>
                <h2 className="mt-1 text-xl font-semibold text-ink">Barbería y sucursal activas</h2>
              </div>
              <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-stone-200 text-stone-600" onClick={onClose}>
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 px-5 py-5">
              {canSwitchBarberia ? (
                <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Barbería activa</span>
                  <select
                    value={activeBarberiaId ?? ''}
                    onChange={(event) => {
                      onSelectBarberia(event.target.value);
                      onClose();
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
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Barbería activa</span>
                  <span className="mt-2 block text-sm font-semibold text-ink">{barberiaLabel}</span>
                </div>
              )}

              <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Sucursal activa</span>
                <select
                  value={allSucursales ? '__all__' : activeSucursalId ?? ''}
                  onChange={(event) => {
                    onSelectSucursal(event.target.value === '__all__' ? null : event.target.value);
                    onClose();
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

            <div className="border-t border-stone-200 px-5 py-4">
              <button type="button" className="w-full rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white" onClick={onClose}>
                Listo
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}