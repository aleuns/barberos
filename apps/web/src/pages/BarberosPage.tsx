import { FormEvent, useEffect, useMemo, useState } from 'react';
import { BarberAvatar } from '../features/barbers/components/BarberAvatar';
import { BarberPhotoUploader } from '../features/barbers/components/BarberPhotoUploader';
import { DismissibleErrorNotice } from '../components/DismissibleErrorNotice';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { describeApiError, type ApiErrorDescriptor } from '../lib/humanizeApiError';
import { useI18n } from '../shared/i18n/i18n';

type Barber = {
  id: string;
  usuarioId?: string | null;
  accessStatus?: 'NO_ACCESS' | 'PENDING_INVITATION' | 'EXPIRED_INVITATION' | 'REVOKED_INVITATION' | 'LINKED' | 'REVOKED_ACCESS';
  pendingInvitation?: {
    id: string;
    email: string;
    status: string;
    expiresAt: string;
    lastSentAt: string | null;
    createdAt: string;
  } | null;
  nombre: string;
  apellido: string;
  telefono: string;
  email?: string | null;
  fotoUrl?: string | null;
  colorCalendario: string;
  porcentajeComision: number;
  publicRole?: string | null;
  bioShort?: string | null;
  observaciones?: string | null;
};

type AccessUser = {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: 'OWNER' | 'ADMIN' | 'BARBERO' | 'CAJERO' | 'STOCK';
  active: boolean;
  barberProfile: { id: string; name: string } | null;
};

type PublicService = {
  id: string;
  name: string;
  category: string;
  durationMinutes: number;
  publicPrice: number;
};

type PublicProfessionalConfig = {
  id: string;
  serviceIds: string[];
  availability: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
  }>;
};

const weekdayOptions = [
  { dayOfWeek: 1, label: 'Lunes' },
  { dayOfWeek: 2, label: 'Martes' },
  { dayOfWeek: 3, label: 'Miércoles' },
  { dayOfWeek: 4, label: 'Jueves' },
  { dayOfWeek: 5, label: 'Viernes' },
  { dayOfWeek: 6, label: 'Sábado' },
  { dayOfWeek: 0, label: 'Domingo' },
];

type BarberFormState = {
  nombre: string;
  apellido: string;
  telefono: string;
  email: string;
  createUserAccess: boolean;
  sendActivationEmail: boolean;
  colorCalendario: string;
  porcentajeComision: string;
  publicRole: string;
  bioShort: string;
  observaciones: string;
};

const emptyForm: BarberFormState = {
  nombre: '',
  apellido: '',
  telefono: '',
  email: '',
  createUserAccess: false,
  sendActivationEmail: false,
  colorCalendario: '#a95d2d',
  porcentajeComision: '0',
  publicRole: '',
  bioShort: '',
  observaciones: '',
};

type ViewMode = 'list' | 'form' | 'services';

