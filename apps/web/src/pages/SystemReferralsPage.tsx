import { Copy, Link2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { buildRegisterPath, type AccountPlan } from '@barberos/shared';
import { QRCodeSVG } from 'qrcode.react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { buildMarketingSiteUrl, buildPublicReferralUrl, buildPublicWidgetUrl, marketingSiteOrigin } from '../lib/marketingSite';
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
  defaultBenefitCodeId: string | null;
  defaultBenefitCode: {
    id: string;
    code: string;
    status: string;
    storedStatus: string;
    maxUses: number | null;
    usedCount: number;
    remainingUses: number | null;
    startsAt: string | null;
    expiresAt: string | null;
    reason: string | null;
    isApplicableNow: boolean;
    template: {
      id: string;
      code: string;
      name: string;
      description: string | null;
      active: boolean;
      accessStatus: string;
      effectivePlan: AccountPlan | null;
      defaultDurationDays: number | null;
    };
  } | null;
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
  assignedBenefitCodesCount: number;
  assignedBenefitCodes: Array<{
    id: string;
    code: string;
    status: string;
    storedStatus: string;
    maxUses: number | null;
    usedCount: number;
    remainingUses: number | null;
    startsAt: string | null;
    expiresAt: string | null;
    reason: string | null;
    isApplicableNow: boolean;
    isDefault: boolean;
    template: {
      id: string;
      code: string;
      name: string;
      description: string | null;
      accessStatus: string;
      effectivePlan: AccountPlan | null;
      defaultDurationDays: number | null;
    };
  }>;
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

type SystemBenefitCode = {
  id: string;
  code: string;
  scope: string;
  status: string;
  storedStatus: string;
  maxUses: number | null;
  usedCount: number;
  remainingUses: number | null;
  startsAt: string | null;
  expiresAt: string | null;
  reason: string | null;
  isApplicableNow: boolean;
  assignedReferrer: {
    id: string;
    displayName: string;
    publicName: string | null;
    accountId: string | null;
    accountBusinessName: string | null;
  } | null;
  template: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    accessStatus: string;
    effectivePlan: AccountPlan | null;
    defaultDurationDays: number | null;
  };
};

type SystemBenefitTemplate = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  effectivePlan: AccountPlan | null;
  defaultDurationDays: number | null;
  active: boolean;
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

