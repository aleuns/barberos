import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { SystemBreadcrumb, SystemPageHeader, formatDateTime } from './SystemShared';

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
  activeCodes: number;
  maxFreeDays: number;
  paidConversions: number;
  pendingRewardPoints: number;
  settledRewardPoints: number;
  totalPointsToReferrers: number;
  totalPointsToReferred: number;
  totalPoints: number;
};

type AdminReferralAccount = {
  referrerId: string;
  referrerAccountId: string;
  referrerBusinessName: string;
  referrerDisplayName: string;
  referrerPublicName: string;
  referrerPlan: string;
  referrerType: 'ACCOUNT' | 'EXTERNAL' | 'PARTNER' | 'INFLUENCER' | 'EVENT' | 'OTHER';
  email: string | null;
  phone: string | null;
  notes: string | null;
  code: string | null;
  codeId: string | null;
  active: boolean;
  promotionType: 'FREE_DAYS';
  freeDays: number;
  codeCreatedAt: string;
  totalReferrals: number;
  activeReferrals: number;
  totalPoints: number;
  rewardPointsAccumulated: number;
  rewardPointsPending: number;
  rewardPointsSettled: number;
  paidConversions: number;
  estimatedRewardPoints: number;
  lastReferralAt: string | null;
  status: string;
  publicLink: string;
  publicPath: string;
  widgetLink: string;
  widgetSnippet: string;
  qrSvgUrl: string | null;
  qrPngUrl: string | null;
  shareText: string;
  referrals: Array<{
    id: string;
    status: string;
    initialPlan: string | null;
    awardedPlan: string | null;
    code: string;
    promotionType: 'FREE_DAYS';
    freeDays: number;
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
  referrerId: string;
  code: string;
  status: string;
  initialPlan: string | null;
  awardedPlan: string | null;
  referrerType: 'ACCOUNT' | 'EXTERNAL' | 'PARTNER' | 'INFLUENCER' | 'EVENT' | 'OTHER';
  promotionType: 'FREE_DAYS';
  freeDays: number;
  referrerAwardedPoints: number;
  referredAwardedPoints: number;
  registeredAt: string;
  activatedAt: string | null;
  referrerPointsAwardedAt: string | null;
  referredPointsAwardedAt: string | null;
  referrerAccountId: string | null;
  referrerBusinessName: string;
  referrerPlan: string | null;
  referrerEmail: string | null;
  referredAccountId: string;
  referredBusinessName: string;
  referredPlan: string;
};

type LedgerItem = {
  id: string;
  type: string;
  event: string | null;
  points: number;
  description: string | null;
  reason: string | null;
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'SETTLED';
  metadata: Record<string, unknown> | null;
  confirmedAt: string | null;
  settledAt: string | null;
  createdAt: string;
  referrer: {
    id: string;
    type: string;
    displayName: string;
    email: string | null;
    accountId: string | null;
    accountPlan: string | null;
  } | null;
  account: {
    id: string;
    businessName: string;
    plan: string;
  } | null;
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
      return 'Convertido y acreditado';
    case 'CANCELLED':
      return 'Cancelado';
    case 'REJECTED':
      return 'Rechazado';
    default:
      return status;
  }
}

