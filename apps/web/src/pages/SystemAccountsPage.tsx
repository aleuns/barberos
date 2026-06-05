import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemBreadcrumb, SystemPageHeader, formatDateTime, toneClass } from './SystemShared';

type AccountPlan = 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
type StatusFilter = 'VISIBLE' | 'ALL' | 'ACTIVE' | 'INACTIVE' | 'DELETED' | 'PAYMENT_ISSUE';

type AccountRow = {
  accountId: string;
  businessName: string;
  owner: {
    id: string;
    nombre: string;
    apellido: string;
    email: string;
  } | null;
  plan: AccountPlan;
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

type MembershipRecord = {
  id: string;
  role: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  barberia: {
    id: string;
    nombre: string;
  };
  user: {
    id: string;
    nombre: string;
    apellido: string;
    email: string;
    active: boolean;
  };
};

type SubscriptionHistoryItem = {
  id: string;
  eventType: string;
  fromPlanCode: string | null;
  toPlanCode: string | null;
  amount: number | null;
  currency: string | null;
  provider: string | null;
  providerReferenceId: string | null;
  createdAt: string;
  performedByUser: BenefitActor | null;
  metadataJson: unknown;
};

type AuditHistoryItem = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  ip: string | null;
  userAgent: string | null;
  actorUser: BenefitActor | null;
  metadataJson: unknown;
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
    effectivePlan: AccountPlan | null;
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
    effectivePlan: AccountPlan | null;
    startsAt: string;
    endsAt: string | null;
    permanent: boolean;
    isApplicableNow?: boolean;
  } | null;
};

