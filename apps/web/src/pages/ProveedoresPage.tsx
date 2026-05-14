import { FormEvent, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';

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

export function ProveedoresPage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [account, setAccount] = useState<AccountMovement[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<Provider | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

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
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Compras</p>
          <h1 className="font-display text-4xl text-ink">Proveedores</h1>
        </div>
        <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3" placeholder="Buscar por nombre, CUIT, teléfono o email" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>

      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      <div className="grid gap-6 xl:grid-cols-[360px,1fr]">
        <form onSubmit={handleSubmit} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl text-ink">{form.id ? 'Editar proveedor' : 'Nuevo proveedor'}</h2>
          <div className="mt-4 space-y-3">
            <input required className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Nombre" value={form.nombre} onChange={(event) => setForm((current) => ({ ...current, nombre: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="CUIT" value={form.cuit} onChange={(event) => setForm((current) => ({ ...current, cuit: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Condición IVA" value={form.condicionIva} onChange={(event) => setForm((current) => ({ ...current, condicionIva: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Teléfono" value={form.telefono} onChange={(event) => setForm((current) => ({ ...current, telefono: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Dirección" value={form.direccion} onChange={(event) => setForm((current) => ({ ...current, direccion: event.target.value }))} />
            <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Contacto" value={form.contacto} onChange={(event) => setForm((current) => ({ ...current, contacto: event.target.value }))} />
            <textarea className="min-h-24 w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Observaciones" value={form.observaciones} onChange={(event) => setForm((current) => ({ ...current, observaciones: event.target.value }))} />
          </div>
          <button className="mt-4 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">Guardar proveedor</button>
        </form>

        <div className="space-y-6">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl text-ink">Listado</h2>
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {providers.map((provider) => (
                <article key={provider.id} className="rounded-2xl border border-stone-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-ink">{provider.nombre}</p>
                      <p className="text-sm text-stone-600">{provider.telefono || 'Sin teléfono'} · {provider.email || 'Sin email'}</p>
                      <p className="mt-1 text-xs uppercase tracking-[0.15em] text-copper">Saldo: $ {provider.saldoCuentaCorriente}</p>
                    </div>
                    <button className="text-sm text-stone-500" onClick={() => setForm({
                      id: provider.id,
                      nombre: provider.nombre,
                      cuit: provider.cuit || '',
                      condicionIva: '',
                      telefono: provider.telefono || '',
                      email: provider.email || '',
                      direccion: '',
                      contacto: '',
                      observaciones: '',
                    })}>Editar</button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-stone-500">
                    <span className="rounded-full bg-sand px-3 py-1">Compras: {provider._count?.compras ?? 0}</span>
                    <span className="rounded-full bg-sand px-3 py-1">Pagos: {provider._count?.pagos ?? 0}</span>
                    <span className="rounded-full bg-sand px-3 py-1">Productos: {provider._count?.productosPrincipales ?? 0}</span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button className="rounded-full bg-ink px-3 py-1 text-xs text-white" onClick={() => void loadAccount(provider)}>Cuenta corriente</button>
                    <button className="rounded-full bg-red-600 px-3 py-1 text-xs text-white" onClick={() => void deactivateProvider(provider.id)}>Desactivar</button>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <div id="cuenta-corriente" className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl text-ink">Cuenta corriente</h2>
            <p className="mt-2 text-sm text-stone-600">{selectedProvider ? selectedProvider.nombre : 'Elegí un proveedor para ver movimientos.'}</p>
            <div className="mt-4 space-y-3">
              {account.length ? account.map((movement) => (
                <div key={movement.id} className="rounded-2xl border border-stone-200 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-semibold text-ink">{movement.tipo}</p>
                    <p className="text-xs text-stone-500">{new Date(movement.fecha).toLocaleDateString()}</p>
                  </div>
                  <p className="mt-2 text-sm text-stone-600">Debe: $ {movement.debe} · Haber: $ {movement.haber} · Saldo: $ {movement.saldo}</p>
                  {movement.observacion ? <p className="mt-1 text-sm text-stone-500">{movement.observacion}</p> : null}
                </div>
              )) : <p className="text-sm text-stone-500">Sin movimientos para mostrar.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