function referrerTypeCompactLabel(value: AdminReferralAccount['referrerType']) {
  switch (value) {
    case 'ACCOUNT':
      return 'Cuenta';
    case 'EXTERNAL':
      return 'Externo';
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

function referrerStatusTone(status: string) {
  switch (status) {
    case 'ACTIVE':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'PAUSED':
      return 'border-amber-200 bg-amber-50 text-amber-700';
    case 'ARCHIVED':
      return 'border-stone-200 bg-stone-100 text-stone-600';
    default:
      return 'border-stone-200 bg-stone-100 text-stone-700';
  }
}

function getReferralPublicUrl(item: Pick<AdminReferralAccount, 'publicLink' | 'publicPath' | 'code'>) {
  const normalizePublicUrl = (value: string) => {
    const url = new URL(value, `${marketingSiteOrigin}/`);

    if (url.hostname === 'barberos.fashion' || url.hostname.endsWith('.barberos.fashion')) {
      const target = new URL(marketingSiteOrigin);
      url.protocol = target.protocol;
      url.host = target.host;
    }

    return url.toString();
  };

  if (item.publicLink?.trim()) {
    return normalizePublicUrl(item.publicLink.trim());
  }

  if (item.publicPath?.trim()) {
    return normalizePublicUrl(item.publicPath.trim());
  }

  if (item.code?.trim()) {
    return buildPublicReferralUrl(item.code);
  }

  return '';
}

function getReferralWidgetUrl(item: Pick<AdminReferralAccount, 'code'>) {
  if (!item.code?.trim()) {
    return '';
  }

  return buildPublicWidgetUrl(item.code);
}

function getReferralWidgetSnippet(item: Pick<AdminReferralAccount, 'code'>) {
  const widgetUrl = getReferralWidgetUrl(item);
  if (!widgetUrl) {
    return '';
  }

  return `<iframe src="${widgetUrl}" width="100%" height="220" style="border:0;border-radius:12px" loading="lazy"></iframe>`;
}

function getBenefitShareUrl(referrer: Pick<AdminReferralAccount, 'code'>, benefitCode: Pick<SystemBenefitCode, 'code' | 'template'> | AdminReferralAccount['assignedBenefitCodes'][number]) {
  const path = buildRegisterPath({
    plan: benefitCode.template.effectivePlan ?? 'PROFESSIONAL',
    referralCode: referrer.code ?? undefined,
    benefitCode: benefitCode.code,
  });

  return buildMarketingSiteUrl(path);
}

async function loadBenefitCatalogData() {
  const [templatesResponse, codesResponse] = await Promise.all([
    api.get('/system/benefits/templates'),
    api.get('/system/benefits/codes'),
  ]);

  return {
    templates: templatesResponse.data.items as SystemBenefitTemplate[],
    codes: codesResponse.data.items as SystemBenefitCode[],
  };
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
  const [benefitTemplates, setBenefitTemplates] = useState<SystemBenefitTemplate[]>([]);
  const [benefitCodesCatalog, setBenefitCodesCatalog] = useState<SystemBenefitCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [accountsPage, setAccountsPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [activatingAccountId, setActivatingAccountId] = useState<string | null>(null);
  const [settlingLedgerId, setSettlingLedgerId] = useState<string | null>(null);
  const [workingReferrerId, setWorkingReferrerId] = useState<string | null>(null);
  const [assigningBenefitCodeId, setAssigningBenefitCodeId] = useState<string | null>(null);
  const [creatingBenefitCode, setCreatingBenefitCode] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [detailReferrerId, setDetailReferrerId] = useState<string | null>(null);
  const [creatingReferrer, setCreatingReferrer] = useState(false);
  const [selectedBenefitCodeId, setSelectedBenefitCodeId] = useState('');
  const [createBenefitForm, setCreateBenefitForm] = useState({
    templateId: '',
    code: '',
    maxUses: '',
    reason: '',
  });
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
  const tabParam = searchParams.get('tab');
  const activeTab = tabParam === 'referrals' || tabParam === 'ledger' ? tabParam : 'referrers';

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

  useEffect(() => {
    let cancelled = false;

    void loadBenefitCatalogData().then((data) => {
      if (cancelled) {
        return;
      }

      setBenefitTemplates(data.templates);
      setBenefitCodesCatalog(data.codes);
      setCreateBenefitForm((current) => ({
        ...current,
        templateId: current.templateId || data.templates[0]?.id || '',
      }));
    });

    return () => {
      cancelled = true;
    };
  }, []);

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

  async function refreshBenefitCatalog() {
    const data = await loadBenefitCatalogData();
    setBenefitTemplates(data.templates);
    setBenefitCodesCatalog(data.codes);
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

  async function copyReferralCode(item: AdminReferralAccount) {
    if (!item.code) {
      return;
    }

    await navigator.clipboard.writeText(item.code);
  }

  async function copyReferralLink(item: AdminReferralAccount) {
    const publicReferralUrl = getReferralPublicUrl(item);
    if (!publicReferralUrl) {
      return;
    }

    await navigator.clipboard.writeText(publicReferralUrl);
  }

  async function copyWidgetSnippet(item: AdminReferralAccount) {
    const widgetSnippet = getReferralWidgetSnippet(item);
    if (!widgetSnippet) {
      return;
    }

    await navigator.clipboard.writeText(widgetSnippet);
  }

  async function copyBenefitCode(value: string) {
    await navigator.clipboard.writeText(value);
  }

  async function copyBenefitLink(item: AdminReferralAccount, benefitCode: AdminReferralAccount['assignedBenefitCodes'][number]) {
    await navigator.clipboard.writeText(getBenefitShareUrl(item, benefitCode));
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
      setCreateModalOpen(false);
      await refreshData();
    } finally {
      setCreatingReferrer(false);
    }
  }

  async function renewCode(item: AdminReferralAccount) {
    const confirmed = window.confirm(`Vas a renovar el código de ${item.referrerBusinessName}. ¿Querés continuar?`);
    if (!confirmed) {
      return;
    }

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
  const detailReferrer = useMemo(() => visibleAccounts.find((item) => item.referrerId === detailReferrerId) ?? null, [detailReferrerId, visibleAccounts]);
  const detailReferrerPublicUrl = detailReferrer ? getReferralPublicUrl(detailReferrer) : '';
  const detailReferrerWidgetSnippet = detailReferrer ? getReferralWidgetSnippet(detailReferrer) : '';
  const detailLedger = useMemo(() => visibleLedger.filter((item) => item.referrer?.id === detailReferrerId).slice(0, 5), [detailReferrerId, visibleLedger]);
  const assignableBenefitCodes = useMemo(() => benefitCodesCatalog.filter((item) => !item.assignedReferrer || item.assignedReferrer.id === detailReferrerId), [benefitCodesCatalog, detailReferrerId]);

  async function toggleReferrerStatus(item: AdminReferralAccount) {
    await runReferrerAction(item.referrerId, item.status === 'ACTIVE' ? 'pause' : 'activate');
  }

  async function archiveReferrer(item: AdminReferralAccount) {
    const confirmed = window.confirm(`Vas a archivar a ${item.referrerBusinessName}. ¿Querés continuar?`);
    if (!confirmed) {
      return;
    }

    await runReferrerAction(item.referrerId, 'archive');
  }

  async function sendKit(item: AdminReferralAccount) {
    if (!item.email || !item.code) {
      return;
    }

    await runReferrerAction(item.referrerId, 'send-kit');
  }

  async function assignExistingBenefitCode(item: AdminReferralAccount) {
    if (!selectedBenefitCodeId) {
      return;
    }

    try {
      setAssigningBenefitCodeId(item.referrerId);
      await api.post(`/admin/referrals/referrers/${item.referrerId}/benefit-codes`, {
        benefitCodeId: selectedBenefitCodeId,
      });
      setSelectedBenefitCodeId('');
      await Promise.all([refreshData(), refreshBenefitCatalog()]);
    } finally {
      setAssigningBenefitCodeId(null);
    }
  }

  async function createAndAssignBenefitCode(item: AdminReferralAccount) {
    if (!createBenefitForm.templateId || !createBenefitForm.code.trim()) {
      return;
    }

    try {
      setCreatingBenefitCode(true);
      const created = await api.post('/system/benefits/codes', {
        benefitTemplateId: createBenefitForm.templateId,
        code: createBenefitForm.code.trim(),
        scope: 'PARTNER',
        status: 'ACTIVE',
        maxUses: createBenefitForm.maxUses.trim() ? Number(createBenefitForm.maxUses) : null,
        reason: createBenefitForm.reason.trim() || null,
      });
      await api.post(`/admin/referrals/referrers/${item.referrerId}/benefit-codes`, {
        benefitCodeId: created.data.id,
      });
      setCreateBenefitForm((current) => ({
        ...current,
        code: '',
        maxUses: '',
        reason: '',
      }));
      await Promise.all([refreshData(), refreshBenefitCatalog()]);
    } finally {
      setCreatingBenefitCode(false);
    }
  }

  async function unassignBenefitCode(item: AdminReferralAccount, benefitCodeId: string) {
    try {
      setAssigningBenefitCodeId(item.referrerId);
      await api.delete(`/admin/referrals/referrers/${item.referrerId}/benefit-codes/${benefitCodeId}`);
      await Promise.all([refreshData(), refreshBenefitCatalog()]);
    } finally {
      setAssigningBenefitCodeId(null);
    }
  }

  async function setDefaultBenefitCode(item: AdminReferralAccount, benefitCodeId: string) {
    try {
      setAssigningBenefitCodeId(item.referrerId);
      await api.patch(`/system/referrals/referrers/${item.referrerId}/default-benefit-code`, {
        benefitCodeId,
      });
      await refreshData();
    } finally {
      setAssigningBenefitCodeId(null);
    }
  }

  async function clearDefaultBenefitCode(item: AdminReferralAccount) {
    try {
      setAssigningBenefitCodeId(item.referrerId);
      await api.delete(`/system/referrals/referrers/${item.referrerId}/default-benefit-code`);
      await refreshData();
    } finally {
      setAssigningBenefitCodeId(null);
    }
  }

  if (loading) {
    return <div className="text-stone-500">Cargando sistema de referentes...</div>;
  }

  if (!summary) {
    return <div className="text-stone-500">No pudimos cargar el sistema de referentes.</div>;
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
      <SystemBreadcrumb items={['Superadmin', 'Operación', 'Referentes y referidos']} />
      <SystemPageHeader title="Referentes y referidos" description="Mesa operativa global de Superadmin. Separá la administración de referentes y códigos de invitación de la auditoría de cuentas referidas, conversiones y recompensas." />
      <div className="flex flex-wrap gap-3">
        <Link to="/app/sistema/dashboard/referidos" className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:border-stone-400 hover:bg-stone-50">
          Ver estadísticas globales
        </Link>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => updateParams({ tab: 'referrers' })}
          className={activeTab === 'referrers'
            ? 'rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white'
            : 'rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700'}
        >
          Referentes
        </button>
        <button
          type="button"
          onClick={() => updateParams({ tab: 'referrals' })}
          className={activeTab === 'referrals'
            ? 'rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white'
            : 'rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700'}
        >
          Referidos
        </button>
        <button
          type="button"
          onClick={() => updateParams({ tab: 'ledger' })}
          className={activeTab === 'ledger'
            ? 'rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white'
            : 'rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700'}
        >
          Recompensas
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        {metricCards.map((card) => (
          <div key={card.label} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{card.label}</p>
            <p className="mt-3 font-display text-3xl text-ink">{card.value}</p>
          </div>
        ))}
      </div>

      {activeTab === 'referrers' ? (
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div>
          <h2 className="font-display text-2xl text-ink">Gestión de referentes</h2>
          <p className="mt-2 text-sm text-stone-600">Administración global de referentes internos y externos, códigos de invitación, assets, BenefitCodes asignados y beneficio por defecto.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl bg-stone-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-black" onClick={() => setCreateModalOpen(true)}>
                Nuevo referente
              </button>
            </div>
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-left text-stone-500">
                  <th className="pb-3 pr-4 font-medium">Referente</th>
                  <th className="pb-3 pr-4 font-medium">Código</th>
                  <th className="pb-3 pr-4 font-medium">Beneficio invitado</th>
                  <th className="hidden pb-3 pr-4 font-medium md:table-cell">Recompensa</th>
                  <th className="hidden pb-3 pr-4 font-medium xl:table-cell">Conversión</th>
                  <th className="pb-3 pr-4 font-medium">Estado</th>
                  <th className="pb-3 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visibleAccounts.map((item) => (
                  <tr key={item.referrerId} className="border-b border-stone-100 align-middle">
                    <td className="py-4 pr-4">
                      <div>
                        <p className="font-semibold text-stone-900">{item.referrerBusinessName}</p>
                        <p className="mt-1 text-xs text-stone-500">{referrerTypeCompactLabel(item.referrerType)}{item.email ? ` · ${item.email}` : item.phone ? ` · ${item.phone}` : ''}</p>
                      </div>
                    </td>
                    <td className="py-4 pr-4 text-stone-700">
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-semibold uppercase tracking-[0.08em] text-stone-700">{item.code ?? 'Sin código'}</span>
                        <button type="button" title="Copiar código" aria-label="Copiar código" disabled={!item.code} onClick={() => void copyReferralCode(item)} className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-600 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50">
                          <Copy size={14} />
                        </button>
                      </div>
                    </td>
                    <td className="py-4 pr-4 font-semibold text-ink">{item.freeDays} días gratis</td>
                    <td className="hidden py-4 pr-4 text-stone-700 md:table-cell">{item.rewardPointsPending} pend. / {item.rewardPointsSettled} liq.</td>
                    <td className="hidden py-4 pr-4 text-stone-700 xl:table-cell">{item.totalReferrals} reg. / {item.paidConversions} pagos</td>
                    <td className="py-4 pr-4"><span className={`rounded-full border px-3 py-1 text-xs font-semibold ${referrerStatusTone(item.status)}`}>{statusLabel(item.status)}</span></td>
                    <td className="py-4 text-stone-700">
                      <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                        <button type="button" className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50" onClick={() => setDetailReferrerId(item.referrerId)}>
                          Ver
                        </button>
                        <button type="button" title="Copiar link" aria-label="Copiar link" className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50" onClick={() => void copyReferralLink(item)}>
                          <Link2 size={14} />
                          <span className="hidden sm:inline">Copiar link</span>
                        </button>
                        <button type="button" disabled={workingReferrerId === item.referrerId || !item.email || !item.code} title={!item.email ? 'Falta email para enviar el kit' : undefined} className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void sendKit(item)}>
                          Enviar kit
                        </button>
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
          ) : null}

      {createModalOpen ? (
        <div className="fixed inset-0 z-20 grid place-items-center bg-black/35 p-6">
          <div className="w-full max-w-5xl rounded-[2rem] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Nuevo referente</p>
                <h2 className="mt-2 font-display text-3xl text-ink">Alta y kit comercial</h2>
                <p className="mt-2 max-w-3xl text-sm text-stone-600">Creá referentes externos sin cuenta cliente, definí su código sugerido y dejá listo el material comercial para QR, link público y widget embebible.</p>
              </div>
              <button type="button" aria-label="Cerrar alta de referente" className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-stone-200 text-stone-600 transition hover:bg-stone-50" onClick={() => setCreateModalOpen(false)}>
                <X size={18} />
              </button>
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
            <div className="mt-4 flex flex-wrap justify-end gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-50" onClick={() => setCreateModalOpen(false)}>
                Cancelar
              </button>
              <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" disabled={creatingReferrer || !createForm.displayName.trim()} onClick={() => void createExternalReferrer()}>
                {creatingReferrer ? 'Creando referente...' : 'Crear referente'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {activeTab === 'referrers' && detailReferrer ? (
        <div className="fixed inset-0 z-20 flex items-stretch justify-end bg-black/35">
          <div className="h-full w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Ver / editar</p>
                <h2 className="mt-2 font-display text-3xl text-ink">{detailReferrer.referrerBusinessName}</h2>
                <p className="mt-2 text-sm text-stone-600">Detalle operativo, assets y administración del referente.</p>
              </div>
              <button type="button" aria-label="Cerrar detalle" className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-stone-200 text-stone-600 transition hover:bg-stone-50" onClick={() => setDetailReferrerId(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="mt-6 space-y-6">
              <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                <h3 className="font-semibold text-ink">Datos</h3>
                <p className="mt-1 text-xs text-stone-500">Campos de solo lectura en esta etapa. La edición queda preparada para un endpoint de actualización.</p>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <div><p className="text-xs uppercase tracking-[0.18em] text-stone-500">Nombre público</p><p className="mt-1 text-sm text-stone-900">{detailReferrer.referrerPublicName || 'Sin nombre público'}</p></div>
                  <div><p className="text-xs uppercase tracking-[0.18em] text-stone-500">Tipo</p><p className="mt-1 text-sm text-stone-900">{referrerTypeLabel(detailReferrer.referrerType)}</p></div>
                  <div><p className="text-xs uppercase tracking-[0.18em] text-stone-500">Email</p><p className="mt-1 text-sm text-stone-900">{detailReferrer.email || 'Sin email'}</p></div>
                  <div><p className="text-xs uppercase tracking-[0.18em] text-stone-500">Teléfono</p><p className="mt-1 text-sm text-stone-900">{detailReferrer.phone || 'Sin teléfono'}</p></div>
                  <div><p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado</p><p className="mt-1 text-sm text-stone-900">{statusLabel(detailReferrer.status)}</p></div>
                  <div><p className="text-xs uppercase tracking-[0.18em] text-stone-500">ID técnico / legacy</p><p className="mt-1 break-all text-sm text-stone-900">{detailReferrer.referrerId}</p></div>
                  <div className="md:col-span-2"><p className="text-xs uppercase tracking-[0.18em] text-stone-500">Notas internas</p><p className="mt-1 text-sm text-stone-900">{detailReferrer.notes || 'Sin notas cargadas'}</p></div>
                </div>
              </section>

              <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                <h3 className="font-semibold text-ink">Código y assets</h3>
                <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto]">
                  <div className="space-y-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Código activo</p>
                      <div className="mt-1 flex items-start gap-2">
                        <p className="min-w-0 flex-1 text-sm font-semibold text-stone-900">{detailReferrer.code || 'Sin código activo'}</p>
                        <button type="button" title="Copiar código" aria-label="Copiar código" className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-stone-300 text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50" disabled={!detailReferrer.code} onClick={() => void copyReferralCode(detailReferrer)}>
                          <Copy size={14} />
                        </button>
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Link público</p>
                        {detailReferrerPublicUrl ? <a href={detailReferrerPublicUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-copper transition hover:text-ink">Abrir link público</a> : null}
                      </div>
                      <div className="mt-1 flex items-start gap-2">
                        <p className="min-w-0 flex-1 break-all text-sm text-stone-900">{detailReferrerPublicUrl || 'Sin link público disponible'}</p>
                        <button type="button" title="Copiar link público" aria-label="Copiar link público" className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-stone-300 text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50" disabled={!detailReferrerPublicUrl} onClick={() => void copyReferralLink(detailReferrer)}>
                          <Copy size={14} />
                        </button>
                      </div>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Widget iframe</p>
                      <div className="mt-1 flex items-start gap-2">
                        <p className="min-w-0 flex-1 break-all text-sm text-stone-900">{detailReferrerWidgetSnippet || 'Sin widget disponible'}</p>
                        <button type="button" title="Copiar iframe" aria-label="Copiar iframe" className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-stone-300 text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50" disabled={!detailReferrerWidgetSnippet} onClick={() => void copyWidgetSnippet(detailReferrer)}>
                          <Copy size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    {detailReferrer.code && detailReferrerPublicUrl ? (
                      <div data-testid="referral-qr" data-qr-value={detailReferrerPublicUrl} className="flex flex-col items-center gap-2 rounded-2xl border border-stone-200 bg-white p-3">
                        <QRCodeSVG value={detailReferrerPublicUrl} size={128} level="M" includeMargin />
                        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-stone-900">{detailReferrer.code}</p>
                      </div>
                    ) : (
                      <div className="grid h-32 w-32 place-items-center rounded-2xl border border-dashed border-stone-300 px-3 text-center text-xs text-stone-500">No hay QR disponible para este referente.</div>
                    )}
                  </div>
                </div>
              </section>

              <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-ink">Beneficios comerciales</h3>
                    <p className="mt-1 text-xs text-stone-500">Superadmin puede asociar BenefitCodes existentes o crear uno nuevo desde un template ya definido. El referente sólo ve y comparte estos códigos.</p>
                  </div>
                  <div className="rounded-2xl border border-stone-200 bg-sand px-3 py-2 text-sm text-stone-700">
                    {detailReferrer.assignedBenefitCodesCount} asignados
                  </div>
                </div>

                <div className="mt-4 rounded-2xl border border-copper/20 bg-copper/5 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-copper">Beneficio por defecto del código de invitación</p>
                  <p className="mt-2 text-sm text-stone-700">Si una cuenta se registra usando sólo el código de invitación de este referente, se aplicará este beneficio comercial automáticamente. Si además viene un código promocional explícito, se usará el código promocional.</p>
                  {detailReferrer.defaultBenefitCode ? (
                    <div className="mt-3 rounded-2xl border border-stone-200 bg-white p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-stone-900">{detailReferrer.defaultBenefitCode.template.name}</p>
                          <p className="mt-1 text-sm text-stone-600">{detailReferrer.defaultBenefitCode.code} · {detailReferrer.defaultBenefitCode.template.defaultDurationDays ? `${detailReferrer.defaultBenefitCode.template.defaultDurationDays} días por default.` : 'Duración definida por el template.'}</p>
                        </div>
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Por defecto</span>
                      </div>
                    </div>
                  ) : detailReferrer.freeDays > 0 ? (
                    <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                      Fallback legacy activo: {detailReferrer.freeDays} días gratis.
                    </div>
                  ) : (
                    <div className="mt-3 rounded-2xl border border-dashed border-stone-300 bg-white p-4 text-sm text-stone-600">
                      Este referente no tiene beneficio automático por defecto.
                    </div>
                  )}
                  {detailReferrer.defaultBenefitCode && detailReferrer.freeDays > 0 ? (
                    <p className="mt-3 text-xs text-stone-500">Fallback legacy activo: {detailReferrer.freeDays} días gratis.</p>
                  ) : null}
                </div>

                {detailReferrer.assignedBenefitCodes.length > 0 ? (
                  <div className="mt-4 space-y-3">
                    {detailReferrer.assignedBenefitCodes.map((benefitCode) => (
                      <div key={benefitCode.id} className="rounded-2xl border border-stone-200 bg-sand/40 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-xs uppercase tracking-[0.18em] text-copper">BenefitCode</p>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <p className="text-lg font-semibold text-stone-900">{benefitCode.code}</p>
                              {benefitCode.isDefault ? <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Por defecto</span> : null}
                            </div>
                            <p className="mt-1 text-sm text-stone-700">{benefitCode.template.name}</p>
                          </div>
                          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${benefitCode.isApplicableNow ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
                            {benefitCode.isApplicableNow ? 'Aplicable ahora' : benefitCode.status}
                          </span>
                        </div>
                        <div className="mt-3 grid gap-3 md:grid-cols-3">
                          <div><p className="text-xs uppercase tracking-[0.18em] text-stone-500">Usos</p><p className="mt-1 text-sm text-stone-900">{benefitCode.usedCount}{benefitCode.maxUses === null ? ' / sin tope' : ` / ${benefitCode.maxUses}`}</p></div>
                          <div><p className="text-xs uppercase tracking-[0.18em] text-stone-500">Restantes</p><p className="mt-1 text-sm text-stone-900">{benefitCode.remainingUses === null ? 'Sin límite' : benefitCode.remainingUses}</p></div>
                          <div><p className="text-xs uppercase tracking-[0.18em] text-stone-500">Plan efectivo</p><p className="mt-1 text-sm text-stone-900">{benefitCode.template.effectivePlan ?? 'Sin override'}</p></div>
                        </div>
                        <div className="mt-3 rounded-2xl border border-stone-200 bg-white p-3">
                          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Link comercial</p>
                          <p className="mt-1 break-all text-sm text-stone-900">{getBenefitShareUrl(detailReferrer, benefitCode)}</p>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50" onClick={() => void copyBenefitCode(benefitCode.code)}>Copiar BenefitCode</button>
                          <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50" onClick={() => void copyBenefitLink(detailReferrer, benefitCode)}>Copiar link comercial</button>
                          {benefitCode.isDefault ? (
                            <button type="button" disabled={assigningBenefitCodeId === detailReferrer.referrerId} className="rounded-2xl border border-copper px-3 py-2 text-sm font-semibold text-copper transition hover:bg-copper/5 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void clearDefaultBenefitCode(detailReferrer)}>Quitar por defecto</button>
                          ) : (
                            <button type="button" disabled={assigningBenefitCodeId === detailReferrer.referrerId} className="rounded-2xl border border-copper px-3 py-2 text-sm font-semibold text-copper transition hover:bg-copper/5 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void setDefaultBenefitCode(detailReferrer, benefitCode.id)}>Usar por defecto</button>
                          )}
                          <button type="button" disabled={assigningBenefitCodeId === detailReferrer.referrerId} className="rounded-2xl border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void unassignBenefitCode(detailReferrer, benefitCode.id)}>Quitar</button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-sand p-4 text-sm text-stone-600">
                    Este referente todavía no tiene BenefitCodes comerciales asignados.
                  </div>
                )}

                <div className="mt-5 grid gap-4 xl:grid-cols-2">
                  <div className="rounded-2xl border border-stone-200 bg-sand/50 p-4">
                    <p className="text-sm font-semibold text-stone-900">Asignar BenefitCode existente</p>
                    <p className="mt-1 text-xs text-stone-500">Sólo aparecen códigos libres o ya asociados a este mismo referente.</p>
                    <select className="mt-3 w-full rounded-2xl border border-stone-300 px-4 py-3" value={selectedBenefitCodeId} onChange={(event) => setSelectedBenefitCodeId(event.target.value)}>
                      <option value="">Seleccionar BenefitCode</option>
                      {assignableBenefitCodes.map((benefitCode) => (
                        <option key={benefitCode.id} value={benefitCode.id}>{benefitCode.code} · {benefitCode.template.name}</option>
                      ))}
                    </select>
                    <button type="button" disabled={!selectedBenefitCodeId || assigningBenefitCodeId === detailReferrer.referrerId} className="mt-3 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void assignExistingBenefitCode(detailReferrer)}>
                      Asignar código existente
                    </button>
                  </div>

                  <div className="rounded-2xl border border-stone-200 bg-sand/50 p-4">
                    <p className="text-sm font-semibold text-stone-900">Crear y asignar nuevo BenefitCode</p>
                    <p className="mt-1 text-xs text-stone-500">Se crea sobre un template existente. El referente no puede alterar plan, duración ni reglas del beneficio.</p>
                    <div className="mt-3 grid gap-3">
                      <select className="rounded-2xl border border-stone-300 px-4 py-3" value={createBenefitForm.templateId} onChange={(event) => setCreateBenefitForm((current) => ({ ...current, templateId: event.target.value }))}>
                        <option value="">Seleccionar template</option>
                        {benefitTemplates.map((template) => (
                          <option key={template.id} value={template.id}>{template.name} · {template.code}</option>
                        ))}
                      </select>
                      <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Código comercial" value={createBenefitForm.code} onChange={(event) => setCreateBenefitForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))} />
                      <input className="rounded-2xl border border-stone-300 px-4 py-3" type="number" min="1" placeholder="Máximo de usos opcional" value={createBenefitForm.maxUses} onChange={(event) => setCreateBenefitForm((current) => ({ ...current, maxUses: event.target.value }))} />
                      <input className="rounded-2xl border border-stone-300 px-4 py-3" placeholder="Motivo interno" value={createBenefitForm.reason} onChange={(event) => setCreateBenefitForm((current) => ({ ...current, reason: event.target.value }))} />
                    </div>
                    <button type="button" disabled={!createBenefitForm.templateId || !createBenefitForm.code.trim() || creatingBenefitCode} className="mt-3 rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void createAndAssignBenefitCode(detailReferrer)}>
                      {creatingBenefitCode ? 'Creando código...' : 'Crear y asignar'}
                    </button>
                  </div>
                </div>
              </section>

              <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                <h3 className="font-semibold text-ink">Recompensas</h3>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <div><p className="text-xs uppercase tracking-[0.18em] text-stone-500">Saldo pendiente</p><p className="mt-1 text-sm text-stone-900">{detailReferrer.rewardPointsPending} pts</p></div>
                  <div><p className="text-xs uppercase tracking-[0.18em] text-stone-500">Saldo liquidado</p><p className="mt-1 text-sm text-stone-900">{detailReferrer.rewardPointsSettled} pts</p></div>
                </div>
                <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Últimos movimientos</p>
                  <div className="mt-3 space-y-2">
                    {detailLedger.length > 0 ? detailLedger.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-4 text-sm text-stone-700">
                        <span>{item.reason ?? item.description ?? item.event ?? item.type}</span>
                        <span className="font-semibold text-stone-900">{item.points} pts</span>
                      </div>
                    )) : <p className="text-sm text-stone-500">Sin movimientos cargados para este referente dentro del filtro actual.</p>}
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className="rounded-2xl border border-copper px-3 py-2 text-sm font-semibold text-copper transition hover:bg-copper/5" onClick={() => void createManualAdjustment(detailReferrer)}>Ajustar puntos</button>
                  {detailLedger.find((item) => item.type === 'REFERRER_REWARD' && item.status !== 'SETTLED' && item.status !== 'CANCELLED') ? (
                    <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50" onClick={() => void settleLedger(detailLedger.find((item) => item.type === 'REFERRER_REWARD' && item.status !== 'SETTLED' && item.status !== 'CANCELLED')?.id ?? '')}>
                      Marcar liquidado
                    </button>
                  ) : null}
                </div>
              </section>

              <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                <h3 className="font-semibold text-ink">Administración</h3>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" disabled={workingReferrerId === detailReferrer.referrerId || !detailReferrer.email || !detailReferrer.code} title={!detailReferrer.email ? 'Falta email para enviar el kit' : undefined} className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void sendKit(detailReferrer)}>Enviar kit</button>
                  <button type="button" disabled={workingReferrerId === detailReferrer.referrerId} className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void renewCode(detailReferrer)}>Renovar código</button>
                  <button type="button" disabled={workingReferrerId === detailReferrer.referrerId} className="rounded-2xl border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void toggleReferrerStatus(detailReferrer)}>{detailReferrer.status === 'ACTIVE' ? 'Pausar' : 'Activar'}</button>
                  <button type="button" disabled={workingReferrerId === detailReferrer.referrerId || detailReferrer.status === 'ARCHIVED'} className="rounded-2xl border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void archiveReferrer(detailReferrer)}>Archivar</button>
                </div>
              </section>
            </div>
          </div>
        </div>
      ) : null}

      {activeTab === 'referrals' ? (
      <>
      <div className="rounded-3xl border border-copper/20 bg-copper/5 p-6 shadow-sm">
        <p className="text-xs uppercase tracking-[0.22em] text-copper">Cuentas invitadas</p>
        <h2 className="mt-3 font-display text-2xl text-ink">Referidos y conversiones</h2>
        <p className="mt-2 max-w-3xl text-sm text-stone-700">Auditoría global de cuentas o personas invitadas: referente asociado, código usado, estado, conversión, fecha y recompensa generada.</p>
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl text-ink">Filtros de cuentas invitadas</h2>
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
        <h2 className="font-display text-2xl text-ink">Cuentas invitadas y conversiones</h2>
        <p className="mt-2 text-sm text-stone-600">Vista consolidada para auditar quién invitó a quién, qué beneficio recibió la cuenta invitada y cuánta recompensa generó para el referente.</p>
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
            <span>Página {auditPagination.page} de {auditPagination.totalPages}. {auditPagination.total} cuentas invitadas filtradas.</span>
            <div className="flex gap-2">
              <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 disabled:opacity-50" disabled={auditPagination.page <= 1} onClick={() => setAuditPage((current) => Math.max(1, current - 1))}>Anterior</button>
              <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 disabled:opacity-50" disabled={auditPagination.page >= auditPagination.totalPages} onClick={() => setAuditPage((current) => current + 1)}>Siguiente</button>
            </div>
          </div>
        ) : null}
      </div>

      </>
      ) : null}

      {activeTab === 'ledger' ? (
      <>
      <div className="rounded-3xl border border-copper/20 bg-copper/5 p-6 shadow-sm">
        <p className="text-xs uppercase tracking-[0.22em] text-copper">Recompensas</p>
        <h2 className="mt-3 font-display text-2xl text-ink">Movimientos auditables del programa</h2>
        <p className="mt-2 max-w-3xl text-sm text-stone-700">Superadmin audita y liquida aquí las recompensas de referentes. Esta vista consolida puntos, eventos y estados de liquidación fuera de la operación de altas y conversiones.</p>
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl text-ink">Recompensas del referente</h2>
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
      </>
      ) : null}
    </div>
  );
}