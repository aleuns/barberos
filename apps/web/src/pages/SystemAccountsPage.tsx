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

type BenefitActor = {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
};

type AccountBenefitHistoryItem = {
  id: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  reason?: string | null;
  startsAt: string;
  endsAt: string | null;
  permanent: boolean;
  grantedByUser?: BenefitActor | null;
  revokedAt?: string | null;
  revokedByUser?: BenefitActor | null;
  revokeReason: string | null;
  template: {
    id: string;
    code: string;
    name: string;
    accessStatus: 'TRIAL' | 'ACTIVE' | 'GRACE_PERIOD';
    effectivePlan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
    allowsPermanent: boolean;
  };
  benefitCode?: {
    id: string;
    code: string;
    scope: 'SUPERADMIN' | 'CAMPAIGN' | 'PARTNER' | 'INTERNAL';
    status: 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'REVOKED';
  } | null;
  accessOverlay: {
    id: string;
    status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
    displayName: string;
    reasonCode: string;
    accessStatus: 'TRIAL' | 'ACTIVE' | 'GRACE_PERIOD';
    effectivePlan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' | null;
    startsAt: string;
    endsAt: string | null;
    permanent: boolean;
    isApplicableNow?: boolean;
  } | null;
};

type AccountDetail = {
  id: string;
  businessName: string;
  realPlan: AccountRow['plan'];
  effectivePlan: AccountRow['plan'];
  isActive: boolean;
  deletedAt: string | null;
  deletionRequestedAt: string | null;
  deletionReason: string | null;
  owner: AccountRow['owner'];
  subscription: {
    id: string;
    status: string;
    changeStatus: string | null;
    nextBillingAt: string | null;
    currentPeriodEnd: string | null;
    gracePeriodEndsAt: string | null;
    provider: string;
    providerReferenceId: string | null;
    recurringAmount: number | null;
    recurringCurrency: string | null;
    planPriceAtSubscription: number | null;
    planCurrencyAtSubscription: string | null;
  } | null;
  effectiveAccess: {
    canAccessDashboard: boolean;
    status: string;
    reason: string;
    redirectTo: string;
    accessOverlay?: {
      status: string;
      displayName: string | null;
      reasonCode: string | null;
      effectivePlan: string | null;
      startsAt: string | null;
      endsAt: string | null;
      permanent: boolean;
    };
  };
  activeBenefitAssignment: AccountBenefitHistoryItem | null;
  benefitHistory: AccountBenefitHistoryItem[];
};

type StatusFilter = 'VISIBLE' | 'ALL' | 'ACTIVE' | 'INACTIVE' | 'DELETED' | 'PAYMENT_ISSUE';