type AccountDetail = {
  id: string;
  businessName: string;
  realPlan: AccountPlan;
  effectivePlan: AccountPlan;
  isActive: boolean;
  deletedAt: string | null;
  deletionRequestedAt: string | null;
  deletionReason: string | null;
  owner: AccountRow['owner'];
  stats: {
    activeBarberiaCount: number;
    barberCount: number;
    userCount: number;
    maxBranches: number | null;
    maxBarbers: number | null;
    maxUsers: number | null;
  };
  memberships: MembershipRecord[];
  subscription: {
    id: string;
    status: string;
    changeStatus: string | null;
    nextBillingAt: string | null;
    currentPeriodEnd: string | null;
    gracePeriodEndsAt: string | null;
    provider: string | null;
    providerReferenceId: string | null;
    recurringAmount: number | null;
    recurringCurrency: string | null;
    planPriceAtSubscription: number | null;
    planCurrencyAtSubscription: string | null;
  } | null;
  subscriptionHistory: SubscriptionHistoryItem[];
  auditHistory: AuditHistoryItem[];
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

type PlanChangeResponse = {
  accountId: string;
  realPlan: AccountPlan;
  effectivePlan: AccountPlan;
  accessReason: string | null;
};

function planLabel(plan: AccountPlan) {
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

function formatPlanLimit(limit: number | null) {
  return limit === null ? '∞' : String(limit);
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

function benefitStatusLabel(status: AccountBenefitHistoryItem['status']) {
  switch (status) {
    case 'REVOKED':
      return 'Revocado';
    case 'EXPIRED':
      return 'Vencido';
    default:
      return 'Activo';
  }
}

function yesNoLabel(value: boolean) {
  return value ? 'Sí' : 'No';
}

function actorLabel(actor?: BenefitActor | null) {
  if (!actor) {
    return 'Sin dato';
  }

  return `${actor.nombre} ${actor.apellido}`;
}

function formatMoney(amount?: number | null, currency?: string | null) {
  if (amount === null || amount === undefined) {
    return 'Sin datos';
  }

  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: currency ?? 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
}

const planOptions: AccountPlan[] = ['INITIAL', 'PROFESSIONAL', 'MULTI_BRANCH'];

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
  const [selectedRealPlan, setSelectedRealPlan] = useState<AccountPlan>('INITIAL');
  const [planChangeDialog, setPlanChangeDialog] = useState<{
    open: boolean;
    reason: string;
    revokeActiveOverlay: boolean;
    submitting: boolean;
  }>({
    open: false,
    reason: '',
    revokeActiveOverlay: false,
    submitting: false,
  });

  const accountId = searchParams.get('accountId') ?? '';
  const search = searchParams.get('q') ?? '';
  const planFilter = (searchParams.get('plan') as 'ALL' | AccountPlan | null) ?? 'ALL';
  const statusFilter = (searchParams.get('status') as StatusFilter | null) ?? 'VISIBLE';
  const detailMode = accountId.length > 0;

  function updateParams(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      const shouldDelete = !value
        || (key === 'status' && value === 'VISIBLE')
        || (key === 'plan' && value === 'ALL')
        || (key === 'q' && value.trim() === '');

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

  async function loadDetail(nextAccountId: string) {
    setDetailLoading(true);
    try {
      const { data } = await api.get<AccountDetail>(`/system/accounts/${nextAccountId}`);
      setDetail(data);
      setSelectedRealPlan(data.realPlan);
      setDetailError(null);
    } catch (error) {
      setDetail(null);
      setDetailError(humanizeApiError(error, { fallback: 'No pudimos cargar el detalle seguro de la cuenta.' }));
    } finally {
      setDetailLoading(false);
    }
  }

  async function reloadAccountState(nextAccountId: string) {
    await load();
    if (accountId === nextAccountId) {
      await loadDetail(nextAccountId);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!accountId) {
      setDetail(null);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }

    void loadDetail(accountId);
  }, [accountId]);

  const filteredItems = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return items.filter((item) => {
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
      return matchesSearch && matchesPlan && matchesStatus;
    });
  }, [items, planFilter, search, statusFilter]);

  async function handleImpersonation(nextAccountId: string, nextPath = '/app/dashboard') {
    setBusyAccountId(nextAccountId);
    try {
      setActionError(null);
      await startOwnerImpersonation(nextAccountId);
      navigate(nextPath, { replace: true });
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos entrar en modo Owner para esta cuenta.' }));
    } finally {
      setBusyAccountId(null);
    }
  }

  function handleOpenSystemUsers(nextAccountId: string) {
    navigate(`/app/sistema/usuarios?accountId=${encodeURIComponent(nextAccountId)}`);
  }

  async function handleDeactivate(nextAccountId: string) {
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

    setBusyAccountId(nextAccountId);
    try {
      setActionError(null);
      await api.post(`/system/accounts/${nextAccountId}/deactivate`, { reason: trimmedReason });
      await reloadAccountState(nextAccountId);
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos desactivar la cuenta seleccionada.' }));
    } finally {
      setBusyAccountId(null);
    }
  }

  async function handleSoftDelete(nextAccountId: string) {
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

    setBusyAccountId(nextAccountId);
    try {
      setActionError(null);
      await api.post(`/system/accounts/${nextAccountId}/soft-delete`, { reason: trimmedReason });
      await reloadAccountState(nextAccountId);
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos eliminar la cuenta seleccionada.' }));
    } finally {
      setBusyAccountId(null);
    }
  }

  async function handleRestore(nextAccountId: string) {
    if (!window.confirm('La cuenta volverá a quedar operativa, sin tocar Mercado Pago, Rebill ni overlays históricos.')) {
      return;
    }

    setBusyAccountId(nextAccountId);
    try {
      setActionError(null);
      await api.post(`/system/accounts/${nextAccountId}/restore`, { restoreSubscription: false });
      await reloadAccountState(nextAccountId);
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
      await reloadAccountState(detail.id);
    } catch (error) {
      setActionError(humanizeApiError(error, { fallback: 'No pudimos revocar el beneficio activo.' }));
    } finally {
      setRevokeBusyId(null);
    }
  }

  function openDetail(nextAccountId: string) {
    updateParams({ accountId: nextAccountId });
  }

  function closeDetail() {
    updateParams({ accountId: null });
  }

  function openPlanChangeDialog() {
    setPlanChangeDialog({
      open: true,
      reason: '',
      revokeActiveOverlay: false,
      submitting: false,
    });
  }

  async function confirmPlanChange() {
    if (!detail) {
      return;
    }

    const trimmedReason = planChangeDialog.reason.trim();
    if (trimmedReason.length < 3) {
      setActionError('Indicá un motivo breve para cambiar el plan real.');
      return;
    }

    setPlanChangeDialog((current) => ({ ...current, submitting: true }));
    try {
      setActionError(null);
      await api.post<PlanChangeResponse>(`/system/accounts/${detail.id}/change-plan`, {
        targetPlan: selectedRealPlan,
        mode: 'CHANGE_NOW',
        reason: trimmedReason,
        revokeActiveOverlay: planChangeDialog.revokeActiveOverlay,
      });
      setPlanChangeDialog({ open: false, reason: '', revokeActiveOverlay: false, submitting: false });
      await reloadAccountState(detail.id);
    } catch (error) {
      setPlanChangeDialog((current) => ({ ...current, submitting: false }));
      setActionError(humanizeApiError(error, { fallback: 'No pudimos guardar el cambio real de plan.' }));
    }
  }

  const listContent = (
    <>
      <div className="grid gap-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5 md:grid-cols-[minmax(0,2fr)_minmax(180px,1fr)_minmax(180px,1fr)]">
        <label className="text-sm text-stone-700">
          <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Buscar cuenta u owner</span>
          <input value={search} onChange={(event) => updateParams({ q: event.target.value })} placeholder="Nombre comercial, owner o email" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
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

      <section aria-label="Listado de cuentas" className="space-y-3">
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
                  <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Plan real</dt>
                  <dd className="mt-1 font-medium text-stone-900">{planLabel(item.plan)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Barberos</dt>
                  <dd className="mt-1 font-medium text-stone-900">{item.barberCount}/{formatPlanLimit(item.maxBarbers)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.18em] text-stone-500">Usuarios</dt>
                  <dd className="mt-1 font-medium text-stone-900">{item.userCount}</dd>
                </div>
              </dl>

              <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600">
                <p>Estado administrativo: <span className="text-stone-900">{administrativeStateLabel(item)}</span></p>
                <p className="mt-1">Cobro: <span className="text-stone-900">{formatDateTime(item.subscription?.nextBillingAt ?? null)}</span></p>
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
              </div>
            </article>
          ))}
        </div>

        <div className="hidden overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm lg:block">
          <div className="overflow-x-auto [scrollbar-gutter:stable]">
            <table className="w-full table-fixed text-sm">
              <colgroup>
                <col className="w-[30%]" />
                <col className="w-[31%]" />
                <col className="w-[9%]" />
                <col className="w-[12%]" />
                <col className="w-[7%]" />
                <col className="w-[7%]" />
                <col className="w-[14%]" />
                <col className="w-[14%]" />
              </colgroup>
              <thead className="bg-stone-50 text-left text-stone-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Cuenta</th>
                  <th className="px-3 py-2 font-semibold">Owner</th>
                  <th className="px-3 py-2 font-semibold">Plan real</th>
                  <th className="px-3 py-2 font-semibold">Estado</th>
                  <th className="px-3 py-2 font-semibold">Barberos</th>
                  <th className="px-3 py-2 font-semibold">Usuarios</th>
                  <th className="px-3 py-2 font-semibold">Facturación</th>
                  <th className="px-3 py-2 font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-4 text-center text-stone-500">Cargando cuentas...</td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-4 text-center text-stone-500">No encontramos cuentas con esos filtros.</td>
                  </tr>
                ) : filteredItems.map((item) => (
                  <tr key={item.accountId} className="border-t border-stone-100 align-middle">
                    <td className="px-3 py-3 align-top">
                      <p className="break-words font-semibold text-stone-900">{item.businessName}</p>
                      <p className="mt-1 break-all text-xs text-stone-500">ID {item.accountId}</p>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <p className="break-words font-medium text-stone-900">{item.owner ? `${item.owner.nombre} ${item.owner.apellido}` : 'Sin owner'}</p>
                      <p className="mt-1 break-all text-xs text-stone-500">{item.owner?.email ?? 'Sin email'}</p>
                    </td>
                    <td className="px-3 py-3 align-top text-sm text-stone-900">{planLabel(item.plan)}</td>
                    <td className="px-3 py-3 align-top text-xs text-stone-600">
                      <div className="flex flex-col gap-1">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${toneClass(subscriptionTone(item))}`}>{item.subscription?.status ?? (item.isActive ? 'Sin suscripción' : 'Inactiva')}</span>
                        <span className="text-[11px] font-medium text-stone-500">{administrativeStateLabel(item)}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top text-sm text-stone-900">{item.barberCount}/{formatPlanLimit(item.maxBarbers)}</td>
                    <td className="px-3 py-3 align-top text-sm text-stone-900">{item.userCount}</td>
                    <td className="px-3 py-3 align-top text-xs text-stone-600">
                      <p>Cobro: <span className="text-stone-900">{formatDateTime(item.subscription?.nextBillingAt ?? null)}</span></p>
                      <p className="mt-0.5">Fin: <span className="text-stone-900">{formatDateTime(item.subscription?.currentPeriodEnd ?? null)}</span></p>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <div className="flex flex-wrap gap-2">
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );

  const detailContent = (
    <section className="space-y-4 lg:space-y-5">
      <div className="flex flex-col gap-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <button type="button" onClick={closeDetail} className="text-sm font-semibold text-stone-700 transition hover:text-stone-950">
              ← Volver a cuentas
            </button>
            <p className="mt-3 text-xs uppercase tracking-[0.18em] text-stone-500">Detalle de cuenta</p>
            <h2 className="mt-1 text-2xl font-semibold text-stone-900">{detail?.businessName ?? 'Cuenta'}</h2>
            <p className="mt-2 break-all text-sm text-stone-500">ID {detail?.id ?? accountId}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {detail ? (
              <Link to={`/app/sistema/beneficios?accountId=${detail.id}`} className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50">
                Otorgar beneficio
              </Link>
            ) : null}
            {detail?.isActive && !detail.deletedAt ? (
              <button type="button" onClick={() => void handleImpersonation(detail.id, detail.stats.activeBarberiaCount > 0 ? '/app/dashboard' : '/app/configuracion')} disabled={busyAccountId === detail.id} className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60">
                Entrar como Owner
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {detailLoading ? <div className="rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-500 shadow-sm">Cargando detalle seguro de la cuenta...</div> : null}
      {detailError ? <div className={`rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{detailError}</div> : null}

      {detail ? (
        <>
          <article className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Resumen</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Plan real</p>
                <p className="mt-2 font-semibold text-stone-900">{planLabel(detail.realPlan)}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Plan efectivo</p>
                <p className="mt-2 font-semibold text-stone-900">{planLabel(detail.effectivePlan)}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Motivo de acceso</p>
                <p className="mt-2 font-semibold text-stone-900">{detail.effectiveAccess.reason}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado de suscripción</p>
                <p className="mt-2 font-semibold text-stone-900">{detail.subscription?.status ?? 'Sin suscripción'}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Overlay activo</p>
                <p className="mt-2 font-semibold text-stone-900">{detail.effectiveAccess.accessOverlay?.displayName ?? 'Sin overlay activo'}</p>
              </div>
            </div>
          </article>

          <article className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Administración</p>
                <h3 className="mt-1 text-lg font-semibold text-stone-900">Bloqueo operativo y cambio real de plan</h3>
                <p className="mt-2 max-w-3xl text-sm text-stone-600">Plan real modifica cuenta y suscripción. Plan efectivo queda sólo como lectura y los overlays siguen siendo un canal separado.</p>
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
                      Eliminar
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="mt-5 grid gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado administrativo</p>
                  <p className="mt-2 font-semibold text-stone-900">{administrativeStateLabel(detail)}</p>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Motivo administrativo</p>
                  <p className="mt-2 text-sm font-semibold text-stone-900">{detail.deletionReason ?? 'Sin motivo registrado'}</p>
                </div>
              </div>

              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                  <label className="text-sm text-stone-700">
                    <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Plan real</span>
                    <select aria-label="Plan real" value={selectedRealPlan} onChange={(event) => setSelectedRealPlan(event.target.value as AccountPlan)} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
                      {planOptions.map((plan) => (
                        <option key={plan} value={plan}>{planLabel(plan)}</option>
                      ))}
                    </select>
                  </label>
                  <button type="button" onClick={openPlanChangeDialog} disabled={selectedRealPlan === detail.realPlan} className="rounded-2xl bg-stone-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60">
                    Guardar cambio
                  </button>
                </div>
                <p className="mt-3 text-xs text-stone-500">Plan efectivo actual: <span className="font-semibold text-stone-900">{planLabel(detail.effectivePlan)}</span></p>
              </div>
            </div>
          </article>

          <article className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Plan y suscripción</p>
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado real de suscripción</p>
                <p className="mt-2 font-semibold text-stone-900">{detail.subscription?.status ?? 'Sin suscripción'}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Cambio pendiente</p>
                <p className="mt-2 font-semibold text-stone-900">{detail.subscription?.changeStatus ?? 'NONE'}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Próximo cobro</p>
                <p className="mt-2 font-semibold text-stone-900">{formatDateTime(detail.subscription?.nextBillingAt ?? null)}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Provider ref</p>
                <p className="mt-2 break-all font-semibold text-stone-900">{detail.subscription?.providerReferenceId ?? 'Sin dato'}</p>
              </div>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Monto recurrente</p>
                <p className="mt-2 font-semibold text-stone-900">{formatMoney(detail.subscription?.recurringAmount ?? null, detail.subscription?.recurringCurrency ?? null)}</p>
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Precio al suscribirse</p>
                <p className="mt-2 font-semibold text-stone-900">{formatMoney(detail.subscription?.planPriceAtSubscription ?? null, detail.subscription?.planCurrencyAtSubscription ?? null)}</p>
              </div>
            </div>
          </article>

          <article className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Beneficios y overlays</p>
                <h3 className="mt-1 text-lg font-semibold text-stone-900">Acceso promocional y beneficio activo</h3>
                <p className="mt-2 text-sm text-stone-600">Los overlays siguen separados del plan real y no deben usarse para corregir facturación.</p>
              </div>
              {detail.activeBenefitAssignment ? (
                <button type="button" onClick={() => void handleRevokeActiveBenefit()} disabled={revokeBusyId === detail.activeBenefitAssignment.id} className="rounded-2xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60">
                  {revokeBusyId === detail.activeBenefitAssignment.id ? 'Revocando...' : 'Revocar overlay activo'}
                </button>
              ) : null}
            </div>

            {detail.activeBenefitAssignment ? (
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Beneficio</p>
                  <p className="mt-2 font-semibold text-stone-900">{detail.activeBenefitAssignment.template.name}</p>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Overlay activo</p>
                  <p className="mt-2 font-semibold text-stone-900">{detail.effectiveAccess.accessOverlay?.displayName ?? 'Sin overlay visible'}</p>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Expira</p>
                  <p className="mt-2 font-semibold text-stone-900">{formatDateTime(detail.activeBenefitAssignment.accessOverlay?.endsAt ?? detail.activeBenefitAssignment.endsAt ?? null)}</p>
                </div>
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Permanente</p>
                  <p className="mt-2 font-semibold text-stone-900">{yesNoLabel(detail.activeBenefitAssignment.permanent)}</p>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500">Esta cuenta no tiene un overlay promocional activo en este momento.</div>
            )}

            <div className="mt-4 space-y-3">
              {detail.benefitHistory.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500">Esta cuenta todavía no tiene beneficios comerciales registrados.</div>
              ) : detail.benefitHistory.map((assignment) => (
                <article key={assignment.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="font-semibold text-stone-900">{assignment.template.name}</p>
                      <p className="mt-1 text-xs text-stone-500">{assignment.template.code}</p>
                    </div>
                    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(assignment.status === 'ACTIVE' ? 'ok' : assignment.status === 'REVOKED' ? 'critical' : 'warning')}`}>{benefitStatusLabel(assignment.status)}</span>
                  </div>
                  <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4 text-sm text-stone-700">
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Motivo</p>
                      <p className="mt-1 text-stone-900">{assignment.reason ?? 'Sin motivo'}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Desde</p>
                      <p className="mt-1 text-stone-900">{formatDateTime(assignment.startsAt)}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Hasta</p>
                      <p className="mt-1 text-stone-900">{formatDateTime(assignment.endsAt)}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Otorgado por</p>
                      <p className="mt-1 text-stone-900">{actorLabel(assignment.grantedByUser)}</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </article>

          <article className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Usuarios / memberships</p>
            {detail.memberships.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500">No encontramos memberships operativas para esta cuenta.</div>
            ) : (
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {detail.memberships.map((membership) => (
                  <article key={membership.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-stone-900">{membership.user.nombre} {membership.user.apellido}</p>
                        <p className="mt-1 break-all text-xs text-stone-500">{membership.user.email}</p>
                      </div>
                      <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(membership.active ? 'ok' : 'warning')}`}>{membership.active ? 'Activa' : 'Inactiva'}</span>
                    </div>
                    <dl className="mt-4 grid gap-3 sm:grid-cols-2 text-sm text-stone-700">
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Rol</p>
                        <p className="mt-1 text-stone-900">{membership.role}</p>
                      </div>
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Barbería</p>
                        <p className="mt-1 text-stone-900">{membership.barberia.nombre}</p>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            )}
          </article>

          <article className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Auditoría / historial</p>
            <div className="mt-4 grid gap-4 xl:grid-cols-2">
              <section>
                <h4 className="text-sm font-semibold text-stone-900">Historial de suscripción</h4>
                {detail.subscriptionHistory.length === 0 ? (
                  <div className="mt-3 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500">Sin eventos de suscripción registrados.</div>
                ) : (
                  <div className="mt-3 space-y-3">
                    {detail.subscriptionHistory.map((entry) => (
                      <article key={entry.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">
                        <p className="font-semibold text-stone-900">{entry.eventType}</p>
                        <p className="mt-1 text-xs text-stone-500">{formatDateTime(entry.createdAt)}</p>
                        <p className="mt-2">{entry.fromPlanCode ?? 'Sin plan'} → {entry.toPlanCode ?? 'Sin plan'}</p>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <h4 className="text-sm font-semibold text-stone-900">Auditoría técnica</h4>
                {detail.auditHistory.length === 0 ? (
                  <div className="mt-3 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500">Sin acciones técnicas registradas.</div>
                ) : (
                  <div className="mt-3 space-y-3">
                    {detail.auditHistory.map((entry) => (
                      <article key={entry.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">
                        <p className="font-semibold text-stone-900">{entry.action}</p>
                        <p className="mt-1 text-xs text-stone-500">{formatDateTime(entry.createdAt)}</p>
                        <p className="mt-2">Actor: <span className="text-stone-900">{actorLabel(entry.actorUser)}</span></p>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </article>
        </>
      ) : null}
    </section>
  );

  return (
    <div className="space-y-4 lg:space-y-6">
      <SystemBreadcrumb items={['Superadmin', 'Operación', 'Cuentas']} />
      <SystemPageHeader title="Cuentas" description="Vista operativa de cuentas para Superadmin con política grilla primero: filtros compactos en listado y detalle full-screen cuando necesitás intervenir una cuenta." />
      <div className="flex flex-wrap gap-3">
        <Link to="/app/sistema/dashboard/cuentas" className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-50">
          Ver estadísticas
        </Link>
      </div>
      {loadError ? <div className={`rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{loadError}</div> : null}
      {actionError ? <div className={`rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{actionError}</div> : null}
      {detailMode ? detailContent : listContent}

      {detail && planChangeDialog.open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/50 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Confirmar cambio de plan real">
          <div className="w-full max-w-xl rounded-3xl bg-white p-5 shadow-2xl">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Confirmación requerida</p>
            <h3 className="mt-1 text-xl font-semibold text-stone-900">Cambiar plan real</h3>
            <p className="mt-3 text-sm text-stone-600">Plan actual: <span className="font-semibold text-stone-900">{planLabel(detail.realPlan)}</span></p>
            <p className="mt-1 text-sm text-stone-600">Plan nuevo: <span className="font-semibold text-stone-900">{planLabel(selectedRealPlan)}</span></p>
            <label className="mt-4 block text-sm text-stone-700">
              <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Motivo</span>
              <textarea value={planChangeDialog.reason} onChange={(event) => setPlanChangeDialog((current) => ({ ...current, reason: event.target.value }))} className="mt-2 min-h-28 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none" placeholder="Indicá por qué se corrige el plan real" />
            </label>
            <label className="mt-4 flex items-start gap-3 rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">
              <input type="checkbox" checked={planChangeDialog.revokeActiveOverlay} onChange={(event) => setPlanChangeDialog((current) => ({ ...current, revokeActiveOverlay: event.target.checked }))} className="mt-1 h-4 w-4 rounded border-stone-300" />
              <span>Revocar overlay activo si el nuevo plan ya cubre el beneficio.</span>
            </label>
            <p className="mt-3 text-xs text-stone-500">No se revoca ningún overlay por defecto y este cambio no toca Mercado Pago ni Rebill salvo que otra lógica explícita lo permita.</p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setPlanChangeDialog({ open: false, reason: '', revokeActiveOverlay: false, submitting: false })} disabled={planChangeDialog.submitting} className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60">
                Cancelar
              </button>
              <button type="button" onClick={() => void confirmPlanChange()} disabled={planChangeDialog.submitting} className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60">
                {planChangeDialog.submitting ? 'Guardando...' : 'Confirmar cambio'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}