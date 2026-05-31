import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemBreadcrumb, SystemPageHeader, formatDateTime, toneClass } from './SystemShared';

type PlatformRole = 'USER' | 'SUPERADMIN';
type UserRole = 'OWNER' | 'ADMIN' | 'BARBERO' | 'CAJERO' | 'STOCK';
type AccountPlan = 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';

type BarberProfile = {
  id: string;
  name: string;
} | null;

type Membership = {
  id: string;
  barberiaId: string;
  barberiaName: string;
  accountId: string | null;
  accountPlan: AccountPlan | null;
  role: UserRole;
  active: boolean;
  barberProfile: BarberProfile;
};

type SystemUserListItem = {
  id: string;
  name: string;
  email: string;
  platformRole: PlatformRole;
  active: boolean;
  membershipsCount: number;
  memberships: Membership[];
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
};

type SystemUserDetail = {
  id: string;
  name: string;
  email: string;
  platformRole: PlatformRole;
  active: boolean;
  memberships: Membership[];
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
};

type SystemUsersSummary = {
  totalUsers: number;
  activeUsers: number;
  superadmins: number;
  multiAccountUsers: number;
  linkedBarbers: number;
};

type SystemUsersResponse = {
  items: SystemUserListItem[];
  page: number;
  pageSize: number;
  total: number;
  summary: SystemUsersSummary;
};

const defaultPageSize = 25;

function getPlatformRoleLabel(role: PlatformRole) {
  return role === 'SUPERADMIN' ? 'Superadmin' : 'Usuario';
}

function getOperationalRoleLabel(role: UserRole) {
  switch (role) {
    case 'OWNER':
      return 'Owner';
    case 'ADMIN':
      return 'Administrador';
    case 'BARBERO':
      return 'Barbero';
    case 'CAJERO':
      return 'Cajero';
    case 'STOCK':
      return 'Stock';
    default:
      return role;
  }
}

function getPlanLabel(plan: AccountPlan | null) {
  switch (plan) {
    case 'INITIAL':
      return 'Initial';
    case 'PROFESSIONAL':
      return 'Professional';
    case 'MULTI_BRANCH':
      return 'Multi Sucursal';
    default:
      return 'Sin dato';
  }
}

function getStatusTone(active: boolean) {
  return active ? 'ok' : 'warning';
}

function buildQueryString(searchParams: URLSearchParams) {
  const next = new URLSearchParams();
  const page = searchParams.get('page') ?? '1';
  const pageSize = searchParams.get('pageSize') ?? String(defaultPageSize);

  next.set('page', page);
  next.set('pageSize', pageSize);

  for (const key of ['q', 'platformRole', 'role', 'active', 'accountId', 'barberiaId', 'hasBarberProfile']) {
    const value = searchParams.get(key);
    if (value) {
      next.set(key, value);
    }
  }

  return next.toString();
}

