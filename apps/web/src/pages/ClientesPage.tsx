import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { buildTurnosReturnUrl } from '../lib/turnosReturn';
import { MobileEditActionBar } from '../shared/components/mobile/MobileEditActionBar';
import { DataGrid, type DataGridColumn, type DataGridRowAction, type DataGridSortState, type DataGridToolbarAction } from '../shared/components/DataGrid';
import { useIsMobileLayout } from '../shared/hooks/useIsMobileLayout';
import { useMobileOperationalChrome } from '../shared/mobile/MobileOperationalChromeContext';

type ClienteRecord = {
  id: string;
  nombre: string;
  apellido: string;
  telefono: string;
  email: string | null;
  saldoCuentaCorriente: number;
  sucursal: { nombre: string } | null;
};

type ClienteComercialRecord = {
  cliente: ClienteRecord;
  totalPendiente: number;
  ventasPendientes: number;
  turnosAtendidosSinFacturar: number;
  ventas: Array<{
    id: string;
    fecha: string;
    estado: string;
    total: number;
    saldoPendiente: number;
    observacion: string | null;
    sucursalNombre: string | null;
  }>;
  turnos: Array<{
    id: string;
    fecha: string;
    horaInicio: string;
    estadoCobro: string;
    servicioNombre: string;
    barberoNombre: string;
    sucursalNombre: string | null;
  }>;
};

function currency(value: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(value);
}

function formatShortDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit' }).format(new Date(value));
}

