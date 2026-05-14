import { FormEvent, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';

type Field = {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'date';
};

type ResourcePageProps = {
  title: string;
  endpoint: string;
  fields: Field[];
};

export function ResourcePage({ title, endpoint, fields }: ResourcePageProps) {
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<Record<string, string>>(() =>
    fields.reduce((acc, field) => ({ ...acc, [field.name]: '' }), {}),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get(endpoint, { params: search ? { search } : undefined });
      setItems(data);
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: `No pudimos cargar ${title.toLowerCase()}.` }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [search]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const payload = Object.fromEntries(
        Object.entries(form).map(([key, value]) => [key, fields.find((field) => field.name === key)?.type === 'number' ? Number(value || 0) : value]),
      );
      await api.post(endpoint, payload);
      setForm(fields.reduce((acc, field) => ({ ...acc, [field.name]: '' }), {}));
      await load();
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: 'No pudimos guardar la información. Revisá los datos e intentá nuevamente.' }));
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await api.delete(`${endpoint}/${id}`);
      await load();
    } catch (deleteError) {
      setError(humanizeApiError(deleteError, { fallback: 'No pudimos completar la eliminación. Intentá nuevamente.' }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Módulo</p>
          <h1 className="font-display text-4xl text-ink">{title}</h1>
        </div>
        <input
          className="rounded-2xl border border-stone-300 bg-white px-4 py-3"
          placeholder="Buscar"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      <div className="grid gap-6 xl:grid-cols-[360px,1fr]">
        <form onSubmit={handleSubmit} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl text-ink">Nuevo registro</h2>
          <div className="mt-4 space-y-3">
            {fields.map((field) => (
              <label key={field.name} className="block text-sm text-stone-700">
                <span className="mb-2 block">{field.label}</span>
                <input
                  required
                  type={field.type ?? 'text'}
                  value={form[field.name] ?? ''}
                  onChange={(event) => setForm((current) => ({ ...current, [field.name]: event.target.value }))}
                  className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                />
              </label>
            ))}
          </div>
          <button className="mt-4 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">Guardar</button>
        </form>

        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-2xl text-ink">Listado</h2>
            {loading ? <span className="text-sm text-stone-500">Cargando...</span> : null}
          </div>
          <div className="overflow-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500">
                  {fields.map((field) => (
                    <th key={field.name} className="px-3 py-3 font-medium">{field.label}</th>
                  ))}
                  <th className="px-3 py-3 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={String(item.id)} className="border-b border-stone-100">
                    {fields.map((field) => (
                      <td key={field.name} className="px-3 py-3">{String(item[field.name] ?? '')}</td>
                    ))}
                    <td className="px-3 py-3">
                      <button className="text-sm text-red-600" onClick={() => void handleDelete(String(item.id))}>
                        Desactivar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
