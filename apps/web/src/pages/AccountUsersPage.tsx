import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { UserRole } from '@barberos/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { describeApiError, type ApiErrorDescriptor } from '../lib/humanizeApiError';
import { getRoleLabel } from '../shared/domain/labels';
import { useI18n } from '../shared/i18n/i18n';

type ProfessionalAccessStatus = 'NO_ACCESS' | 'PENDING_INVITATION' | 'EXPIRED_INVITATION' | 'REVOKED_INVITATION' | 'LINKED' | 'REVOKED_ACCESS';

type InvitationSummary = {
  id: string;
  email: string;
  status: string;
  expiresAt: string;
  lastSentAt: string | null;
  createdAt: string;
};

type AccountUser = {
  id: string;
  userId: string;
  name: string;
  nombre?: string;
  apellido?: string;
  email: string;
  role: UserRole;
  active: boolean;
  platformRole: 'USER' | 'SUPERADMIN';
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
  barberProfile: { id: string; name: string } | null;
  professionalAccess: {
    barberProfile: { id: string; name: string } | null;
    accessStatus: ProfessionalAccessStatus;
    pendingInvitation: InvitationSummary | null;
    invitationEmail: string | null;
  } | null;
};

type BarberOption = {
  id: string;
  nombre: string;
  apellido: string;
  email?: string | null;
  activo: boolean;
  accessStatus?: ProfessionalAccessStatus;
  pendingInvitation?: InvitationSummary | null;
};

type EditorState = {
  mode: 'create' | 'edit';
  membershipId?: string;
};

type EditorFormState = {
  nombre: string;
  apellido: string;
  email: string;
  role: UserRole;
  active: boolean;
  barberId: string;
  linkNow: boolean;
  sendInvitation: boolean;
};

const ownerRoleOptions: UserRole[] = ['OWNER', 'ADMIN', 'BARBERO', 'CAJERO', 'STOCK'];
const nonOwnerRoleOptions: UserRole[] = ['ADMIN', 'BARBERO', 'CAJERO', 'STOCK'];