export function ClientesPage() {
  const { sucursales, activeSucursalId, allSucursales } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isMobileLayout = useIsMobileLayout();
  const [items, setItems] = useState<ClienteRecord[]>([]);
  const [commercialItems, setCommercialItems] = useState<ClienteComercialRecord[]>([]);
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftSearch, setDraftSearch] = useState('');
  const [form, setForm] = useState({ id: '', nombre: '', apellido: '', telefono: '', email: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gridSort, setGridSort] = useState<DataGridSortState>({ columnId: 'nombre', direction: 'asc' });
  const [gridPage, setGridPage] = useState(1);
  const [gridPageSize, setGridPageSize] = useState(10);
  const [abmFormVisible, setAbmFormVisible] = useState(false);
  const shouldReturnToTurnos = searchParams.get('returnTo') === 'turnos';
  const shouldOpenForm = searchParams.get('openForm') === '1';
  const mobileEditMode = isMobileLayout && abmFormVisible;
  const activeBranch = useMemo(
    () => allSucursales ? { id: '__all__', nombre: 'Todas las sucursales', activa: true } : sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null,
    [activeSucursalId, allSucursales, sucursales],
  );

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const params = search ? { search } : undefined;
      const [clientesResponse, commercialResponse] = await Promise.all([
        api.get('/clientes', { params }),
        api.get('/clientes/resumen-comercial', { params }),
      ]);
      setItems(clientesResponse.data);
      setCommercialItems(commercialResponse.data);
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar los clientes.' }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [activeSucursalId, search]);

  useEffect(() => {
    if (shouldOpenForm && shouldReturnToTurnos) {
      setForm({ id: '', nombre: '', apellido: '', telefono: '', email: '' });
      setAbmFormVisible(true);
    }
  }, [shouldOpenForm, shouldReturnToTurnos]);

  useEffect(() => {
    if (!filtersOpen) {
      setDraftSearch(search);
    }
  }, [filtersOpen, search]);

  function openClientForm() {
    setForm({ id: '', nombre: '', apellido: '', telefono: '', email: '' });
    setAbmFormVisible(true);
  }

  useMobileOperationalChrome(useMemo(() => {
    if (!isMobileLayout) {
      return null;
    }

    return {
      title: mobileEditMode ? (form.id ? 'Editar cliente' : 'Nuevo cliente') : 'Clientes',
      actions: mobileEditMode ? undefined : (
        <>
          <button type="button" className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700" onClick={() => {
            setDraftSearch(search);
            setFiltersOpen(true);
          }}>
            Filtros{search.trim() ? ' (1)' : ''}
          </button>
          <button type="button" className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white" onClick={openClientForm}>
            Nuevo cliente
          </button>
        </>
      ),
      filtersSheet: mobileEditMode ? null : {
        open: filtersOpen,
        title: 'Filtros de clientes',
        description: 'Buscá por nombre, teléfono o email sin volver al listado.',
        content: (
          <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Buscar cliente</span>
            <input
              type="search"
              value={draftSearch}
              onChange={(event) => setDraftSearch(event.target.value)}
              className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none"
              placeholder="Nombre, teléfono o email"
            />
          </label>
        ),
        activeCount: search.trim() ? 1 : 0,
        onApply: () => {
          setSearch(draftSearch);
          setFiltersOpen(false);
        },
        onClear: () => setDraftSearch(''),
        onClose: () => {
          setDraftSearch(search);
          setFiltersOpen(false);
        },
        clearDisabled: !draftSearch.trim(),
      },
    };
  }, [draftSearch, filtersOpen, form.id, isMobileLayout, mobileEditMode, search]));

  function navigateBackToTurnos(createdClientId?: string | null) {
    navigate(buildTurnosReturnUrl({
      createdClientId,
      context: {
        fecha: searchParams.get('appointmentDate'),
        horaInicio: searchParams.get('appointmentStart'),
        horaFin: searchParams.get('appointmentEnd'),
        barberoId: searchParams.get('appointmentBarberId'),
        selectedServiceId: searchParams.get('selectedServiceId'),
      },
    }));
  }

  function closeClientForm() {
    if (shouldReturnToTurnos) {
      navigateBackToTurnos();
      return;
    }

    setForm({ id: '', nombre: '', apellido: '', telefono: '', email: '' });
    setAbmFormVisible(false);
  }

  async function submitClientForm() {
    setError(null);
    try {
      const payload = { nombre: form.nombre, apellido: form.apellido, telefono: form.telefono, email: form.email };
      if (form.id) {
        await api.put(`/clientes/${form.id}`, payload);
        if (shouldReturnToTurnos) {
          navigateBackToTurnos();
          return;
        }
      } else {
        const response = await api.post<ClienteRecord>('/clientes', payload);
        if (shouldReturnToTurnos) {
          navigateBackToTurnos(response.data.id);
          return;
        }
      }
      setForm({ id: '', nombre: '', apellido: '', telefono: '', email: '' });
      setAbmFormVisible(false);
      await load();
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: 'No pudimos guardar el cliente. Revisá los datos e intentá nuevamente.' }));
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await submitClientForm();
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await api.delete(`/clientes/${id}`);
      await load();
    } catch (deleteError) {
      setError(humanizeApiError(deleteError, { fallback: 'No pudimos desactivar el cliente. Intentá nuevamente.' }));
    }
  }

  const summary = useMemo(() => {
    return commercialItems.reduce((accumulator, item) => ({
      clientesActivos: accumulator.clientesActivos + 1,
      saldoPendiente: accumulator.saldoPendiente + item.totalPendiente,
      ventasPendientes: accumulator.ventasPendientes + item.ventasPendientes,
      turnosPendientes: accumulator.turnosPendientes + item.turnosAtendidosSinFacturar,
    }), {
      clientesActivos: 0,
      saldoPendiente: 0,
      ventasPendientes: 0,
      turnosPendientes: 0,
    });
  }, [commercialItems]);
  const sortedItems = useMemo(() => {
    const sorted = [...items];
    sorted.sort((left, right) => {
      if (!gridSort) {
        return 0;
      }

      const factor = gridSort.direction === 'asc' ? 1 : -1;
      if (gridSort.columnId === 'nombre') {
        return `${left.nombre} ${left.apellido}`.localeCompare(`${right.nombre} ${right.apellido}`) * factor;
      }
      if (gridSort.columnId === 'telefono') {
        return left.telefono.localeCompare(right.telefono) * factor;
      }
      if (gridSort.columnId === 'saldo') {
        return (left.saldoCuentaCorriente - right.saldoCuentaCorriente) * factor;
      }
      return 0;
    });
    return sorted;
  }, [gridSort, items]);
  const paginatedItems = useMemo(() => {
    const startIndex = (gridPage - 1) * gridPageSize;
    return sortedItems.slice(startIndex, startIndex + gridPageSize);
  }, [gridPage, gridPageSize, sortedItems]);
  const rosterColumns = useMemo<DataGridColumn<ClienteRecord>[]>(() => [
    {
      id: 'nombre',
      header: 'Nombre',
      sortable: true,
      render: (item) => `${item.nombre} ${item.apellido}`,
    },
    {
      id: 'telefono',
      header: 'Teléfono',
      sortable: true,
      render: (item) => item.telefono,
      width: '160px',
    },
    {
      id: 'email',
      header: 'Email',
      render: (item) => item.email ?? 'Legado sin email',
      hiddenOnMobile: true,
    },
    {
      id: 'sucursal',
      header: 'Sucursal origen',
      render: (item) => item.sucursal?.nombre ?? 'Sin referencia',
      hiddenOnMobile: true,
    },
    {
      id: 'saldo',
      header: 'Saldo',
      sortable: true,
      align: 'right',
      render: (item) => currency(item.saldoCuentaCorriente),
      width: '140px',
    },
  ], []);
  const rosterActions = useMemo<DataGridRowAction<ClienteRecord>[]>(() => [
    {
      id: 'editar',
      label: 'Editar',
      onClick: (item) => {
        setForm({ id: item.id, nombre: item.nombre, apellido: item.apellido, telefono: item.telefono, email: item.email ?? '' });
        setAbmFormVisible(true);
      },
      variant: 'secondary',
    },
    {
      id: 'desactivar',
      label: 'Desactivar',
      onClick: (item) => void handleDelete(item.id),
      variant: 'danger',
    },
  ], []);
  const rosterToolbarActions = useMemo<DataGridToolbarAction[]>(() => [
    {
      id: 'nuevo-cliente',
      label: 'Nuevo cliente',
      onClick: openClientForm,
      variant: 'primary',
    },
  ], []);

  useEffect(() => {
    setGridPage(1);
  }, [gridPageSize, items.length, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Ventas</p>
          <h1 className="font-display text-4xl text-ink">Clientes</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-stone-600">
            {activeBranch
              ? `Padrón compartido de toda la cuenta. Estás operando desde ${activeBranch.nombre}, pero el seguimiento comercial incluye clientes y actividad de todas las sucursales.`
              : 'Padrón compartido de toda la cuenta con actividad comercial consolidada entre sucursales.'}
          </p>
        </div>
        {!isMobileLayout ? (
          <input
            className="rounded-2xl border border-stone-300 bg-white px-4 py-3"
            placeholder="Buscar cliente"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        ) : null}
      </div>

      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      <div className="grid gap-4 md:grid-cols-4">
        <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs uppercase tracking-[0.22em] text-stone-500">Clientes a seguir</p>
          <p className="mt-3 font-display text-4xl text-ink">{summary.clientesActivos}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs uppercase tracking-[0.22em] text-stone-500">Saldo pendiente</p>
          <p className="mt-3 font-display text-4xl text-ink">{currency(summary.saldoPendiente)}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs uppercase tracking-[0.22em] text-stone-500">Ventas abiertas</p>
          <p className="mt-3 font-display text-4xl text-ink">{summary.ventasPendientes}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs uppercase tracking-[0.22em] text-stone-500">Atendidos sin facturar</p>
          <p className="mt-3 font-display text-4xl text-ink">{summary.turnosPendientes}</p>
        </div>
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl text-ink">Clientes con gestión pendiente</h2>
            <p className="mt-1 text-sm text-stone-500">Se muestran clientes compartidos en la cuenta, con saldo pendiente o turnos atendidos que aún no generaron factura, sin importar la sucursal.</p>
          </div>
          {loading ? <span className="text-sm text-stone-500">Cargando...</span> : null}
        </div>

        {commercialItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-sm text-stone-500">No hay clientes con seguimiento comercial pendiente para este filtro.</div>
        ) : (
          <div className="space-y-4">
            {commercialItems.map((item) => (
              <article key={item.cliente.id} className="rounded-[1.75rem] border border-stone-200 bg-stone-50/70 p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <h3 className="font-display text-2xl text-ink">{item.cliente.nombre} {item.cliente.apellido}</h3>
                    <p className="mt-1 text-sm text-stone-500">{item.cliente.telefono}{item.cliente.email ? ` · ${item.cliente.email}` : ''}</p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl bg-white px-4 py-3 shadow-sm">
                      <p className="text-[11px] uppercase tracking-[0.2em] text-stone-500">Saldo actual</p>
                      <p className="mt-2 text-lg font-semibold text-ink">{currency(item.cliente.saldoCuentaCorriente)}</p>
                    </div>
                    <div className="rounded-2xl bg-white px-4 py-3 shadow-sm">
                      <p className="text-[11px] uppercase tracking-[0.2em] text-stone-500">Ventas abiertas</p>
                      <p className="mt-2 text-lg font-semibold text-ink">{item.ventasPendientes}</p>
                    </div>
                    <div className="rounded-2xl bg-white px-4 py-3 shadow-sm">
                      <p className="text-[11px] uppercase tracking-[0.2em] text-stone-500">Sin facturar</p>
                      <p className="mt-2 text-lg font-semibold text-ink">{item.turnosAtendidosSinFacturar}</p>
                    </div>
                  </div>
                </div>

                <div className="mt-5 grid gap-4 xl:grid-cols-2">
                  <div className="rounded-2xl border border-stone-200 bg-white p-4">
                    <p className="text-sm font-semibold text-ink">Notas de venta y saldo</p>
                    <div className="mt-3 space-y-3">
                      {item.ventas.length === 0 ? (
                        <p className="text-sm text-stone-500">Sin ventas pendientes.</p>
                      ) : item.ventas.map((venta) => (
                        <div key={venta.id} className="rounded-2xl bg-stone-50 px-4 py-3">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-medium text-ink">{venta.estado.replaceAll('_', ' ')}</span>
                            <span className="text-sm text-stone-500">{formatShortDate(venta.fecha)}</span>
                          </div>
                          {venta.sucursalNombre ? <p className="mt-2 text-xs uppercase tracking-[0.18em] text-stone-500">Sucursal: {venta.sucursalNombre}</p> : null}
                          <p className="mt-2 text-sm text-stone-600">{venta.observacion || 'Nota de venta pendiente de cierre.'}</p>
                          <p className="mt-2 text-sm font-semibold text-ink">Pendiente: {currency(venta.saldoPendiente)}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-stone-200 bg-white p-4">
                    <p className="text-sm font-semibold text-ink">Atendidos sin facturar</p>
                    <div className="mt-3 space-y-3">
                      {item.turnos.length === 0 ? (
                        <p className="text-sm text-stone-500">Sin turnos atendidos fuera de facturación.</p>
                      ) : item.turnos.map((turno) => (
                        <div key={turno.id} className="rounded-2xl bg-stone-50 px-4 py-3">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-medium text-ink">{turno.servicioNombre}</span>
                            <span className="text-sm text-stone-500">{formatShortDate(turno.fecha)} · {turno.horaInicio}</span>
                          </div>
                          <p className="mt-2 text-sm text-stone-600">Atendió {turno.barberoNombre}. Estado de cobro: {turno.estadoCobro.replaceAll('_', ' ').toLowerCase()}.</p>
                          {turno.sucursalNombre ? <p className="mt-2 text-xs uppercase tracking-[0.18em] text-stone-500">Sucursal: {turno.sucursalNombre}</p> : null}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {abmFormVisible ? (
        <form onSubmit={handleSubmit} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl text-ink">{form.id ? 'Editar cliente' : 'Nuevo cliente'}</h2>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={closeClientForm}>
              Volver al padrón
            </button>
          </div>
          <div className={`mt-4 grid gap-3 md:grid-cols-2 ${isMobileLayout ? 'pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)]' : ''}`}>
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block">Nombre</span>
              <input required value={form.nombre} onChange={(event) => setForm((current) => ({ ...current, nombre: event.target.value }))} className="w-full rounded-2xl border border-stone-300 px-4 py-3" />
            </label>
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block">Apellido</span>
              <input required value={form.apellido} onChange={(event) => setForm((current) => ({ ...current, apellido: event.target.value }))} className="w-full rounded-2xl border border-stone-300 px-4 py-3" />
            </label>
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block">Teléfono</span>
              <input required value={form.telefono} onChange={(event) => setForm((current) => ({ ...current, telefono: event.target.value }))} className="w-full rounded-2xl border border-stone-300 px-4 py-3" />
            </label>
            <label className="block text-sm text-stone-700">
              <span className="mb-2 block">Email</span>
              <span className="mb-2 block text-xs text-stone-500">Obligatorio para nuevas altas y ediciones.</span>
              <input required type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} className="w-full rounded-2xl border border-stone-300 px-4 py-3" />
            </label>
          </div>
          {!isMobileLayout ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">{form.id ? 'Guardar cambios' : 'Guardar'}</button>
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={closeClientForm}>
                Cancelar
              </button>
            </div>
          ) : null}
          {isMobileLayout ? (
            <MobileEditActionBar
              fixedBottom
              secondaryLabel="Cancelar"
              primaryLabel={form.id ? 'Guardar cambios' : 'Guardar'}
              onSecondary={closeClientForm}
              onPrimary={() => void submitClientForm()}
            />
          ) : null}
        </form>
      ) : (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="mb-4">
            <h2 className="font-display text-2xl text-ink">Padrón general</h2>
          </div>
          <DataGrid
            rows={paginatedItems}
            columns={rosterColumns}
            getRowId={(item) => item.id}
            loading={loading}
            emptyTitle="No hay clientes cargados para esta cuenta."
            emptyDescription="Cuando registres clientes, van a aparecer en este padrón compartido."
            noResultsTitle="No encontramos clientes con ese filtro."
            noResultsDescription="Probá ajustando la búsqueda actual."
            searchValue={isMobileLayout ? undefined : search}
            searchPlaceholder={isMobileLayout ? undefined : 'Buscar por nombre, teléfono o email'}
            onSearchChange={isMobileLayout ? undefined : setSearch}
            toolbarActions={isMobileLayout ? undefined : rosterToolbarActions}
            rowActions={rosterActions}
            sort={gridSort}
            onSortChange={setGridSort}
            pagination={{
              page: gridPage,
              pageSize: gridPageSize,
              total: sortedItems.length,
              pageSizeOptions: [10, 25, 50],
              onPageChange: setGridPage,
              onPageSizeChange: setGridPageSize,
            }}
            hasActiveFilters={Boolean(search.trim())}
            mobileCardTitle={(item) => `${item.nombre} ${item.apellido}`}
            mobileCardDescription={(item) => `${item.telefono} · ${currency(item.saldoCuentaCorriente)}`}
          />
        </div>
      )}
    </div>
  );
}
