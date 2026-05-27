import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { UserRole } from '@barberos/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { describeApiError, type ApiErrorDescriptor } from '../lib/humanizeApiError';
import { getRoleLabel } from '../shared/domain/labels';
import { useI18n } from '../shared/i18n/i18n';

type AccountUser = {
  id: string;
  membershipId: string;
  nombre: string;
  apellido: string;
  email: string;
  rol: UserRole;
  activo: boolean;
  usuarioActivo: boolean;
  platformRole: 'USER' | 'SUPERADMIN';
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  emailVerificationSentAt: string | null;
  createdAt: string;
  updatedAt: string;
  userCreatedAt: string;
  userUpdatedAt: string;
  lastAccessAt: string | null;
  linkedBarbero?: {
    id: string;
    nombre: string;
    apellido: string;
    email: string | null;
    activo: boolean;
  } | null;
  availableBarberos?: Array<{
    id: string;
    nombre: string;
    apellido: string;
    email: string | null;
    usuarioId: string | null;
  }>;
};

type CreateFormState = {
  nombre: string;
  apellido: string;
  email: string;
  rol: UserRole;
  password: string;
  sendActivationEmail: boolean;
};

type EditFormState = {
  nombre: string;
  apellido: string;
  rol: UserRole;
};

type AccessFilter = 'ALL' | 'READY' | 'PENDING' | 'NO_INVITE' | 'DISABLED';

const roleOptions: UserRole[] = ['OWNER', 'ADMIN', 'BARBERO', 'CAJERO', 'STOCK'];

const emptyCreateForm: CreateFormState = {
  nombre: '',
  apellido: '',
  email: '',
  rol: 'ADMIN',
  password: '',
  sendActivationEmail: false,
};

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

function formatDate(value: string, locale: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return '-';
  }

  return parsed.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function getStatusLabel(user: AccountUser) {
  if (!user.activo) {
    return 'Desactivado';
  }

  if (!user.usuarioActivo) {
    return 'Usuario global inactivo';
  }

  return 'Activo';
}

function hasPendingActivation(user: AccountUser) {
  return user.activo && user.usuarioActivo && !user.emailVerified;
}

function getAccessLifecycleLabel(user: AccountUser) {
  if (!user.activo) {
    return 'Membership desactivada';
  }

  if (!user.usuarioActivo) {
    return 'Usuario global inactivo';
  }

  if (user.emailVerified) {
    return 'Acceso activo';
  }

  if (user.emailVerificationSentAt) {
    return 'Activacion pendiente';
  }

  return 'Sin activacion enviada';
}

function getAccessBadgeClasses(user: AccountUser) {
  if (!user.activo || !user.usuarioActivo) {
    return 'border-stone-200 bg-stone-100 text-stone-700';
  }

  if (user.emailVerified) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800';
  }

  if (user.emailVerificationSentAt) {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }

  return 'border-rose-200 bg-rose-50 text-rose-700';
}

function getAccessHelpText(user: AccountUser, locale: string) {
  if (!user.activo) {
    return 'Este acceso no opera en la barberia activa hasta reactivar la membership.';
  }

  if (!user.usuarioActivo) {
    return 'El usuario global esta inactivo. La membership sola no alcanza para habilitar el acceso.';
  }

  if (user.emailVerified) {
    return `Correo validado ${formatDateTime(user.emailVerifiedAt, locale)}.`;
  }

  if (user.emailVerificationSentAt) {
    return `Esperando que complete el enlace enviado ${formatDateTime(user.emailVerificationSentAt, locale)}.`;
  }

  return 'Todavia no se envio un correo de activacion para este acceso.';
}

function matchesAccessFilter(user: AccountUser, filter: AccessFilter) {
  switch (filter) {
    case 'READY':
      return user.activo && user.usuarioActivo && user.emailVerified;
    case 'PENDING':
      return user.activo && user.usuarioActivo && !user.emailVerified && Boolean(user.emailVerificationSentAt);
    case 'NO_INVITE':
      return user.activo && user.usuarioActivo && !user.emailVerified && !user.emailVerificationSentAt;
    case 'DISABLED':
      return !user.activo || !user.usuarioActivo;
    case 'ALL':
    default:
      return true;
  }
}