function referrerTypeLabel(value: AdminReferralAccount['referrerType']) {
  switch (value) {
    case 'ACCOUNT':
      return 'Cuenta cliente';
    case 'EXTERNAL':
      return 'Referente externo';
    case 'PARTNER':
      return 'Partner';
    case 'INFLUENCER':
      return 'Influencer';
    case 'EVENT':
      return 'Evento';
    case 'OTHER':
    default:
      return 'Otro';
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
    onlyPending: boolean;
    onlyAwarded: boolean;
  };
  accountsPage: number;
  auditPage: number;
  ledgerPage: number;
}) {
  const buildAccountsQueryString = (page: number, pageSize: number) => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(pageSize));

    if (args.filters.referrer) params.set('referrer', args.filters.referrer);
    if (args.filters.referrerId) params.set('referrerId', args.filters.referrerId);
    if (args.filters.code) params.set('code', args.filters.code);

    return params.toString();
  };

  const buildQueryString = (page: number, pageSize: number, includeLedgerExtras = false) => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(pageSize));

    if (args.filters.referrer) params.set('referrer', args.filters.referrer);
    if (args.filters.referrerId) params.set('referrerId', args.filters.referrerId);
    if (args.filters.referred) params.set('referred', args.filters.referred);
    if (args.filters.code) params.set('code', args.filters.code);
    if (args.filters.plan !== 'ALL') params.set('plan', args.filters.plan);
    if (args.filters.status !== 'ALL') params.set('status', args.filters.status);
    if (args.filters.from) params.set('fromDate', args.filters.from);
    if (args.filters.to) params.set('toDate', args.filters.to);
    if (args.filters.onlyPending) params.set('onlyPending', 'true');
    if (args.filters.onlyAwarded) params.set('onlyAwarded', 'true');
    if (includeLedgerExtras && args.filters.code) params.set('code', args.filters.code);

    return params.toString();
  };

  const [summaryResponse, accountsResponse, auditResponse, ledgerResponse] = await Promise.all([
    api.get('/admin/referrals/summary'),
    api.get(`/admin/referrals/accounts?${buildAccountsQueryString(args.accountsPage, 10)}`),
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
  const [settlingLedgerId, setSettlingLedgerId] = useState<string | null>(null);
  const [workingReferrerId, setWorkingReferrerId] = useState<string | null>(null);
  const [creatingReferrer, setCreatingReferrer] = useState(false);
  const [createForm, setCreateForm] = useState({
    type: 'EXTERNAL',
    displayName: '',
    publicName: '',
    email: '',
    phone: '',
    notes: '',
    freeDays: '60',
    suggestedCode: '',
    status: 'ACTIVE',
  });
  const filters = useMemo(() => ({
    referrer: searchParams.get('referrer') ?? '',
    referrerId: searchParams.get('referrerId') ?? '',
    referred: searchParams.get('referred') ?? '',
    code: searchParams.get('code') ?? '',
    plan: searchParams.get('plan') ?? 'ALL',
    status: searchParams.get('status') ?? 'ALL',
    from: searchParams.get('from') ?? '',
    to: searchParams.get('to') ?? '',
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

  async function refreshData() {
    const data = await loadReferralsData({ filters, accountsPage, auditPage, ledgerPage });
    setSummary(data.summary);
    setAccounts(data.accounts);
    setAccountsPagination(data.accountsPagination ?? null);
    setAuditItems(data.auditItems);
    setAuditPagination(data.auditPagination ?? null);
    setLedger(data.ledger);
    setLedgerPagination(data.ledgerPagination ?? null);
  }

  async function activateManual(accountId: string) {
    try {
      setActivatingAccountId(accountId);
      await api.post(`/admin/payments/accounts/${accountId}/activate-manual`);
      await refreshData();
    } finally {
      setActivatingAccountId(null);
    }
  }

  async function settleLedger(ledgerId: string) {
    const note = window.prompt('Nota interna para esta liquidación manual', 'Liquidado manualmente desde la mesa operativa de referidos') ?? '';

    try {
      setSettlingLedgerId(ledgerId);
      await api.post(`/admin/referrals/ledger/${ledgerId}/settle`, {
        note,
      });
      await refreshData();
    } finally {
      setSettlingLedgerId(null);
    }
  }

  async function createManualAdjustment(item: AdminReferralAccount) {
    const pointsInput = window.prompt(`Ajuste manual para ${item.referrerBusinessName}. Ingresá puntos positivos o negativos.`, '0');
    if (pointsInput === null) {
      return;
    }

    const points = Number(pointsInput);
    if (!Number.isFinite(points) || points === 0) {
      return;
    }

    const reason = window.prompt('Motivo del ajuste', 'Ajuste manual de recompensa de referido');
    if (!reason) {
      return;
    }

    await api.post('/admin/referrals/adjustments', {
      accountId: item.referrerAccountId,
      referrerId: item.referrerId,
      points,
      reason,
      note: `Código ${item.code ?? 'sin-codigo'}`,
    });

    await refreshData();
  }

  async function copyAccountSummary(item: AdminReferralAccount) {
    const summaryText = [
      `Referente: ${item.referrerBusinessName}`,
      `Tipo: ${referrerTypeLabel(item.referrerType)}`,
      `Código: ${item.code ?? 'Sin código activo'}`,
      `Beneficio invitado: ${item.freeDays} días gratis`,
      `Puntos acumulados: ${item.rewardPointsAccumulated}`,
      `Puntos pendientes: ${item.rewardPointsPending}`,
      `Puntos liquidados: ${item.rewardPointsSettled}`,
      `Cuentas creadas: ${item.totalReferrals}`,
      `Conversiones pagas: ${item.paidConversions}`,
      `Link público: ${item.publicLink}`,
    ].join('\n');

    await navigator.clipboard.writeText(summaryText);
  }

  async function copyCommercialAssets(item: AdminReferralAccount) {
    await navigator.clipboard.writeText([
      `Referente: ${item.referrerBusinessName}`,
      `Código: ${item.code ?? 'Sin código activo'}`,
      `Link público: ${item.publicLink}`,
      `Widget: ${item.widgetLink}`,
      item.shareText ? `Texto sugerido: ${item.shareText}` : '',
      item.widgetSnippet ? `Snippet:\n${item.widgetSnippet}` : '',
    ].filter(Boolean).join('\n\n'));
  }

  async function runReferrerAction(referrerId: string, action: 'activate' | 'pause' | 'archive' | 'renew-code' | 'send-kit', payload?: Record<string, unknown>) {
    try {
      setWorkingReferrerId(referrerId);
      await api.post(`/admin/referrals/referrers/${referrerId}/${action}`, payload ?? {});
      await refreshData();
    } finally {
      setWorkingReferrerId(null);
    }
  }

  async function createExternalReferrer() {
    if (!createForm.displayName.trim()) {
      return;
    }

    try {
      setCreatingReferrer(true);
      await api.post('/admin/referrals/referrers', {
        type: createForm.type,
        displayName: createForm.displayName,
        publicName: createForm.publicName || null,
        email: createForm.email || null,
        phone: createForm.phone || null,
        notes: createForm.notes || null,
        freeDays: Number(createForm.freeDays || '0'),
        suggestedCode: createForm.suggestedCode || null,
        status: createForm.status,
      });
      setCreateForm({
        type: 'EXTERNAL',
        displayName: '',
        publicName: '',
        email: '',
        phone: '',
        notes: '',
        freeDays: '60',
        suggestedCode: '',
        status: 'ACTIVE',
      });
      await refreshData();
    } finally {
      setCreatingReferrer(false);
    }
  }

  async function renewCode(item: AdminReferralAccount) {
    const suggestedCode = window.prompt(`Nuevo código para ${item.referrerBusinessName}`, item.code ?? '') ?? '';
    await runReferrerAction(item.referrerId, 'renew-code', {
      suggestedCode: suggestedCode.trim() || undefined,
    });
  }

  const visibleAccounts = useMemo(() => accounts.filter((item) => {
    const matchesReferrerId = !filters.referrerId || item.referrerId === filters.referrerId;
    const matchesConverted = filters.status !== 'CONVERTED' || item.referrals.some((referral) => ['ACTIVE', 'POINTS_AWARDED'].includes(referral.status));
    return matchesReferrerId && matchesConverted;
  }), [accounts, filters.referrerId, filters.status]);

  const visibleAuditItems = useMemo(() => auditItems.filter((item) => {
    const matchesReferrerId = !filters.referrerId || item.referrerId === filters.referrerId;
    const matchesConverted = filters.status !== 'CONVERTED' || ['ACTIVE', 'POINTS_AWARDED'].includes(item.status);
    return matchesReferrerId && matchesConverted;
  }), [auditItems, filters.referrerId, filters.status]);

  const visibleLedger = useMemo(() => ledger.filter((item) => !filters.referrerId || item.referrer?.id === filters.referrerId), [filters.referrerId, ledger]);
  const topAccounts = useMemo(() => [...visibleAccounts].sort((left, right) => right.totalReferrals - left.totalReferrals).slice(0, 5), [visibleAccounts]);

  if (loading) {
    return <div className="text-stone-500">Cargando sistema de referidos...</div>;
  }

  if (!summary) {
    return <div className="text-stone-500">No pudimos cargar el sistema de referidos.</div>;
  }

  const metricCards = [
    { label: 'Total de referentes', value: summary.totalReferrers },
    { label: 'Códigos activos', value: summary.activeCodes },
    { label: 'Invitados registrados', value: summary.totalReferredAccounts },
    { label: 'Conversiones pagas', value: summary.paidConversions },
    { label: 'Saldo pendiente', value: summary.pendingRewardPoints },
    { label: 'Saldo liquidado', value: summary.settledRewardPoints },
  ];

  return (
    <div className="space-y-6">
      <SystemBreadcrumb items={['Superadmin', 'Operación', 'Referidos']} />
      <SystemPageHeader title="Sistema de referidos" description="Auditoría operativa del programa de referidos: beneficio para invitados en FREE_DAYS y recompensa del referente en puntos o créditos auditables, con posibilidad de liquidación manual." />
      <div className="flex flex-wrap gap-3">
        <Link to="/app/sistema/dashboard/referidos" className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-50">
          Ver estadísticas
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        {metricCards.map((card) => (
          <div key={card.label} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{card.label}</p>
            <p className="mt-3 font-display text-3xl text-ink">{card.value}</p>
          </div>
        ))}
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="font-display text-2xl text-ink">Alta y kit comercial</h2>
            <p className="mt-2 max-w-3xl text-sm text-stone-600">Creá referentes externos sin cuenta cliente, definí su código sugerido y dejá listo el material comercial para QR, link público y widget embebible.</p>
          </div>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <select className="rounded-2xl border border-stone-300 px-4 py-3" value={createForm.type} onChange={(event) => setCreateForm((current) => ({ ...current, type: event.target.value }))}>
            <option value="EXTERNAL">Referente externo</option>
            <option value="PARTNER">Partner</option>
            <option value="INFLUENCER">Influencer</option>
            <option value="EVENT">Evento</option>
            <option value="OTHER">Otro</option>
          </select>
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Nombre visible" value={createForm.displayName} onChange={(event) => setCreateForm((current) => ({ ...current, displayName: event.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Nombre público opcional" value={createForm.publicName} onChange={(event) => setCreateForm((current) => ({ ...current, publicName: event.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Email para enviar kit" value={createForm.email} onChange={(event) => setCreateForm((current) => ({ ...current, email: event.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Teléfono" value={createForm.phone} onChange={(event) => setCreateForm((current) => ({ ...current, phone: event.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Código sugerido" value={createForm.suggestedCode} onChange={(event) => setCreateForm((current) => ({ ...current, suggestedCode: event.target.value }))} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" type="number" min="1" max="365" placeholder="Días gratis" value={createForm.freeDays} onChange={(event) => setCreateForm((current) => ({ ...current, freeDays: event.target.value }))} />
          <select className="rounded-2xl border border-stone-300 px-4 py-3" value={createForm.status} onChange={(event) => setCreateForm((current) => ({ ...current, status: event.target.value }))}>
            <option value="ACTIVE">Activo</option>
            <option value="PAUSED">Pausado</option>
            <option value="ARCHIVED">Archivado</option>
          </select>
        </div>
        <textarea className="mt-4 min-h-28 w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Notas internas para operaciones o comercial" value={createForm.notes} onChange={(event) => setCreateForm((current) => ({ ...current, notes: event.target.value }))} />
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" disabled={creatingReferrer || !createForm.displayName.trim()} onClick={() => void createExternalReferrer()}>
            {creatingReferrer ? 'Creando referente...' : 'Crear referente externo'}
          </button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_1.35fr]">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl text-ink">Ranking de referentes</h2>
          <p className="mt-2 text-sm text-stone-600">Cuentas con más registros y mayor saldo de recompensa dentro del filtro actual.</p>
          <div className="mt-5 space-y-3">
            {topAccounts.map((item) => (
              <div key={item.referrerId} className="rounded-2xl bg-sand px-4 py-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-ink">{item.referrerBusinessName}</p>
                    <p className="mt-1 text-xs uppercase tracking-[0.18em] text-stone-500">Código {item.code ?? 'sin activo'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-semibold text-ink">{item.rewardPointsAccumulated}</p>
                    <p className="text-xs text-stone-500">pts acumulados</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between text-sm text-stone-600">
                  <span>{item.totalReferrals} registros</span>
                  <span>{item.paidConversions} conversiones pagas</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl text-ink">Referentes y códigos</h2>
          <p className="mt-2 text-sm text-stone-600">Tabla resumida por referente: tipo, código activo, assets públicos, estado operativo y saldo de recompensa pendiente o liquidado.</p>
          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-left text-stone-500">
                  <th className="pb-3 pr-4 font-medium">Referente</th>
                  <th className="pb-3 pr-4 font-medium">Tipo</th>
                  <th className="pb-3 pr-4 font-medium">Código</th>
                  <th className="pb-3 pr-4 font-medium">Beneficio invitado</th>
                  <th className="pb-3 pr-4 font-medium">Saldo pendiente</th>
                  <th className="pb-3 pr-4 font-medium">Saldo liquidado</th>
                  <th className="pb-3 pr-4 font-medium">Canal</th>
                  <th className="pb-3 pr-4 font-medium">Último referido</th>
                  <th className="pb-3 pr-4 font-medium">Estado</th>
                  <th className="pb-3 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visibleAccounts.map((item) => (
                  <tr key={item.referrerId} className="border-b border-stone-100 align-top">
                    <td className="py-4 pr-4">
                      <div>
                        <p className="font-semibold text-stone-900">{item.referrerBusinessName}</p>
                        <p className="mt-1 text-xs text-stone-500">ID {item.referrerId}</p>
                        {item.email ? <p className="mt-1 text-xs text-stone-500">{item.email}</p> : null}
                      </div>
                    </td>
                    <td className="py-4 pr-4 text-stone-700">{referrerTypeLabel(item.referrerType)}</td>
                    <td className="py-4 pr-4 text-stone-700">{item.code ?? 'Sin código activo'}</td>
                    <td className="py-4 pr-4 font-semibold text-ink">{item.freeDays} días gratis</td>
                    <td className="py-4 pr-4 font-semibold text-ink">{item.rewardPointsPending} pts</td>
                    <td className="py-4 pr-4 font-semibold text-stone-700">{item.rewardPointsSettled} pts</td>
                    <td className="py-4 pr-4 text-stone-700">{item.email ?? item.phone ?? 'Sin canal cargado'}</td>
                    <td className="py-4 pr-4 text-stone-700">{formatDateTime(item.lastReferralAt)}</td>
                    <td className="py-4 pr-4"><span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700">{item.status}</span></td>
                    <td className="py-4 text-stone-700">
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700" onClick={() => copyAccountSummary(item)}>Copiar resumen</button>
                        <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700" onClick={() => void copyCommercialAssets(item)}>Copiar assets</button>
                        <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 disabled:opacity-50" disabled={workingReferrerId === item.referrerId || !item.email || !item.code} onClick={() => void runReferrerAction(item.referrerId, 'send-kit')}>
                          {workingReferrerId === item.referrerId ? 'Procesando...' : 'Enviar kit'}
                        </button>
                        <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 disabled:opacity-50" disabled={workingReferrerId === item.referrerId} onClick={() => void renewCode(item)}>Renovar código</button>
                        {item.status !== 'ACTIVE' ? <button type="button" className="rounded-2xl border border-emerald-300 px-3 py-2 text-xs font-semibold text-emerald-700 disabled:opacity-50" disabled={workingReferrerId === item.referrerId} onClick={() => void runReferrerAction(item.referrerId, 'activate')}>Activar</button> : null}
                        {item.status === 'ACTIVE' ? <button type="button" className="rounded-2xl border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-700 disabled:opacity-50" disabled={workingReferrerId === item.referrerId} onClick={() => void runReferrerAction(item.referrerId, 'pause')}>Pausar</button> : null}
                        {item.status !== 'ARCHIVED' ? <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 disabled:opacity-50" disabled={workingReferrerId === item.referrerId} onClick={() => void runReferrerAction(item.referrerId, 'archive')}>Archivar</button> : null}
                        <button type="button" className="rounded-2xl border border-copper px-3 py-2 text-xs font-semibold text-copper" onClick={() => void createManualAdjustment(item)}>Ajustar puntos</button>
                      </div>
                    </td>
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
            <option value="INITIAL">Trial 60 días</option>
            <option value="PROFESSIONAL">Pro</option>
            <option value="MULTI_BRANCH">Multi</option>
          </select>
          <select className="rounded-2xl border border-stone-300 px-4 py-3" value={filters.status} onChange={(event) => updateParams({ status: event.target.value })}>
            <option value="ALL">Todos los estados</option>
            <option value="PENDING">Pendiente</option>
            <option value="ACTIVE">Activo</option>
            <option value="POINTS_AWARDED">Convertido y acreditado</option>
            <option value="CONVERTED">Convertidos</option>
            <option value="CANCELLED">Cancelado</option>
            <option value="REJECTED">Rechazado</option>
          </select>
          <input className="rounded-2xl border border-stone-300 px-4 py-3" type="date" value={filters.from} onChange={(event) => updateParams({ from: event.target.value || null })} />
          <input className="rounded-2xl border border-stone-300 px-4 py-3" type="date" value={filters.to} onChange={(event) => updateParams({ to: event.target.value || null })} />
          <label className="flex items-center gap-3 rounded-2xl border border-stone-300 px-4 py-3 text-sm text-stone-700">
            <input type="checkbox" checked={filters.onlyPending} onChange={(event) => updateParams({ onlyPending: event.target.checked || null })} />
            Solo pendientes de activación
          </label>
          <label className="flex items-center gap-3 rounded-2xl border border-stone-300 px-4 py-3 text-sm text-stone-700">
            <input type="checkbox" checked={filters.onlyAwarded} onChange={(event) => updateParams({ onlyAwarded: event.target.checked || null })} />
            Solo convertidos y acreditados
          </label>
        </div>
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl text-ink">Auditoría de referidos</h2>
        <p className="mt-2 text-sm text-stone-600">Vista consolidada para auditar quién invitó a quién, qué FREE_DAYS recibió la cuenta invitada y cuántos puntos o créditos acumuló el referente.</p>
        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-stone-500">
                <th className="pb-3 pr-4 font-medium">Cuenta referente</th>
                <th className="pb-3 pr-4 font-medium">Código</th>
                <th className="pb-3 pr-4 font-medium">Cuenta invitada</th>
                <th className="pb-3 pr-4 font-medium">Beneficio</th>
                <th className="pb-3 pr-4 font-medium">Estado</th>
                <th className="pb-3 pr-4 font-medium">Registro</th>
                <th className="pb-3 pr-4 font-medium">Activación</th>
                <th className="pb-3 font-medium">Recompensa del referente</th>
              </tr>
            </thead>
            <tbody>
              {visibleAuditItems.map((item) => (
                <tr key={item.id} className="border-b border-stone-100 align-top">
                  <td className="py-4 pr-4 font-semibold text-stone-900">{item.referrerBusinessName}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.code}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.referredBusinessName}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.freeDays} días gratis</td>
                  <td className="py-4 pr-4"><span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700">{statusLabel(item.status)}</span></td>
                  <td className="py-4 pr-4 text-stone-700">{formatDateTime(item.registeredAt)}</td>
                  <td className="py-4 pr-4 text-stone-700">{formatDateTime(item.activatedAt)}</td>
                  <td className="py-4 text-stone-700">
                    <div className="space-y-2">
                      <div>{item.referrerAwardedPoints} pts · {formatDateTime(item.referrerPointsAwardedAt)}</div>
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
        <h2 className="font-display text-2xl text-ink">Ledger de recompensas del referente</h2>
        <p className="mt-2 text-sm text-stone-600">Beneficio para invitados: FREE_DAYS. Recompensa del referente: puntos o créditos auditables con estado pendiente, confirmado o liquidado manualmente.</p>
        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-stone-500">
                <th className="pb-3 pr-4 font-medium">Fecha</th>
                <th className="pb-3 pr-4 font-medium">Cuenta</th>
                <th className="pb-3 pr-4 font-medium">Tipo</th>
                <th className="pb-3 pr-4 font-medium">Evento</th>
                <th className="pb-3 pr-4 font-medium">Estado</th>
                <th className="pb-3 pr-4 font-medium">Puntos</th>
                <th className="pb-3 pr-4 font-medium">Código</th>
                <th className="pb-3 pr-4 font-medium">Detalle</th>
                <th className="pb-3 font-medium">Acción</th>
              </tr>
            </thead>
            <tbody>
              {visibleLedger.map((item) => (
                <tr key={item.id} className="border-b border-stone-100 align-top">
                  <td className="py-4 pr-4 text-stone-700">{formatDateTime(item.createdAt)}</td>
                  <td className="py-4 pr-4 font-semibold text-stone-900">{item.account?.businessName ?? item.referrer?.displayName ?? 'Sin cuenta asociada'}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.type}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.event ?? 'Manual'}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.status === 'SETTLED' ? 'Liquidado manualmente' : item.status === 'CONFIRMED' ? 'Pendiente de liquidación' : item.status}</td>
                  <td className="py-4 pr-4 font-semibold text-ink">{item.points}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.referral?.code ?? 'Sin código'}</td>
                  <td className="py-4 pr-4 text-stone-700">{item.reason ?? item.description ?? 'Sin descripción'}</td>
                  <td className="py-4 text-stone-700">
                    {item.type === 'REFERRER_REWARD' && item.status !== 'SETTLED' && item.status !== 'CANCELLED' ? (
                      <button
                        type="button"
                        className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 disabled:opacity-50"
                        disabled={settlingLedgerId === item.id}
                        onClick={() => settleLedger(item.id)}
                      >
                        {settlingLedgerId === item.id ? 'Liquidando...' : 'Marcar liquidado'}
                      </button>
                    ) : (
                      <span className="text-xs text-stone-500">Sin acción</span>
                    )}
                  </td>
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