const emptyForm: EditorFormState = {
  nombre: '',
  apellido: '',
  email: '',
  role: 'ADMIN',
  active: true,
  barberId: '',
  linkNow: false,
  sendInvitation: false,
};

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function formatDateTime(value: string | null, locale: string) {
  if (!value) {
    return 'Sin datos';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return 'Sin datos';
  }

  return parsed.toLocaleString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getAccountStatusBadgeClasses(active: boolean) {
  return active
    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
    : 'border-stone-200 bg-stone-100 text-stone-700';
}

function getAccessBadgeClasses(status: ProfessionalAccessStatus | 'NO_PROFESSIONAL') {
  switch (status) {
    case 'LINKED':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'PENDING_INVITATION':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'EXPIRED_INVITATION':
      return 'border-orange-200 bg-orange-50 text-orange-800';
    case 'REVOKED_INVITATION':
    case 'REVOKED_ACCESS':
      return 'border-rose-200 bg-rose-50 text-rose-800';
    case 'NO_PROFESSIONAL':
      return 'border-stone-200 bg-white text-stone-700';
    default:
      return 'border-stone-200 bg-stone-100 text-stone-700';
  }
}

function getAccessLabel(status: ProfessionalAccessStatus | 'NO_PROFESSIONAL') {
  switch (status) {
    case 'LINKED':
      return 'Acceso activo';
    case 'PENDING_INVITATION':
      return 'Invitación pendiente';
    case 'EXPIRED_INVITATION':
      return 'Invitación vencida';
    case 'REVOKED_INVITATION':
      return 'Invitación revocada';
    case 'REVOKED_ACCESS':
      return 'Acceso revocado';
    case 'NO_PROFESSIONAL':
      return 'Sin profesional asociado';
    default:
      return 'Sin acceso';
  }
}

function buildFormFromUser(user: AccountUser | null): EditorFormState {
  if (!user) {
    return emptyForm;
  }

  return {
    nombre: user.nombre ?? user.name,
    apellido: user.apellido ?? '',
    email: user.email,
    role: user.role,
    active: user.active,
    barberId: user.professionalAccess?.barberProfile?.id ?? user.barberProfile?.id ?? '',
    linkNow: false,
    sendInvitation: false,
  };
}

function getProfessionalName(user: AccountUser) {
  return user.professionalAccess?.barberProfile?.name
    ?? user.barberProfile?.name
    ?? 'Sin profesional asociado';
}

function getProfessionalDisplay(user: AccountUser) {
  if (user.role !== 'BARBERO') {
    return {
      name: 'No aplica',
      status: 'NO_PROFESSIONAL' as const,
    };
  }

  return {
    name: getProfessionalName(user),
    status: user.professionalAccess?.accessStatus ?? 'NO_ACCESS',
  };
}

function getRoleOptions(actorRole: UserRole | null) {
  return actorRole === 'OWNER' ? ownerRoleOptions : nonOwnerRoleOptions;
}

export function AccountUsersPage() {
  const { activeBarberiaId, effectiveRole, account, user } = useAuth();
  const { t } = useI18n();
  const locale = typeof navigator !== 'undefined' ? navigator.language : 'es-AR';

  const [users, setUsers] = useState<AccountUser[]>([]);
  const [barbers, setBarbers] = useState<BarberOption[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [editorLoading, setEditorLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [processingAction, setProcessingAction] = useState<string | null>(null);
  const [editorState, setEditorState] = useState<EditorState | null>(null);
  const [selectedUser, setSelectedUser] = useState<AccountUser | null>(null);
  const [form, setForm] = useState<EditorFormState>(emptyForm);
  const [error, setError] = useState<ApiErrorDescriptor | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastInvitationUrl, setLastInvitationUrl] = useState<string | null>(null);

  function describePageError(error: unknown, fallback: string) {
    return describeApiError(error, {
      fallback,
      planErrorContext: {
        isSuperadmin: user?.platformRole === 'SUPERADMIN',
        accountId: account?.id ?? null,
      },
    });
  }

  const canManageUsers = effectiveRole === 'OWNER' || effectiveRole === 'ADMIN';
  const currentRoleOptions = getRoleOptions(effectiveRole);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) {
      return users;
    }

    return users.filter((item) => (
      item.name.toLowerCase().includes(query)
      || item.email.toLowerCase().includes(query)
      || getProfessionalName(item).toLowerCase().includes(query)
    ));
  }, [search, users]);

  const activeCount = useMemo(() => users.filter((item) => item.active).length, [users]);
  const selectedProfessional = useMemo(
    () => barbers.find((item) => item.id === form.barberId) ?? null,
    [barbers, form.barberId],
  );

  const canEditSelectedUser = useMemo(() => {
    if (editorState?.mode === 'create') {
      return canManageUsers;
    }

    if (!selectedUser) {
      return false;
    }

    if (selectedUser.platformRole === 'SUPERADMIN') {
      return false;
    }

    if (effectiveRole !== 'OWNER' && selectedUser.role === 'OWNER') {
      return false;
    }

    return canManageUsers;
  }, [canManageUsers, editorState?.mode, effectiveRole, selectedUser]);

  const selectedAccessStatus = selectedUser?.professionalAccess?.accessStatus ?? 'NO_ACCESS';
  const hasProfessionalLinked = Boolean(selectedUser?.professionalAccess?.barberProfile || selectedUser?.barberProfile);
  const hasActiveProfessionalAccess = selectedAccessStatus === 'LINKED';
  const hasPendingInvitation = selectedAccessStatus === 'PENDING_INVITATION';
  const showProfessionalSections = form.role === 'BARBERO';

  const visibleRoleOptions = useMemo(() => {
    if (editorState?.mode === 'create') {
      return currentRoleOptions;
    }

    if (!selectedUser) {
      return currentRoleOptions;
    }

    if (selectedUser.role === 'OWNER' && effectiveRole !== 'OWNER') {
      return ['OWNER'] as UserRole[];
    }

    if (selectedUser.role === 'BARBERO' && hasProfessionalLinked) {
      return ['BARBERO'] as UserRole[];
    }

    return currentRoleOptions;
  }, [currentRoleOptions, editorState?.mode, effectiveRole, hasProfessionalLinked, selectedUser]);

  async function loadUsers() {
    const { data } = await api.get<{ items: AccountUser[] }>('/account/users');
    setUsers(data.items);
    return data.items;
  }

  async function loadBarbers() {
    const { data } = await api.get<BarberOption[]>('/barberos');
    setBarbers(data);
    return data;
  }

  async function refreshData() {
    setLoading(true);
    setError(null);

    try {
      await Promise.all([loadUsers(), loadBarbers()]);
    } catch (loadError) {
      setError(describePageError(loadError, 'No pudimos cargar los usuarios de la cuenta.'));
    } finally {
      setLoading(false);
    }
  }

  async function openEditor(state: EditorState) {
    setEditorState(state);
    setEditorLoading(true);
    setError(null);
    setNotice(null);
    setLastInvitationUrl(null);

    if (state.mode === 'create') {
      setSelectedUser(null);
      setForm(emptyForm);
      setEditorLoading(false);
      return;
    }

    try {
      const { data } = await api.get<AccountUser>(`/account/users/${state.membershipId}`);
      setSelectedUser(data);
      setForm(buildFormFromUser(data));
    } catch (loadError) {
      setError(describePageError(loadError, 'No pudimos cargar el editor del usuario.'));
    } finally {
      setEditorLoading(false);
    }
  }

  useEffect(() => {
    void refreshData();
  }, [activeBarberiaId]);

  function closeEditor() {
    setEditorState(null);
    setSelectedUser(null);
    setForm(emptyForm);
    setLastInvitationUrl(null);
  }

  function updateMutuallyExclusiveFlag(flag: 'linkNow' | 'sendInvitation', checked: boolean) {
    setForm((current) => ({
      ...current,
      linkNow: flag === 'linkNow' ? checked : (checked ? false : current.linkNow),
      sendInvitation: flag === 'sendInvitation' ? checked : (checked ? false : current.sendInvitation),
    }));
  }

  async function handleSubmitEditor(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const normalizedEmail = form.email.trim().toLowerCase();
    if (!form.nombre.trim()) {
      setError({ message: 'Debes indicar el nombre del usuario.' });
      return;
    }

    if (!isValidEmail(normalizedEmail)) {
      setError({ message: 'Ingresá un email válido.' });
      return;
    }

    if (showProfessionalSections && (form.linkNow || form.sendInvitation) && !form.barberId) {
      setError({ message: 'Seleccioná un profesional antes de vincular o invitar.' });
      return;
    }

    if (!canEditSelectedUser) {
      setError({ message: 'Este usuario no puede editarse desde esta pantalla.' });
      return;
    }

    setSaving(true);

    try {
      if (editorState?.mode === 'create') {
        const createResponse = await api.post<{ linkedExistingUser: boolean; item: AccountUser }>('/account/users', {
          name: form.nombre.trim(),
          apellido: form.apellido.trim() || undefined,
          email: normalizedEmail,
          role: form.role,
        });

        let createdUser = createResponse.data.item;
        const messages = [createResponse.data.linkedExistingUser
          ? 'El usuario ya existía y fue incorporado a esta cuenta.'
          : 'Usuario creado correctamente.'];

        if (form.role === 'BARBERO' && form.barberId) {
          if (form.linkNow) {
            const linkResponse = await api.post<{ item: AccountUser }>(`/account/users/${createdUser.id}/link-barber`, {
              barberId: form.barberId,
            });
            createdUser = linkResponse.data.item;
            messages.push('Profesional vinculado con acceso activo.');
          } else if (form.sendInvitation) {
            const invitationResponse = await api.post<{ invitationUrl?: string }>(`/barberos/${form.barberId}/invitations`, {
              email: normalizedEmail,
            });
            setLastInvitationUrl(invitationResponse.data.invitationUrl ?? null);
            messages.push('Invitación creada con el correo actualizado.');
          }
        }

        await Promise.all([loadUsers(), loadBarbers()]);
        setNotice(messages.join(' '));
        await openEditor({ mode: 'edit', membershipId: createdUser.id });
        return;
      }

      if (!selectedUser) {
        return;
      }

      let refreshedUser = selectedUser;
      const messages = ['Datos principales actualizados.'];

      const basicResponse = await api.patch<AccountUser>(`/account/users/${selectedUser.id}`, {
        name: form.nombre.trim(),
        apellido: form.apellido.trim() || undefined,
        email: normalizedEmail,
      });
      refreshedUser = basicResponse.data;

      if (selectedUser.role !== form.role) {
        const roleResponse = await api.patch<AccountUser>(`/account/users/${selectedUser.id}/role`, {
          role: form.role,
        });
        refreshedUser = roleResponse.data;
        messages.push('Rol operativo actualizado.');
      }

      if (selectedUser.active !== form.active) {
        const statusResponse = await api.patch<AccountUser>(`/account/users/${selectedUser.id}/status`, {
          active: form.active,
        });
        refreshedUser = statusResponse.data;
        messages.push(form.active ? 'Usuario activado.' : 'Usuario desactivado.');
      }

      await Promise.all([loadUsers(), loadBarbers()]);
      setNotice(messages.join(' '));
      await openEditor({ mode: 'edit', membershipId: refreshedUser.id });
    } catch (saveError) {
      setError(describePageError(saveError, 'No pudimos guardar los cambios del usuario.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleLinkProfessional() {
    if (!selectedUser || !form.barberId) {
      setError({ message: 'Seleccioná un profesional para vincular.' });
      return;
    }

    setProcessingAction('link');
    setError(null);
    setNotice(null);

    try {
      await api.post(`/account/users/${selectedUser.id}/link-barber`, { barberId: form.barberId });
      await Promise.all([loadUsers(), loadBarbers()]);
      setNotice('Profesional vinculado con acceso activo.');
      await openEditor({ mode: 'edit', membershipId: selectedUser.id });
    } catch (actionError) {
      setError(describePageError(actionError, 'No pudimos vincular el profesional.'));
    } finally {
      setProcessingAction(null);
    }
  }

  async function handleUnlinkProfessional() {
    if (!selectedUser) {
      return;
    }

    setProcessingAction('unlink');
    setError(null);
    setNotice(null);

    try {
      await api.delete(`/account/users/${selectedUser.id}/link-barber`);
      await Promise.all([loadUsers(), loadBarbers()]);
      setNotice('Acceso profesional desvinculado.');
      await openEditor({ mode: 'edit', membershipId: selectedUser.id });
    } catch (actionError) {
      setError(describePageError(actionError, 'No pudimos desvincular el profesional.'));
    } finally {
      setProcessingAction(null);
    }
  }

  async function handleInvitation() {
    if (!selectedUser || !form.barberId) {
      setError({ message: 'Seleccioná un profesional para gestionar la invitación.' });
      return;
    }

    const normalizedEmail = form.email.trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      setError({ message: 'Ingresá un email válido antes de invitar.' });
      return;
    }

    setProcessingAction('invitation');
    setError(null);
    setNotice(null);

    try {
      const resend = selectedAccessStatus === 'PENDING_INVITATION'
        || selectedAccessStatus === 'EXPIRED_INVITATION'
        || selectedAccessStatus === 'REVOKED_INVITATION';

      const response = resend
        ? await api.post<{ invitationUrl?: string }>(`/barberos/${form.barberId}/invitations/resend`, { email: normalizedEmail })
        : await api.post<{ invitationUrl?: string }>(`/barberos/${form.barberId}/invitations`, { email: normalizedEmail });

      setLastInvitationUrl(response.data.invitationUrl ?? null);
      await Promise.all([loadUsers(), loadBarbers()]);
      setNotice(resend ? 'Invitación reenviada al correo actualizado.' : 'Invitación creada con el correo actualizado.');
      await openEditor({ mode: 'edit', membershipId: selectedUser.id });
    } catch (actionError) {
      setError(describePageError(actionError, 'No pudimos gestionar la invitación.'));
    } finally {
      setProcessingAction(null);
    }
  }

  async function handleRevokeInvitation() {
    if (!selectedUser || !form.barberId) {
      return;
    }

    setProcessingAction('revoke-invitation');
    setError(null);
    setNotice(null);

    try {
      await api.post(`/barberos/${form.barberId}/invitations/revoke`, { reason: 'ACCOUNT_USERS_MANUAL_REVOKE' });
      await Promise.all([loadUsers(), loadBarbers()]);
      setNotice('Invitación pendiente revocada.');
      await openEditor({ mode: 'edit', membershipId: selectedUser.id });
    } catch (actionError) {
      setError(describePageError(actionError, 'No pudimos revocar la invitación.'));
    } finally {
      setProcessingAction(null);
    }
  }

  async function handleRevokeProfessionalAccess() {
    if (!selectedUser || !form.barberId) {
      return;
    }

    setProcessingAction('revoke-access');
    setError(null);
    setNotice(null);

    try {
      await api.post(`/barberos/${form.barberId}/access/revoke`, { reason: 'ACCOUNT_USERS_MANUAL_REVOKE' });
      await Promise.all([loadUsers(), loadBarbers()]);
      setNotice('Acceso profesional revocado.');
      await openEditor({ mode: 'edit', membershipId: selectedUser.id });
    } catch (actionError) {
      setError(describePageError(actionError, 'No pudimos revocar el acceso profesional.'));
    } finally {
      setProcessingAction(null);
    }
  }

  async function handleCopyInvitationLink() {
    if (!lastInvitationUrl) {
      setError({ message: 'Todavía no hay un enlace disponible para copiar.' });
      return;
    }

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(lastInvitationUrl);
        setNotice('Enlace de invitación copiado al portapapeles.');
        return;
      }

      setError({ message: 'Este navegador no permite copiar automáticamente el enlace.' });
    } catch {
      setError({ message: 'No pudimos copiar el enlace de invitación.' });
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-[28px] border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-500">Cuenta activa</p>
            <h1 className="mt-2 text-2xl font-semibold text-stone-900 sm:text-3xl">Usuarios</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
              Grilla compacta con edición contextual e invitaciones profesionales reutilizando los flujos existentes.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-3xl border border-stone-200 bg-stone-50 px-4 py-3">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Total</p>
              <p className="mt-2 text-2xl font-semibold text-stone-900">{users.length}</p>
            </div>
            <div className="rounded-3xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <p className="text-xs uppercase tracking-[0.18em] text-emerald-700">Activos</p>
              <p className="mt-2 text-2xl font-semibold text-emerald-900">{activeCount}</p>
            </div>
            <div className="col-span-2 rounded-3xl border border-stone-200 bg-stone-50 px-4 py-3 sm:col-span-1">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Actor</p>
              <p className="mt-2 text-sm font-semibold text-stone-900">{effectiveRole ? getRoleLabel(t, effectiveRole) : 'Sin rol operativo'}</p>
            </div>
          </div>
        </div>
      </header>

      {error ? (
        <section className="rounded-3xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
          <div className="flex items-start justify-between gap-4">
            <p>{error.message}</p>
            <button type="button" className="rounded-full border border-red-200 px-3 py-1 text-xs font-semibold" onClick={() => setError(null)}>
              Cerrar
            </button>
          </div>
        </section>
      ) : null}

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

      <section className="rounded-[28px] border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-stone-900 sm:text-xl">Grilla compacta</h2>
            <p className="mt-1 text-sm text-stone-600">El editor aparece sólo cuando lo necesitás y oculta acciones que el actor actual no puede ejecutar.</p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nombre, email o profesional"
              className="w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none sm:min-w-72"
            />
            <button
              type="button"
              disabled={!canManageUsers}
              onClick={() => void openEditor({ mode: 'create' })}
              className="rounded-2xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              Crear usuario
            </button>
          </div>
        </div>

        {loading ? <p className="mt-6 text-sm text-stone-500">Cargando usuarios...</p> : null}

        {!loading && filteredUsers.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-stone-50 px-6 py-10 text-center">
            <p className="text-lg font-semibold text-stone-800">Todavía no hay usuarios cargados para esta cuenta.</p>
            <p className="mt-2 text-sm text-stone-500">Cuando agregues uno, lo vas a poder editar desde la misma fila.</p>
          </div>
        ) : null}

        {!loading && filteredUsers.length > 0 ? (
          <>
            <div className="mt-6 space-y-3 md:hidden">
              {filteredUsers.map((item) => {
                const professional = getProfessionalDisplay(item);
                return (
                  <article key={item.id} className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-stone-900">{item.name}</h3>
                        <p className="mt-1 break-all text-sm text-stone-600">{item.email}</p>
                      </div>
                      <button type="button" className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700" onClick={() => void openEditor({ mode: 'edit', membershipId: item.id })}>
                        Editar
                      </button>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getAccountStatusBadgeClasses(item.active)}`}>
                        {item.active ? 'Activo' : 'Inactivo'}
                      </span>
                      <span className="inline-flex rounded-full border border-stone-200 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700">
                        {getRoleLabel(t, item.role)}
                      </span>
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getAccessBadgeClasses(professional.status)}`}>
                        {getAccessLabel(professional.status)}
                      </span>
                    </div>

                    <div className="mt-4 grid gap-2 text-sm text-stone-600">
                      <p><span className="font-medium text-stone-900">Profesional:</span> {professional.name}</p>
                      <p><span className="font-medium text-stone-900">Último acceso:</span> {formatDateTime(item.lastLoginAt, locale)}</p>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="mt-6 hidden overflow-x-auto rounded-3xl border border-stone-200 md:block">
              <table className="min-w-full divide-y divide-stone-200 text-sm">
                <thead className="bg-stone-50 text-left text-stone-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Usuario</th>
                    <th className="px-4 py-3 font-semibold">Rol</th>
                    <th className="px-4 py-3 font-semibold">Profesional</th>
                    <th className="px-4 py-3 font-semibold">Acceso</th>
                    <th className="px-4 py-3 font-semibold">Estado</th>
                    <th className="px-4 py-3 font-semibold">Último acceso</th>
                    <th className="px-4 py-3 font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {filteredUsers.map((item) => {
                    const professional = getProfessionalDisplay(item);
                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-stone-900">{item.name}</p>
                          <p className="mt-1 text-stone-500">{item.email}</p>
                        </td>
                        <td className="px-4 py-3 text-stone-600">{getRoleLabel(t, item.role)}</td>
                        <td className="px-4 py-3 text-stone-600">{professional.name}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getAccessBadgeClasses(professional.status)}`}>
                            {getAccessLabel(professional.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getAccountStatusBadgeClasses(item.active)}`}>
                            {item.active ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-stone-600">{formatDateTime(item.lastLoginAt, locale)}</td>
                        <td className="px-4 py-3">
                          <button type="button" className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700" onClick={() => void openEditor({ mode: 'edit', membershipId: item.id })}>
                            Editar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </section>

      {editorState ? (
        <div className="fixed inset-0 z-50 flex items-stretch justify-end bg-black/35">
          <div role="dialog" aria-modal="true" aria-label={editorState.mode === 'create' ? 'Crear usuario' : 'Editar usuario'} className="h-full w-full overflow-y-auto bg-white p-4 shadow-2xl sm:max-w-2xl sm:p-6">
            <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">{editorState.mode === 'create' ? 'Alta contextual' : 'Edición contextual'}</p>
                <h2 className="mt-2 text-2xl font-semibold text-stone-900">{editorState.mode === 'create' ? 'Crear usuario' : 'Editar usuario'}</h2>
                <p className="mt-1 text-sm text-stone-500">Mostramos sólo acciones compatibles con tu rol y con el estado real del usuario.</p>
              </div>
              <button type="button" aria-label="Cerrar editor" className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-stone-200 text-stone-600 transition hover:bg-stone-50" onClick={closeEditor}>
                X
              </button>
            </div>

            {editorLoading ? (
              <div className="mt-6 rounded-3xl border border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">Cargando editor...</div>
            ) : (
              <form className="mt-6 space-y-5" onSubmit={handleSubmitEditor}>
                {selectedUser && !canEditSelectedUser ? (
                  <section className="rounded-3xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                    Este usuario no puede administrarse desde esta vista con tu rol actual.
                  </section>
                ) : null}

                <section className="rounded-3xl border border-stone-200 p-5">
                  <div>
                    <h3 className="text-lg font-semibold text-stone-900">Datos básicos</h3>
                    <p className="mt-1 text-sm text-stone-500">Cambiar el email actualiza el login del usuario y las próximas invitaciones usan ese valor.</p>
                  </div>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="text-sm text-stone-700">
                      <span className="mb-2 block font-medium">Nombre</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.nombre} onChange={(event) => setForm((current) => ({ ...current, nombre: event.target.value }))} disabled={saving || !canEditSelectedUser} />
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="mb-2 block font-medium">Apellido</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.apellido} onChange={(event) => setForm((current) => ({ ...current, apellido: event.target.value }))} disabled={saving || !canEditSelectedUser} />
                    </label>
                    <label className="text-sm text-stone-700 sm:col-span-2">
                      <span className="mb-2 block font-medium">Email</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} disabled={saving || !canEditSelectedUser} />
                    </label>
                  </div>
                </section>

                <section className="rounded-3xl border border-stone-200 p-5">
                  <div>
                    <h3 className="text-lg font-semibold text-stone-900">Rol operativo</h3>
                    <p className="mt-1 text-sm text-stone-500">No mostramos opciones que el actor actual no puede asignar.</p>
                  </div>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="text-sm text-stone-700">
                      <span className="mb-2 block font-medium">Rol</span>
                      <select
                        aria-label="Rol"
                        className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                        value={form.role}
                        onChange={(event) => setForm((current) => ({
                          ...current,
                          role: event.target.value as UserRole,
                          barberId: event.target.value === 'BARBERO' ? current.barberId : '',
                          linkNow: event.target.value === 'BARBERO' ? current.linkNow : false,
                          sendInvitation: event.target.value === 'BARBERO' ? current.sendInvitation : false,
                        }))}
                        disabled={saving || !canEditSelectedUser || visibleRoleOptions.length <= 1}
                      >
                        {visibleRoleOptions.map((role) => (
                          <option key={role} value={role}>{getRoleLabel(t, role)}</option>
                        ))}
                      </select>
                    </label>

                    <label className="text-sm text-stone-700">
                      <span className="mb-2 block font-medium">Estado</span>
                      <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.active ? 'ACTIVE' : 'INACTIVE'} onChange={(event) => setForm((current) => ({ ...current, active: event.target.value === 'ACTIVE' }))} disabled={saving || !canEditSelectedUser}>
                        <option value="ACTIVE">Activo</option>
                        <option value="INACTIVE">Inactivo</option>
                      </select>
                    </label>
                  </div>
                </section>

                {showProfessionalSections ? (
                  <section className="rounded-3xl border border-stone-200 p-5">
                    <div>
                      <h3 className="text-lg font-semibold text-stone-900">Profesional vinculado</h3>
                      <p className="mt-1 text-sm text-stone-500">Seleccioná un profesional existente para vincular acceso manual o preparar una invitación.</p>
                    </div>

                    <div className="mt-4 space-y-4">
                      <label className="block text-sm text-stone-700">
                        <span className="mb-2 block font-medium">Profesional</span>
                        <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={form.barberId} onChange={(event) => setForm((current) => ({ ...current, barberId: event.target.value }))} disabled={saving || !canEditSelectedUser || hasActiveProfessionalAccess}>
                          <option value="">Sin profesional asociado</option>
                          {barbers.map((item) => (
                            <option key={item.id} value={item.id}>{`${item.nombre} ${item.apellido}`.trim()}</option>
                          ))}
                        </select>
                      </label>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
                          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado del vínculo</p>
                          <p className="mt-2 font-semibold text-stone-900">
                            {selectedProfessional
                              ? `${selectedProfessional.nombre} ${selectedProfessional.apellido}`.trim()
                              : (selectedUser ? getProfessionalName(selectedUser) : 'Sin profesional asociado')}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getAccessBadgeClasses(selectedAccessStatus)}`}>
                              {getAccessLabel(selectedAccessStatus)}
                            </span>
                          </div>
                        </div>

                        <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
                          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Destino de invitación</p>
                          <p className="mt-2 font-semibold text-stone-900">{form.email.trim() || 'Sin email'}</p>
                          <p className="mt-2 text-xs text-stone-500">Si no hay acceso activo, las invitaciones usan este correo actualizado.</p>
                        </div>
                      </div>

                      {canEditSelectedUser ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="flex items-start gap-3 rounded-2xl border border-stone-200 p-4 text-sm text-stone-700">
                            <input type="checkbox" className="mt-1 h-4 w-4 rounded border-stone-300" checked={form.linkNow} onChange={(event) => updateMutuallyExclusiveFlag('linkNow', event.target.checked)} disabled={saving || processingAction !== null || !form.barberId || hasActiveProfessionalAccess} />
                            <span>
                              <span className="block font-medium text-stone-900">Vincular ahora</span>
                              <span className="mt-1 block text-xs text-stone-500">Acceso manual inmediato.</span>
                            </span>
                          </label>
                          <label className="flex items-start gap-3 rounded-2xl border border-stone-200 p-4 text-sm text-stone-700">
                            <input type="checkbox" className="mt-1 h-4 w-4 rounded border-stone-300" checked={form.sendInvitation} onChange={(event) => updateMutuallyExclusiveFlag('sendInvitation', event.target.checked)} disabled={saving || processingAction !== null || !form.barberId || hasActiveProfessionalAccess} />
                            <span>
                              <span className="block font-medium text-stone-900">Invitar por email</span>
                              <span className="mt-1 block text-xs text-stone-500">Deja el acceso pendiente hasta aceptación.</span>
                            </span>
                          </label>
                        </div>
                      ) : null}

                      {selectedUser && canEditSelectedUser ? (
                        <div className="flex flex-wrap gap-3">
                          {!hasActiveProfessionalAccess ? (
                            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60" disabled={processingAction !== null || !form.barberId} onClick={() => void handleLinkProfessional()}>
                              {processingAction === 'link' ? 'Guardando...' : 'Vincular ahora'}
                            </button>
                          ) : null}
                          {hasProfessionalLinked ? (
                            <button type="button" className="rounded-2xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 disabled:opacity-60" disabled={processingAction !== null} onClick={() => void handleUnlinkProfessional()}>
                              {processingAction === 'unlink' ? 'Procesando...' : 'Desvincular profesional'}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </section>
                ) : null}

                {showProfessionalSections ? (
                  <section className="rounded-3xl border border-stone-200 p-5">
                    <div>
                      <h3 className="text-lg font-semibold text-stone-900">Invitación</h3>
                      <p className="mt-1 text-sm text-stone-500">Reutiliza los endpoints de invitación del profesional. No se crea lógica paralela.</p>
                    </div>

                    <div className="mt-4 space-y-3 text-sm text-stone-600">
                      <p>
                        {hasPendingInvitation && selectedUser?.professionalAccess?.pendingInvitation
                          ? `Invitación pendiente hasta ${formatDateTime(selectedUser.professionalAccess.pendingInvitation.expiresAt, locale)}.`
                          : 'Si cambiás el email y todavía no hay acceso activo, podés enviar o reenviar usando el nuevo correo.'}
                      </p>
                    </div>

                    {canEditSelectedUser ? (
                      <div className="mt-4 flex flex-wrap gap-3">
                        {!hasActiveProfessionalAccess ? (
                          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60" disabled={processingAction !== null || !form.barberId || !isValidEmail(form.email)} onClick={() => void handleInvitation()}>
                            {processingAction === 'invitation' ? 'Procesando...' : hasPendingInvitation ? 'Reenviar invitación' : 'Enviar invitación'}
                          </button>
                        ) : null}
                        {hasPendingInvitation ? (
                          <button type="button" className="rounded-2xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 disabled:opacity-60" disabled={processingAction !== null} onClick={() => void handleRevokeInvitation()}>
                            {processingAction === 'revoke-invitation' ? 'Procesando...' : 'Revocar invitación'}
                          </button>
                        ) : null}
                        <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60" disabled={!lastInvitationUrl} onClick={() => void handleCopyInvitationLink()}>
                          Copiar enlace
                        </button>
                      </div>
                    ) : null}
                  </section>
                ) : null}

                {showProfessionalSections && hasActiveProfessionalAccess && canEditSelectedUser ? (
                  <section className="rounded-3xl border border-stone-200 p-5">
                    <div>
                      <h3 className="text-lg font-semibold text-stone-900">Acceso profesional</h3>
                      <p className="mt-1 text-sm text-stone-500">El acceso activo se administra aparte de la edición básica del usuario.</p>
                    </div>

                    <div className="mt-4">
                      <button type="button" className="rounded-2xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 disabled:opacity-60" disabled={processingAction !== null || !form.barberId} onClick={() => void handleRevokeProfessionalAccess()}>
                        {processingAction === 'revoke-access' ? 'Procesando...' : 'Revocar acceso activo'}
                      </button>
                    </div>
                  </section>
                ) : null}

                <footer className="sticky bottom-0 flex flex-col gap-3 border-t border-stone-200 bg-white pt-4 sm:flex-row sm:justify-end">
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={closeEditor}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={saving || !canEditSelectedUser} className="rounded-2xl bg-stone-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">
                    {saving ? 'Guardando...' : editorState.mode === 'create' ? 'Crear usuario' : 'Guardar cambios'}
                  </button>
                </footer>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}