import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { UserRole } from '@barberos/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { describeApiError, type ApiErrorDescriptor } from '../lib/humanizeApiError';
import { getRoleLabel } from '../shared/domain/labels';
import { useI18n } from '../shared/i18n/i18n';

type AccountUser = {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  platformRole: 'USER' | 'SUPERADMIN';
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
  barberProfile: { id: string; name: string } | null;
};

type BarberOption = {
  id: string;
  name: string;
  active: boolean;
};

type CreateFormState = {
  name: string;
  email: string;
  role: UserRole;
};

type EditFormState = {
  name: string;
  role: UserRole;
};

const roleOptions: UserRole[] = ['OWNER', 'ADMIN', 'BARBERO', 'CAJERO', 'STOCK'];

const emptyCreateForm: CreateFormState = {
  name: '',
  email: '',
  role: 'ADMIN',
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

function getStatusBadgeClasses(active: boolean) {
  return active
    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
    : 'border-stone-200 bg-stone-100 text-stone-700';
}

export function AccountUsersPage() {
  const { activeBarberiaId } = useAuth();
  const { t } = useI18n();
  const locale = typeof navigator !== 'undefined' ? navigator.language : 'es-AR';
  const [users, setUsers] = useState<AccountUser[]>([]);
  const [barbers, setBarbers] = useState<BarberOption[]>([]);
  const [selectedUser, setSelectedUser] = useState<AccountUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [barbersLoading, setBarbersLoading] = useState(false);
  const [savingCreate, setSavingCreate] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [savingRole, setSavingRole] = useState(false);
  const [savingBarberLink, setSavingBarberLink] = useState(false);
  const [removingBarberLink, setRemovingBarberLink] = useState(false);
  const [togglingStatusId, setTogglingStatusId] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorDescriptor | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateFormState>(emptyCreateForm);
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [selectedBarberId, setSelectedBarberId] = useState('');

  function syncSelectedUser(user: AccountUser | null) {
    setSelectedUser(user);
    setEditForm(user ? { name: user.name, role: user.role } : null);
    setSelectedBarberId(user?.barberProfile?.id ?? '');
  }

  async function loadBarbers() {
    setBarbersLoading(true);

    try {
      const { data } = await api.get<Array<{ id: string; nombre: string; apellido: string; activo: boolean }>>('/barberos');
      setBarbers(data.map((item) => ({
        id: item.id,
        name: `${item.nombre} ${item.apellido}`.trim(),
        active: item.activo,
      })));
    } catch (loadError) {
      setError(describeApiError(loadError, { fallback: 'No pudimos cargar los perfiles de barberos.' }));
    } finally {
      setBarbersLoading(false);
    }
  }

  async function loadUsers(selectedUserId?: string | null) {
    setLoading(true);
    setError(null);

    try {
      const { data } = await api.get<{ items: AccountUser[] }>('/account/users');
      setUsers(data.items);

      const preferredSelectedId = selectedUserId ?? selectedUser?.id ?? null;
      if (preferredSelectedId) {
        const freshSelected = data.items.find((item) => item.id === preferredSelectedId) ?? null;
        syncSelectedUser(freshSelected);
      } else {
        syncSelectedUser(null);
      }
    } catch (loadError) {
      setError(describeApiError(loadError, { fallback: 'No pudimos cargar los usuarios de esta cuenta.' }));
    } finally {
      setLoading(false);
    }
  }

  async function loadUserDetail(membershipId: string) {
    setDetailLoading(true);
    setError(null);

    try {
      const { data } = await api.get<AccountUser>(`/account/users/${membershipId}`);
      syncSelectedUser(data);
    } catch (detailError) {
      setError(describeApiError(detailError, { fallback: 'No pudimos cargar el detalle del usuario.' }));
    } finally {
      setDetailLoading(false);
    }
  }

  useEffect(() => {
    void loadUsers();
    void loadBarbers();
  }, [activeBarberiaId]);

  const visibleUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) {
      return users;
    }

    return users.filter((user) => user.name.toLowerCase().includes(query) || user.email.toLowerCase().includes(query));
  }, [search, users]);

  const activeCount = useMemo(() => users.filter((user) => user.active).length, [users]);
  const inactiveCount = useMemo(() => users.filter((user) => !user.active).length, [users]);

  async function handleCreateUser(event: FormEvent) {
    event.preventDefault();
    setSavingCreate(true);
    setError(null);
    setNotice(null);

    try {
      const { data } = await api.post<{ linkedExistingUser: boolean; item: AccountUser }>('/account/users', createForm);
      setCreateForm(emptyCreateForm);
      setCreateOpen(false);
      syncSelectedUser(data.item);
      setNotice(data.linkedExistingUser
        ? 'El usuario ya existía y fue incorporado a esta cuenta con el rol seleccionado.'
        : 'Usuario creado correctamente.');
      await loadUsers(data.item.id);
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
        name: editForm.name,
      });
      syncSelectedUser(data);
      setEditForm((current) => current ? { ...current, name: data.name } : current);
      setNotice('Nombre actualizado correctamente.');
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
        role: editForm.role,
      });
      syncSelectedUser(data);
      setEditForm((current) => current ? { ...current, role: data.role } : current);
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
        active: !user.active,
      });
      setNotice(data.active ? 'Usuario reactivado en esta cuenta.' : 'Usuario desactivado en esta cuenta.');
      if (selectedUser?.id === user.id) {
        syncSelectedUser(data);
      }
      await loadUsers(data.id);
    } catch (statusError) {
      setError(describeApiError(statusError, { fallback: 'No pudimos actualizar el estado del usuario.' }));
    } finally {
      setTogglingStatusId(null);
    }
  }

  async function handleLinkBarber() {
    if (!selectedUser || selectedUser.role !== 'BARBERO') {
      return;
    }

    if (!selectedBarberId) {
      setError({ message: 'Seleccioná un barbero para vincular.' });
      return;
    }

    setSavingBarberLink(true);
    setError(null);
    setNotice(null);

    try {
      const { data } = await api.post<{ item: AccountUser }>(`/account/users/${selectedUser.id}/link-barber`, {
        barberId: selectedBarberId,
      });
      syncSelectedUser(data.item);
      setNotice('Barbero vinculado correctamente.');
      await loadUsers(data.item.id);
      await loadBarbers();
    } catch (linkError) {
      setError(describeApiError(linkError, { fallback: 'No pudimos vincular el usuario con el barbero.' }));
    } finally {
      setSavingBarberLink(false);
    }
  }

  async function handleUnlinkBarber() {
    if (!selectedUser || selectedUser.role !== 'BARBERO' || !selectedUser.barberProfile) {
      return;
    }

    setRemovingBarberLink(true);
    setError(null);
    setNotice(null);

    try {
      const { data } = await api.delete<{ item: AccountUser }>(`/account/users/${selectedUser.id}/link-barber`);
      syncSelectedUser(data.item);
      setNotice('Barbero desvinculado correctamente.');
      await loadUsers(data.item.id);
      await loadBarbers();
    } catch (unlinkError) {
      setError(describeApiError(unlinkError, { fallback: 'No pudimos desvincular el barbero del usuario.' }));
    } finally {
      setRemovingBarberLink(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-[28px] border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-stone-500">Cuenta</p>
            <h1 className="mt-2 text-3xl font-semibold text-stone-900">Usuarios de la cuenta</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
              Gestioná qué usuarios operan dentro de la barbería activa, sin tocar roles de plataforma ni permisos globales.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-3xl border border-stone-200 bg-stone-50 px-4 py-3">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Total</p>
              <p className="mt-2 text-2xl font-semibold text-stone-900">{users.length}</p>
            </div>
            <div className="rounded-3xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <p className="text-xs uppercase tracking-[0.18em] text-emerald-700">Activos</p>
              <p className="mt-2 text-2xl font-semibold text-emerald-900">{activeCount}</p>
            </div>
            <div className="rounded-3xl border border-stone-200 bg-stone-50 px-4 py-3">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Desactivados</p>
              <p className="mt-2 text-2xl font-semibold text-stone-900">{inactiveCount}</p>
            </div>
          </div>
        </div>
      </header>

      <section className="rounded-[28px] border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-950 shadow-sm">
        <p className="font-semibold">Los roles de plataforma sólo pueden ser gestionados por Superadmin.</p>
        <p className="mt-1 text-amber-900/80">Desde esta pantalla sólo administrás usuarios de la cuenta activa.</p>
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
                <p className="mt-1 text-sm text-stone-600">Mostramos únicamente usuarios de la barbería seleccionada.</p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por nombre o email"
                  className="w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none sm:min-w-72"
                />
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
                <label className="text-sm text-stone-700 lg:col-span-2">
                  <span className="mb-2 block font-medium">Nombre</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={createForm.name} onChange={(event) => setCreateForm((current) => ({ ...current, name: event.target.value }))} />
                </label>
                <label className="text-sm text-stone-700 lg:col-span-2">
                  <span className="mb-2 block font-medium">Email</span>
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" type="email" value={createForm.email} onChange={(event) => setCreateForm((current) => ({ ...current, email: event.target.value }))} />
                  <span className="mt-2 block text-xs text-stone-500">Si el email ya existe, se incorpora a esta cuenta con el rol seleccionado.</span>
                </label>
                <label className="text-sm text-stone-700">
                  <span className="mb-2 block font-medium">Rol</span>
                  <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={createForm.role} onChange={(event) => setCreateForm((current) => ({ ...current, role: event.target.value as UserRole }))}>
                    {roleOptions.map((role) => (
                      <option key={role} value={role}>{getRoleLabel(t, role)}</option>
                    ))}
                  </select>
                </label>
                <div className="flex items-end justify-end lg:col-span-2">
                  <div className="flex items-center gap-3">
                    <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700" onClick={() => { setCreateOpen(false); setCreateForm(emptyCreateForm); }}>
                      Cancelar
                    </button>
                    <button type="submit" disabled={savingCreate} className="rounded-2xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                      {savingCreate ? 'Guardando...' : 'Guardar usuario'}
                    </button>
                  </div>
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
              <div className="mt-6 overflow-x-auto rounded-3xl border border-stone-200">
                <table className="min-w-full divide-y divide-stone-200 text-sm">
                  <thead className="bg-stone-50 text-left text-stone-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Nombre</th>
                      <th className="px-4 py-3 font-semibold">Email</th>
                      <th className="px-4 py-3 font-semibold">Rol</th>
                      <th className="px-4 py-3 font-semibold">Barbero vinculado</th>
                      <th className="px-4 py-3 font-semibold">Estado</th>
                      <th className="px-4 py-3 font-semibold">Último acceso</th>
                      <th className="px-4 py-3 font-semibold">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 bg-white">
                    {visibleUsers.map((user) => (
                      <tr key={user.id}>
                        <td className="px-4 py-3 font-medium text-stone-900">{user.name}</td>
                        <td className="px-4 py-3 text-stone-600">{user.email}</td>
                        <td className="px-4 py-3 text-stone-600">{getRoleLabel(t, user.role)}</td>
                        <td className="px-4 py-3 text-stone-600">
                          {user.role === 'BARBERO' ? (user.barberProfile?.name ?? 'Sin vincular') : 'No aplica'}
                        </td>
                        <td className="px-4 py-3 text-stone-600">
                          <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getStatusBadgeClasses(user.active)}`}>
                            {user.active ? 'Activo' : 'Desactivado'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-stone-600">{formatDateTime(user.lastLoginAt, locale)}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            <button type="button" className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700" onClick={() => void loadUserDetail(user.id)}>
                              Ver detalle
                            </button>
                            <button type="button" className="rounded-full border border-stone-300 px-3 py-1 text-xs font-semibold text-stone-700" disabled={togglingStatusId === user.id} onClick={() => void handleToggleStatus(user)}>
                              {togglingStatusId === user.id ? 'Procesando...' : user.active ? 'Desactivar' : 'Activar'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </article>
        </div>

        <aside className="rounded-[28px] border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-stone-900">Detalle</h2>
              <p className="mt-1 text-sm text-stone-600">Editá nombre, rol y estado dentro de la cuenta activa.</p>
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
                <h3 className="mt-2 text-2xl font-semibold text-stone-900">{selectedUser.name}</h3>
                <p className="mt-1 break-all text-sm text-stone-600">{selectedUser.email}</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Rol</p>
                    <p className="mt-1 font-medium text-stone-900">{getRoleLabel(t, selectedUser.role)}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado</p>
                    <p className="mt-1 font-medium text-stone-900">{selectedUser.active ? 'Activo' : 'Desactivado'}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Barbero vinculado</p>
                    <p className="mt-1 font-medium text-stone-900">
                      {selectedUser.role === 'BARBERO' ? (selectedUser.barberProfile?.name ?? 'Sin vincular') : 'No aplica'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Alta en la cuenta</p>
                    <p className="mt-1 font-medium text-stone-900">{formatDateTime(selectedUser.createdAt, locale)}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Último acceso</p>
                    <p className="mt-1 font-medium text-stone-900">{formatDateTime(selectedUser.lastLoginAt, locale)}</p>
                  </div>
                </div>
              </div>

              {editForm ? (
                <form className="space-y-4 rounded-3xl border border-stone-200 p-5" onSubmit={handleSaveBasicData}>
                  <div>
                    <h3 className="text-lg font-semibold text-stone-900">Datos básicos</h3>
                    <p className="mt-1 text-sm text-stone-500">Actualizá el nombre visible del usuario.</p>
                  </div>
                  <label className="block text-sm text-stone-700">
                    <span className="mb-2 block font-medium">Nombre</span>
                    <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={editForm.name} onChange={(event) => setEditForm((current) => current ? { ...current, name: event.target.value } : current)} />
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
                  <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={editForm.role} onChange={(event) => setEditForm((current) => current ? { ...current, role: event.target.value as UserRole } : current)}>
                    {roleOptions.map((role) => (
                      <option key={role} value={role}>{getRoleLabel(t, role)}</option>
                    ))}
                  </select>
                  <button type="button" disabled={savingRole} className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleSaveRole()}>
                    {savingRole ? 'Actualizando...' : 'Actualizar rol'}
                  </button>
                </section>
              ) : null}

              {selectedUser.role === 'BARBERO' ? (
                <section className="space-y-4 rounded-3xl border border-stone-200 p-5">
                  <div>
                    <h3 className="text-lg font-semibold text-stone-900">Vínculo con barbero</h3>
                    <p className="mt-1 text-sm text-stone-500">Definí qué perfil profesional usa este usuario dentro de la barbería activa.</p>
                  </div>
                  <div className="space-y-2">
                    <label className="block text-sm text-stone-700">
                      <span className="mb-2 block font-medium">Perfil de barbero</span>
                      <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={selectedBarberId} onChange={(event) => setSelectedBarberId(event.target.value)} disabled={barbersLoading || savingBarberLink || removingBarberLink}>
                        <option value="">Seleccionar barbero</option>
                        {barbers.map((barber) => (
                          <option key={barber.id} value={barber.id}>{barber.name}{barber.active ? '' : ' (inactivo)'}</option>
                        ))}
                      </select>
                    </label>
                    <p className="text-sm text-stone-500">
                      Estado actual: <span className="font-medium text-stone-900">{selectedUser.barberProfile?.name ?? 'Sin vincular'}</span>
                    </p>
                    {barbers.length === 0 && !barbersLoading ? (
                      <p className="text-sm text-stone-500">No hay perfiles de barberos disponibles para vincular.</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" disabled={savingBarberLink || removingBarberLink || barbers.length === 0} className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleLinkBarber()}>
                      {savingBarberLink ? 'Guardando...' : 'Guardar vínculo'}
                    </button>
                    {selectedUser.barberProfile ? (
                      <button type="button" disabled={savingBarberLink || removingBarberLink} className="rounded-2xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 disabled:opacity-60" onClick={() => void handleUnlinkBarber()}>
                        {removingBarberLink ? 'Procesando...' : 'Desvincular'}
                      </button>
                    ) : null}
                  </div>
                </section>
              ) : null}

              <section className="space-y-4 rounded-3xl border border-stone-200 p-5">
                <div>
                  <h3 className="text-lg font-semibold text-stone-900">Estado del acceso</h3>
                  <p className="mt-1 text-sm text-stone-500">No se borra el usuario global. Sólo se activa o desactiva su acceso en esta cuenta.</p>
                </div>
                <button type="button" disabled={togglingStatusId === selectedUser.id} className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleToggleStatus(selectedUser)}>
                  {togglingStatusId === selectedUser.id ? 'Procesando...' : selectedUser.active ? 'Desactivar usuario' : 'Activar usuario'}
                </button>
              </section>
            </div>
          )}
        </aside>
      </section>
    </div>
  );
}