import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarberAvatar } from '../features/barbers/components/BarberAvatar';
import { ProfilePhotoUploader } from '../components/ProfilePhotoUploader';
import { DismissibleErrorNotice } from '../components/DismissibleErrorNotice';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { describeApiError, type ApiErrorDescriptor } from '../lib/humanizeApiError';
import { MobileEditActionBar } from '../shared/components/mobile/MobileEditActionBar';
import { useIsMobileLayout } from '../shared/hooks/useIsMobileLayout';
import { useI18n } from '../shared/i18n/i18n';
import { useMobileOperationalChrome } from '../shared/mobile/MobileOperationalChromeContext';

type Barber = {
  id: string;
  usuarioId?: string | null;
  accessEmail?: string | null;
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
  serviceIds?: string[];
  availability?: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
  }>;
};

type InvitationDelivery = {
  sent: boolean;
  sentChannels: Array<'EMAIL' | 'WHATSAPP'>;
  failedChannels: Array<'EMAIL' | 'WHATSAPP'>;
  channels: Array<{
    channel: 'EMAIL' | 'WHATSAPP';
    enabled: boolean;
    attempted: boolean;
    sent: boolean;
    recipient: string | null;
    errorCode?: string;
    errorMessage?: string;
  }>;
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
  accessEmail: string;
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
  accessEmail: '',
  colorCalendario: '#a95d2d',
  porcentajeComision: '0',
  publicRole: '',
  bioShort: '',
  observaciones: '',
};

function formatInvitationChannels(channels: Array<'EMAIL' | 'WHATSAPP'>) {
  const labels = channels.map((channel) => channel === 'EMAIL' ? 'correo electrónico' : 'WhatsApp');
  if (labels.length <= 1) {
    return labels[0] ?? 'ningún canal';
  }

  return `${labels.slice(0, -1).join(', ')} y ${labels.at(-1)}`;
}

function buildInvitationNotice(input: {
  delivery?: InvitationDelivery | null;
  createdPrefix: string;
  pendingFallback: string;
}) {
  const delivery = input.delivery;
  if (!delivery) {
    return input.pendingFallback;
  }

  const disabledOrFailed = delivery.channels.filter((channel) => !channel.sent);
  const sentChannels = delivery.sentChannels;

  if (sentChannels.length > 0 && disabledOrFailed.length === 0) {
    return `${input.createdPrefix} enviada por ${formatInvitationChannels(sentChannels)}.`;
  }

  if (sentChannels.length > 0) {
    const pendingChannels = disabledOrFailed.map((channel) => channel.channel);
    return `${input.createdPrefix} enviada por ${formatInvitationChannels(sentChannels)}. Quedó pendiente por ${formatInvitationChannels(pendingChannels)}.`;
  }

  return input.pendingFallback;
}

function buildProfessionalConfig(barbero: Barber): PublicProfessionalConfig {
  return {
    id: barbero.id,
    serviceIds: Array.isArray(barbero.serviceIds) ? [...barbero.serviceIds] : [],
    availability: Array.isArray(barbero.availability)
      ? barbero.availability.map((range) => ({
          dayOfWeek: Number(range.dayOfWeek),
          startTime: String(range.startTime),
          endTime: String(range.endTime),
        }))
      : [],
  };
}

type ViewMode = 'list' | 'form' | 'services';

