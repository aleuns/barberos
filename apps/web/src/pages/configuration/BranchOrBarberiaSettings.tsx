import type { TranslateFn } from '../../shared/i18n/i18n';

type SucursalRow = {
  id: string;
  nombre: string;
  direccion?: string | null;
  telefono?: string | null;
  deleted: boolean;
  deletedAt?: string | null;
};

type BranchOrBarberiaSettingsProps = {
  t: TranslateFn;
  locale: string;
  introDescription: string;
  showDeletedSucursales: boolean;
  canManageSucursales: boolean;
  canToggleSucursalState: boolean;
  loadingBarberias: boolean;
  visibleSucursales: SucursalRow[];
  processingSucursalId: string | null;
  onShowDeletedChange: (checked: boolean) => void;
  onOpenCreateSucursal: () => void;
  onOpenEditSucursal: (sucursal: SucursalRow) => void;
  onSelectDeleteTarget: (sucursal: SucursalRow) => void;
};

function formatDate(value: string | null | undefined, locale: string) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function BranchOrBarberiaSettings({
  t,
  locale,
  introDescription,
  showDeletedSucursales,
  canManageSucursales,
  canToggleSucursalState,
  loadingBarberias,
  visibleSucursales,
  processingSucursalId,
  onShowDeletedChange,
  onOpenCreateSucursal,
  onOpenEditSucursal,
  onSelectDeleteTarget,
}: BranchOrBarberiaSettingsProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-copper">Operación</p>
            <h2 className="font-display text-3xl text-ink">Sucursales</h2>
            <p className="mt-2 max-w-3xl text-sm text-stone-600">{introDescription}</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="flex items-center gap-3 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-700">
              <input type="checkbox" checked={showDeletedSucursales} onChange={(event) => onShowDeletedChange(event.target.checked)} />
              Ver eliminadas
            </label>
            {canManageSucursales ? (
              <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white" onClick={onOpenCreateSucursal}>
                + Crear sucursal
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-6 overflow-x-auto rounded-[1.75rem] border border-stone-200">
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-[0.18em] text-stone-500">
              <tr>
                <th className="px-4 py-3">{t('settingsPage.table.name')}</th>
                <th className="px-4 py-3">{t('settingsPage.table.address')}</th>
                <th className="px-4 py-3">{t('settingsPage.table.phone')}</th>
                <th className="px-4 py-3 text-right">{t('settingsPage.table.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 bg-white">
              {loadingBarberias ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-stone-500">Cargando sucursales...</td>
                </tr>
              ) : visibleSucursales.length ? visibleSucursales.map((item) => {
                const canEdit = canManageSucursales;

                return (
                  <tr key={item.id}>
                    <td className="px-4 py-4 font-medium text-ink">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-3">
                          <span>{item.nombre}</span>
                          {item.deleted ? <span className="inline-flex rounded-full bg-stone-200 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-stone-700">Eliminada</span> : null}
                        </div>
                        {item.deleted && item.deletedAt ? <span className="text-xs font-normal text-stone-500">Eliminada el {formatDate(item.deletedAt, locale)}</span> : null}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-stone-600">{item.direccion || t('common.noAddress')}</td>
                    <td className="px-4 py-4 text-stone-600">{item.telefono || t('settingsPage.notAvailable')}</td>
                    <td className="px-4 py-4">
                      <div className="flex justify-end gap-2">
                        {canEdit && !item.deleted ? (
                          <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700" onClick={() => onOpenEditSucursal(item)}>
                            Editar
                          </button>
                        ) : null}
                        {canToggleSucursalState ? (
                          <button
                            type="button"
                            disabled={processingSucursalId === item.id}
                            className={`rounded-2xl px-3 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${item.deleted ? 'border border-emerald-200 text-emerald-700' : 'border border-red-200 text-red-700'}`}
                            onClick={() => onSelectDeleteTarget(item)}
                          >
                            {item.deleted ? 'Restaurar' : 'Eliminar'}
                          </button>
                        ) : null}
                        {!canEdit ? <span className="px-3 py-2 text-xs text-stone-400">{t('settingsPage.noRowActions')}</span> : null}
                      </div>
                    </td>
                  </tr>
                );
              }) : (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-stone-500">{showDeletedSucursales ? 'No hay sucursales eliminadas para esta barbería.' : 'No hay sucursales visibles para esta barbería.'}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