export function BarberosPage() {
  useI18n();
  const { sucursales, activeSucursalId } = useAuth();
  const [barberos, setBarberos] = useState<Barber[]>([]);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [selectedBarberId, setSelectedBarberId] = useState<string | null>(null);
  const [form, setForm] = useState<BarberFormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiErrorDescriptor | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [publicServices, setPublicServices] = useState<PublicService[]>([]);
  const [publicProfessionalConfigs, setPublicProfessionalConfigs] = useState<PublicProfessionalConfig[]>([]);
  const [publicConfigMessage, setPublicConfigMessage] = useState<string | null>(null);
  const [savingPublicServicesId, setSavingPublicServicesId] = useState<string | null>(null);
  const [savingPublicAvailabilityId, setSavingPublicAvailabilityId] = useState<string | null>(null);
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [pendingPhotoPreview, setPendingPhotoPreview] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [accessBusyBarberId, setAccessBusyBarberId] = useState<string | null>(null);
  const [accessUsers, setAccessUsers] = useState<AccessUser[]>([]);
  const [accessUsersLoading, setAccessUsersLoading] = useState(false);
  const [selectedAccessUserId, setSelectedAccessUserId] = useState('');

  async function loadAccessUsers() {
    setAccessUsersLoading(true);
    try {
      const { data } = await api.get<{ items: AccessUser[] }>('/account/users');
      setAccessUsers(data.items);
    } catch (loadError) {
      setError(describeApiError(loadError, { fallback: 'No pudimos cargar los usuarios disponibles para vincular profesionales.' }));
    } finally {
      setAccessUsersLoading(false);
    }
  }

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [barberosResponse, landingResponse] = await Promise.allSettled([
        api.get('/barberos'),
        api.get('/landing-config'),
      ]);

      if (barberosResponse.status === 'fulfilled') {
        setBarberos(barberosResponse.value.data);
      } else {
        throw barberosResponse.reason;
      }

      if (landingResponse.status === 'fulfilled') {
        setPublicServices((landingResponse.value.data.services ?? []).map((service: Record<string, unknown>) => ({
          id: String(service.id),
          name: String(service.name),
          category: String(service.category),
          durationMinutes: Number(service.durationMinutes),
          publicPrice: Number(service.publicPrice),
        })));
        setPublicProfessionalConfigs((landingResponse.value.data.professionals ?? []).map((professional: Record<string, unknown>) => ({
          id: String(professional.id),
          serviceIds: Array.isArray(professional.serviceIds) ? professional.serviceIds.map((item) => String(item)) : [],
          availability: Array.isArray(professional.availability)
            ? professional.availability.map((range) => ({
              dayOfWeek: Number((range as Record<string, unknown>).dayOfWeek),
              startTime: String((range as Record<string, unknown>).startTime),
              endTime: String((range as Record<string, unknown>).endTime),
            }))
            : [],
        })));
        setPublicConfigMessage(null);
      } else {
        setPublicServices([]);
        setPublicProfessionalConfigs([]);
        setPublicConfigMessage('La configuración pública de landing no está disponible para esta cuenta o todavía no fue habilitada.');
      }
    } catch (loadError) {
      setError(describeApiError(loadError, { fallback: 'No pudimos cargar el equipo. Intentá nuevamente.' }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    void loadAccessUsers();
  }, [activeSucursalId]);

  const activeBranch = useMemo(
    () => sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null,
    [activeSucursalId, sucursales],
  );

  const visibleBarberos = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return barberos;
    return barberos.filter((barbero) => `${barbero.nombre} ${barbero.apellido}`.toLowerCase().includes(query));
  }, [barberos, search]);

  const publicConfigByBarberId = useMemo(
    () => new Map(publicProfessionalConfigs.map((item) => [item.id, item])),
    [publicProfessionalConfigs],
  );

  const selectedBarber = useMemo(
    () => selectedBarberId ? barberos.find((barbero) => barbero.id === selectedBarberId) ?? null : null,
    [barberos, selectedBarberId],
  );

  const editingBarber = editingId ? barberos.find((barbero) => barbero.id === editingId) ?? null : null;

  const editingBarberHasActiveAccess = editingBarber?.accessStatus === 'LINKED';

  const linkedAccessUser = useMemo(() => {
    if (!editingBarber || !editingBarberHasActiveAccess) {
      return null;
    }

    return accessUsers.find((user) => user.barberProfile?.id === editingBarber.id || user.userId === editingBarber.usuarioId) ?? null;
  }, [accessUsers, editingBarber, editingBarberHasActiveAccess]);

  const eligibleAccessUsers = useMemo(() => {
    if (!editingBarber) {
      return [];
    }

    return accessUsers.filter((user) => user.role === 'BARBERO' && user.active && (!user.barberProfile || user.barberProfile.id === editingBarber.id));
  }, [accessUsers, editingBarber]);

  useEffect(() => {
    if (!editingBarber) {
      setSelectedAccessUserId('');
      return;
    }

    const currentLinked = eligibleAccessUsers.find((user) => user.barberProfile?.id === editingBarber.id) ?? null;
    setSelectedAccessUserId(currentLinked?.id ?? '');
  }, [editingBarber, eligibleAccessUsers]);

  useEffect(() => {
    if (viewMode === 'services' && selectedBarberId && !selectedBarber && !loading) {
      closeServices();
    }
  }, [loading, selectedBarber, selectedBarberId, viewMode]);

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm);
    setError(null);
    setNotice(null);
    setPendingPhotoFile(null);
    setPendingPhotoPreview(null);
    setRemovePhoto(false);
  }

  function startCreating() {
    resetForm();
    setViewMode('form');
  }

  function startEditing(barbero: Barber) {
    setEditingId(barbero.id);
    setViewMode('form');
    setError(null);
    setForm({
      nombre: barbero.nombre,
      apellido: barbero.apellido,
      telefono: barbero.telefono,
      email: barbero.email || '',
      createUserAccess: false,
      sendActivationEmail: false,
      colorCalendario: barbero.colorCalendario || '#a95d2d',
      porcentajeComision: String(barbero.porcentajeComision ?? 0),
      publicRole: barbero.publicRole || '',
      bioShort: barbero.bioShort || '',
      observaciones: barbero.observaciones || '',
    });
    setPendingPhotoFile(null);
    setPendingPhotoPreview(null);
    setRemovePhoto(false);
  }

  function closeForm() {
    resetForm();
    setViewMode('list');
  }

  function startManagingServices(barbero: Barber) {
    setSelectedBarberId(barbero.id);
    setError(null);
    setViewMode('services');
  }

  function closeServices() {
    setSelectedBarberId(null);
    setError(null);
    setViewMode('list');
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
    let successNotice: string | null = null;

    const payload = {
      nombre: form.nombre,
      apellido: form.apellido,
      telefono: form.telefono,
      email: form.email,
      createUserAccess: !editingId ? form.createUserAccess : false,
      sendActivationEmail: !editingId ? form.createUserAccess && form.sendActivationEmail : false,
      colorCalendario: form.colorCalendario,
      porcentajeComision: Number(form.porcentajeComision || 0),
      publicRole: form.publicRole || null,
      bioShort: form.bioShort || null,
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
        successNotice = data.invitationCreated
          ? (data.invitationDelivery?.sent
              ? 'Profesional creado e invitacion enviada por email.'
              : 'Profesional creado con invitacion pendiente. El email no pudo enviarse automaticamente.')
          : 'Profesional guardado.';
      }

      resetForm();
      await load();
      setNotice(successNotice);
      setViewMode('list');
    } catch (submitError) {
      setError(describeApiError(submitError, { fallback: 'No pudimos guardar el profesional. Revisá los datos e intentá nuevamente.' }));
    } finally {
      setSaving(false);
    }
  }

  async function handleDisable(id: string) {
    setError(null);
    setNotice(null);
    try {
      await api.delete(`/barberos/${id}`);
      if (editingId === id) {
        resetForm();
        setViewMode('list');
      }
      if (selectedBarberId === id) {
        closeServices();
      }
      await load();
    } catch (deleteError) {
      setError(describeApiError(deleteError, { fallback: 'No pudimos desactivar el profesional. Intentá nuevamente.' }));
    }
  }

  async function handleManageAccess(barbero: Barber) {
    if (!barbero.email?.trim()) {
      setError({ message: 'Debes cargar un email válido en la ficha del profesional antes de gestionar su acceso.' });
      return;
    }

    setAccessBusyBarberId(barbero.id);
    setError(null);
    setNotice(null);

    try {
      if (barbero.accessStatus === 'PENDING_INVITATION') {
        await api.post(`/barberos/${barbero.id}/invitations/resend`, { email: barbero.email });
        setNotice('Se reenvio la invitacion del profesional.');
      } else if (barbero.accessStatus === 'LINKED') {
        await api.post(`/barberos/${barbero.id}/access`, { sendActivationEmail: true });
        setNotice('Se reenvio la activacion del acceso del profesional.');
      } else {
        const { data } = await api.post(`/barberos/${barbero.id}/invitations`);
        setNotice(data.delivery?.sent
          ? 'Se envio la invitacion del profesional.'
          : 'Se creo la invitacion del profesional, pero el email no pudo enviarse automaticamente.');
      }
      await load();
    } catch (accessError) {
      setError(describeApiError(accessError, { fallback: 'No pudimos gestionar el acceso del profesional.' }));
    } finally {
      setAccessBusyBarberId(null);
    }
  }

  async function handleRevokeInvitation(barbero: Barber) {
    setAccessBusyBarberId(barbero.id);
    setError(null);
    setNotice(null);

    try {
      await api.post(`/barberos/${barbero.id}/invitations/revoke`, { reason: 'BARBER_PAGE_MANUAL_REVOKE' });
      setNotice('Se revoco la invitacion pendiente del profesional.');
      await load();
    } catch (revokeError) {
      setError(describeApiError(revokeError, { fallback: 'No pudimos revocar la invitacion pendiente.' }));
    } finally {
      setAccessBusyBarberId(null);
    }
  }

  async function handleRevokeAccess(barbero: Barber) {
    setAccessBusyBarberId(barbero.id);
    setError(null);
    setNotice(null);

    try {
      await api.post(`/barberos/${barbero.id}/access/revoke`, { reason: 'BARBER_PAGE_MANUAL_REVOKE' });
      setNotice('Se revoco el acceso activo del profesional.');
      await load();
      await loadAccessUsers();
    } catch (revokeError) {
      setError(describeApiError(revokeError, { fallback: 'No pudimos revocar el acceso activo del profesional.' }));
    } finally {
      setAccessBusyBarberId(null);
    }
  }

  async function handleLinkExistingUser(barbero: Barber) {
    if (!selectedAccessUserId) {
      setError({ message: 'Selecciona un usuario profesional existente para vincular.' });
      return;
    }

    setAccessBusyBarberId(barbero.id);
    setError(null);
    setNotice(null);

    try {
      await api.post(`/account/users/${selectedAccessUserId}/link-barber`, {
        barberId: barbero.id,
      });
      setNotice('Se vinculo el usuario existente con este profesional.');
      await load();
      await loadAccessUsers();
    } catch (linkError) {
      setError(describeApiError(linkError, { fallback: 'No pudimos vincular el usuario existente con este profesional.' }));
    } finally {
      setAccessBusyBarberId(null);
    }
  }

  function getBarberAccessLabel(barbero: Barber) {
    if (!barbero.email?.trim()) {
      return 'Sin email';
    }

    if (barbero.accessStatus === 'LINKED') {
      return 'Vinculado';
    }

    if (barbero.accessStatus === 'PENDING_INVITATION') {
      return 'Invitación pendiente';
    }

    if (barbero.accessStatus === 'EXPIRED_INVITATION') {
      return 'Invitación vencida';
    }

    if (barbero.accessStatus === 'REVOKED_INVITATION') {
      return 'Invitación revocada';
    }

    if (barbero.accessStatus === 'REVOKED_ACCESS') {
      return 'Acceso revocado';
    }

    return 'Sin acceso';
  }

  function getBarberAccessBadgeClasses(barbero: Barber) {
    if (!barbero.email?.trim()) {
      return 'border-stone-200 bg-stone-100 text-stone-700';
    }

    if (barbero.accessStatus === 'LINKED') {
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    }

    if (barbero.accessStatus === 'PENDING_INVITATION') {
      return 'border-sky-200 bg-sky-50 text-sky-800';
    }

    if (barbero.accessStatus === 'EXPIRED_INVITATION') {
      return 'border-orange-200 bg-orange-50 text-orange-800';
    }

    if (barbero.accessStatus === 'REVOKED_INVITATION') {
      return 'border-rose-200 bg-rose-50 text-rose-800';
    }

    if (barbero.accessStatus === 'REVOKED_ACCESS') {
      return 'border-rose-200 bg-rose-50 text-rose-800';
    }

    return 'border-amber-200 bg-amber-50 text-amber-800';
  }

  function getBarberAccessActionLabel(barbero: Barber) {
    if (barbero.accessStatus === 'PENDING_INVITATION' || barbero.accessStatus === 'EXPIRED_INVITATION' || barbero.accessStatus === 'REVOKED_INVITATION') {
      return 'Reenviar invitación';
    }

    if (barbero.accessStatus === 'LINKED') {
      return 'Reenviar activación';
    }

    return 'Invitar profesional';
  }

  function getBarberAccessHelperText(barbero: Barber) {
    if (!barbero.email?.trim()) {
      return 'Cargá un email para habilitar invitaciones o vínculo de acceso.';
    }

    if (barbero.accessStatus === 'LINKED') {
      return 'El profesional ya tiene un acceso activo vinculado a la cuenta.';
    }

    if (barbero.accessStatus === 'PENDING_INVITATION') {
      return barbero.pendingInvitation?.expiresAt
        ? `La invitación está pendiente y vence el ${new Date(barbero.pendingInvitation.expiresAt).toLocaleString('es-AR')}.`
        : 'La invitación está pendiente de aceptación.';
    }

    if (barbero.accessStatus === 'EXPIRED_INVITATION') {
      return 'La última invitación venció. Puedes reenviarla para generar un enlace nuevo.';
    }

    if (barbero.accessStatus === 'REVOKED_INVITATION') {
      return 'La última invitación fue revocada. Puedes emitir una nueva cuando quieras.';
    }

    if (barbero.accessStatus === 'REVOKED_ACCESS') {
      return 'El acceso anterior fue revocado. Puedes invitar de nuevo o vincular otro usuario.';
    }

    return 'Todavía no existe acceso ni invitación para este profesional.';
  }

  async function handleSavePublicServices(barberoId: string) {
    const target = publicConfigByBarberId.get(barberoId);
    if (!target) {
      return;
    }

    try {
      setError(null);
      setSavingPublicServicesId(barberoId);
      await api.put(`/landing-config/professional-services/${barberoId}`, { serviceIds: target.serviceIds });
    } catch (saveError) {
      setError(describeApiError(saveError, { fallback: 'No pudimos guardar los servicios públicos de este profesional.' }));
    } finally {
      setSavingPublicServicesId(null);
    }
  }

  async function handleSavePublicAvailability(barberoId: string) {
    const target = publicConfigByBarberId.get(barberoId);
    if (!target) {
      return;
    }

    try {
      setError(null);
      setSavingPublicAvailabilityId(barberoId);
      await api.put(`/landing-config/professional-availability/${barberoId}`, {
        availability: target.availability.filter((range) => range.startTime && range.endTime),
      });
    } catch (saveError) {
      setError(describeApiError(saveError, { fallback: 'No pudimos guardar la agenda pública de este profesional.' }));
    } finally {
      setSavingPublicAvailabilityId(null);
    }
  }

  function updatePublicServiceSelection(barberoId: string, serviceId: string, checked: boolean) {
    setPublicProfessionalConfigs((current) => current.map((item) => item.id === barberoId ? {
      ...item,
      serviceIds: checked ? [...item.serviceIds, serviceId] : item.serviceIds.filter((currentServiceId) => currentServiceId !== serviceId),
    } : item));
  }

  function updatePublicAvailability(barberoId: string, dayOfWeek: number, patch: { enabled?: boolean; startTime?: string; endTime?: string }) {
    setPublicProfessionalConfigs((current) => current.map((item) => {
      if (item.id !== barberoId) {
        return item;
      }

      const currentRange = item.availability.find((range) => range.dayOfWeek === dayOfWeek);

      if (patch.enabled === false) {
        return {
          ...item,
          availability: item.availability.filter((range) => range.dayOfWeek !== dayOfWeek),
        };
      }

      if (!currentRange) {
        return {
          ...item,
          availability: [...item.availability, {
            dayOfWeek,
            startTime: patch.startTime ?? '09:00',
            endTime: patch.endTime ?? '18:00',
          }].sort((left, right) => left.dayOfWeek - right.dayOfWeek),
        };
      }

      return {
        ...item,
        availability: item.availability.map((range) => range.dayOfWeek === dayOfWeek ? {
          ...range,
          startTime: patch.startTime ?? range.startTime,
          endTime: patch.endTime ?? range.endTime,
        } : range),
      };
    }));
  }

  const selectedPublicConfig = selectedBarberId ? publicConfigByBarberId.get(selectedBarberId) ?? null : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Equipo</p>
          <h1 className="font-display text-4xl text-ink">Profesionales de esta sucursal</h1>
          <p className="mt-2 max-w-2xl text-sm text-stone-600">
            {activeBranch
              ? `Estás gestionando el equipo y la agenda pública de ${activeBranch.nombre}.`
              : 'Gestioná la ficha profesional, foto de perfil y color de agenda de cada profesional.'}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3" placeholder="Buscar profesional" value={search} onChange={(event) => setSearch(event.target.value)} />
          {viewMode === 'list' ? (
            <button type="button" className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white" onClick={startCreating}>
              Nuevo profesional
            </button>
          ) : null}
        </div>
      </div>

      {error ? <DismissibleErrorNotice error={error} onDismiss={() => setError(null)} /> : null}
      {notice ? (
        <section className="rounded-3xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-800">
          <div className="flex items-start justify-between gap-4">
            <p>{notice}</p>
            <button type="button" className="rounded-full border border-emerald-200 px-3 py-1 text-xs font-semibold" onClick={() => setNotice(null)}>
              Cerrar
            </button>
          </div>
        </section>
      ) : null}

      {viewMode === 'form' ? (
        <form onSubmit={handleSubmit} className="space-y-5 rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl text-ink">{editingId ? 'Editar profesional' : 'Nuevo profesional'}</h2>
              <p className="text-sm text-stone-500">Completá la ficha y ajustá la foto con recorte circular.</p>
            </div>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={closeForm}>
              Cancelar
            </button>
          </div>

          <BarberPhotoUploader
            nombre={form.nombre || editingBarber?.nombre || 'Profesional'}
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
            {editingBarber ? (
              <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700 sm:col-span-2">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium text-stone-900">Acceso del profesional</p>
                    <p className="mt-1 text-xs text-stone-500">Esta acción usa el email guardado actualmente. Si lo cambiaste arriba, primero guardá la ficha.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${getBarberAccessBadgeClasses(editingBarber)}`}>
                      {getBarberAccessLabel(editingBarber)}
                    </span>
                    <button
                      type="button"
                      disabled={accessBusyBarberId === editingBarber.id || !editingBarber.email}
                      className="rounded-2xl border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 disabled:opacity-60"
                      onClick={() => void handleManageAccess(editingBarber)}
                    >
                      {accessBusyBarberId === editingBarber.id
                        ? 'Procesando...'
                        : getBarberAccessActionLabel(editingBarber)}
                    </button>
                    {editingBarber.accessStatus === 'PENDING_INVITATION' ? (
                      <button
                        type="button"
                        disabled={accessBusyBarberId === editingBarber.id}
                        className="rounded-2xl border border-rose-200 px-4 py-2 text-xs font-semibold text-rose-700 disabled:opacity-60"
                        onClick={() => void handleRevokeInvitation(editingBarber)}
                      >
                        {accessBusyBarberId === editingBarber.id ? 'Procesando...' : 'Revocar invitación'}
                      </button>
                    ) : null}
                    {editingBarber.accessStatus === 'LINKED' ? (
                      <button
                        type="button"
                        disabled={accessBusyBarberId === editingBarber.id}
                        className="rounded-2xl border border-rose-200 px-4 py-2 text-xs font-semibold text-rose-700 disabled:opacity-60"
                        onClick={() => void handleRevokeAccess(editingBarber)}
                      >
                        {accessBusyBarberId === editingBarber.id ? 'Procesando...' : 'Revocar acceso'}
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="mt-3 rounded-2xl border border-stone-200 bg-white px-4 py-3">
                  <p className="text-xs uppercase tracking-[0.14em] text-stone-500">Vinculo manual</p>
                  <p className="mt-1 text-sm text-stone-600">
                    {linkedAccessUser
                      ? `Usuario asociado actualmente: ${linkedAccessUser.name} (${linkedAccessUser.email}).`
                      : 'Sin acceso activo. Puedes enviar una invitación al email actual de la ficha o vincular un usuario profesional existente.'}
                  </p>
                  <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <select
                      value={selectedAccessUserId}
                      onChange={(event) => setSelectedAccessUserId(event.target.value)}
                      disabled={accessUsersLoading || accessBusyBarberId === editingBarber.id || eligibleAccessUsers.length === 0}
                      className="w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm text-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <option value="">
                        {eligibleAccessUsers.length === 0 ? 'No hay usuarios profesionales disponibles' : 'Selecciona un usuario profesional'}
                      </option>
                      {eligibleAccessUsers.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.name} · {user.email}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={accessUsersLoading || accessBusyBarberId === editingBarber.id || !selectedAccessUserId}
                      className="rounded-2xl border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 disabled:opacity-60"
                      onClick={() => void handleLinkExistingUser(editingBarber)}
                    >
                      {accessBusyBarberId === editingBarber.id ? 'Procesando...' : 'Vincular usuario existente'}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            {!editingId ? (
              <label className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700 sm:col-span-2">
                <input type="checkbox" className="mt-1 h-4 w-4 rounded border-stone-300" checked={form.createUserAccess} onChange={(event) => setForm((current) => ({ ...current, createUserAccess: event.target.checked, sendActivationEmail: event.target.checked ? current.sendActivationEmail : false }))} />
                <span>
                  <span className="block font-medium text-stone-900">Preparar acceso para este profesional</span>
                  <span className="mt-1 block text-xs text-stone-500">Usa el email cargado para poder enviar una invitación de acceso y dejar el profesional en estado pendiente.</span>
                </span>
              </label>
            ) : null}
            {!editingId && form.createUserAccess ? (
              <label className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700 sm:col-span-2">
                <input type="checkbox" className="mt-1 h-4 w-4 rounded border-stone-300" checked={form.sendActivationEmail} onChange={(event) => setForm((current) => ({ ...current, sendActivationEmail: event.target.checked }))} />
                <span>
                  <span className="block font-medium text-stone-900">Enviar invitación ahora</span>
                  <span className="mt-1 block text-xs text-stone-500">El profesional recibe un enlace para aceptar la invitación, validar correo y definir su contraseña.</span>
                </span>
              </label>
            ) : null}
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
            <label className="text-sm text-stone-700 sm:col-span-2">
              <span className="mb-2 block">Especialidad visible</span>
              <input
                className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                value={form.publicRole}
                onChange={(event) => setForm((current) => ({ ...current, publicRole: event.target.value }))}
                placeholder="Ej: Peluquero, Colorista, Manicurista"
              />
            </label>
          </div>

          <label className="block text-sm text-stone-700">
            <span className="mb-2 block">Presentación corta</span>
            <textarea
              className="min-h-24 w-full rounded-2xl border border-stone-300 px-4 py-3"
              value={form.bioShort}
              onChange={(event) => setForm((current) => ({ ...current, bioShort: event.target.value }))}
              placeholder="Texto breve para mostrar en la landing pública del profesional."
            />
          </label>

          <label className="block text-sm text-stone-700">
            <span className="mb-2 block">Observaciones</span>
            <textarea className="min-h-28 w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.observaciones} onChange={(event) => setForm((current) => ({ ...current, observaciones: event.target.value }))} />
          </label>

          <button className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60" disabled={saving}>
            {saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Crear profesional'}
          </button>
        </form>
      ) : null}

      {viewMode === 'services' ? (
        <div className="space-y-6 rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-4">
              {selectedBarber ? (
                <BarberAvatar nombre={selectedBarber.nombre} apellido={selectedBarber.apellido} fotoUrl={selectedBarber.fotoUrl} size="xl" />
              ) : null}
              <div>
                <p className="text-sm uppercase tracking-[0.18em] text-copper">Servicios del profesional</p>
                <h2 className="font-display text-3xl text-ink">
                  {selectedBarber ? `${selectedBarber.nombre} ${selectedBarber.apellido}` : 'Profesional no disponible'}
                </h2>
                <p className="mt-2 max-w-3xl text-sm text-stone-600">
                  Los servicios son comunes a toda la cuenta. Acá definís cuáles ofrece este profesional en la landing pública y su agenda semanal visible.
                </p>
              </div>
            </div>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={closeServices}>
              Volver al equipo
            </button>
          </div>

          {publicConfigMessage ? (
            <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-600">
              {publicConfigMessage}
            </div>
          ) : null}

          {!selectedBarber ? (
            <div className="rounded-[1.75rem] border border-dashed border-stone-300 bg-stone-50 p-8 text-sm text-stone-500">
              El profesional seleccionado ya no está disponible en esta sucursal.
            </div>
          ) : !selectedPublicConfig ? (
            <div className="rounded-[1.75rem] border border-dashed border-stone-300 bg-stone-50 p-8 text-sm text-stone-500">
              Este profesional todavía no tiene configuración pública disponible.
            </div>
          ) : (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr),minmax(0,1fr)]">
              <section className="space-y-4 rounded-[1.5rem] border border-stone-200 bg-stone-50 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-copper">Servicios públicos</p>
                    <p className="mt-1 text-sm text-stone-600">Elegí una sola vez qué servicios de la cuenta muestra este profesional.</p>
                  </div>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 disabled:opacity-60" disabled={savingPublicServicesId === selectedBarber.id} onClick={() => void handleSavePublicServices(selectedBarber.id)}>
                    {savingPublicServicesId === selectedBarber.id ? 'Guardando...' : 'Guardar servicios'}
                  </button>
                </div>

                <div className="grid gap-2">
                  {publicServices.map((service) => {
                    const checked = selectedPublicConfig.serviceIds.includes(service.id);

                    return (
                      <label key={`${selectedBarber.id}-${service.id}`} className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">
                        <input type="checkbox" checked={checked} onChange={(event) => updatePublicServiceSelection(selectedBarber.id, service.id, event.target.checked)} />
                        <span>
                          <strong className="text-ink">{service.name}</strong>
                          <span className="block text-xs text-stone-500">{service.category} · {service.durationMinutes} min · ${service.publicPrice}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-copper">Agenda pública semanal</p>
                    <p className="mt-1 text-sm text-stone-600">Estas franjas alimentan la disponibilidad visible para la reserva pública.</p>
                  </div>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 disabled:opacity-60" disabled={savingPublicAvailabilityId === selectedBarber.id} onClick={() => void handleSavePublicAvailability(selectedBarber.id)}>
                    {savingPublicAvailabilityId === selectedBarber.id ? 'Guardando...' : 'Guardar agenda'}
                  </button>
                </div>

                <div className="mt-4 grid gap-3">
                  {weekdayOptions.map((weekday) => {
                    const range = selectedPublicConfig.availability.find((item) => item.dayOfWeek === weekday.dayOfWeek) ?? null;

                    return (
                      <div key={`${selectedBarber.id}-${weekday.dayOfWeek}`} className="grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 md:grid-cols-[140px,1fr,1fr] md:items-center">
                        <label className="flex items-center gap-3 text-sm font-medium text-ink">
                          <input type="checkbox" checked={Boolean(range)} onChange={(event) => updatePublicAvailability(selectedBarber.id, weekday.dayOfWeek, { enabled: event.target.checked })} />
                          <span>{weekday.label}</span>
                        </label>
                        <label className="text-sm text-stone-700">
                          <span className="mb-2 block text-xs uppercase tracking-[0.14em] text-stone-500">Desde</span>
                          <input type="time" disabled={!range} value={range?.startTime ?? '09:00'} onChange={(event) => updatePublicAvailability(selectedBarber.id, weekday.dayOfWeek, { enabled: true, startTime: event.target.value })} className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 disabled:cursor-not-allowed disabled:opacity-50" />
                        </label>
                        <label className="text-sm text-stone-700">
                          <span className="mb-2 block text-xs uppercase tracking-[0.14em] text-stone-500">Hasta</span>
                          <input type="time" disabled={!range} value={range?.endTime ?? '18:00'} onChange={(event) => updatePublicAvailability(selectedBarber.id, weekday.dayOfWeek, { enabled: true, endTime: event.target.value })} className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 disabled:cursor-not-allowed disabled:opacity-50" />
                        </label>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </div>
      ) : null}

      {viewMode === 'list' ? (
        <div className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl text-ink">Equipo activo</h2>
              <p className="text-sm text-stone-500">{loading ? 'Cargando profesionales...' : `${visibleBarberos.length} profesionales visibles`}</p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {visibleBarberos.map((barbero) => (
              <article key={barbero.id} className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  <BarberAvatar nombre={barbero.nombre} apellido={barbero.apellido} fotoUrl={barbero.fotoUrl} size="xl" className="mx-auto sm:mx-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-2xl text-ink">{barbero.nombre} {barbero.apellido}</h3>
                        {barbero.publicRole ? <p className="text-sm font-semibold text-copper">{barbero.publicRole}</p> : null}
                        <p className="text-sm text-stone-500">{barbero.telefono}</p>
                        {barbero.email ? <p className="text-sm text-stone-500">{barbero.email}</p> : null}
                      </div>
                      <span className="rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ backgroundColor: barbero.colorCalendario }}>
                        {barbero.porcentajeComision}%
                      </span>
                    </div>

                    {barbero.bioShort ? <p className="mt-3 text-sm text-stone-600">{barbero.bioShort}</p> : null}
                    {barbero.observaciones ? <p className="mt-3 text-sm text-stone-500">{barbero.observaciones}</p> : null}

                    <div className="mt-4 rounded-[1.25rem] border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${getBarberAccessBadgeClasses(barbero)}`}>
                          {getBarberAccessLabel(barbero)}
                        </span>
                        <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${barbero.accessStatus === 'LINKED' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-stone-200 bg-stone-100 text-stone-700'}`}>
                          {barbero.accessStatus === 'LINKED' ? 'Usuario asociado' : 'Sin usuario asociado'}
                        </span>
                      </div>
                      <p className="mt-2">
                        {getBarberAccessHelperText(barbero)}
                      </p>
                      <p className="mt-2">
                        {publicConfigByBarberId.get(barbero.id)
                          ? 'Servicios públicos y agenda disponibles desde el botón Servicios.'
                          : 'La configuración pública de este profesional todavía no está disponible.'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className="rounded-2xl bg-ink px-4 py-2 text-sm font-semibold text-white" onClick={() => startEditing(barbero)}>
                    Editar
                  </button>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => startManagingServices(barbero)}>
                    Servicios
                  </button>
                  <button
                    type="button"
                    disabled={accessBusyBarberId === barbero.id || !barbero.email}
                    className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-60"
                    onClick={() => void handleManageAccess(barbero)}
                  >
                    {accessBusyBarberId === barbero.id
                      ? 'Procesando...'
                      : getBarberAccessActionLabel(barbero)}
                  </button>
                  <button type="button" className="rounded-2xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-600" onClick={() => void handleDisable(barbero.id)}>
                    Desactivar
                  </button>
                </div>
              </article>
            ))}

            {!loading && visibleBarberos.length === 0 ? (
              <div className="rounded-[1.75rem] border border-dashed border-stone-300 bg-stone-50 p-8 text-sm text-stone-500">
                No hay profesionales que coincidan con la búsqueda actual.
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
