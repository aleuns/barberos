import { FormEvent, useEffect, useMemo, useState } from 'react';
import { BarberAvatar } from '../features/barbers/components/BarberAvatar';
import { BarberPhotoUploader } from '../features/barbers/components/BarberPhotoUploader';
import { DismissibleErrorNotice } from '../components/DismissibleErrorNotice';
import { api } from '../lib/api';
import { describeApiError, type ApiErrorDescriptor } from '../lib/humanizeApiError';
import { useI18n } from '../shared/i18n/i18n';

type Barber = {
  id: string;
  nombre: string;
  apellido: string;
  telefono: string;
  email?: string | null;
  fotoUrl?: string | null;
  colorCalendario: string;
  porcentajeComision: number;
  observaciones?: string | null;
};

type BarberFormState = {
  nombre: string;
  apellido: string;
  telefono: string;
  email: string;
  colorCalendario: string;
  porcentajeComision: string;
  observaciones: string;
};

const emptyForm: BarberFormState = {
  nombre: '',
  apellido: '',
  telefono: '',
  email: '',
  colorCalendario: '#a95d2d',
  porcentajeComision: '0',
  observaciones: '',
};

export function BarberosPage() {
  const { t } = useI18n();
  const [barberos, setBarberos] = useState<Barber[]>([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<BarberFormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiErrorDescriptor | null>(null);
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [pendingPhotoPreview, setPendingPhotoPreview] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get('/barberos');
      setBarberos(data);
    } catch (loadError) {
      setError(describeApiError(loadError, { fallback: 'No pudimos cargar el equipo. Intentá nuevamente.' }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const visibleBarberos = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return barberos;
    return barberos.filter((barbero) => `${barbero.nombre} ${barbero.apellido}`.toLowerCase().includes(query));
  }, [barberos, search]);

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm);
    setError(null);
    setPendingPhotoFile(null);
    setPendingPhotoPreview(null);
    setRemovePhoto(false);
  }

  function startEditing(barbero: Barber) {
    setEditingId(barbero.id);
    setError(null);
    setForm({
      nombre: barbero.nombre,
      apellido: barbero.apellido,
      telefono: barbero.telefono,
      email: barbero.email || '',
      colorCalendario: barbero.colorCalendario || '#a95d2d',
      porcentajeComision: String(barbero.porcentajeComision ?? 0),
      observaciones: barbero.observaciones || '',
    });
    setPendingPhotoFile(null);
    setPendingPhotoPreview(null);
    setRemovePhoto(false);
  }

  async function syncPhoto(barberoId: string, currentPhotoUrl?: string | null) {
    if (removePhoto && currentPhotoUrl) {
      await api.delete(`/barberos/${barberoId}/foto`);
    }

    if (pendingPhotoFile) {
      const formData = new FormData();
      formData.append('photo', pendingPhotoFile);
      await api.post(`/barberos/${barberoId}/foto`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    const payload = {
      nombre: form.nombre,
      apellido: form.apellido,
      telefono: form.telefono,
      email: form.email,
      colorCalendario: form.colorCalendario,
      porcentajeComision: Number(form.porcentajeComision || 0),
      observaciones: form.observaciones || null,
    };

    try {
      if (editingId) {
        const current = barberos.find((item) => item.id === editingId);
        await api.put(`/barberos/${editingId}`, payload);
        await syncPhoto(editingId, current?.fotoUrl);
      } else {
        const { data } = await api.post('/barberos', payload);
        await syncPhoto(data.id);
      }

      resetForm();
      await load();
    } catch (submitError) {
      setError(describeApiError(submitError, { fallback: 'No pudimos guardar el barbero. Revisá los datos e intentá nuevamente.' }));
    } finally {
      setSaving(false);
    }
  }

  async function handleDisable(id: string) {
    setError(null);
    try {
      await api.delete(`/barberos/${id}`);
      if (editingId === id) {
        resetForm();
      }
      await load();
    } catch (deleteError) {
      setError(describeApiError(deleteError, { fallback: 'No pudimos desactivar el barbero. Intentá nuevamente.' }));
    }
  }

  const editingBarber = editingId ? barberos.find((barbero) => barbero.id === editingId) ?? null : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Equipo</p>
          <h1 className="font-display text-4xl text-ink">Barberos y profesionales</h1>
          <p className="mt-2 max-w-2xl text-sm text-stone-600">Gestioná la ficha profesional, foto de perfil y color de agenda de cada barbero. Las fotos se reutilizan en columnas, selectores y tarjetas.</p>
        </div>
        <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3" placeholder="Buscar barbero" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[420px,1fr]">
        <form onSubmit={handleSubmit} className="space-y-5 rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl text-ink">{editingId ? 'Editar barbero' : 'Nuevo barbero'}</h2>
              <p className="text-sm text-stone-500">Completá la ficha y ajustá la foto con recorte circular.</p>
            </div>
            {editingId ? (
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={resetForm}>
                Cancelar
              </button>
            ) : null}
          </div>

          {error ? <DismissibleErrorNotice error={error} onDismiss={() => setError(null)} /> : null}

          <BarberPhotoUploader
            nombre={form.nombre || editingBarber?.nombre || 'Barbero'}
            apellido={form.apellido || editingBarber?.apellido || 'Nuevo'}
            currentPhotoUrl={removePhoto ? null : editingBarber?.fotoUrl}
            previewUrl={pendingPhotoPreview}
            onPhotoChange={(file, previewUrl) => {
              setPendingPhotoFile(file);
              setPendingPhotoPreview(previewUrl);
              setRemovePhoto(false);
            }}
            onRemove={() => {
              setPendingPhotoFile(null);
              setPendingPhotoPreview(null);
              setRemovePhoto(true);
            }}
            disabled={saving}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">Nombre</span>
              <input required className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.nombre} onChange={(event) => setForm((current) => ({ ...current, nombre: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">Apellido</span>
              <input required className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.apellido} onChange={(event) => setForm((current) => ({ ...current, apellido: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">Teléfono</span>
              <input required className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.telefono} onChange={(event) => setForm((current) => ({ ...current, telefono: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">Email</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">Comisión (%)</span>
              <input type="number" min={0} max={100} className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.porcentajeComision} onChange={(event) => setForm((current) => ({ ...current, porcentajeComision: event.target.value }))} />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">Color de agenda</span>
              <div className="flex items-center gap-3 rounded-2xl border border-stone-300 bg-white px-4 py-3">
                <input type="color" className="h-9 w-9 rounded-full border-0 bg-transparent p-0" value={form.colorCalendario} onChange={(event) => setForm((current) => ({ ...current, colorCalendario: event.target.value }))} />
                <span className="text-sm text-stone-600">{form.colorCalendario}</span>
              </div>
            </label>
          </div>

          <label className="block text-sm text-stone-700">
            <span className="mb-2 block">Observaciones</span>
            <textarea className="min-h-28 w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.observaciones} onChange={(event) => setForm((current) => ({ ...current, observaciones: event.target.value }))} />
          </label>

          <button className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60" disabled={saving}>
            {saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Crear barbero'}
          </button>
        </form>

        <div className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl text-ink">Equipo activo</h2>
              <p className="text-sm text-stone-500">{loading ? 'Cargando barberos...' : `${visibleBarberos.length} profesionales visibles`}</p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {visibleBarberos.map((barbero) => (
              <article key={barbero.id} className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
                <div className="flex items-start gap-4">
                  <BarberAvatar nombre={barbero.nombre} apellido={barbero.apellido} fotoUrl={barbero.fotoUrl} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-2xl text-ink">{barbero.nombre} {barbero.apellido}</h3>
                        <p className="text-sm text-stone-500">{barbero.telefono}</p>
                        {barbero.email ? <p className="text-sm text-stone-500">{barbero.email}</p> : null}
                      </div>
                      <span className="rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ backgroundColor: barbero.colorCalendario }}>
                        {barbero.porcentajeComision}%
                      </span>
                    </div>
                    {barbero.observaciones ? <p className="mt-3 text-sm text-stone-600">{barbero.observaciones}</p> : null}
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className="rounded-2xl bg-ink px-4 py-2 text-sm font-semibold text-white" onClick={() => startEditing(barbero)}>
                    Editar
                  </button>
                  <button type="button" className="rounded-2xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-600" onClick={() => void handleDisable(barbero.id)}>
                    Desactivar
                  </button>
                </div>
              </article>
            ))}

            {!loading && visibleBarberos.length === 0 ? (
              <div className="rounded-[1.75rem] border border-dashed border-stone-300 bg-stone-50 p-8 text-sm text-stone-500">
                No hay barberos que coincidan con la búsqueda actual.
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