function planLabel(plan: AccountRow['plan']) {
  switch (plan) {
    case 'INITIAL':
      return 'Trial 60 días';
    case 'PROFESSIONAL':
      return 'Prof';
    case 'MULTI_BRANCH':
      return 'Multi';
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

function administrativeStateLabel(input: Pick<AccountRow, 'isActive' | 'deletedAt'> | Pick<AccountDetail, 'isActive' | 'deletedAt'>) {
  if (input.deletedAt) {
    return 'Eliminada';
  }

  if (!input.isActive) {
    return 'Desactivada';
  }

  return 'Activa';
}

function formatPlanLimit(limit: number | null) {
  return limit === null ? '∞' : String(limit);
}

function benefitStatusLabel(status: AccountBenefitHistoryItem['status']) {
  switch (status) {
    case 'REVOKED':
      return 'Revocado';
    case 'EXPIRED':
      return 'Vencido';
    case 'ACTIVE':
    default:
      return 'Activo';
  }
}

function effectiveAccessLabel(status: string) {
  switch (status) {
    case 'TRIAL':
      return 'Trial';
    case 'GRACE_PERIOD':
      return 'Gracia';
    case 'ACTIVE':
      return 'Activo';
    case 'PENDING_PAYMENT':
      return 'Pago pendiente';
    case 'PENDING_ACTIVATION':
      return 'Activación pendiente';
    case 'PAST_DUE':
      return 'Vencido';
    case 'PAYMENT_FAILED':
      return 'Pago fallido';
    case 'PAUSED':
      return 'Pausado';
    case 'SUSPENDED':
      return 'Suspendido';
    case 'CANCELLED':
      return 'Cancelado';
    default:
      return status;
  }
}

function actorLabel(actor?: BenefitActor | null) {
  if (!actor) {
    return 'Sin dato';
  }

  return `${actor.nombre} ${actor.apellido}`;
}

function yesNoLabel(value: boolean) {
  return value ? 'Sí' : 'No';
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
  const [detail, setDetail] = useState<AccountDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [revokeBusyId, setRevokeBusyId] = useState<string | null>(null);
  const search = searchParams.get('q') ?? searchParams.get('accountId') ?? '';
  const accountIdFilter = searchParams.get('accountId') ?? '';
  const planFilter = (searchParams.get('plan') as 'ALL' | AccountRow['plan'] | null) ?? 'ALL';
  const statusFilter = (searchParams.get('status') as StatusFilter | null) ?? 'VISIBLE';

  function updateParams(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      const shouldDelete = !value
        || (key === 'status' && value === 'VISIBLE')
        || (key !== 'status' && value === 'ALL');

      if (shouldDelete) {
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

  async function reloadAccountState(accountId: string) {
    await load();

    if (accountIdFilter === accountId || detail?.id === accountId) {
      await loadDetail(accountId);
    }
  }

  async function loadDetail(accountId: string) {
    setDetailLoading(true);

    try {
      const { data } = await api.get<AccountDetail>(`/system/accounts/${accountId}`);
      setDetail(data);
      setDetailError(null);
    } catch (error) {
      setDetail(null);
      setDetailError(humanizeApiError(error, { fallback: 'No pudimos cargar el detalle seguro de la cuenta.' }));
    } finally {
      setDetailLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!accountIdFilter) {
      setDetail(null);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }

    void loadDetail(accountIdFilter);
  }, [accountIdFilter]);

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
        || (statusFilter === 'VISIBLE' && !item.deletedAt)
        || (statusFilter === 'ACTIVE' && item.isActive && !item.deletedAt)
        || (statusFilter === 'INACTIVE' && !item.deletedAt && !item.isActive)
        || (statusFilter === 'DELETED' && Boolean(item.deletedAt))
        || (statusFilter === 'PAYMENT_ISSUE' && !item.deletedAt && ['PAYMENT_FAILED', 'PAST_DUE', 'SUSPENDED', 'CANCELLED'].includes(item.subscription?.status ?? ''));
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

  function handleOpenSystemUsers(accountId: string) {
    navigate(`/app/sistema/usuarios?accountId=${encodeURIComponent(accountId)}`);
  }

  async function handleDeactivate(accountId: string) {
    const reason = window.prompt('Motivo de desactivación. Se guarda como auditoría administrativa.');
    if (reason === null) {
      return;
    }

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3) {
      setActionError('Indicá un motivo breve para desactivar la cuenta.');
      return;
    }

    if (!window.confirm('La cuenta quedará bloqueada para acceso operativo hasta que se reactive.')) {
      return;
    }

    setBusyAccountId(accountId);
    try {
      setActionError(null);
      await api.post(`/system/accounts/${accountId}/deactivate`, { reason: trimmedReason });
      await reloadAccountState(accountId);
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos desactivar la cuenta seleccionada.' }));
    } finally {
      setBusyAccountId(null);
    }
  }

  async function handleSoftDelete(accountId: string) {
    const reason = window.prompt('Motivo de eliminación lógica. La cuenta se ocultará de la vista operativa por defecto.');
    if (reason === null) {
      return;
    }

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3) {
      setActionError('Indicá un motivo breve para eliminar la cuenta.');
      return;
    }

    if (!window.confirm('La cuenta quedará oculta por defecto y sólo podrá volver mediante restauración manual.')) {
      return;
    }

    setBusyAccountId(accountId);
    try {
      setActionError(null);
      await api.post(`/system/accounts/${accountId}/soft-delete`, { reason: trimmedReason });
      await reloadAccountState(accountId);
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos eliminar la cuenta seleccionada.' }));
    } finally {
      setBusyAccountId(null);
    }
  }

  async function handleRestore(accountId: string) {
    if (!window.confirm('La cuenta volverá a quedar operativa, sin tocar Mercado Pago, Rebill ni overlays históricos.')) {
      return;
    }

    setBusyAccountId(accountId);
    try {
      setActionError(null);
      await api.post(`/system/accounts/${accountId}/restore`, { restoreSubscription: false });
      await reloadAccountState(accountId);
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos restaurar la cuenta seleccionada.' }));
    } finally {
      setBusyAccountId(null);
    }
  }

  async function handleRevokeActiveBenefit() {
    if (!detail?.activeBenefitAssignment) {
      return;
    }

    setRevokeBusyId(detail.activeBenefitAssignment.id);

    try {
      setActionError(null);
      await api.post(`/system/benefits/assignments/${detail.activeBenefitAssignment.id}/revoke`, {
        reason: 'Revocación manual desde detalle seguro de cuenta',
      });
      await load();
      await loadDetail(detail.id);
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos revocar el beneficio activo.' }));
    } finally {
      setRevokeBusyId(null);
    }
  }

  function openDetail(accountId: string) {
    updateParams({ accountId, q: null });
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
            <option value="VISIBLE">Operativas y desactivadas</option>
            <option value="ACTIVE">Activas</option>
            <option value="INACTIVE">Desactivadas</option>
            <option value="DELETED">Eliminadas</option>
            <option value="PAYMENT_ISSUE">Riesgo de cobro</option>
            <option value="ALL">Todas incluyendo eliminadas</option>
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
                <dd className="mt-1 font-medium text-stone-900">{item.barberCount}/{formatPlanLimit(item.maxBarbers)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Usuarios</dt>
                <dd className="mt-1 font-medium text-stone-900">{item.userCount}</dd>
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
                Estado administrativo: <span className="text-stone-900">{administrativeStateLabel(item)}</span>
              </p>
              <p>
                Cambio: <span className="text-stone-900">{item.subscription?.changeStatus ?? 'NONE'}</span>
              </p>
              <p className="mt-1 break-all">
                Ref: <span className="text-stone-900">{item.subscription?.providerReferenceId ?? '-'}</span>
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => openDetail(item.accountId)} className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50">
                Ver detalle
              </button>
              {item.isActive && !item.deletedAt ? (
                <button type="button" onClick={() => void handleImpersonation(item.accountId, item.activeBarberiaCount > 0 ? '/app/dashboard' : '/app/configuracion')} disabled={busyAccountId === item.accountId} className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60">
                  Entrar
                </button>
              ) : null}
              <button type="button" onClick={() => handleOpenSystemUsers(item.accountId)} className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50">
                Usuarios
              </button>
              {item.deletedAt ? (
                <button type="button" onClick={() => void handleRestore(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl bg-stone-950 px-3 py-2 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60">
                  Restaurar
                </button>
              ) : item.isActive ? (
                <button type="button" onClick={() => void handleDeactivate(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl border border-amber-300 px-3 py-2 text-sm font-semibold text-amber-800 transition hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60">
                  Desactivar
                </button>
              ) : (
                <>
                  <button type="button" onClick={() => void handleRestore(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl bg-stone-950 px-3 py-2 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60">
                    Reactivar
                  </button>
                  <button type="button" onClick={() => void handleSoftDelete(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60">
                    Eliminar
                  </button>
                </>
              )}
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
                <th className="px-2 py-1.5 font-semibold">Estado</th>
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
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <p className="font-medium text-stone-900">{item.userCount}</p>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <div className="flex items-center">
                      <p className="font-medium text-stone-900">{planLabel(item.plan)}</p>
                    </div>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap text-xs text-stone-600">
                    <div className="flex flex-col gap-1">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${toneClass(subscriptionTone(item))}`}>{item.subscription?.status ?? (item.isActive ? 'Sin suscripción' : 'Inactiva')}</span>
                      <span className="text-[11px] font-medium text-stone-500">{administrativeStateLabel(item)}</span>
                    </div>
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
                      <button type="button" onClick={() => openDetail(item.accountId)} className="rounded-2xl border border-stone-300 px-2 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50">
                        Ver detalle
                      </button>
                      {item.isActive && !item.deletedAt ? (
                        <button type="button" onClick={() => void handleImpersonation(item.accountId, item.activeBarberiaCount > 0 ? '/app/dashboard' : '/app/configuracion')} disabled={busyAccountId === item.accountId} className="rounded-2xl border border-stone-300 px-2 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60">
                          Entrar
                        </button>
                      ) : null}
                      <button type="button" onClick={() => handleOpenSystemUsers(item.accountId)} className="rounded-2xl border border-stone-300 px-2 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50">
                        Usuarios
                      </button>
                      {item.deletedAt ? (
                        <button type="button" onClick={() => void handleRestore(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl bg-stone-950 px-2 py-1.5 text-xs font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60">
                          Restaurar
                        </button>
                      ) : item.isActive ? (
                        <button type="button" onClick={() => void handleDeactivate(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl border border-amber-300 px-2 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60">
                          Desactivar
                        </button>
                      ) : (
                        <>
                          <button type="button" onClick={() => void handleRestore(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl bg-stone-950 px-2 py-1.5 text-xs font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60">
                            Reactivar
                          </button>
                          <button type="button" onClick={() => void handleSoftDelete(item.accountId)} disabled={busyAccountId === item.accountId} className="rounded-2xl border border-red-200 px-2 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60">
                            Eliminar
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <section className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Detalle seguro</p>
            <h2 className="mt-1 font-display text-2xl text-ink">Beneficios y acceso promocional</h2>
            <p className="mt-2 max-w-3xl text-sm text-stone-600">
              Los beneficios comerciales no modifican Mercado Pago, Rebill ni la suscripción real. Sólo afectan el acceso efectivo dentro de la plataforma.
            </p>
          </div>
          <Link
            to={detail ? `/app/sistema/beneficios?accountId=${detail.id}` : '/app/sistema/beneficios'}
            className="rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 transition hover:bg-stone-50"
          >
            Otorgar beneficio
          </Link>
        </div>

        {!accountIdFilter && !detailLoading ? (
          <div className="mt-5 rounded-3xl border border-dashed border-stone-300 bg-stone-50 p-6 text-sm text-stone-500">
            Seleccioná una cuenta desde la grilla para abrir su detalle seguro y revisar overlays, acceso efectivo e historial de beneficios.
          </div>
        ) : null}

        {detailError ? <div className={`mt-5 rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{detailError}</div> : null}

        {detailLoading ? (
          <div className="mt-5 rounded-3xl border border-stone-200 bg-stone-50 p-6 text-sm text-stone-500">Cargando detalle seguro de la cuenta...</div>
        ) : null}

        {detail ? (
          <div className="mt-5 space-y-5">
            <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
              <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="font-semibold text-stone-900">{detail.businessName}</p>
                  <p className="mt-1 break-all text-xs text-stone-500">ID {detail.id}</p>
                </div>
                <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(detail.effectiveAccess.canAccessDashboard ? 'ok' : 'warning')}`}>
                  Acceso efectivo: {effectiveAccessLabel(detail.effectiveAccess.status)}
                </span>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Plan real</p>
                <p className="mt-2 font-semibold text-stone-900">{planLabel(detail.realPlan)}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado real de suscripción</p>
                <p className="mt-2 font-semibold text-stone-900">{detail.subscription?.status ?? 'Sin suscripción'}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Plan efectivo calculado</p>
                <p className="mt-2 font-semibold text-stone-900">{planLabel(detail.effectivePlan)}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-white p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Motivo de acceso</p>
                <p className="mt-2 font-semibold text-stone-900">{detail.effectiveAccess.reason}</p>
              </div>
            </div>

            <article className="rounded-3xl border border-stone-200 bg-white p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado administrativo</p>
                  <h3 className="mt-1 text-lg font-semibold text-stone-900">Bloqueo operativo y visibilidad</h3>
                  <p className="mt-2 text-sm text-stone-600">
                    Este estado prevalece sobre overlays de acceso. No modifica Mercado Pago, Rebill ni revoca beneficios históricos.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {detail.deletedAt ? (
                    <button type="button" onClick={() => void handleRestore(detail.id)} disabled={busyAccountId === detail.id} className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60">
                      Restaurar cuenta
                    </button>
                  ) : detail.isActive ? (
                    <button type="button" onClick={() => void handleDeactivate(detail.id)} disabled={busyAccountId === detail.id} className="rounded-2xl border border-amber-300 px-4 py-2 text-sm font-semibold text-amber-800 transition hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60">
                      Desactivar cuenta
                    </button>
                  ) : (
                    <>
                      <button type="button" onClick={() => void handleRestore(detail.id)} disabled={busyAccountId === detail.id} className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60">
                        Reactivar cuenta
                      </button>
                      <button type="button" onClick={() => void handleSoftDelete(detail.id)} disabled={busyAccountId === detail.id} className="rounded-2xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60">
                        Soft delete
                      </button>
                    </>
                  )}
                </div>
              </div>

              <dl className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4 text-sm text-stone-700">
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado</dt>
                  <dd className="mt-2 font-semibold text-stone-900">{administrativeStateLabel(detail)}</dd>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Desactivada / eliminada</dt>
                  <dd className="mt-2 font-semibold text-stone-900">{formatDateTime(detail.deletedAt ?? (!detail.isActive ? detail.deletionRequestedAt : null))}</dd>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Solicitud</dt>
                  <dd className="mt-2 font-semibold text-stone-900">{formatDateTime(detail.deletionRequestedAt)}</dd>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Motivo administrativo</dt>
                  <dd className="mt-2 font-semibold text-stone-900">{detail.deletionReason ?? 'Sin motivo registrado'}</dd>
                </div>
              </dl>
            </article>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
              <article className="rounded-3xl border border-stone-200 bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Overlay activo</p>
                    <h3 className="mt-1 text-lg font-semibold text-stone-900">Acceso promocional vigente</h3>
                  </div>
                  {detail.activeBenefitAssignment ? (
                    <button
                      type="button"
                      onClick={() => void handleRevokeActiveBenefit()}
                      disabled={revokeBusyId === detail.activeBenefitAssignment.id}
                      className="rounded-2xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {revokeBusyId === detail.activeBenefitAssignment.id ? 'Revocando...' : 'Revocar overlay activo'}
                    </button>
                  ) : null}
                </div>

                {detail.activeBenefitAssignment ? (
                  <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                      <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Beneficio</dt>
                      <dd className="mt-2 font-semibold text-stone-900">{detail.activeBenefitAssignment.template.name}</dd>
                    </div>
                    <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                      <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Access overlay</dt>
                      <dd className="mt-2 font-semibold text-stone-900">{detail.effectiveAccess.accessOverlay?.displayName ?? 'Sin overlay visible'}</dd>
                    </div>
                    <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                      <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Expira</dt>
                      <dd className="mt-2 font-semibold text-stone-900">{formatDateTime(detail.activeBenefitAssignment.accessOverlay?.endsAt ?? detail.activeBenefitAssignment.endsAt ?? null)}</dd>
                    </div>
                    <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                      <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Permanente</dt>
                      <dd className="mt-2 font-semibold text-stone-900">{yesNoLabel(detail.activeBenefitAssignment.permanent)}</dd>
                    </div>
                    <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 sm:col-span-2">
                      <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Motivo</dt>
                      <dd className="mt-2 text-sm text-stone-900">{detail.activeBenefitAssignment.reason ?? 'Sin motivo registrado'}</dd>
                    </div>
                    {detail.activeBenefitAssignment.benefitCode?.code ? (
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 sm:col-span-2">
                        <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Código de campaña</dt>
                        <dd className="mt-2 text-sm font-semibold text-stone-900">{detail.activeBenefitAssignment.benefitCode.code}</dd>
                      </div>
                    ) : null}
                  </dl>
                ) : (
                  <div className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500">
                    Esta cuenta no tiene un overlay promocional activo en este momento.
                  </div>
                )}
              </article>

              <article className="rounded-3xl border border-stone-200 bg-white p-5">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Contexto real</p>
                <h3 className="mt-1 text-lg font-semibold text-stone-900">Suscripción y resolución efectiva</h3>
                <dl className="mt-4 space-y-3 text-sm text-stone-700">
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                    <dt>Next billing</dt>
                    <dd className="font-semibold text-stone-900">{formatDateTime(detail.subscription?.nextBillingAt ?? null)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                    <dt>Grace period</dt>
                    <dd className="font-semibold text-stone-900">{formatDateTime(detail.subscription?.gracePeriodEndsAt ?? null)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                    <dt>Provider ref</dt>
                    <dd className="font-semibold text-stone-900">{detail.subscription?.providerReferenceId ?? 'Sin dato'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3">
                    <dt>Redirect</dt>
                    <dd className="font-semibold text-stone-900">{detail.effectiveAccess.redirectTo}</dd>
                  </div>
                </dl>
              </article>
            </div>

            <article className="rounded-3xl border border-stone-200 bg-white p-5">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Historial</p>
              <h3 className="mt-1 text-lg font-semibold text-stone-900">Historial de beneficios</h3>

              {detail.benefitHistory.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500">
                  Esta cuenta todavía no tiene beneficios comerciales registrados.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {detail.benefitHistory.map((assignment) => (
                    <div key={assignment.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div>
                          <p className="font-semibold text-stone-900">{assignment.template.name}</p>
                          <p className="mt-1 text-xs text-stone-500">{assignment.template.code}</p>
                          {assignment.benefitCode?.code ? <p className="mt-1 text-xs text-stone-500">Código {assignment.benefitCode.code}</p> : null}
                        </div>
                        <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(assignment.status === 'ACTIVE' ? 'ok' : assignment.status === 'REVOKED' ? 'critical' : 'warning')}`}>
                          {benefitStatusLabel(assignment.status)}
                        </span>
                      </div>
                      <dl className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4 text-sm text-stone-700">
                        <div>
                          <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Motivo</dt>
                          <dd className="mt-1 text-stone-900">{assignment.reason ?? 'Sin motivo'}</dd>
                        </div>
                        <div>
                          <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Desde</dt>
                          <dd className="mt-1 text-stone-900">{formatDateTime(assignment.startsAt)}</dd>
                        </div>
                        <div>
                          <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Hasta</dt>
                          <dd className="mt-1 text-stone-900">{formatDateTime(assignment.endsAt)}</dd>
                        </div>
                        <div>
                          <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Permanente</dt>
                          <dd className="mt-1 text-stone-900">{yesNoLabel(assignment.permanent)}</dd>
                        </div>
                        <div>
                          <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Otorgado por</dt>
                          <dd className="mt-1 text-stone-900">{actorLabel(assignment.grantedByUser)}</dd>
                        </div>
                        <div>
                          <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Revocado por</dt>
                          <dd className="mt-1 text-stone-900">{actorLabel(assignment.revokedByUser)}</dd>
                        </div>
                        <div className="md:col-span-2">
                          <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Razón de revocación</dt>
                          <dd className="mt-1 text-stone-900">{assignment.revokeReason ?? 'Sin revocación'}</dd>
                        </div>
                      </dl>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </div>
        ) : null}
      </section>
    </div>
  );
}