export function AccountUsersPage() {
  const { activeBarberiaId } = useAuth();
  const { t } = useI18n();
  const locale = typeof navigator !== 'undefined' ? navigator.language : 'es-AR';
  const [users, setUsers] = useState<AccountUser[]>([]);
  const [selectedUser, setSelectedUser] = useState<AccountUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [savingCreate, setSavingCreate] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [savingRole, setSavingRole] = useState(false);
  const [sendingAccessAction, setSendingAccessAction] = useState<'activation' | 'reset' | null>(null);
  const [savingBarberoLink, setSavingBarberoLink] = useState(false);
  const [togglingStatusId, setTogglingStatusId] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorDescriptor | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [accessFilter, setAccessFilter] = useState<AccessFilter>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateFormState>(emptyCreateForm);
  const [editForm, setEditForm] = useState<EditFormState | null>(null);

  async function loadUsers(selectedUserId?: string | null) {
    setLoading(true);
    setError(null);

    try {
      const { data } = await api.get<AccountUser[]>('/account/users');
      setUsers(data);

      const preferredSelectedId = selectedUserId ?? selectedUser?.id ?? null;
      if (preferredSelectedId) {
        const freshSelected = data.find((item) => item.id === preferredSelectedId) ?? null;
        setSelectedUser(freshSelected);
        setEditForm(freshSelected ? { nombre: freshSelected.nombre, apellido: freshSelected.apellido, rol: freshSelected.rol } : null);
      }
    } catch (loadError) {
      setError(describeApiError(loadError, { fallback: 'No pudimos cargar los usuarios de esta cuenta.' }));
    } finally {
      setLoading(false);
    }
  }

  async function loadUserDetail(userId: string) {
    setDetailLoading(true);
    setError(null);

    try {
      const { data } = await api.get<AccountUser>(`/account/users/${userId}`);
      setSelectedUser(data);
      setEditForm({ nombre: data.nombre, apellido: data.apellido, rol: data.rol });
    } catch (detailError) {
      setError(describeApiError(detailError, { fallback: 'No pudimos cargar el detalle del usuario.' }));
    } finally {
      setDetailLoading(false);
    }
  }

  useEffect(() => {
    void loadUsers();
  }, [activeBarberiaId]);

  const visibleUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) {
      return users;
    }

    return users.filter((user) => {
      const fullName = `${user.nombre} ${user.apellido}`.trim().toLowerCase();
      const matchesSearch = fullName.includes(query) || user.email.toLowerCase().includes(query);
      return matchesSearch && matchesAccessFilter(user, accessFilter);
    });
  }, [accessFilter, search, users]);

  const activeUsers = useMemo(() => visibleUsers.filter((user) => user.activo), [visibleUsers]);
  const inactiveUsers = useMemo(() => visibleUsers.filter((user) => !user.activo), [visibleUsers]);
  const pendingUsers = useMemo(() => users.filter((user) => hasPendingActivation(user)), [users]);

  async function handleCreateUser(event: FormEvent) {
    event.preventDefault();
    setSavingCreate(true);
    setError(null);
    setNotice(null);

    try {
      const payload = {
        ...createForm,
        password: createForm.password.trim() || null,
      };
      const { data } = await api.post<{ linkedExistingUser: boolean; activationEmailSent: boolean; user: AccountUser }>('/account/users', payload);
      setCreateForm(emptyCreateForm);
      setCreateOpen(false);
      setSelectedUser(data.user);
      setEditForm({ nombre: data.user.nombre, apellido: data.user.apellido, rol: data.user.rol });
      setNotice(data.activationEmailSent
        ? 'Usuario listo. Se envió un correo para activar acceso y definir contraseña.'
        : data.linkedExistingUser
          ? 'El usuario ya existe. Se agregará a esta cuenta con el rol seleccionado.'
          : 'Usuario creado correctamente.');
      await loadUsers(data.user.id);
    } catch (createError) {
      setError(describeApiError(createError, { fallback: 'No pudimos crear el usuario. Revisá los datos e intentá nuevamente.' }));
    } finally {
      setSavingCreate(false);
    }
  }

  async function handleSaveBasicData(event: FormEvent) {
    event.preventDefault();
    if (!selectedUser || !editForm) {
      return;
    }

    setSavingEdit(true);
    setError(null);
    setNotice(null);

    try {
      const { data } = await api.patch<AccountUser>(`/account/users/${selectedUser.id}`, {
        nombre: editForm.nombre,
        apellido: editForm.apellido,
      });
      setSelectedUser(data);
      setNotice('Datos básicos actualizados.');
      await loadUsers(data.id);
    } catch (saveError) {
      setError(describeApiError(saveError, { fallback: 'No pudimos actualizar el usuario.' }));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleSaveRole() {
    if (!selectedUser || !editForm) {
      return;
    }

    setSavingRole(true);
    setError(null);
    setNotice(null);

    try {
      const { data } = await api.patch<AccountUser>(`/account/users/${selectedUser.id}/role`, {
        rol: editForm.rol,
      });
      setSelectedUser(data);
      setNotice('Rol actualizado correctamente.');
      await loadUsers(data.id);
    } catch (roleError) {
      setError(describeApiError(roleError, { fallback: 'No pudimos actualizar el rol.' }));
    } finally {
      setSavingRole(false);
    }
  }

  async function handleToggleStatus(user: AccountUser) {
    setTogglingStatusId(user.id);
    setError(null);
    setNotice(null);

    try {
      const { data } = await api.patch<AccountUser>(`/account/users/${user.id}/status`, {
        activo: !user.activo,
      });
      setNotice(data.activo ? 'Usuario reactivado en esta cuenta.' : 'Usuario desactivado en esta cuenta.');
      if (selectedUser?.id === user.id) {
        setSelectedUser(data);
      }
      await loadUsers(user.id);
    } catch (statusError) {
      setError(describeApiError(statusError, { fallback: 'No pudimos actualizar el estado del usuario.' }));
    } finally {
      setTogglingStatusId(null);
    }
  }

  async function handleSendActivation() {
    if (!selectedUser) {
      return;
    }

    setSendingAccessAction('activation');
    setError(null);
    setNotice(null);

    try {
      await api.post(`/account/users/${selectedUser.id}/send-activation`);
      setNotice('Se envió un nuevo correo de activación.');
      await loadUserDetail(selectedUser.id);
      await loadUsers(selectedUser.id);
    } catch (actionError) {
      setError(describeApiError(actionError, { fallback: 'No pudimos reenviar la activación.' }));
    } finally {
      setSendingAccessAction(null);
    }
  }

  async function handleResetPassword() {
    if (!selectedUser) {
      return;
    }

    setSendingAccessAction('reset');
    setError(null);
    setNotice(null);

    try {
      await api.post(`/account/users/${selectedUser.id}/reset-password`);
      setNotice('Se envió un correo para definir una nueva contraseña.');
      await loadUserDetail(selectedUser.id);
      await loadUsers(selectedUser.id);
    } catch (actionError) {
      setError(describeApiError(actionError, { fallback: 'No pudimos iniciar el reseteo de contraseña.' }));
    } finally {
      setSendingAccessAction(null);
    }
  }

  async function handleUpdateBarberoLink(barberoId: string | null) {
    if (!selectedUser) {
      return;
    }

    setSavingBarberoLink(true);
    setError(null);
    setNotice(null);

    try {
      const { data } = await api.patch<{ linkedBarbero: AccountUser['linkedBarbero']; availableBarberos: NonNullable<AccountUser['availableBarberos']> }>(`/account/users/${selectedUser.id}/barbero-link`, {
        barberoId,
      });
      setSelectedUser((current) => current ? {
        ...current,
        linkedBarbero: data.linkedBarbero,
        availableBarberos: data.availableBarberos,
      } : current);
      setNotice(data.linkedBarbero ? 'Vínculo usuario-barbero actualizado.' : 'El vínculo usuario-barbero fue removido.');
      await loadUsers(selectedUser.id);
    } catch (linkError) {
      setError(describeApiError(linkError, { fallback: 'No pudimos actualizar el vínculo con el barbero.' }));
    } finally {
      setSavingBarberoLink(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-[28px] border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-500">Cuenta</p>
            <h1 className="mt-2 text-3xl font-semibold text-stone-900">Usuarios</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
              Gestioná quién opera dentro de la barbería activa sin tocar roles de plataforma ni abrir permisos globales.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-3xl border border-stone-200 bg-stone-50 px-4 py-3">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Total</p>
              <p className="mt-2 text-2xl font-semibold text-stone-900">{users.length}</p>
            </div>
            <div className="rounded-3xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <p className="text-xs uppercase tracking-[0.18em] text-emerald-700">Activos</p>
              <p className="mt-2 text-2xl font-semibold text-emerald-900">{users.filter((user) => user.activo).length}</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-stone-50 px-4 py-3">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Desactivados</p>
              <p className="mt-2 text-2xl font-semibold text-stone-900">{users.filter((user) => !user.activo).length}</p>
            </div>
            <div className="rounded-3xl border border-amber-200 bg-amber-50 px-4 py-3">
              <p className="text-xs uppercase tracking-[0.18em] text-amber-700">Pendientes</p>
              <p className="mt-2 text-2xl font-semibold text-amber-900">{pendingUsers.length}</p>
            </div>
          </div>
        </div>
      </header>

      <section className="rounded-[28px] border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-950 shadow-sm">
        <p className="font-semibold">Los roles de plataforma sólo pueden ser gestionados por Superadmin.</p>
        <p className="mt-1 text-amber-900/80">Desde esta pantalla sólo administrás memberships de la barbería activa.</p>
      </section>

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

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.9fr)]">
        <div className="space-y-6">
          <article className="rounded-[28px] border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-xl font-semibold text-stone-900">Equipo de la cuenta</h2>
                <p className="mt-1 text-sm text-stone-600">Mostramos usuarios activos y desactivados de la barbería seleccionada.</p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por nombre o email"
                  className="w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none sm:min-w-72"
                />
                <select
                  value={accessFilter}
                  onChange={(event) => setAccessFilter(event.target.value as AccessFilter)}
                  className="w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none sm:min-w-56"
                >
                  <option value="ALL">Todos los accesos</option>
                  <option value="READY">Acceso activo</option>
                  <option value="PENDING">Activación pendiente</option>
                  <option value="NO_INVITE">Sin activación enviada</option>
                  <option value="DISABLED">No operativos</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen((current) => !current);
                    setError(null);
                    setNotice(null);
                  }}
                  className="rounded-2xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white"
                >
                  {createOpen ? 'Cerrar alta' : 'Crear usuario'}
                </button>
              </div>
            </div>

            {createOpen ? (
              <form className="mt-6 grid gap-4 rounded-3xl border border-stone-200 bg-stone-50 p-5 lg:grid-cols-2" onSubmit={handleCreateUser}>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Nombre</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={createForm.nombre} onChange={(event) => setCreateForm((current) => ({ ...current, nombre: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Apellido</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={createForm.apellido} onChange={(event) => setCreateForm((current) => ({ ...current, apellido: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700 lg:col-span-2">
                  <span className="mb-2 block font-medium">Email</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="email" value={createForm.email} onChange={(event) => setCreateForm((current) => ({ ...current, email: event.target.value }))} />
                  <span className="mt-2 block text-xs text-stone-500">El usuario ya existe. Se agregará a esta cuenta con el rol seleccionado.</span>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Rol</span>
                  <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={createForm.rol} onChange={(event) => setCreateForm((current) => ({ ...current, rol: event.target.value as UserRole }))}>
                    {roleOptions.map((role) => (
                      <option key={role} value={role}>{getRoleLabel(t, role)}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Contraseña inicial</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="password" value={createForm.password} onChange={(event) => setCreateForm((current) => ({ ...current, password: event.target.value }))} />
                  <span className="mt-2 block text-xs text-stone-500">Si activás el correo de onboarding, este campo puede quedar vacío.</span>
                </label>
                <label className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700 lg:col-span-2">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded border-stone-300"
                    checked={createForm.sendActivationEmail}
                    onChange={(event) => setCreateForm((current) => ({ ...current, sendActivationEmail: event.target.checked }))}
                  />
                  <span>
                    <span className="block font-medium text-stone-900">Enviar activación por email</span>
                    <span className="mt-1 block text-xs text-stone-500">El usuario recibe un enlace para validar correo y definir su propia contraseña.</span>
                  </span>
                </label>
                <div className="lg:col-span-2 flex items-center justify-end gap-3">
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700" onClick={() => { setCreateOpen(false); setCreateForm(emptyCreateForm); }}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={savingCreate} className="rounded-2xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                    {savingCreate ? 'Guardando...' : 'Guardar usuario'}
                  </button>
                </div>
              </form>
            ) : null}

            {loading ? <p className="mt-6 text-sm text-stone-500">Cargando usuarios...</p> : null}
            {!loading && visibleUsers.length === 0 ? (
              <div className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-stone-50 px-6 py-10 text-center">
                <p className="text-lg font-semibold text-stone-800">Todavía no cargaste usuarios para esta cuenta.</p>
                <p className="mt-2 text-sm text-stone-500">Cuando agregues tu primer usuario, lo vas a ver listado acá con su rol y estado.</p>
              </div>
            ) : null}

            {!loading && visibleUsers.length > 0 ? (
              <div className="mt-6 space-y-6">
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-stone-500">Activos</h3>
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">{activeUsers.length}</span>
                  </div>
                  <div className="overflow-x-auto rounded-3xl border border-stone-200">
                    <table className="min-w-full divide-y divide-stone-200 text-sm">
                      <thead className="bg-stone-50 text-left text-stone-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Nombre</th>
                          <th className="px-4 py-3 font-semibold">Email</th>
                          <th className="px-4 py-3 font-semibold">Rol</th>
                          <th className="px-4 py-3 font-semibold">Estado</th>
                          <th className="px-4 py-3 font-semibold">Alta</th>
                          <th className="px-4 py-3 font-semibold">Último acceso</th>
                          <th className="px-4 py-3 font-semibold">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 bg-white">
                        {activeUsers.map((user) => (
                          <tr key={user.membershipId}>
                            <td className="px-4 py-3 font-medium text-stone-900">{`${user.nombre} ${user.apellido}`.trim()}</td>
                            <td className="px-4 py-3 text-stone-600">{user.email}</td>
                            <td className="px-4 py-3 text-stone-600">{getRoleLabel(t, user.rol)}</td>
                            <td className="px-4 py-3 text-stone-600">
                              <div className="space-y-2">
                                <p>{getStatusLabel(user)}</p>
                                <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getAccessBadgeClasses(user)}`}>
                                  {getAccessLifecycleLabel(user)}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-stone-600">{formatDate(user.createdAt, locale)}</td>
                            <td className="px-4 py-3 text-stone-600">{formatDateTime(user.lastAccessAt, locale)}</td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-2">
                                <button type="button" className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700" onClick={() => void loadUserDetail(user.id)}>
                                  Ver detalle
                                </button>
                                <button type="button" className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700" onClick={() => { void loadUserDetail(user.id); }}>
                                  Editar
                                </button>
                                <button type="button" className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700" disabled={togglingStatusId === user.id} onClick={() => void handleToggleStatus(user)}>
                                  {togglingStatusId === user.id ? 'Procesando...' : 'Desactivar'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-stone-500">Desactivados</h3>
                    <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700">{inactiveUsers.length}</span>
                  </div>
                  <div className="overflow-x-auto rounded-3xl border border-stone-200">
                    <table className="min-w-full divide-y divide-stone-200 text-sm">
                      <thead className="bg-stone-50 text-left text-stone-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Nombre</th>
                          <th className="px-4 py-3 font-semibold">Email</th>
                          <th className="px-4 py-3 font-semibold">Rol</th>
                          <th className="px-4 py-3 font-semibold">Estado</th>
                          <th className="px-4 py-3 font-semibold">Alta</th>
                          <th className="px-4 py-3 font-semibold">Último acceso</th>
                          <th className="px-4 py-3 font-semibold">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 bg-white">
                        {inactiveUsers.map((user) => (
                          <tr key={user.membershipId}>
                            <td className="px-4 py-3 font-medium text-stone-900">{`${user.nombre} ${user.apellido}`.trim()}</td>
                            <td className="px-4 py-3 text-stone-600">{user.email}</td>
                            <td className="px-4 py-3 text-stone-600">{getRoleLabel(t, user.rol)}</td>
                            <td className="px-4 py-3 text-stone-600">
                              <div className="space-y-2">
                                <p>{getStatusLabel(user)}</p>
                                <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getAccessBadgeClasses(user)}`}>
                                  {getAccessLifecycleLabel(user)}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-stone-600">{formatDate(user.createdAt, locale)}</td>
                            <td className="px-4 py-3 text-stone-600">{formatDateTime(user.lastAccessAt, locale)}</td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-2">
                                <button type="button" className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700" onClick={() => void loadUserDetail(user.id)}>
                                  Ver detalle
                                </button>
                                <button type="button" className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700" disabled={togglingStatusId === user.id} onClick={() => void handleToggleStatus(user)}>
                                  {togglingStatusId === user.id ? 'Procesando...' : 'Activar'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ) : null}
          </article>
        </div>

        <aside className="rounded-[28px] border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-stone-900">Detalle</h2>
              <p className="mt-1 text-sm text-stone-600">Ver detalle, editar datos básicos y ajustar rol o estado.</p>
            </div>
            {detailLoading ? <span className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Cargando...</span> : null}
          </div>

          {!selectedUser ? (
            <div className="mt-6 rounded-3xl border border-dashed border-stone-300 bg-stone-50 px-5 py-10 text-center text-sm text-stone-500">
              Seleccioná un usuario para ver el detalle y editarlo.
            </div>
          ) : (
            <div className="mt-6 space-y-6">
              <div className="rounded-3xl border border-stone-200 bg-stone-50 p-5">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Usuario seleccionado</p>
                <h3 className="mt-2 text-2xl font-semibold text-stone-900">{`${selectedUser.nombre} ${selectedUser.apellido}`.trim()}</h3>
                <p className="mt-1 break-all text-sm text-stone-600">{selectedUser.email}</p>
                <div className={`mt-4 rounded-2xl border px-4 py-3 text-sm ${getAccessBadgeClasses(selectedUser)}`}>
                  <p className="font-semibold">{getAccessLifecycleLabel(selectedUser)}</p>
                  <p className="mt-1">{getAccessHelpText(selectedUser, locale)}</p>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Rol</p>
                    <p className="mt-1 font-medium text-stone-900">{getRoleLabel(t, selectedUser.rol)}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado</p>
                    <p className="mt-1 font-medium text-stone-900">{getStatusLabel(selectedUser)}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Alta en la cuenta</p>
                    <p className="mt-1 font-medium text-stone-900">{formatDateTime(selectedUser.createdAt, locale)}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Último acceso</p>
                    <p className="mt-1 font-medium text-stone-900">{formatDateTime(selectedUser.lastAccessAt, locale)}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Correo validado</p>
                    <p className="mt-1 font-medium text-stone-900">{selectedUser.emailVerified ? formatDateTime(selectedUser.emailVerifiedAt, locale) : 'Pendiente'}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Último mail de acceso</p>
                    <p className="mt-1 font-medium text-stone-900">{formatDateTime(selectedUser.emailVerificationSentAt, locale)}</p>
                  </div>
                </div>
              </div>

              <section className="space-y-4 rounded-3xl border border-stone-200 p-5">
                <div>
                  <h3 className="text-lg font-semibold text-stone-900">Acceso</h3>
                  <p className="mt-1 text-sm text-stone-500">{getAccessHelpText(selectedUser, locale)}</p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button type="button" disabled={sendingAccessAction !== null} className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleSendActivation()}>
                    {sendingAccessAction === 'activation' ? 'Enviando...' : 'Reenviar activación'}
                  </button>
                  <button type="button" disabled={sendingAccessAction !== null} className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleResetPassword()}>
                    {sendingAccessAction === 'reset' ? 'Enviando...' : 'Resetear contraseña'}
                  </button>
                </div>
              </section>

              {editForm ? (
                <form className="space-y-4 rounded-3xl border border-stone-200 p-5" onSubmit={handleSaveBasicData}>
                  <div>
                    <h3 className="text-lg font-semibold text-stone-900">Datos básicos</h3>
                    <p className="mt-1 text-sm text-stone-500">Nombre y apellido del usuario global.</p>
                  </div>
                  <label className="block text-sm text-stone-700">
                    <span className="mb-2 block font-medium">Nombre</span>
                    <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={editForm.nombre} onChange={(event) => setEditForm((current) => current ? { ...current, nombre: event.target.value } : current)} />
                  </label>
                  <label className="block text-sm text-stone-700">
                    <span className="mb-2 block font-medium">Apellido</span>
                    <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={editForm.apellido} onChange={(event) => setEditForm((current) => current ? { ...current, apellido: event.target.value } : current)} />
                  </label>
                  <button type="submit" disabled={savingEdit} className="rounded-2xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                    {savingEdit ? 'Guardando...' : 'Guardar cambios'}
                  </button>
                </form>
              ) : null}

              {editForm ? (
                <section className="space-y-4 rounded-3xl border border-stone-200 p-5">
                  <div>
                    <h3 className="text-lg font-semibold text-stone-900">Rol operativo</h3>
                    <p className="mt-1 text-sm text-stone-500">Este cambio sólo afecta la barbería activa.</p>
                  </div>
                  <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={editForm.rol} onChange={(event) => setEditForm((current) => current ? { ...current, rol: event.target.value as UserRole } : current)}>
                    {roleOptions.map((role) => (
                      <option key={role} value={role}>{getRoleLabel(t, role)}</option>
                    ))}
                  </select>
                  <button type="button" disabled={savingRole} className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleSaveRole()}>
                    {savingRole ? 'Actualizando...' : 'Actualizar rol'}
                  </button>
                </section>
              ) : null}

              <section className="space-y-4 rounded-3xl border border-stone-200 p-5">
                <div>
                  <h3 className="text-lg font-semibold text-stone-900">Estado de la membership</h3>
                  <p className="mt-1 text-sm text-stone-500">No se borra el usuario. Sólo se activa o desactiva su acceso en esta cuenta.</p>
                </div>
                <button type="button" disabled={togglingStatusId === selectedUser.id} className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleToggleStatus(selectedUser)}>
                  {togglingStatusId === selectedUser.id ? 'Procesando...' : selectedUser.activo ? 'Desactivar usuario' : 'Activar usuario'}
                </button>
              </section>

              <section className="space-y-4 rounded-3xl border border-stone-200 p-5">
                <div>
                  <h3 className="text-lg font-semibold text-stone-900">Vínculo con barbero</h3>
                  <p className="mt-1 text-sm text-stone-500">Usalo para corregir manualmente qué perfil operativo representa este usuario.</p>
                </div>
                <div className="rounded-2xl bg-stone-50 px-4 py-3 text-sm text-stone-600">
                  Vinculado actual: {selectedUser.linkedBarbero ? `${selectedUser.linkedBarbero.nombre} ${selectedUser.linkedBarbero.apellido}`.trim() : 'Sin vínculo'}
                </div>
                <select
                  className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                  value={selectedUser.linkedBarbero?.id ?? ''}
                  onChange={(event) => void handleUpdateBarberoLink(event.target.value || null)}
                  disabled={savingBarberoLink}
                >
                  <option value="">Sin vínculo</option>
                  {(selectedUser.availableBarberos ?? [])
                    .filter((barbero) => !barbero.usuarioId || barbero.id === selectedUser.linkedBarbero?.id)
                    .map((barbero) => (
                      <option key={barbero.id} value={barbero.id}>{`${barbero.nombre} ${barbero.apellido}`.trim()} {barbero.email ? `(${barbero.email})` : ''}</option>
                    ))}
                </select>
                <p className="text-xs text-stone-500">Si el rol es BARBERO, este vínculo define el alcance operativo del usuario.</p>
              </section>
            </div>
          )}
        </aside>
      </section>
    </div>
  );
}