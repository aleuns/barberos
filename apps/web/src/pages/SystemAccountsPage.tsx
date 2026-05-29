import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemBreadcrumb, SystemPageHeader, formatDateTime, toneClass } from './SystemShared';

type AccountRow = {
  accountId: string;
  businessName: string;
  owner: {
    id: string;
    nombre: string;
    apellido: string;
    email: string;
  } | null;
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  isActive: boolean;
  deletedAt: string | null;
  deletionRequestedAt: string | null;
  deletionReason: string | null;
  activeBarberiaCount: number;
  barberCount: number;
  userCount: number;
  maxBranches: number | null;
  maxBarbers: number | null;
  maxUsers: number | null;
  subscription: {
    id: string;
    status: string;
    changeStatus: string | null;
    nextBillingAt: string | null;
    currentPeriodEnd: string | null;
    providerReferenceId: string | null;
    recurringAmount: number | null;
    recurringCurrency: string | null;
    planPriceAtSubscription: number | null;
    planCurrencyAtSubscription: string | null;
  } | null;
};

function planLabel(plan: AccountRow['plan']) {
  switch (plan) {
    case 'INITIAL':
      return 'Trial 60 días';
    case 'PROFESSIONAL':
      return 'Profesional';
    case 'MULTI_BRANCH':
      return 'Multi Sucursal';
    default:
      return plan;
  }
}