export function BarberosPage() {
  useI18n();
  const { sucursales, activeSucursalId, account, user } = useAuth();
  const isMobileLayout = useIsMobileLayout();
  const [barberos, setBarberos] = useState<Barber[]>([]);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftSearch, setDraftSearch] = useState('');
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

  function describePageError(error: unknown, fallback: string) {
    return describeApiError(error, {
      fallback,
      planErrorContext: {
        isSuperadmin: user?.platformRole === 'SUPERADMIN',
        accountId: account?.id ?? null,
      },
    });
  }
  const [removePhoto, setRemovePhoto] = useState(false);
  const [accessBusyBarberId, setAccessBusyBarberId] = useState<string | null>(null);
  const [accessUsers, setAccessUsers] = useState<AccessUser[]>([]);
  const [accessUsersLoading, setAccessUsersLoading] = useState(false);

  async function loadAccessUsers() {
    setAccessUsersLoading(true);
    try {
      const { data } = await api.get<{ items: AccessUser[] }>('/account/users');
      setAccessUsers(data.items);
    } catch (loadError) {
      setError(describePageError(loadError, 'No pudimos cargar los datos del acceso activo de algunos profesionales.'));
    } finally {
      setAccessUsersLoading(false);
    }
  }

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [barberosResponse, servicesResponse, landingResponse] = await Promise.allSettled([
        api.get('/barberos'),
        api.get('/servicios'),
        api.get('/landing-config'),
      ]);

      if (barberosResponse.status === 'fulfilled') {
        const nextBarberos = barberosResponse.value.data as Barber[];
        setBarberos(nextBarberos);
        setPublicProfessionalConfigs(nextBarberos.map((barbero) => buildProfessionalConfig(barbero)));
      } else {
        throw barberosResponse.reason;
      }

      if (servicesResponse.status === 'fulfilled') {
        setPublicServices((servicesResponse.value.data ?? []).map((service: Record<string, unknown>) => ({
          id: String(service.id),
          name: String(service.nombre ?? service.name ?? ''),
          category: String(service.categoria ?? service.category ?? 'Servicio'),
          durationMinutes: Number(service.duracionMinutos ?? service.durationMinutes ?? 0),
          publicPrice: Number(service.precio ?? service.publicPrice ?? 0),
        })));
      } else {
        setPublicServices([]);
        throw servicesResponse.reason;
      }

      if (landingResponse.status === 'fulfilled') {
        setPublicConfigMessage(null);
      } else {
        setPublicConfigMessage('La configuración pública de landing no está disponible para esta cuenta o todavía no fue habilitada.');
      }
    } catch (loadError) {
      setError(describePageError(loadError, 'No pudimos cargar el equipo. Intentá nuevamente.'));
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
  const mobileEditMode = isMobileLayout && viewMode === 'form';

  useEffect(() => {
    if (!filtersOpen) {
      setDraftSearch(search);
    }
  }, [filtersOpen, search]);

  useMobileOperationalChrome(useMemo(() => {
    if (!isMobileLayout) {
      return null;
    }

    return {
      title: mobileEditMode ? (editingId ? 'Editar profesional' : 'Nuevo profesional') : 'Profesionales',
      actions: mobileEditMode || viewMode !== 'list' ? undefined : (
        <>
          <button type="button" className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700" onClick={() => {
            setDraftSearch(search);
            setFiltersOpen(true);
          }}>
            Filtros{search.trim() ? ' (1)' : ''}
          </button>
          <button type="button" className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white" onClick={startCreating}>
            Nuevo profesional
          </button>
        </>
      ),
      filtersSheet: mobileEditMode || viewMode !== 'list' ? null : {
        open: filtersOpen,
        title: 'Filtros del equipo',
        description: 'Buscá rápido dentro del padrón profesional de la sucursal activa.',
        content: (
          <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Buscar profesional</span>
            <input
              type="search"
              value={draftSearch}
              onChange={(event) => setDraftSearch(event.target.value)}
              className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none"
              placeholder="Nombre y apellido"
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
  }, [draftSearch, editingId, filtersOpen, isMobileLayout, mobileEditMode, search, viewMode]));

  const editingBarberHasActiveAccess = editingBarber?.accessStatus === 'LINKED';

  const linkedAccessUser = useMemo(() => {
    if (!editingBarber || !editingBarberHasActiveAccess) {
      return null;
    }

    return accessUsers.find((user) => user.barberProfile?.id === editingBarber.id || user.userId === editingBarber.usuarioId) ?? null;
  }, [accessUsers, editingBarber, editingBarberHasActiveAccess]);

  useEffect(() => {
    if (!editingBarber) {
      return;
    }

    const derivedAccessEmail = editingBarber.pendingInvitation?.email
      ?? (editingBarber.accessStatus === 'LINKED' ? linkedAccessUser?.email ?? '' : '')
      ?? '';

    if (!derivedAccessEmail) {
      return;
    }

    setForm((current) => current.accessEmail.trim()
      ? current
      : { ...current, accessEmail: derivedAccessEmail });
  }, [editingBarber, linkedAccessUser]);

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
    const currentLinkedUser = accessUsers.find((user) => user.barberProfile?.id === barbero.id || user.userId === barbero.usuarioId) ?? null;

    setEditingId(barbero.id);
    setViewMode('form');
    setError(null);
    setForm({
      nombre: barbero.nombre,
      apellido: barbero.apellido,
      telefono: barbero.telefono,
      email: currentLinkedUser?.email || barbero.pendingInvitation?.email || barbero.email || '',
      accessEmail: currentLinkedUser?.email || barbero.pendingInvitation?.email || barbero.email || '',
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

  async function submitBarberForm() {
    setSaving(true);
    setError(null);
    let successNotice: string | null = null;

    const payload = {
      nombre: form.nombre,
      apellido: form.apellido,
      telefono: form.telefono,
      email: form.email,
      accessEmail: form.email,
      createUserAccess: !editingId ? Boolean(form.email.trim()) : false,
      sendActivationEmail: !editingId ? Boolean(form.email.trim()) : false,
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
          ? buildInvitationNotice({
              delivery: data.invitationDelivery as InvitationDelivery | null | undefined,
              createdPrefix: 'Profesional creado e invitación',
              pendingFallback: 'Profesional creado con invitación pendiente. Los envíos automáticos no pudieron completarse.',
            })
          : 'Profesional guardado.';
      }

      resetForm();
      await load();
      setNotice(successNotice);
      setViewMode('list');
    } catch (submitError) {
      setError(describePageError(submitError, 'No pudimos guardar el profesional. Revisá los datos e intentá nuevamente.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await submitBarberForm();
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
      setError(describePageError(deleteError, 'No pudimos desactivar el profesional. Intentá nuevamente.'));
    }
  }

  async function handleManageAccess(barbero: Barber) {
    const targetEmail = form.email.trim();
    const currentAccessEmail = barbero.pendingInvitation?.email?.trim()
      || (barbero.accessStatus === 'LINKED' ? linkedAccessUser?.email?.trim() : '')
      || '';

    if (!targetEmail) {
      setError({ message: 'Debes indicar un email de invitación o acceso para gestionar este profesional.' });
      return;
    }

    setAccessBusyBarberId(barbero.id);
    setError(null);
    setNotice(null);

    try {
      if (barbero.accessStatus === 'PENDING_INVITATION') {
        const { data } = await api.post(`/barberos/${barbero.id}/invitations/resend`, { email: targetEmail });
        setNotice(targetEmail === currentAccessEmail
          ? buildInvitationNotice({
              delivery: data.delivery as InvitationDelivery | null | undefined,
              createdPrefix: 'Se reenvió la invitación del profesional',
              pendingFallback: 'Se reenvió la invitación del profesional, pero los envíos automáticos quedaron pendientes.',
            })
          : buildInvitationNotice({
              delivery: data.delivery as InvitationDelivery | null | undefined,
              createdPrefix: 'Se reemplazó la invitación anterior y se emitió una nueva',
              pendingFallback: 'Se reemplazó la invitación anterior y quedó una nueva invitación pendiente sin envíos automáticos completos.',
            }));
      } else {
        const { data } = await api.post(`/barberos/${barbero.id}/invitations`, { email: targetEmail });
        setNotice(buildInvitationNotice({
          delivery: data.delivery as InvitationDelivery | null | undefined,
          createdPrefix: 'Se creó la invitación del profesional',
          pendingFallback: 'Se creó la invitación del profesional, pero los envíos automáticos no pudieron completarse.',
        }));
      }
      await load();
    } catch (accessError) {
      setError(describePageError(accessError, 'No pudimos gestionar el acceso del profesional.'));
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
      setError(describePageError(revokeError, 'No pudimos revocar la invitacion pendiente.'));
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
      setError(describePageError(revokeError, 'No pudimos revocar el acceso activo del profesional.'));
    } finally {
      setAccessBusyBarberId(null);
    }
  }

  function getBarberAccessLabel(barbero: Barber) {
    if (barbero.accessStatus === 'LINKED') {
      return 'Vinculado';
    }

    if (barbero.accessStatus === 'PENDING_INVITATION') {
      return 'Invitación pendiente';
    }

    if (barbero.accessStatus === 'REVOKED_ACCESS') {
      return 'Acceso revocado';
    }

    return 'Sin invitar';
  }

  function getBarberAccessBadgeClasses(barbero: Barber) {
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
    if (barbero.accessStatus === 'PENDING_INVITATION') {
      return 'Reenviar invitación';
    }

    if (barbero.accessStatus === 'EXPIRED_INVITATION' || barbero.accessStatus === 'REVOKED_INVITATION' || barbero.accessStatus === 'REVOKED_ACCESS') {
      return 'Enviar invitación';
    }

    return 'Enviar invitación';
  }

  function getBarberAccessHelperText(barbero: Barber) {
    if (barbero.accessStatus === 'LINKED') {
      return 'Este profesional administra su correo desde Mi Perfil.';
    }

    if (barbero.accessStatus === 'PENDING_INVITATION') {
      return barbero.pendingInvitation?.expiresAt
        ? `La invitación está pendiente y vence el ${new Date(barbero.pendingInvitation.expiresAt).toLocaleString('es-AR')}.`
        : 'La invitación está pendiente de aceptación.';
    }

    if (barbero.accessStatus === 'EXPIRED_INVITATION') {
      return 'La última invitación venció. Puedes enviar una nueva al mismo correo.';
    }

    if (barbero.accessStatus === 'REVOKED_INVITATION') {
      return 'La última invitación fue revocada. Puedes emitir una nueva cuando quieras.';
    }

    if (barbero.accessStatus === 'REVOKED_ACCESS') {
      return 'El acceso anterior fue revocado. Puedes enviar una nueva invitación a este correo.';
    }

    return 'Todavía no existe una invitación para este profesional.';
  }

  async function handleSavePublicServices(barberoId: string) {
    const target = publicConfigByBarberId.get(barberoId);
    if (!target) {
      return;
    }

    try {
      setError(null);
      setSavingPublicServicesId(barberoId);
      await api.put(`/barberos/${barberoId}/services`, { serviceIds: target.serviceIds });
    } catch (saveError) {
      setError(describePageError(saveError, 'No pudimos guardar los servicios del profesional.'));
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
      await api.put(`/barberos/${barberoId}/availability`, {
        availability: target.availability.filter((range) => range.startTime && range.endTime),
      });
    } catch (saveError) {
      setError(describePageError(saveError, 'No pudimos guardar la agenda del profesional.'));
    } finally {
      setSavingPublicAvailabilityId(null);
    }
  }

  function updatePublicServiceSelection(barberoId: string, serviceId: string, checked: boolean) {
    setPublicProfessionalConfigs((current) => {
      const existing = current.find((item) => item.id === barberoId);
      const nextItems = existing ? current : [...current, { id: barberoId, serviceIds: [], availability: [] }];

      return nextItems.map((item) => item.id === barberoId ? {
        ...item,
        serviceIds: checked
          ? Array.from(new Set([...item.serviceIds, serviceId]))
          : item.serviceIds.filter((currentServiceId) => currentServiceId !== serviceId),
      } : item);
    });
  }

  function updatePublicAvailability(barberoId: string, dayOfWeek: number, patch: { enabled?: boolean; startTime?: string; endTime?: string }) {
    setPublicProfessionalConfigs((current) => {
      const existing = current.find((item) => item.id === barberoId);
      const nextItems = existing ? current : [...current, { id: barberoId, serviceIds: [], availability: [] }];

      return nextItems.map((item) => {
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
      });
    });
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
          {!isMobileLayout ? <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3" placeholder="Buscar profesional" value={search} onChange={(event) => setSearch(event.target.value)} /> : null}
          {!isMobileLayout && viewMode === 'list' ? (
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

          <div className={isMobileLayout ? 'pb-[calc(env(safe-area-inset-bottom,0px)+7.5rem)]' : ''}>
            <ProfilePhotoUploader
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
              fileNameBase="barbero"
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
              <input
                required
                type="tel"
                inputMode="tel"
                pattern="\+?[0-9()\-\s]{8,20}"
                title="Usá un teléfono con característica y número. Ejemplo: 5491122334455"
                placeholder="Ej: 5491122334455"
                className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                value={form.telefono}
                onChange={(event) => setForm((current) => ({ ...current, telefono: event.target.value }))}
              />
            </label>
            <label className="text-sm text-stone-700">
              <span className="mb-2 block">Correo electrónico</span>
              <input
                type="email"
                inputMode="email"
                placeholder="Ej: profesional@barberos.fashion"
                title="Ingresá un correo válido. Ejemplo: profesional@barberos.fashion"
                className="w-full rounded-2xl border border-stone-300 px-4 py-3 disabled:cursor-not-allowed disabled:bg-stone-100"
                value={form.email}
                disabled={editingBarber?.accessStatus === 'LINKED'}
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value, accessEmail: event.target.value }))}
              />
            </label>
            <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700 sm:col-span-2">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-stone-600">
                  {editingBarber
                    ? getBarberAccessHelperText(editingBarber)
                    : form.email.trim()
                      ? 'Al guardar, el sistema enviará o dejará creada la invitación automáticamente.'
                      : 'Si completas este correo, el sistema administrará la invitación automáticamente.'}
                </p>
                <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${editingBarber ? getBarberAccessBadgeClasses(editingBarber) : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                  {editingBarber ? getBarberAccessLabel(editingBarber) : 'Sin invitar'}
                </span>
              </div>
              {editingBarber ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {editingBarber.accessStatus !== 'LINKED' ? (
                    <button
                      type="button"
                      disabled={accessBusyBarberId === editingBarber.id || !form.email.trim()}
                      className="rounded-2xl border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 disabled:opacity-60"
                      onClick={() => void handleManageAccess(editingBarber)}
                    >
                      {accessBusyBarberId === editingBarber.id ? 'Procesando...' : getBarberAccessActionLabel(editingBarber)}
                    </button>
                  ) : null}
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
              ) : null}
            </div>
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

            <label className="mt-5 block text-sm text-stone-700">
              <span className="mb-2 block">Presentación corta</span>
              <textarea
                className="min-h-24 w-full rounded-2xl border border-stone-300 px-4 py-3"
                value={form.bioShort}
                onChange={(event) => setForm((current) => ({ ...current, bioShort: event.target.value }))}
                placeholder="Texto breve para mostrar en la landing pública del profesional."
              />
            </label>

            <label className="mt-5 block text-sm text-stone-700">
              <span className="mb-2 block">Observaciones</span>
              <textarea className="min-h-28 w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.observaciones} onChange={(event) => setForm((current) => ({ ...current, observaciones: event.target.value }))} />
            </label>

            {!isMobileLayout ? (
              <button className="mt-5 rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60" disabled={saving}>
                {saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Crear profesional'}
              </button>
            ) : null}
          </div>
          {isMobileLayout ? (
            <MobileEditActionBar
              fixedBottom
              secondaryLabel="Cancelar"
              primaryLabel={editingId ? 'Guardar cambios' : 'Crear profesional'}
              onSecondary={closeForm}
              onPrimary={() => void submitBarberForm()}
              primaryDisabled={saving}
              loading={saving}
            />
          ) : null}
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
                  Los servicios son comunes a toda la cuenta. Acá definís cuáles realiza este profesional y su agenda semanal operativa, sin depender de la landing pública.
                </p>
              </div>
            </div>
            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={closeServices}>
              Volver al equipo
            </button>
          </div>

          {!selectedBarber ? (
            <div className="rounded-[1.75rem] border border-dashed border-stone-300 bg-stone-50 p-8 text-sm text-stone-500">
              El profesional seleccionado ya no está disponible en esta sucursal.
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr),minmax(0,1fr)]">
              <section className="space-y-4 rounded-[1.5rem] border border-stone-200 bg-stone-50 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-copper">Servicios del profesional</p>
                    <p className="mt-1 text-sm text-stone-600">Elegí qué servicios operativos de la cuenta realiza este profesional.</p>
                  </div>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 disabled:opacity-60" disabled={savingPublicServicesId === selectedBarber.id} onClick={() => void handleSavePublicServices(selectedBarber.id)}>
                    {savingPublicServicesId === selectedBarber.id ? 'Guardando...' : 'Guardar servicios'}
                  </button>
                </div>

                <div className="grid gap-2">
                  {publicServices.map((service) => {
                    const checked = selectedPublicConfig?.serviceIds.includes(service.id) ?? false;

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
                    <p className="text-xs uppercase tracking-[0.18em] text-copper">Agenda semanal</p>
                    <p className="mt-1 text-sm text-stone-600">Estas franjas definen la disponibilidad base del profesional para la operación y la reserva online.</p>
                  </div>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700 disabled:opacity-60" disabled={savingPublicAvailabilityId === selectedBarber.id} onClick={() => void handleSavePublicAvailability(selectedBarber.id)}>
                    {savingPublicAvailabilityId === selectedBarber.id ? 'Guardando...' : 'Guardar agenda'}
                  </button>
                </div>

                <div className="mt-4 grid gap-3">
                  {weekdayOptions.map((weekday) => {
                    const range = selectedPublicConfig?.availability.find((item) => item.dayOfWeek === weekday.dayOfWeek) ?? null;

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

              <section className="rounded-[1.5rem] border border-stone-200 bg-white p-5">
                <p className="text-xs uppercase tracking-[0.18em] text-copper">Visibilidad pública en landing</p>
                {publicConfigMessage ? (
                  <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                    <p>{publicConfigMessage}</p>
                    <Link to="/app/configuracion/landing" className="inline-flex rounded-2xl border border-amber-300 px-4 py-2 text-sm font-semibold text-amber-900">
                      Inicializar landing pública
                    </Link>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-stone-600">
                    La landing pública está disponible para esta cuenta. La visibilidad comercial, los textos y los CTA públicos se gestionan desde la configuración de landing.
                  </p>
                )}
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
                      </div>
                      <p className="mt-2">
                        {getBarberAccessHelperText(barbero)}
                      </p>
                      <p className="mt-2">
                        {publicConfigMessage
                          ? 'Podés editar servicios y agenda aunque la landing pública todavía no esté inicializada.'
                          : 'Servicios, agenda y visibilidad pública disponibles desde el botón Servicios.'}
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
