import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { SystemPageHeader, SystemStandaloneNav, formatDateTime } from './SystemShared';

type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

type AdminSummary = {
  totalReferrers: number;
  totalReferredAccounts: number;
  pendingReferrals: number;
  activeReferrals: number;
  awardedReferrals: number;
  totalPointsToReferrers: number;
  totalPointsToReferred: number;
  totalPoints: number;
};

type AdminReferralAccount = {
  referrerAccountId: string;
  referrerBusinessName: string;
  referrerPlan: string;
  code: string;
  active: boolean;
  totalReferrals: number;
  activeReferrals: number;
  totalPoints: number;
  lastReferralAt: string | null;
  status: string;
  referrals: Array<{
    id: string;
    status: string;
    initialPlan: string | null;
    awardedPlan: string | null;
    referrerAwardedPoints: number;
    referredAwardedPoints: number;
    registeredAt: string;
    activatedAt: string | null;
    referrerPointsAwardedAt: string | null;
    referredPointsAwardedAt: string | null;
    referredAccountId: string;
    referredBusinessName: string;
    referredPlan: string;
  }>;
};

type AuditItem = {
  id: string;
  code: string;
  status: string;
  initialPlan: string | null;
  awardedPlan: string | null;
  referrerAwardedPoints: number;
  referredAwardedPoints: number;
  registeredAt: string;
  activatedAt: string | null;
  referrerPointsAwardedAt: string | null;
  referredPointsAwardedAt: string | null;
  referrerAccountId: string;
  referrerBusinessName: string;
  referrerPlan: string;
  referredAccountId: string;
  referredBusinessName: string;
  referredPlan: string;
};

type LedgerItem = {
  id: string;
  type: string;
  points: number;
  description: string | null;
  createdAt: string;
  account: {
    id: string;
    businessName: string;
    plan: string;
  };
  referral: {
    id: string;
    status: string;
    code: string;
    referrerBusinessName: string;
    referredBusinessName: string;
  } | null;
};

function statusLabel(status: string) {
  switch (status) {
    case 'PENDING':
      return 'Pendiente';
    case 'ACTIVE':
      return 'Activo';
    case 'POINTS_AWARDED':
      return 'Puntos acreditados';
    case 'CANCELLED':
      return 'Cancelado';
    case 'REJECTED':
      return 'Rechazado';
    default:
      return status;
  }
}

async function loadReferralsData(args: {
  filters: {
    referrer: string;
    referrerId: string;
    referred: string;
    code: string;
    plan: string;
    status: string;
    from: string;
    to: string;
    minPoints: string;
    onlyPending: boolean;
    onlyAwarded: boolean;
  };
  accountsPage: number;
  auditPage: number;
  ledgerPage: number;
}) {
  const buildQueryString = (page: number, pageSize: number, includeLedgerExtras = false) => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(pageSize));

    if (args.filters.referrer) params.set('referrer', args.filters.referrer);
    if (args.filters.referred) params.set('referred', args.filters.referred);
    if (args.filters.code) params.set('code', args.filters.code);
    if (args.filters.plan !== 'ALL') params.set('plan', args.filters.plan);
    if (args.filters.status !== 'ALL') params.set('status', args.filters.status);
    if (args.filters.from) params.set('fromDate', args.filters.from);
    if (args.filters.to) params.set('toDate', args.filters.to);
    if (args.filters.minPoints) params.set('minPoints', args.filters.minPoints);
    if (args.filters.onlyPending) params.set('onlyPending', 'true');
    if (args.filters.onlyAwarded) params.set('onlyAwarded', 'true');
    if (includeLedgerExtras && args.filters.code) params.set('code', args.filters.code);

    return params.toString();
  };

  const [summaryResponse, accountsResponse, auditResponse, ledgerResponse] = await Promise.all([
    api.get('/admin/referrals/summary'),
    api.get(`/admin/referrals/accounts?${buildQueryString(args.accountsPage, 10)}`),
    api.get(`/admin/referrals/audit?${buildQueryString(args.auditPage, 20)}`),
    api.get(`/admin/referrals/ledger?${buildQueryString(args.ledgerPage, 25, true)}`),
  ]);

  return {
    summary: summaryResponse.data as AdminSummary,
    accounts: accountsResponse.data.items as AdminReferralAccount[],
    accountsPagination: accountsResponse.data.pagination as Pagination,
    auditItems: auditResponse.data.items as AuditItem[],
    auditPagination: auditResponse.data.pagination as Pagination,
    ledger: ledgerResponse.data.items as LedgerItem[],
    ledgerPagination: ledgerResponse.data.pagination as Pagination,
  };
}