function subscriptionTone(item: AccountRow) {
  if (item.deletedAt || !item.isActive) {
    return 'warning';
  }

  if (!item.subscription) {
    return 'warning';
  }

  if (['PAYMENT_FAILED', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'].includes(item.subscription.status)) {
    return 'critical';
  }

  return 'ok';
}

function formatPlanLimit(limit: number | null) {
  return limit === null ? 'Sin límite' : String(limit);
}

export function SystemAccountsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { startOwnerImpersonation } = useAuth();
  const [items, setItems] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);
  const search = searchParams.get('q') ?? searchParams.get('accountId') ?? '';
  const accountIdFilter = searchParams.get('accountId') ?? '';
  const planFilter = (searchParams.get('plan') as 'ALL' | AccountRow['plan'] | null) ?? 'ALL';
  const statusFilter = (searchParams.get('status') as 'ALL' | 'ACTIVE' | 'DELETED' | 'PAYMENT_ISSUE' | null) ?? 'ALL';

  function updateParams(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (!value || value === 'ALL') {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    });
    setSearchParams(next, { replace: true });
  }

  async function load() {
    setLoading(true);
    try {
      const { data } = await api.get<{ items: AccountRow[] }>('/system/subscriptions');
      setItems(data.items);
      setLoadError(null);
    } catch {
      setLoadError('No pudimos cargar las cuentas operativas.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filteredItems = useMemo(() => {
    const normalizedSearch = (searchParams.get('q') ?? search).trim().toLowerCase();
    return items.filter((item) => {
      const matchesAccountId = !accountIdFilter || item.accountId === accountIdFilter;
      const matchesSearch = !normalizedSearch
        || item.accountId.toLowerCase().includes(normalizedSearch)
        || item.businessName.toLowerCase().includes(normalizedSearch)
        || item.owner?.email.toLowerCase().includes(normalizedSearch)
        || `${item.owner?.nombre ?? ''} ${item.owner?.apellido ?? ''}`.toLowerCase().includes(normalizedSearch);
      const matchesPlan = planFilter === 'ALL' || item.plan === planFilter;
      const matchesStatus = statusFilter === 'ALL'
        || (statusFilter === 'ACTIVE' && item.isActive && !item.deletedAt)
        || (statusFilter === 'DELETED' && Boolean(item.deletedAt))
        || (statusFilter === 'PAYMENT_ISSUE' && ['PAYMENT_FAILED', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'].includes(item.subscription?.status ?? ''));
      return matchesAccountId && matchesSearch && matchesPlan && matchesStatus;
    });
  }, [accountIdFilter, items, planFilter, search, searchParams, statusFilter]);

  const metrics = useMemo(() => ({
    total: items.length,
    active: items.filter((item) => item.isActive && !item.deletedAt).length,
    deleted: items.filter((item) => Boolean(item.deletedAt)).length,
    paymentIssue: items.filter((item) => ['PAYMENT_FAILED', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'].includes(item.subscription?.status ?? '')).length,
  }), [items]);

  async function handleImpersonation(accountId: string, nextPath = '/app/dashboard') {
    setBusyAccountId(accountId);
    try {
      setActionError(null);
      await startOwnerImpersonation(accountId);
      navigate(nextPath, { replace: true });
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos entrar en modo Owner para esta cuenta.' }));
    } finally {
      setBusyAccountId(null);
    }
  }

  async function handleRestore(accountId: string) {
    setBusyAccountId(accountId);
    try {
      setActionError(null);
      await api.post(`/system/accounts/${accountId}/restore`, { restoreSubscription: false });
      await load();
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos restaurar la cuenta seleccionada.' }));
    } finally {
      setBusyAccountId(null);
    }
  }

  return (
    <div className="space-y-4 lg:space-y-6">
      <SystemBreadcrumb items={['Superadmin', 'Operación', 'Cuentas']} />
      <SystemPageHeader title="Cuentas" description="Vista operativa para Superadmin con filtros rápidos, estado comercial y acciones para recuperar cuentas o entrar en modo Owner con auditoría técnica." />
      <div className="flex flex-wrap gap-3">
        <Link to="/app/sistema/dashboard/cuentas" className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-50">
          Ver estadísticas
        </Link>
      </div>
      {loadError ? <div className={`rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{loadError}</div> : null}
      {actionError ? <div className={`rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{actionError}</div> : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Total</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{metrics.total}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Activas</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{metrics.active}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Eliminadas</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{metrics.deleted}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Con riesgo de cobro</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{metrics.paymentIssue}</p>
        </div>
      </div>
      <div className="grid gap-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5 md:grid-cols-[minmax(0,2fr)_minmax(180px,1fr)_minmax(180px,1fr)]">
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Buscar cuenta u owner</span>
          <input value={search} onChange={(event) => updateParams({ q: event.target.value || null, accountId: null })} placeholder="Nombre comercial, owner o email" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Plan</span>
          <select value={planFilter} onChange={(event) => updateParams({ plan: event.target.value })} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
            <option value="ALL">Todos</option>
            <option value="INITIAL">Trial 60 días</option>
            <option value="PROFESSIONAL">Profesional</option>
            <option value="MULTI_BRANCH">Multi Sucursal</option>
          </select>
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Estado</span>
          <select value={statusFilter} onChange={(event) => updateParams({ status: event.target.value })} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
            <option value="ALL">Todos</option>
            <option value="ACTIVE">Activas</option>
            <option value="DELETED">Eliminadas</option>
            <option value="PAYMENT_ISSUE">Riesgo de cobro</option>
          </select>
        </label>
      </div>
      <div className="space-y-3 lg:hidden">
        {loading ? (
          <div className="rounded-3xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500 shadow-sm">Cargando cuentas...</div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-3xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500 shadow-sm">No encontramos cuentas con esos filtros.</div>
        ) : filteredItems.map((item) => (
          <article key={item.accountId} className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-stone-900">{item.businessName}</p>
                <p className="mt-1 break-all text-xs text-stone-500">ID {item.accountId}</p>
              </div>
              <span className={`inline-flex shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(subscriptionTone(item))}`}>
                {item.subscription?.status ?? (item.isActive ? 'Sin suscripción' : 'Inactiva')}
              </span>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Owner</dt>
                <dd className="mt-1 font-medium text-stone-900">{item.owner ? `${item.owner.nombre} ${item.owner.apellido}` : 'Sin owner'}</dd>
                <dd className="mt-1 break-all text-xs text-stone-500">{item.owner?.email ?? 'Sin email'}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Barberos</dt>
                <dd className="mt-1 font-medium text-stone-900">{item.barberCount}/{formatPlanLimit(item.maxBarbers)} <span className="text-xs font-normal text-stone-500">del plan</span></dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Usuarios</dt>
                <dd className="mt-1 font-medium text-stone-900">{item.userCount} <span className="text-xs font-normal text-stone-500">activos</span></dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Plan</dt>
                <dd className="mt-1 font-medium text-stone-900">{planLabel(item.plan)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Facturación</dt>
                <dd className="mt-1 text-xs text-stone-600">Cobro: <span className="text-stone-900">{formatDateTime(item.subscription?.nextBillingAt ?? null)}</span></dd>
                <dd className="mt-1 text-xs text-stone-600">Fin: <span className="text-stone-900">{formatDateTime(item.subscription?.currentPeriodEnd ?? null)}</span></dd>
              </div>
            </dl>

            <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600">
              <p>
                Cambio: <span className="text-stone-900">{item.subscription?.changeStatus ?? 'NONE'}</span>
              </p>
              <p className="mt-1 break-all">
                Ref: <span className="text-stone-900">{item.subscription?.providerReferenceId ?? '-'}</span>
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => void handleImpersonation(item.accountId, item.activeBarberiaCount > 0 ? '/app/dashboard' : '/app/configuracion')} disabled={busyAccountId === item.accountId} className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60">
                Entrar
              </button>
              <button type="button" onClick={() => void handleImpersonation(item.accountId, item.activeBarberiaCount > 0 ? '/app/usuarios' : '/app/configuracion')} disabled={busyAccountId === item.accountId} className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60">
                Usuarios
              </button>
              {item.deletedAt ? (
                <button type="button" onClick={() => void handleRestore(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl bg-stone-950 px-3 py-2 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60">
                  Restaurar
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </div>
      <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm hidden lg:block">
        <div className="overflow-x-auto">
          <table className="min-w-[1080px] text-sm">
            <thead className="bg-stone-50 text-left text-stone-600">
              <tr>
                <th className="px-2 py-1.5 font-semibold">Cuenta</th>
                <th className="px-2 py-1.5 font-semibold">Owner</th>
                <th className="px-2 py-1.5 font-semibold">Barberos</th>
                <th className="px-2 py-1.5 font-semibold">Usuarios</th>
                <th className="px-2 py-1.5 font-semibold">Plan</th>
                <th className="px-2 py-1.5 font-semibold">Suscripción</th>
                <th className="px-2 py-1.5 font-semibold">Facturación</th>
                <th className="px-2 py-1.5 font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-2 py-4 text-center text-stone-500">Cargando cuentas...</td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-2 py-4 text-center text-stone-500">No encontramos cuentas con esos filtros.</td>
                </tr>
              ) : filteredItems.map((item) => (
                <tr key={item.accountId} className="border-t border-stone-100 align-middle">
                  <td className="px-2 py-2 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-stone-900">{item.businessName}</p>
                      {item.deletedAt ? <p className="text-xs text-amber-700">Eliminada {formatDateTime(item.deletedAt)}</p> : null}
                    </div>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <div className="flex items-center">
                      <p className="font-medium text-stone-900">{item.owner ? `${item.owner.nombre} ${item.owner.apellido}` : 'Sin owner'}</p>
                    </div>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <p className="font-medium text-stone-900">{item.barberCount}/{formatPlanLimit(item.maxBarbers)}</p>
                    <p className="text-xs text-stone-500">uso del plan</p>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <p className="font-medium text-stone-900">{item.userCount}</p>
                    <p className="text-xs text-stone-500">usuarios activos</p>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <div className="flex items-center">
                      <p className="font-medium text-stone-900">{planLabel(item.plan)}</p>
                    </div>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap text-xs text-stone-600">
                    <p>
                      Estado: <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${toneClass(subscriptionTone(item))}`}>{item.subscription?.status ?? (item.isActive ? 'Sin suscripción' : 'Inactiva')}</span>
                    </p>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap text-xs text-stone-600">
                    <p>
                      Cobro: <span className="text-stone-900">{formatDateTime(item.subscription?.nextBillingAt ?? null)}</span>
                    </p>
                    <p className="mt-0.5">
                      Fin: <span className="text-stone-900">{formatDateTime(item.subscription?.currentPeriodEnd ?? null)}</span>
                    </p>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <div className="flex gap-2">
                      <button type="button" onClick={() => void handleImpersonation(item.accountId, item.activeBarberiaCount > 0 ? '/app/dashboard' : '/app/configuracion')} disabled={busyAccountId === item.accountId} className="rounded-2xl border border-stone-300 px-2 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60">
                        Entrar
                      </button>
                      <button type="button" onClick={() => void handleImpersonation(item.accountId, item.activeBarberiaCount > 0 ? '/app/usuarios' : '/app/configuracion')} disabled={busyAccountId === item.accountId} className="rounded-2xl border border-stone-300 px-2 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60">
                        Usuarios
                      </button>
                      {item.deletedAt ? (
                        <button type="button" onClick={() => void handleRestore(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl bg-stone-950 px-2 py-1.5 text-xs font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60">
                          Restaurar
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
