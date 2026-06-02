import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { buildTurnosReturnUrl } from '../lib/turnosReturn';
import { DataGrid, type DataGridColumn, type DataGridRowAction, type DataGridSortState, type DataGridToolbarAction } from '../shared/components/DataGrid';

type Field = {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'date';
};

type ResourcePageProps = {
  title: string;
  endpoint: string;
  fields: Field[];
  turnosCreatedEntityQueryKey?: 'createdServiceId';
};

function createEmptyForm(fields: Field[]) {
  return fields.reduce<Record<string, string>>((acc, field) => ({ ...acc, [field.name]: '' }), {});
}

function toPayload(form: Record<string, string>, fields: Field[]) {
  return Object.fromEntries(
    Object.entries(form).map(([key, value]) => [key, fields.find((field) => field.name === key)?.type === 'number' ? Number(value || 0) : value]),
  );
}

export function ResourcePage({ title, endpoint, fields, turnosCreatedEntityQueryKey }: ResourcePageProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<Record<string, string>>(() => createEmptyForm(fields));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<DataGridSortState>(fields[0] ? { columnId: fields[0].name, direction: 'asc' } : null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formVisible, setFormVisible] = useState(false);
  const shouldReturnToTurnos = searchParams.get('returnTo') === 'turnos';
  const shouldOpenForm = searchParams.get('openForm') === '1';

  const columns = useMemo<DataGridColumn<Record<string, unknown>>[]>(() => fields.map((field) => ({
    id: field.name,
    header: field.label,
    sortable: true,
    align: field.type === 'number' ? 'right' : 'left',
    render: (item) => String(item[field.name] ?? ''),
  })), [fields]);
  const toolbarActions = useMemo<DataGridToolbarAction[]>(() => [
    {
      id: 'new-resource',
      label: `Nuevo ${title.slice(0, -1).toLowerCase() || 'registro'}`,
      onClick: () => {
        setEditingId(null);
        setForm(createEmptyForm(fields));
        setFormVisible(true);
      },
      variant: 'primary',
    },
  ], [fields, title]);
  const rowActions = useMemo<DataGridRowAction<Record<string, unknown>>[]>(() => [
    {
      id: 'edit',
      label: 'Editar',
      onClick: (item) => {
        setEditingId(String(item.id));
        setForm(fields.reduce<Record<string, string>>((acc, field) => ({
          ...acc,
          [field.name]: String(item[field.name] ?? ''),
        }), {}));
        setFormVisible(true);
      },
      variant: 'secondary',
    },
    {
      id: 'delete',
      label: 'Desactivar',
      onClick: (item) => void handleDelete(String(item.id)),
      variant: 'danger',
    },
  ], [fields]);
  const sortedItems = useMemo(() => {
    if (!sort) {
      return items;
    }

    const sorted = [...items];
    const field = fields.find((item) => item.name === sort.columnId);
    const factor = sort.direction === 'asc' ? 1 : -1;

    sorted.sort((left, right) => {
      const leftValue = left[sort.columnId];
      const rightValue = right[sort.columnId];

      if (field?.type === 'number') {
        return (Number(leftValue || 0) - Number(rightValue || 0)) * factor;
      }

      return String(leftValue ?? '').localeCompare(String(rightValue ?? '')) * factor;
    });

    return sorted;
  }, [fields, items, sort]);
  const paginatedItems = useMemo(() => {
    const startIndex = (page - 1) * pageSize;
    return sortedItems.slice(startIndex, startIndex + pageSize);
  }, [page, pageSize, sortedItems]);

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

  useEffect(() => {
    if (shouldOpenForm && shouldReturnToTurnos) {
      setEditingId(null);
      setForm(createEmptyForm(fields));
      setFormVisible(true);
    }
  }, [fields, shouldOpenForm, shouldReturnToTurnos]);

  useEffect(() => {
    setPage(1);
  }, [pageSize, search]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const payload = toPayload(form, fields);
      if (editingId) {
        await api.put(`${endpoint}/${editingId}`, payload);
        if (shouldReturnToTurnos) {
          navigate(buildTurnosReturnUrl({
            context: {
              fecha: searchParams.get('appointmentDate'),
              horaInicio: searchParams.get('appointmentStart'),
              horaFin: searchParams.get('appointmentEnd'),
              barberoId: searchParams.get('appointmentBarberId'),
              selectedClientId: searchParams.get('selectedClientId'),
            },
          }));
          return;
        }
      } else {
        const response = await api.post<Record<string, unknown>>(endpoint, payload);
        if (shouldReturnToTurnos && turnosCreatedEntityQueryKey) {
          navigate(buildTurnosReturnUrl({
            createdServiceId: turnosCreatedEntityQueryKey === 'createdServiceId' ? String(response.data.id ?? '') : null,
            context: {
              fecha: searchParams.get('appointmentDate'),
              horaInicio: searchParams.get('appointmentStart'),
              horaFin: searchParams.get('appointmentEnd'),
              barberoId: searchParams.get('appointmentBarberId'),
              selectedClientId: searchParams.get('selectedClientId'),
            },
          }));
          return;
        }
      }
      setEditingId(null);
      setForm(createEmptyForm(fields));
      setFormVisible(false);
      await load();
    } catch (submitError) {
      setError(humanizeApiError(submitError, { fallback: 'No pudimos guardar la información. Revisá los datos e intentá nuevamente.' }));
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await api.delete(`${endpoint}/${id}`);
      if (editingId === id) {
        setEditingId(null);
        setForm(createEmptyForm(fields));
        setFormVisible(false);
      }
      await load();
    } catch (deleteError) {
      setError(humanizeApiError(deleteError, { fallback: 'No pudimos completar la eliminación. Intentá nuevamente.' }));
    }
  }

  function closeForm() {
    if (shouldReturnToTurnos) {
      navigate(buildTurnosReturnUrl({
        context: {
          fecha: searchParams.get('appointmentDate'),
          horaInicio: searchParams.get('appointmentStart'),
          horaFin: searchParams.get('appointmentEnd'),
          barberoId: searchParams.get('appointmentBarberId'),
          selectedClientId: searchParams.get('selectedClientId'),
        },
      }));
      return;
    }

    setEditingId(null);
    setForm(createEmptyForm(fields));
    setFormVisible(false);
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm uppercase tracking-[0.2em] text-copper">Módulo</p>
        <h1 className="font-display text-4xl text-ink">{title}</h1>
      </div>

      {error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div> : null}

      {formVisible ? (
        <form onSubmit={handleSubmit} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl text-ink">{editingId ? 'Editar registro' : 'Nuevo registro'}</h2>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={closeForm}>
              Volver al listado
            </button>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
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
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white">{editingId ? 'Guardar cambios' : 'Guardar'}</button>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={closeForm}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-2xl text-ink">Listado</h2>
            {loading ? <span className="text-sm text-stone-500">Cargando...</span> : null}
          </div>
          <DataGrid
            rows={paginatedItems}
            columns={columns}
            getRowId={(item) => String(item.id)}
            loading={loading}
            emptyTitle={`No hay ${title.toLowerCase()} para mostrar.`}
            emptyDescription={`Cuando cargues ${title.toLowerCase()}, van a aparecer en este listado.`}
            noResultsTitle={`No encontramos ${title.toLowerCase()} con ese filtro.`}
            noResultsDescription="Probá ajustando la búsqueda actual."
            searchValue={search}
            searchPlaceholder={`Buscar ${title.toLowerCase()}`}
            onSearchChange={setSearch}
            toolbarActions={toolbarActions}
            rowActions={rowActions}
            sort={sort}
            onSortChange={setSort}
            pagination={{
              page,
              pageSize,
              total: sortedItems.length,
              pageSizeOptions: [10, 25, 50],
              onPageChange: setPage,
              onPageSizeChange: setPageSize,
            }}
            hasActiveFilters={Boolean(search.trim())}
            mobileCardTitle={(item) => String(item[fields[0]?.name ?? 'id'] ?? '')}
            mobileCardDescription={(item) => fields.slice(1).map((field) => `${field.label}: ${String(item[field.name] ?? '')}`).join(' · ')}
          />
        </div>
      )}
    </div>
  );
}