export function SystemUsersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<SystemUsersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<SystemUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);

  const search = searchParams.get('q') ?? '';
  const platformRole = searchParams.get('platformRole') ?? 'ALL';
  const role = searchParams.get('role') ?? 'ALL';
  const active = searchParams.get('active') ?? 'ALL';
  const accountId = searchParams.get('accountId') ?? '';
  const barberiaId = searchParams.get('barberiaId') ?? '';
  const hasBarberProfile = searchParams.get('hasBarberProfile') ?? 'ALL';
  const currentPage = Number(searchParams.get('page') ?? '1');
  const pageSize = Number(searchParams.get('pageSize') ?? String(defaultPageSize));

  function updateParams(updates: Record<string, string | null>, resetPage = true) {
    const next = new URLSearchParams(searchParams);

    Object.entries(updates).forEach(([key, value]) => {
      if (!value || value === 'ALL') {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    });

    if (resetPage) {
      next.set('page', '1');
    }

    next.set('pageSize', String(pageSize || defaultPageSize));
    setSearchParams(next, { replace: true });
  }

  async function loadUsers() {
    setLoading(true);

    try {
      const queryString = buildQueryString(searchParams);
      const response = await api.get<SystemUsersResponse>(`/system/users?${queryString}`);
      setData(response.data);
      setLoadError(null);
    } catch (error) {
      setLoadError(humanizeApiError(error, { fallback: 'No pudimos cargar los usuarios globales de la plataforma.' }));
    } finally {
      setLoading(false);
    }
  }

  async function loadDetail(userId: string) {
    setSelectedUserId(userId);
    setSelectedUser(null);
    setDetailError(null);
    setDetailLoading(true);

    try {
      const response = await api.get<SystemUserDetail>(`/system/users/${userId}`);
      setSelectedUser(response.data);
      setDetailError(null);
    } catch (error) {
      setSelectedUser(null);
      setDetailError(humanizeApiError(error, { fallback: 'No pudimos cargar el detalle del usuario.' }));
    } finally {
      setDetailLoading(false);
    }
  }

  function closeDetail() {
    setSelectedUserId(null);
    setSelectedUser(null);
    setDetailError(null);
    setDetailLoading(false);
  }

  async function handleStatusToggle() {
    if (!selectedUser) {
      return;
    }

    setStatusSaving(true);

    try {
      const response = await api.patch<SystemUserDetail>(`/system/users/${selectedUser.id}/status`, {
        active: !selectedUser.active,
      });
      const updatedUser = response.data;
      setSelectedUser(updatedUser);
      setDetailError(null);
      setData((current) => {
        if (!current) {
          return current;
        }

        const previousItem = current.items.find((item) => item.id === updatedUser.id);
        const activeDelta = previousItem && previousItem.active !== updatedUser.active
          ? updatedUser.active ? 1 : -1
          : 0;

        return {
          ...current,
          items: current.items.map((item) => (item.id === updatedUser.id ? { ...item, ...updatedUser, membershipsCount: updatedUser.memberships.length } : item)),
          summary: {
            ...current.summary,
            activeUsers: current.summary.activeUsers + activeDelta,
          },
        };
      });
    } catch (error) {
      setDetailError(humanizeApiError(error, { fallback: 'No pudimos actualizar el estado del usuario.' }));
    } finally {
      setStatusSaving(false);
    }
  }

  useEffect(() => {
    void loadUsers();
  }, [searchParams]);

  const totalPages = useMemo(() => {
    if (!data) {
      return 1;
    }

    return Math.max(1, Math.ceil(data.total / data.pageSize));
  }, [data]);

  const selectedSummary = useMemo(
    () => data?.items.find((item) => item.id === selectedUserId) ?? null,
    [data, selectedUserId],
  );

  return (
    <div className="space-y-4 lg:space-y-6">
      <SystemBreadcrumb items={['Superadmin', 'Operación', 'Usuarios']} />
      <SystemPageHeader title="Usuarios de la plataforma" description="Consultá usuarios, cuentas asociadas y roles operativos en toda la plataforma." />

      <div className="flex flex-wrap gap-3">
        <Link to="/app/sistema/dashboard/cuentas" className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-50">
          Ver cuentas
        </Link>
      </div>

      <div className={`rounded-3xl border p-4 text-sm ${toneClass('warning')}`}>
        No se permiten cambios de platform role, contraseñas ni memberships desde esta pantalla. El estado activo/inactivo se administra desde el detalle.
      </div>

      {loadError ? <div className={`rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{loadError}</div> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Total usuarios</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{data?.summary.totalUsers ?? 0}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Activos</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{data?.summary.activeUsers ?? 0}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Superadmins</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{data?.summary.superadmins ?? 0}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Con más de una cuenta</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{data?.summary.multiAccountUsers ?? 0}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Barberos vinculados</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{data?.summary.linkedBarbers ?? 0}</p>
        </div>
      </div>

      <div className="grid gap-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5 xl:grid-cols-6">
        <label className="text-sm text-stone-700 xl:col-span-2">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Buscar</span>
          <input value={search} onChange={(event) => updateParams({ q: event.target.value || null })} placeholder="Nombre o email" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Rol plataforma</span>
          <select value={platformRole} onChange={(event) => updateParams({ platformRole: event.target.value })} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
            <option value="ALL">Todos</option>
            <option value="USER">Usuario</option>
            <option value="SUPERADMIN">Superadmin</option>
          </select>
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Rol operativo</span>
          <select value={role} onChange={(event) => updateParams({ role: event.target.value })} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
            <option value="ALL">Todos</option>
            <option value="OWNER">Owner</option>
            <option value="ADMIN">Administrador</option>
            <option value="BARBERO">Barbero</option>
            <option value="CAJERO">Cajero</option>
            <option value="STOCK">Stock</option>
          </select>
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Estado</span>
          <select value={active} onChange={(event) => updateParams({ active: event.target.value })} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
            <option value="ALL">Todos</option>
            <option value="true">Activos</option>
            <option value="false">Inactivos</option>
          </select>
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Barbero vinculado</span>
          <select value={hasBarberProfile} onChange={(event) => updateParams({ hasBarberProfile: event.target.value })} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
            <option value="ALL">Todos</option>
            <option value="true">Con vínculo</option>
            <option value="false">Sin vínculo</option>
          </select>
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Cuenta ID</span>
          <input value={accountId} onChange={(event) => updateParams({ accountId: event.target.value || null })} placeholder="cm..." className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Barbería ID</span>
          <input value={barberiaId} onChange={(event) => updateParams({ barberiaId: event.target.value || null })} placeholder="cm..." className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
        </label>
      </div>

      <section>
        <article className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
          {loading ? <div className="rounded-3xl border border-stone-200 bg-stone-50 p-8 text-center text-sm text-stone-500">Cargando usuarios de plataforma...</div> : null}

          {!loading && (data?.items.length ?? 0) === 0 ? (
            <div className="rounded-3xl border border-dashed border-stone-300 bg-stone-50 p-8 text-center text-sm text-stone-500">
              No encontramos usuarios con los filtros actuales.
            </div>
          ) : null}

          {!loading && (data?.items.length ?? 0) > 0 ? (
            <div className="overflow-x-auto rounded-3xl border border-stone-200">
              <table className="min-w-full divide-y divide-stone-200 text-sm">
                <thead className="bg-stone-50 text-left text-stone-500">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Usuario</th>
                    <th className="px-3 py-2 font-semibold">Email</th>
                    <th className="px-3 py-2 font-semibold">Rol plataforma</th>
                    <th className="px-3 py-2 font-semibold">Cuentas asociadas</th>
                    <th className="px-3 py-2 font-semibold">Roles</th>
                    <th className="px-3 py-2 font-semibold">Estado</th>
                    <th className="px-3 py-2 font-semibold">Fecha de alta</th>
                    <th className="px-3 py-2 font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {data?.items.map((item) => {
                    const roleSummary = Array.from(new Set(item.memberships.map((membership) => getOperationalRoleLabel(membership.role)))).join(', ') || 'Sin memberships';

                    return (
                      <tr key={item.id}>
                        <td className="px-3 py-2.5 font-medium text-stone-900">{item.name}</td>
                        <td className="px-3 py-2.5 text-stone-600">{item.email}</td>
                        <td className="px-3 py-2.5 text-stone-600">{getPlatformRoleLabel(item.platformRole)}</td>
                        <td className="px-3 py-2.5 text-stone-600">{item.membershipsCount}</td>
                        <td className="px-3 py-2.5 text-stone-600">{roleSummary}</td>
                        <td className="px-3 py-2.5 text-stone-600">
                          <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(getStatusTone(item.active))}`}>
                            {item.active ? 'Activo' : 'Inactivo'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-stone-600">{formatDateTime(item.createdAt)}</td>
                        <td className="px-3 py-2.5">
                          <button type="button" className="rounded-2xl border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50" onClick={() => void loadDetail(item.id)}>
                            Ver detalle
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          {data ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-stone-600">
              <span>Página {data.page} de {totalPages}. {data.total} usuarios filtrados.</span>
              <div className="flex gap-2">
                <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 disabled:opacity-50" disabled={currentPage <= 1} onClick={() => updateParams({ page: String(Math.max(1, currentPage - 1)) }, false)}>
                  Anterior
                </button>
                <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 disabled:opacity-50" disabled={currentPage >= totalPages} onClick={() => updateParams({ page: String(currentPage + 1) }, false)}>
                  Siguiente
                </button>
              </div>
            </div>
          ) : null}
        </article>
      </section>

      {selectedUserId ? (
        <div className="fixed inset-0 z-20 flex items-stretch justify-end bg-black/35">
          <div className="h-full w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Detalle diferido</p>
                <h2 className="mt-2 text-2xl font-semibold text-stone-900">Detalle del usuario</h2>
                <p className="mt-1 text-sm text-stone-500">Auditoría operativa, memberships y cambio de estado sin ocupar espacio fijo en la grilla.</p>
              </div>
              <button type="button" aria-label="Cerrar detalle" className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-stone-200 text-stone-600 transition hover:bg-stone-50" onClick={closeDetail}>
                X
              </button>
            </div>

            {detailError ? <div className={`mt-4 rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{detailError}</div> : null}

            {detailLoading ? <div className="mt-4 rounded-3xl border border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">Cargando detalle...</div> : null}

            {!detailLoading && selectedUser ? (
              <div className="mt-6 space-y-4">
                <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Usuario</p>
                      <h3 className="mt-2 text-2xl font-semibold text-stone-900">{selectedUser.name}</h3>
                      <p className="mt-1 break-all text-sm text-stone-600">{selectedUser.email}</p>
                    </div>
                    <button type="button" className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-black disabled:opacity-60" onClick={() => void handleStatusToggle()} disabled={statusSaving}>
                      {statusSaving ? 'Guardando...' : selectedUser.active ? 'Desactivar usuario' : 'Activar usuario'}
                    </button>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Rol plataforma</p>
                      <p className="mt-1 font-medium text-stone-900">{getPlatformRoleLabel(selectedUser.platformRole)}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado</p>
                      <p className="mt-1 font-medium text-stone-900">{selectedUser.active ? 'Activo' : 'Inactivo'}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Alta</p>
                      <p className="mt-1 font-medium text-stone-900">{formatDateTime(selectedUser.createdAt)}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Última actividad disponible</p>
                      <p className="mt-1 font-medium text-stone-900">{formatDateTime(selectedUser.lastLoginAt)}</p>
                    </div>
                  </div>
                </div>

                <section className="rounded-3xl border border-stone-200 p-4">
                  <h3 className="text-lg font-semibold text-stone-900">Memberships</h3>
                  <p className="mt-1 text-sm text-stone-500">Cuenta, barbería, rol operativo y vínculo explícito con barbero cuando existe.</p>

                  <div className="mt-4 space-y-3">
                    {selectedUser.memberships.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500">
                        Este usuario no tiene memberships operativas.
                      </div>
                    ) : selectedUser.memberships.map((membership) => (
                      <article key={membership.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-stone-900">{membership.barberiaName}</p>
                            <p className="mt-1 text-xs text-stone-500">Barbería ID: {membership.barberiaId}</p>
                            <p className="mt-1 text-xs text-stone-500">Cuenta ID: {membership.accountId ?? 'Sin dato'}</p>
                          </div>
                          <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(getStatusTone(membership.active))}`}>
                            {membership.active ? 'Activa' : 'Inactiva'}
                          </span>
                        </div>

                        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                          <div>
                            <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Rol</dt>
                            <dd className="mt-1 font-medium text-stone-900">{getOperationalRoleLabel(membership.role)}</dd>
                          </div>
                          <div>
                            <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Plan de cuenta</dt>
                            <dd className="mt-1 font-medium text-stone-900">{getPlanLabel(membership.accountPlan)}</dd>
                          </div>
                          <div className="sm:col-span-2">
                            <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Barbero vinculado</dt>
                            <dd className="mt-1 font-medium text-stone-900">{membership.barberProfile?.name ?? 'Sin vincular'}</dd>
                          </div>
                        </dl>
                      </article>
                    ))}
                  </div>
                </section>

                {selectedSummary ? (
                  <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
                    <p>Memberships visibles en el listado: <span className="font-semibold text-stone-900">{selectedSummary.membershipsCount}</span></p>
                    <p className="mt-1">Última actualización del usuario: <span className="font-semibold text-stone-900">{formatDateTime(selectedUser.updatedAt)}</span></p>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}