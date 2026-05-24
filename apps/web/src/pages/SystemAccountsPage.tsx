import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemPageHeader, SystemSectionNav, formatDateTime, toneClass } from './SystemShared';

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
  barberCount: number;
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
      return 'Inicial';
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

export function SystemAccountsPage() {
  const navigate = useNavigate();
  const { startOwnerImpersonation } = useAuth();
  const [items, setItems] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'ALL' | AccountRow['plan']>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DELETED' | 'PAYMENT_ISSUE'>('ALL');
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);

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
    const normalizedSearch = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesSearch = !normalizedSearch
        || item.businessName.toLowerCase().includes(normalizedSearch)
        || item.owner?.email.toLowerCase().includes(normalizedSearch)
        || `${item.owner?.nombre ?? ''} ${item.owner?.apellido ?? ''}`.toLowerCase().includes(normalizedSearch);
      const matchesPlan = planFilter === 'ALL' || item.plan === planFilter;
      const matchesStatus = statusFilter === 'ALL'
        || (statusFilter === 'ACTIVE' && item.isActive && !item.deletedAt)
        || (statusFilter === 'DELETED' && Boolean(item.deletedAt))
        || (statusFilter === 'PAYMENT_ISSUE' && ['PAYMENT_FAILED', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'].includes(item.subscription?.status ?? ''));
      return matchesSearch && matchesPlan && matchesStatus;
    });
  }, [items, planFilter, search, statusFilter]);

  const metrics = useMemo(() => ({
    total: items.length,
    active: items.filter((item) => item.isActive && !item.deletedAt).length,
    deleted: items.filter((item) => Boolean(item.deletedAt)).length,
    paymentIssue: items.filter((item) => ['PAYMENT_FAILED', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'].includes(item.subscription?.status ?? '')).length,
  }), [items]);

  async function handleImpersonation(accountId: string) {
    setBusyAccountId(accountId);
    try {
      setActionError(null);
      await startOwnerImpersonation(accountId);
      navigate('/app/dashboard', { replace: true });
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
    <div className="space-y-6">
      <SystemPageHeader title="Cuentas" description="Vista operativa para Superadmin con filtros rápidos, estado comercial y acciones para recuperar cuentas o entrar en modo Owner con auditoría técnica." />
      <SystemSectionNav />
      {loadError ? <div className={`rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{loadError}</div> : null}
      {actionError ? <div className={`rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{actionError}</div> : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Total</p>
          <p className="mt-3 font-display text-3xl text-ink">{metrics.total}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Activas</p>
          <p className="mt-3 font-display text-3xl text-ink">{metrics.active}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Eliminadas</p>
          <p className="mt-3 font-display text-3xl text-ink">{metrics.deleted}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Con riesgo de cobro</p>
          <p className="mt-3 font-display text-3xl text-ink">{metrics.paymentIssue}</p>
        </div>
      </div>
      <div className="grid gap-3 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm md:grid-cols-[minmax(0,2fr)_minmax(180px,1fr)_minmax(180px,1fr)]">
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Buscar cuenta u owner</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre comercial, owner o email" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none" />
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Plan</span>
          <select value={planFilter} onChange={(event) => setPlanFilter(event.target.value as typeof planFilter)} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none">
            <option value="ALL">Todos</option>
            <option value="INITIAL">Inicial</option>
            <option value="PROFESSIONAL">Profesional</option>
            <option value="MULTI_BRANCH">Multi Sucursal</option>
          </select>
        </label>
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Estado</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none">
            <option value="ALL">Todos</option>
            <option value="ACTIVE">Activas</option>
            <option value="DELETED">Eliminadas</option>
            <option value="PAYMENT_ISSUE">Riesgo de cobro</option>
          </select>
        </label>
      </div>
      <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-stone-50 text-left text-stone-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Cuenta</th>
                <th className="px-4 py-3 font-semibold">Owner</th>
                <th className="px-4 py-3 font-semibold">Barberos</th>
                <th className="px-4 py-3 font-semibold">Plan</th>
                <th className="px-4 py-3 font-semibold">Suscripción</th>
                <th className="px-4 py-3 font-semibold">Facturación</th>
                <th className="px-4 py-3 font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-stone-500">Cargando cuentas...</td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-stone-500">No encontramos cuentas con esos filtros.</td>
                </tr>
              ) : filteredItems.map((item) => (
                <tr key={item.accountId} className="border-t border-stone-100 align-top">
                  <td className="px-4 py-4">
                    <p className="font-semibold text-stone-900">{item.businessName}</p>
                    <p className="mt-1 text-xs text-stone-500">ID {item.accountId}</p>
                    {item.deletedAt ? <p className="mt-2 text-xs text-amber-700">Eliminada: {formatDateTime(item.deletedAt)}</p> : null}
                  </td>
                  <td className="px-4 py-4">
                    <p className="font-medium text-stone-900">{item.owner ? `${item.owner.nombre} ${item.owner.apellido}` : 'Sin owner'}</p>
                    <p className="mt-1 text-xs text-stone-500">{item.owner?.email ?? 'Sin email'}</p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="font-medium text-stone-900">{item.barberCount}</p>
                    <p className="mt-1 text-xs text-stone-500">{item.barberCount === 1 ? '1 barbero creado' : `${item.barberCount} barberos creados`}</p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="font-medium text-stone-900">{planLabel(item.plan)}</p>
                    <span className={`mt-2 inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(subscriptionTone(item))}`}>
                      {item.subscription?.status ?? (item.isActive ? 'Sin suscripción' : 'Inactiva')}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    <p className="text-stone-900">Cambio: {item.subscription?.changeStatus ?? 'NONE'}</p>
                    <p className="mt-1 text-xs text-stone-500">Ref: {item.subscription?.providerReferenceId ?? 'Sin referencia'}</p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="text-stone-900">Próximo cobro: {formatDateTime(item.subscription?.nextBillingAt ?? null)}</p>
                    <p className="mt-1 text-xs text-stone-500">Fin de período: {formatDateTime(item.subscription?.currentPeriodEnd ?? null)}</p>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => void handleImpersonation(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl border border-stone-300 px-3 py-2 font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60">
                        Ver como Owner
                      </button>
                      {item.deletedAt ? (
                        <button type="button" onClick={() => void handleRestore(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl bg-stone-950 px-3 py-2 font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60">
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