export function SystemReferralsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [accounts, setAccounts] = useState<AdminReferralAccount[]>([]);
  const [accountsPagination, setAccountsPagination] = useState<Pagination | null>(null);
  const [auditItems, setAuditItems] = useState<AuditItem[]>([]);
  const [auditPagination, setAuditPagination] = useState<Pagination | null>(null);
  const [ledger, setLedger] = useState<LedgerItem[]>([]);
  const [ledgerPagination, setLedgerPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [accountsPage, setAccountsPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [activatingAccountId, setActivatingAccountId] = useState<string | null>(null);
  const filters = useMemo(() => ({
    referrer: searchParams.get('referrer') ?? '',
    referrerId: searchParams.get('referrerId') ?? '',
    referred: searchParams.get('referred') ?? '',
    code: searchParams.get('code') ?? '',
    plan: searchParams.get('plan') ?? 'ALL',
    status: searchParams.get('status') ?? 'ALL',
    from: searchParams.get('from') ?? '',
    to: searchParams.get('to') ?? '',
    minPoints: searchParams.get('minPoints') ?? '',
    onlyPending: searchParams.get('onlyPending') === 'true',
    onlyAwarded: searchParams.get('onlyAwarded') === 'true',
  }), [searchParams]);

  function updateParams(updates: Record<string, string | boolean | null>) {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (value === null || value === '' || value === false || value === 'ALL') {
        next.delete(key);
      } else {
        next.set(key, String(value));
      }
    });
    setSearchParams(next, { replace: true });
  }

  useEffect(() => {
    setAccountsPage(1);
    setAuditPage(1);
    setLedgerPage(1);
  }, [filters]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    void loadReferralsData({ filters, accountsPage, auditPage, ledgerPage })
      .then((data) => {
        if (cancelled) {
          return;
        }

        setSummary(data.summary);
        setAccounts(data.accounts);
        setAccountsPagination(data.accountsPagination ?? null);
        setAuditItems(data.auditItems);
        setAuditPagination(data.auditPagination ?? null);
        setLedger(data.ledger);
        setLedgerPagination(data.ledgerPagination ?? null);
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [accountsPage, auditPage, ledgerPage, filters]);

  async function activateManual(accountId: string) {
    try {
      setActivatingAccountId(accountId);
      await api.post(`/admin/payments/accounts/${accountId}/activate-manual`);
      const data = await loadReferralsData({ filters, accountsPage, auditPage, ledgerPage });
      setSummary(data.summary);
      setAccounts(data.accounts);
      setAccountsPagination(data.accountsPagination ?? null);
      setAuditItems(data.auditItems);
      setAuditPagination(data.auditPagination ?? null);
      setLedger(data.ledger);
      setLedgerPagination(data.ledgerPagination ?? null);
    } finally {
      setActivatingAccountId(null);
    }
  }

  const visibleAccounts = useMemo(() => accounts.filter((item) => {
    const matchesReferrerId = !filters.referrerId || item.referrerAccountId === filters.referrerId;
    const matchesConverted = filters.status !== 'CONVERTED' || item.referrals.some((referral) => ['ACTIVE', 'POINTS_AWARDED'].includes(referral.status));
    return matchesReferrerId && matchesConverted;
  }), [accounts, filters.referrerId, filters.status]);

  const visibleAuditItems = useMemo(() => auditItems.filter((item) => {
    const matchesReferrerId = !filters.referrerId || item.referrerAccountId === filters.referrerId;
    const matchesConverted = filters.status !== 'CONVERTED' || ['ACTIVE', 'POINTS_AWARDED'].includes(item.status);
    return matchesReferrerId && matchesConverted;
  }), [auditItems, filters.referrerId, filters.status]);

  const visibleLedger = useMemo(() => ledger.filter((item) => !filters.referrerId || item.account.id === filters.referrerId), [filters.referrerId, ledger]);
  const topAccounts = useMemo(() => [...visibleAccounts].sort((left, right) => right.totalPoints - left.totalPoints).slice(0, 5), [visibleAccounts]);

  if (loading) {
    return <div className="text-stone-500">Cargando sistema de referidos...</div>;
  }

  if (!summary) {
    return <div className="text-stone-500">No pudimos cargar el sistema de referidos.</div>;
  }

  const metricCards = [
    { label: 'Total de referentes', value: summary.totalReferrers },
    { label: 'Total de cuentas invitadas', value: summary.totalReferredAccounts },
    { label: 'Puntos a referentes', value: summary.totalPointsToReferrers },
    { label: 'Puntos a invitadas', value: summary.totalPointsToReferred },
    { label: 'Puntos totales', value: summary.totalPoints },
    { label: 'Pendientes', value: summary.pendingReferrals },
    { label: 'Activados', value: summary.activeReferrals },
    { label: 'Con puntos acreditados', value: summary.awardedReferrals },
  ];

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Sistema de referidos" description="Auditoría operativa del programa de referidos: quién invitó a quién, qué plan activó la cuenta invitada y cuántos puntos recibió cada lado." />
      <SystemStandaloneNav />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {metricCards.map((card) => (
          <div key={card.label} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{card.label}</p>
            <p className="mt-3 font-display text-4xl text-ink">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_1.35fr]">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl text-ink">Ranking de referentes</h2>
          <p className="mt-2 text-sm text-stone-600">Cuentas con más puntos otorgados dentro del filtro actual.</p>
          <div className="mt-5 space-y-3">
            {topAccounts.map((item) => (
              <div key={item.referrerAccountId} className="rounded-2xl bg-sand px-4 py-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-ink">{item.referrerBusinessName}</p>
                    <p className="mt-1 text-xs uppercase tracking-[0.18em] text-stone-500">Código {item.code}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-semibold text-ink">{item.totalPoints}</p>
                    <p className="text-xs text-stone-500">puntos</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between text-sm text-stone-600">
                  <span>{item.totalReferrals} referidos</span>
                  <span>{item.activeReferrals} activos</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl text-ink">Cuentas referentes</h2>
          <p className="mt-2 text-sm text-stone-600">Tabla resumida por cuenta referente, código, referidos, puntos y último movimiento.</p>
          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-left text-stone-500">
                  <th className="pb-3 pr-4 font-medium">Referente</th>
                  <th className="pb-3 pr-4 font-medium">Código</th>
                  <th className="pb-3 pr-4 font-medium">Referidos</th>
                  <th className="pb-3 pr-4 font-medium">Activos</th>
                  <th className="pb-3 pr-4 font-medium">Puntos</th>
                  <th className="pb-3 pr-4 font-medium">Último referido</th>
                  <th className="pb-3 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {visibleAccounts.map((item) => (
                  <tr key={item.referrerAccountId} className="border-b border-stone-100 align-top">
                    <td className="py-4 pr-4 font-semibold text-stone-900">{item.referrerBusinessName}</td>
                    <td className="py-4 pr-4 text-stone-700">{item.code}</td>
                    <td className="py-4 pr-4">{item.totalReferrals}</td>
                    <td className="py-4 pr-4">{item.activeReferrals}</td>
                    <td className="py-4 pr-4 font-semibold text-ink">{item.totalPoints}</td>
                    <td className="py-4 pr-4 text-stone-700">{formatDateTime(item.lastReferralAt)}</td>
                    <td className="py-4"><span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700">{item.active ? 'Activo' : 'Inactivo'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {accountsPagination ? (
            <div className="mt-4 flex items-center justify-between text-sm text-stone-600">
              <span>Página {accountsPagination.page} de {accountsPagination.totalPages}. {accountsPagination.total} referentes filtrados.</span>
              <div className="flex gap-2">
                <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 disabled:opacity-50" disabled={accountsPagination.page <= 1} onClick={() => setAccountsPage((current) => Math.max(1, current - 1))}>Anterior</button>
                <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 disabled:opacity-50" disabled={accountsPagination.page >= accountsPagination.totalPages} onClick={() => setAccountsPage((current) => current + 1)}>Siguiente</button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl text-ink">Filtros de auditoría</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Filtrar por cuenta referente" value={filters.referrer} onChange={(event) => updateParams({ referrer: event.target.value || null, referrerId: null })} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Filtrar por cuenta invitada" value={filters.referred} onChange={(event) => updateParams({ referred: event.target.value || null })} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Filtrar por código" value={filters.code} onChange={(event) => updateParams({ code: event.target.value || null })} />
          <select className="rounded-2xl border border-stone-300 px-4 py-3" value={filters.plan} onChange={(event) => updateParams({ plan: event.target.value })}>
            <option value="ALL">Todos los planes</option>
            <option value="INITIAL">Inicial</option>
            <option value="PROFESSIONAL">Pro</option>
            <option value="MULTI_BRANCH">Multi</option>
          </select>
          <select className="rounded-2xl border border-stone-300 px-4 py-3" value={filters.status} onChange={(event) => updateParams({ status: event.target.value })}>
            <option value="ALL">Todos los estados</option>
            <option value="PENDING">Pendiente</option>
            <option value="ACTIVE">Activo</option>
            <option value="POINTS_AWARDED">Puntos acreditados</option>
            <option value="CONVERTED">Convertidos</option>
            <option value="CANCELLED">Cancelado</option>
            <option value="REJECTED">Rechazado</option>
          </select>
          <input className="rounded-2xl border border-stone-300 px-4 py-3" type="date" value={filters.from} onChange={(event) => updateParams({ from: event.target.value || null })} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" type="date" value={filters.to} onChange={(event) => updateParams({ to: event.target.value || null })} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" type="number" min="0" placeholder="Puntos mínimos" value={filters.minPoints} onChange={(event) => updateParams({ minPoints: event.target.value || null })} />
          <label className="flex items-center gap-3 rounded-2xl border border-stone-300 px-4 py-3 text-sm text-stone-700">
            <input type="checkbox" checked={filters.onlyPending} onChange={(event) => updateParams({ onlyPending: event.target.checked || null })} />
            Solo pendientes de activación
          </label>
          <label className="flex items-center gap-3 rounded-2xl border border-stone-300 px-4 py-3 text-sm text-stone-700">
            <input type="checkbox" checked={filters.onlyAwarded} onChange={(event) => updateParams({ onlyAwarded: event.target.checked || null })} />
            Solo con puntos acreditados
          </label>
        </div>
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl text-ink">Auditoría de referidos</h2>
        <p className="mt-2 text-sm text-stone-600">Vista consolidada para auditar quién invitó a quién, qué plan activó la invitada y cuántos puntos recibió cada parte.</p>
        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-stone-500">
                <th className="pb-3 pr-4 font-medium">Cuenta referente</th>
                <th className="pb-3 pr-4 font-medium">Código</th>
                <th className="pb-3 pr-4 font-medium">Cuenta invitada</th>
                <th className="pb-3 pr-4 font-medium">Plan</th>
                <th className="pb-3 pr-4 font-medium">Puntos referente</th>
                <th className="pb-3 pr-4 font-medium">Puntos invitada</th>
                <th className="pb-3 pr-4 font-medium">Estado</th>
                <th className="pb-3 pr-4 font-medium">Registro</th>
                <th className="pb-3 pr-4 font-medium">Activación</th>
                <th className="pb-3 font-medium">Acreditación</th>
              </tr>
            </thead>
            <tbody>
              {visibleAuditItems.map((item) => (
                <tr key={item.id} className="border-b border-stone-100 align-top">
                  <td className="py-4 pr-4 font-semibold text-stone-900">{item.referrerBusinessName}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.code}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.referredBusinessName}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.awardedPlan ?? item.initialPlan ?? item.referredPlan}</td>
                  <td className="py-4 pr-4 font-semibold text-ink">{item.referrerAwardedPoints}</td>
                  <td className="py-4 pr-4 font-semibold text-ink">{item.referredAwardedPoints}</td>
                  <td className="py-4 pr-4"><span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700">{statusLabel(item.status)}</span></td>
                  <td className="py-4 pr-4 text-stone-700">{formatDateTime(item.registeredAt)}</td>
                  <td className="py-4 pr-4 text-stone-700">{formatDateTime(item.activatedAt)}</td>
                  <td className="py-4 text-stone-700">
                    <div className="space-y-2">
                      <div>{formatDateTime(item.referrerPointsAwardedAt ?? item.referredPointsAwardedAt)}</div>
                      {item.status === 'PENDING' ? (
                        <button
                          type="button"
                          className="rounded-2xl border border-copper px-3 py-2 text-xs font-semibold text-copper disabled:opacity-50"
                          disabled={activatingAccountId === item.referredAccountId}
                          onClick={() => activateManual(item.referredAccountId)}
                        >
                          {activatingAccountId === item.referredAccountId ? 'Activando...' : 'Activar manualmente'}
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {auditPagination ? (
          <div className="mt-4 flex items-center justify-between text-sm text-stone-600">
            <span>Página {auditPagination.page} de {auditPagination.totalPages}. {auditPagination.total} referidos filtrados.</span>
            <div className="flex gap-2">
              <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 disabled:opacity-50" disabled={auditPagination.page <= 1} onClick={() => setAuditPage((current) => Math.max(1, current - 1))}>Anterior</button>
              <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 disabled:opacity-50" disabled={auditPagination.page >= auditPagination.totalPages} onClick={() => setAuditPage((current) => current + 1)}>Siguiente</button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl text-ink">Ledger de puntos</h2>
        <p className="mt-2 text-sm text-stone-600">Movimientos separados por cuenta para auditar las acreditaciones del programa.</p>
        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-stone-500">
                <th className="pb-3 pr-4 font-medium">Fecha</th>
                <th className="pb-3 pr-4 font-medium">Cuenta</th>
                <th className="pb-3 pr-4 font-medium">Tipo</th>
                <th className="pb-3 pr-4 font-medium">Puntos</th>
                <th className="pb-3 pr-4 font-medium">Código</th>
                <th className="pb-3 font-medium">Descripción</th>
              </tr>
            </thead>
            <tbody>
              {visibleLedger.map((item) => (
                <tr key={item.id} className="border-b border-stone-100 align-top">
                  <td className="py-4 pr-4 text-stone-700">{formatDateTime(item.createdAt)}</td>
                  <td className="py-4 pr-4 font-semibold text-stone-900">{item.account.businessName}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.type}</td>
                  <td className="py-4 pr-4 font-semibold text-ink">{item.points}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.referral?.code ?? 'Sin código'}</td>
                  <td className="py-4 text-stone-700">{item.description ?? 'Sin descripción'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {ledgerPagination ? (
          <div className="mt-4 flex items-center justify-between text-sm text-stone-600">
            <span>Página {ledgerPagination.page} de {ledgerPagination.totalPages}. {ledgerPagination.total} movimientos.</span>
            <div className="flex gap-2">
              <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 disabled:opacity-50" disabled={ledgerPagination.page <= 1} onClick={() => setLedgerPage((current) => Math.max(1, current - 1))}>Anterior</button>
              <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 disabled:opacity-50" disabled={ledgerPagination.page >= ledgerPagination.totalPages} onClick={() => setLedgerPage((current) => current + 1)}>Siguiente</button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}