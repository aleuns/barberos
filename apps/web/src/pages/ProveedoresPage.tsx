import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { DataGrid, type DataGridColumn, type DataGridRowAction, type DataGridSortState, type DataGridToolbarAction } from '../shared/components/DataGrid';

type Provider = {
  id: string;
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  cuit?: string | null;
  saldoCuentaCorriente: number;
  _count?: {
    compras: number;
    pagos: number;
    productosPrincipales: number;
  };
};

type AccountMovement = {
  id: string;
  fecha: string;
  tipo: string;
  debe: number;
  haber: number;
  saldo: number;
  observacion?: string | null;
};

const emptyForm = {
  id: '',
  nombre: '',
  cuit: '',
  condicionIva: '',
  telefono: '',
  email: '',
  direccion: '',
  contacto: '',
  observaciones: '',
};

function currency(value: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value));
}

export function ProveedoresPage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [account, setAccount] = useState<AccountMovement[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<Provider | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [providerSort, setProviderSort] = useState<DataGridSortState>({ columnId: 'nombre', direction: 'asc' });
  const [providerPage, setProviderPage] = useState(1);
  const [providerPageSize, setProviderPageSize] = useState(10);
  const [accountSort, setAccountSort] = useState<DataGridSortState>({ columnId: 'fecha', direction: 'desc' });
  const [accountPage, setAccountPage] = useState(1);
  const [accountPageSize, setAccountPageSize] = useState(10);
  const [formVisible, setFormVisible] = useState(false);

  const sortedProviders = useMemo(() => {
    const sorted = [...providers];
    sorted.sort((left, right) => {
      if (!providerSort) {
        return 0;
      }
      const factor = providerSort.direction === 'asc' ? 1 : -1;
      if (providerSort.columnId === 'nombre') {
        return left.nombre.localeCompare(right.nombre) * factor;
      }
      if (providerSort.columnId === 'saldo') {
        return (left.saldoCuentaCorriente - right.saldoCuentaCorriente) * factor;
      }
      return 0;
    });
    return sorted;
  }, [providerSort, providers]);
  const paginatedProviders = useMemo(() => {
    const startIndex = (providerPage - 1) * providerPageSize;
    return sortedProviders.slice(startIndex, startIndex + providerPageSize);
  }, [providerPage, providerPageSize, sortedProviders]);
  const sortedAccount = useMemo(() => {
    const sorted = [...account];
    sorted.sort((left, right) => {
      if (!accountSort) {
        return 0;
      }
      const factor = accountSort.direction === 'asc' ? 1 : -1;
      if (accountSort.columnId === 'fecha') {
        return (new Date(left.fecha).getTime() - new Date(right.fecha).getTime()) * factor;
      }
      if (accountSort.columnId === 'saldo') {
        return (left.saldo - right.saldo) * factor;
      }
      return left.tipo.localeCompare(right.tipo) * factor;
    });
    return sorted;
  }, [account, accountSort]);
  const paginatedAccount = useMemo(() => {
    const startIndex = (accountPage - 1) * accountPageSize;
    return sortedAccount.slice(startIndex, startIndex + accountPageSize);
  }, [accountPage, accountPageSize, sortedAccount]);
  const providerColumns = useMemo<DataGridColumn<Provider>[]>(() => [
    { id: 'nombre', header: 'Proveedor', sortable: true, render: (provider) => provider.nombre },
    { id: 'contacto', header: 'Contacto', render: (provider) => `${provider.telefono || 'Sin teléfono'} · ${provider.email || 'Sin email'}`, hiddenOnMobile: true },
    { id: 'cuit', header: 'CUIT', render: (provider) => provider.cuit || 'Sin CUIT', hiddenOnMobile: true, width: '160px' },
    { id: 'saldo', header: 'Saldo', sortable: true, align: 'right', render: (provider) => currency(provider.saldoCuentaCorriente), width: '140px' },
  ], []);
  const providerActions = useMemo<DataGridRowAction<Provider>[]>(() => [
    {
      id: 'editar',
      label: 'Editar',
      onClick: (provider) => {
        setForm({
          id: provider.id,
          nombre: provider.nombre,
          cuit: provider.cuit || '',
          condicionIva: '',
          telefono: provider.telefono || '',
          email: provider.email || '',
          direccion: '',
          contacto: '',
          observaciones: '',
        });
        setFormVisible(true);
      },
      variant: 'secondary',
    },
    {
      id: 'cuenta',
      label: 'Cuenta corriente',
      onClick: (provider) => void loadAccount(provider),
      variant: 'primary',
    },
    {
      id: 'desactivar',
      label: 'Desactivar',
      onClick: (provider) => void deactivateProvider(provider.id),
      variant: 'danger',
    },
  ], []);
  const providerToolbarActions = useMemo<DataGridToolbarAction[]>(() => [
    {
      id: 'nuevo-proveedor',
      label: 'Nuevo proveedor',
      onClick: () => {
        setForm(emptyForm);
        setFormVisible(true);
      },
      variant: 'primary',
    },
  ], []);
  const accountColumns = useMemo<DataGridColumn<AccountMovement>[]>(() => [
    { id: 'fecha', header: 'Fecha', sortable: true, render: (movement) => formatDate(movement.fecha), width: '130px' },
    { id: 'tipo', header: 'Tipo', sortable: true, render: (movement) => movement.tipo },
    { id: 'debe', header: 'Debe', align: 'right', render: (movement) => currency(movement.debe), width: '120px' },
    { id: 'haber', header: 'Haber', align: 'right', render: (movement) => currency(movement.haber), width: '120px' },
    { id: 'saldo', header: 'Saldo', sortable: true, align: 'right', render: (movement) => currency(movement.saldo), width: '120px' },
    { id: 'observacion', header: 'Observación', render: (movement) => movement.observacion || 'Sin observación', hiddenOnMobile: true },
  ], []);

  async function load() {
    try {
      setError(null);
      const { data } = await api.get('/proveedores', { params: search ? { search } : undefined });
      setProviders(data);
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar los proveedores. Intentá nuevamente.' }));
    }
  }

  useEffect(() => {
    void load();
  }, [search]);

  useEffect(() => {
    setProviderPage(1);
  }, [providerPageSize, providers.length, search]);

  useEffect(() => {
    setAccountPage(1);
  }, [account.length, accountPageSize]);

  async function loadAccount(provider: Provider) {
    try {
      setError(null);
      const { data } = await api.get(`/proveedores/${provider.id}/cuenta-corriente`);
      setSelectedProvider(provider);
      setAccount(data.movimientos);
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar la cuenta corriente del proveedor.' }));
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const payload = {
      nombre: form.nombre,
      cuit: form.cuit || null,
      condicionIva: form.condicionIva || null,
      telefono: form.telefono || null,
      email: form.email || null,
      direccion: form.direccion || null,
      contacto: form.contacto || null,
      observaciones: form.observaciones || null,
      activo: true,
    };

    try {
      setError(null);
      if (form.id) {
        await api.patch(`/proveedores/${form.id}`, payload);
      } else {
        await api.post('/proveedores', payload);
      }

      setForm(emptyForm);
      setFormVisible(false);
      await load();
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: 'No pudimos guardar el proveedor. Revisá los datos e intentá nuevamente.' }));
    }
  }

  async function deactivateProvider(id: string) {
    try {
      setError(null);
      await api.delete(`/proveedores/${id}`);
      if (selectedProvider?.id === id) {
        setSelectedProvider(null);
        setAccount([]);
      }
      await load();
    } catch (deleteError) {
      setError(humanizeApiError(deleteError, { fallback: 'No pudimos desactivar el proveedor. Intentá nuevamente.' }));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Compras</p>
          <h1 className="font-display text-4xl text-ink">Proveedores</h1>
        </div>
      </div>

      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      {formVisible ? (
        <form onSubmit={handleSubmit} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl text-ink">{form.id ? 'Editar proveedor' : 'Nuevo proveedor'}</h2>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => { setForm(emptyForm); setFormVisible(false); }}>
              Volver al listado
            </button>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <input required className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Nombre" value={form.nombre} onChange={(event) => setForm((current) => ({ ...current, nombre: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="CUIT" value={form.cuit} onChange={(event) => setForm((current) => ({ ...current, cuit: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Condición IVA" value={form.condicionIva} onChange={(event) => setForm((current) => ({ ...current, condicionIva: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Teléfono" value={form.telefono} onChange={(event) => setForm((current) => ({ ...current, telefono: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Dirección" value={form.direccion} onChange={(event) => setForm((current) => ({ ...current, direccion: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Contacto" value={form.contacto} onChange={(event) => setForm((current) => ({ ...current, contacto: event.target.value }))} />
            <textarea className="min-h-24 w-full rounded-2xl border border-stone-300 px-4 py-3 md:col-span-2" placeholder="Observaciones" value={form.observaciones} onChange={(event) => setForm((current) => ({ ...current, observaciones: event.target.value }))} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">Guardar proveedor</button>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => { setForm(emptyForm); setFormVisible(false); }}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl text-ink">Listado</h2>
            <div className="mt-4">
              <DataGrid
                rows={paginatedProviders}
                columns={providerColumns}
                getRowId={(provider) => provider.id}
                emptyTitle="No hay proveedores registrados."
                emptyDescription="Cuando cargues proveedores, van a aparecer en este listado."
                noResultsTitle="No encontramos proveedores con ese filtro."
                noResultsDescription="Probá ajustando la búsqueda actual."
                searchValue={search}
                searchPlaceholder="Buscar por nombre, CUIT, teléfono o email"
                onSearchChange={setSearch}
                toolbarActions={providerToolbarActions}
                rowActions={providerActions}
                sort={providerSort}
                onSortChange={setProviderSort}
                pagination={{
                  page: providerPage,
                  pageSize: providerPageSize,
                  total: sortedProviders.length,
                  pageSizeOptions: [10, 25, 50],
                  onPageChange: setProviderPage,
                  onPageSizeChange: setProviderPageSize,
                }}
                hasActiveFilters={Boolean(search.trim())}
                mobileCardTitle={(provider) => provider.nombre}
                mobileCardDescription={(provider) => `${provider.telefono || 'Sin teléfono'} · ${currency(provider.saldoCuentaCorriente)}`}
              />
            </div>
          </div>

          <div id="cuenta-corriente" className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl text-ink">Cuenta corriente</h2>
            <p className="mt-2 text-sm text-stone-600">{selectedProvider ? selectedProvider.nombre : 'Elegí un proveedor para ver movimientos.'}</p>
            <div className="mt-4">
              <DataGrid
                rows={paginatedAccount}
                columns={accountColumns}
                getRowId={(movement) => movement.id}
                emptyTitle="Sin movimientos para mostrar."
                emptyDescription="Elegí un proveedor o esperá a que existan movimientos en su cuenta corriente."
                sort={accountSort}
                onSortChange={setAccountSort}
                pagination={{
                  page: accountPage,
                  pageSize: accountPageSize,
                  total: sortedAccount.length,
                  pageSizeOptions: [10, 25, 50],
                  onPageChange: setAccountPage,
                  onPageSizeChange: setAccountPageSize,
                }}
                mobileCardTitle={(movement) => movement.tipo}
                mobileCardDescription={(movement) => `${formatDate(movement.fecha)} · ${currency(movement.saldo)}`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
