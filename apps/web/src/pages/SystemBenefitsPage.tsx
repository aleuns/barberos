import { normalizeBenefitCode } from '@barberos/shared';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { buildMarketingSiteUrl } from '../lib/marketingSite';
import { SystemBreadcrumb, SystemPageHeader, formatDateTime, toneClass } from './SystemShared';

type AccessStatus = 'TRIAL' | 'ACTIVE' | 'GRACE_PERIOD';
type AccountPlan = 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
type BenefitCodeScope = 'SUPERADMIN' | 'CAMPAIGN' | 'PARTNER' | 'INTERNAL';
type BenefitCodeStatus = 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'REVOKED';

type BenefitTemplate = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  kind: 'ACCESS_OVERLAY';
  active: boolean;
  accessStatus: AccessStatus;
  effectivePlan: AccountPlan | null;
  allowsPermanent: boolean;
  defaultDurationDays: number | null;
  activeCodesCount: number;
  appliedAssignmentsCount: number;
  createdAt: string;
  updatedAt: string;
};

type BenefitAccountSearchItem = {
  id: string;
  businessName: string;
  plan: AccountPlan;
  isActive: boolean;
  owner: {
    id: string;
    nombre: string;
    apellido: string;
    email: string;
  } | null;
};

type BenefitActor = {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
};

type BenefitAssignment = {
  id: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  note: string | null;
  reason?: string | null;
  startsAt: string;
  endsAt: string | null;
  permanent: boolean;
  isApplicableNow?: boolean;
  grantedByUserId?: string;
  grantedByUser?: BenefitActor | null;
  revokedAt?: string | null;
  revokedByUserId?: string | null;
  revokedByUser?: BenefitActor | null;
  revokeReason: string | null;
  template: {
    id: string;
    code: string;
    name: string;
    accessStatus: AccessStatus;
    effectivePlan: AccountPlan | null;
    allowsPermanent: boolean;
  };
  benefitCode?: {
    id: string;
    code: string;
    scope: BenefitCodeScope;
    status: BenefitCodeStatus;
    maxUses: number | null;
    usedCount: number;
    startsAt: string | null;
    expiresAt: string | null;
    reason: string | null;
    isApplicableNow?: boolean;
    createdAt: string;
    updatedAt: string;
  } | null;
  account: {
    id: string;
    businessName: string;
    plan: AccountPlan;
    isActive: boolean;
    owner: {
      id: string;
      nombre: string;
      apellido: string;
      email: string;
    } | null;
  };
  accessOverlay: {
    id: string;
    status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
    displayName: string;
    reasonCode: string;
    accessStatus: AccessStatus;
    effectivePlan: AccountPlan | null;
    startsAt: string;
    endsAt: string | null;
    permanent: boolean;
    isApplicableNow?: boolean;
    revokedAt?: string | null;
  } | null;
};

type AssignmentsResponse = {
  items: BenefitAssignment[];
  summary: {
    total: number;
    active: number;
    revoked: number;
    expired: number;
  };
};

type BenefitCode = {
  id: string;
  code: string;
  scope: BenefitCodeScope;
  status: BenefitCodeStatus;
  storedStatus?: BenefitCodeStatus;
  maxUses: number | null;
  usedCount: number;
  remainingUses: number | null;
  startsAt: string | null;
  expiresAt: string | null;
  createdByUserId: string | null;
  reason: string | null;
  metadataJson: unknown;
  isApplicableNow: boolean;
  template: BenefitTemplate;
  createdAt: string;
  updatedAt: string;
};

type BenefitCodesResponse = {
  items: BenefitCode[];
  summary: {
    total: number;
    active: number;
    inactive: number;
    expired: number;
    revoked: number;
  };
};

function planLabel(plan: AccountPlan | null) {
  switch (plan) {
    case 'INITIAL':
      return 'Inicial';
    case 'PROFESSIONAL':
      return 'Profesional';
    case 'MULTI_BRANCH':
      return 'Multi Sucursal';
    default:
      return 'Sin cambio';
  }
}

function accessStatusLabel(status: AccessStatus) {
  switch (status) {
    case 'TRIAL':
      return 'Trial';
    case 'GRACE_PERIOD':
      return 'Gracia';
    case 'ACTIVE':
    default:
      return 'Activo';
  }
}

function assignmentTone(status: BenefitAssignment['status']) {
  switch (status) {
    case 'REVOKED':
      return 'critical';
    case 'EXPIRED':
      return 'warning';
    case 'ACTIVE':
    default:
      return 'ok';
  }
}

function assignmentStatusLabel(status: BenefitAssignment['status']) {
  switch (status) {
    case 'REVOKED':
      return 'Revocada';
    case 'EXPIRED':
      return 'Vencida';
    case 'ACTIVE':
    default:
      return 'Activa';
  }
}

function compactDateTimeLabel(value: string | null) {
  if (!value) {
    return 'Sin dato';
  }

  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function shortEmail(value: string | null | undefined) {
  if (!value) {
    return 'Sin owner';
  }

  if (value.length <= 28) {
    return value;
  }

  const [localPart, domain] = value.split('@');
  if (!localPart || !domain) {
    return value;
  }

  return `${localPart}@${domain}`;
}

function shortActorLabel(actor?: BenefitActor | null) {
  if (!actor) {
    return null;
  }

  const fullName = `${actor.nombre} ${actor.apellido}`.trim();
  return fullName || shortEmail(actor.email);
}

function createdBySummary(assignment: BenefitAssignment) {
  const actor = shortActorLabel(assignment.grantedByUser);
  if (actor) {
    return actor;
  }

  const sourceText = `${assignment.reason ?? assignment.note ?? ''} ${assignment.benefitCode?.reason ?? ''}`.toLowerCase();
  if (sourceText.includes('alta')) {
    return 'Alta publica';
  }

  return assignment.benefitCode ? 'Sistema' : 'Sin dato';
}

function actorLabel(actor?: BenefitActor | null, fallbackId?: string | null) {
  if (actor) {
    return `${actor.nombre} ${actor.apellido} · ${actor.email}`;
  }

  return fallbackId ? `Usuario ${fallbackId}` : 'Sin dato';
}

function benefitCodeScopeLabel(scope: BenefitCodeScope) {
  switch (scope) {
    case 'CAMPAIGN':
      return 'Campaña';
    case 'PARTNER':
      return 'Partner';
    case 'INTERNAL':
      return 'Interno';
    case 'SUPERADMIN':
    default:
      return 'Superadmin';
  }
}

function benefitCodeStatusLabel(status: BenefitCodeStatus) {
  switch (status) {
    case 'INACTIVE':
      return 'Inactivo';
    case 'EXPIRED':
      return 'Vencido';
    case 'REVOKED':
      return 'Revocado';
    case 'ACTIVE':
    default:
      return 'Activo';
  }
}

function benefitCodeTone(status: BenefitCodeStatus) {
  switch (status) {
    case 'REVOKED':
      return 'critical';
    case 'INACTIVE':
    case 'EXPIRED':
      return 'warning';
    case 'ACTIVE':
    default:
      return 'ok';
  }
}

function buildBenefitCodeShareUrl(code: Pick<BenefitCode, 'code'>) {
  const normalizedCode = normalizeBenefitCode(code.code);
  const params = new URLSearchParams();
  params.set('code', normalizedCode);
  return buildMarketingSiteUrl(`/?${params.toString()}`);
}

function normalizeBenefitCodeInput(value: string) {
  return value.toUpperCase().replace(/\s+/g, '');
}

function benefitCodeFormatError(value: string) {
  if (!value) {
    return null;
  }

  if (!/^[A-Z0-9_-]{4,40}$/.test(value)) {
    return 'El código debe tener entre 4 y 40 caracteres y usar sólo letras, números, guiones o guiones bajos.';
  }

  return null;
}

function dateTimeLocalValue(value: string | null) {
  if (!value) {
    return '';
  }

  const date = new Date(value);
  const pad = (input: number) => String(input).padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIsoDateTime(value: string) {
  return value ? new Date(value).toISOString() : null;
}

type BenefitWorkbenchTab = 'templates' | 'assignments' | 'codes';

function createEmptyTemplateForm() {
  return {
    code: '',
    name: '',
    description: '',
    accessStatus: 'ACTIVE' as AccessStatus,
    effectivePlan: 'PROFESSIONAL' as AccountPlan | '',
    active: true,
    allowsPermanent: false,
    defaultDurationDays: '',
  };
}

function createEmptyAssignmentForm(templateId = '') {
  return {
    templateId,
    permanent: false,
    durationDays: '',
    reason: '',
  };
}

function createEmptyCodeForm(templateId = '') {
  return {
    code: '',
    benefitTemplateId: templateId,
    scope: 'CAMPAIGN' as BenefitCodeScope,
    status: 'ACTIVE' as BenefitCodeStatus,
    maxUses: '',
    startsAt: '',
    expiresAt: '',
    reason: '',
  };
}

const primaryButtonClassName = 'rounded-2xl bg-stone-950 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60';
const secondaryButtonClassName = 'rounded-2xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 transition hover:bg-white';
const ghostButtonClassName = 'rounded-2xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-sm font-semibold text-stone-700 transition hover:border-stone-300 hover:bg-white';

export function SystemBenefitsPage() {
  const [searchParams] = useSearchParams();
  const preselectedAccountId = searchParams.get('accountId')?.trim() ?? '';
  const [templates, setTemplates] = useState<BenefitTemplate[]>([]);
  const [assignments, setAssignments] = useState<BenefitAssignment[]>([]);
  const [activeAssignments, setActiveAssignments] = useState<BenefitAssignment[]>([]);
  const [codes, setCodes] = useState<BenefitCode[]>([]);
  const [codesSummary, setCodesSummary] = useState<BenefitCodesResponse['summary']>({ total: 0, active: 0, inactive: 0, expired: 0, revoked: 0 });
  const [summary, setSummary] = useState<AssignmentsResponse['summary']>({ total: 0, active: 0, revoked: 0, expired: 0 });
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ALL' | 'REVOKED' | 'EXPIRED'>('ACTIVE');
  const [activeTab, setActiveTab] = useState<BenefitWorkbenchTab>(preselectedAccountId ? 'assignments' : 'templates');
  const [templateEditorVisible, setTemplateEditorVisible] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [assignmentEditorVisible, setAssignmentEditorVisible] = useState(Boolean(preselectedAccountId));
  const [codeEditorVisible, setCodeEditorVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accountQuery, setAccountQuery] = useState('');
  const [accountResults, setAccountResults] = useState<BenefitAccountSearchItem[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<BenefitAccountSearchItem | null>(null);
  const [codeAccountQuery, setCodeAccountQuery] = useState('');
  const [codeAccountResults, setCodeAccountResults] = useState<BenefitAccountSearchItem[]>([]);
  const [selectedCodeAccount, setSelectedCodeAccount] = useState<BenefitAccountSearchItem | null>(null);
  const [assignBusy, setAssignBusy] = useState(false);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeActionBusyId, setCodeActionBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [revokeBusyId, setRevokeBusyId] = useState<string | null>(null);
  const [revokeDraft, setRevokeDraft] = useState<{ assignmentId: string; reason: string } | null>(null);
  const [detailAssignmentId, setDetailAssignmentId] = useState<string | null>(null);
  const [editingCodeId, setEditingCodeId] = useState<string | null>(null);
  const [codeApplyDraft, setCodeApplyDraft] = useState<{ codeId: string; reason: string } | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [templateForm, setTemplateForm] = useState(createEmptyTemplateForm);
  const [assignmentForm, setAssignmentForm] = useState(() => createEmptyAssignmentForm());
  const [codeForm, setCodeForm] = useState(() => createEmptyCodeForm());

  const selectedTemplate = templates.find((template) => template.id === assignmentForm.templateId) ?? null;
  const detailAssignment = assignments.find((assignment) => assignment.id === detailAssignmentId) ?? null;
  const codeFormError = benefitCodeFormatError(codeForm.code);

  async function loadAssignments(nextStatus = statusFilter) {
    const [{ data: assignmentsData }, { data: activeAssignmentsData }, { data: codesData }] = await Promise.all([
      api.get<AssignmentsResponse>(`/system/benefits/assignments?status=${nextStatus}`),
      api.get<AssignmentsResponse>('/system/benefits/assignments?status=ACTIVE'),
      api.get<BenefitCodesResponse>('/system/benefits/codes'),
    ]);
    setAssignments(assignmentsData.items);
    setSummary(assignmentsData.summary);
    setActiveAssignments(activeAssignmentsData.items);
    setCodes(codesData.items);
    setCodesSummary(codesData.summary);
  }

  async function loadPage(nextStatus = statusFilter) {
    setLoading(true);
    try {
      const [{ data: templatesData }, { data: assignmentsData }, { data: activeAssignmentsData }, { data: codesData }] = await Promise.all([
        api.get<{ items: BenefitTemplate[] }>('/system/benefits/templates'),
        api.get<AssignmentsResponse>(`/system/benefits/assignments?status=${nextStatus}`),
        api.get<AssignmentsResponse>('/system/benefits/assignments?status=ACTIVE'),
        api.get<BenefitCodesResponse>('/system/benefits/codes'),
      ]);
      setTemplates(templatesData.items);
      setAssignments(assignmentsData.items);
      setSummary(assignmentsData.summary);
      setActiveAssignments(activeAssignmentsData.items);
      setCodes(codesData.items);
      setCodesSummary(codesData.summary);
      setError(null);
      if (!assignmentForm.templateId && templatesData.items[0]) {
        setAssignmentForm((current) => ({ ...current, templateId: templatesData.items[0].id }));
      }
      if (!codeForm.benefitTemplateId && templatesData.items[0]) {
        setCodeForm((current) => ({ ...current, benefitTemplateId: templatesData.items[0].id }));
      }
    } catch (loadFailure) {
      setError(humanizeApiError(loadFailure, { fallback: 'No pudimos cargar la base de beneficios.' }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPage();
  }, []);

  useEffect(() => {
    if (!preselectedAccountId) {
      return;
    }

    let active = true;

    void api.get<{ items: BenefitAccountSearchItem[] }>(`/system/benefits/accounts?q=${encodeURIComponent(preselectedAccountId)}`)
      .then(({ data }) => {
        if (!active) {
          return;
        }

        const exactMatch = data.items.find((item) => item.id === preselectedAccountId) ?? null;
        if (!exactMatch) {
          return;
        }

        setAccountQuery(exactMatch.businessName);
        setAccountResults(data.items);
        setSelectedAccount(exactMatch);
        setActiveTab('assignments');
        setAssignmentEditorVisible(true);
        setCodeAccountQuery(exactMatch.businessName);
        setCodeAccountResults(data.items);
        setSelectedCodeAccount(exactMatch);
      })
      .catch(() => {
        // Ignore preselection failures and keep manual search available.
      });

    return () => {
      active = false;
    };
  }, [preselectedAccountId]);

  useEffect(() => {
    if (accountQuery.trim().length < 2) {
      setAccountResults([]);
      return;
    }

    let cancelled = false;
    void api.get<{ items: BenefitAccountSearchItem[] }>(`/system/benefits/accounts?q=${encodeURIComponent(accountQuery.trim())}`)
      .then(({ data }) => {
        if (!cancelled) {
          setAccountResults(data.items);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAccountResults([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [accountQuery]);

  useEffect(() => {
    if (codeAccountQuery.trim().length < 2) {
      setCodeAccountResults([]);
      return;
    }

    let cancelled = false;
    void api.get<{ items: BenefitAccountSearchItem[] }>(`/system/benefits/accounts?q=${encodeURIComponent(codeAccountQuery.trim())}`)
      .then(({ data }) => {
        if (!cancelled) {
          setCodeAccountResults(data.items);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCodeAccountResults([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [codeAccountQuery]);

  async function handleTemplateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTemplateBusy(true);
    setActionError(null);
    try {
      const payload = {
        code: templateForm.code,
        name: templateForm.name,
        description: templateForm.description || null,
        active: templateForm.active,
        accessStatus: templateForm.accessStatus,
        effectivePlan: templateForm.effectivePlan || null,
        allowsPermanent: templateForm.allowsPermanent,
        defaultDurationDays: templateForm.defaultDurationDays ? Number(templateForm.defaultDurationDays) : null,
      };

      if (editingTemplateId) {
        await api.patch(`/system/benefits/templates/${editingTemplateId}`, payload);
      } else {
        await api.post('/system/benefits/templates', payload);
      }

      setEditingTemplateId(null);
      setTemplateForm(createEmptyTemplateForm());
      setTemplateEditorVisible(false);
      await loadPage(statusFilter);
    } catch (submitError) {
      setActionError(humanizeApiError(submitError, { fallback: editingTemplateId ? 'No pudimos actualizar el template de beneficio.' : 'No pudimos crear el template de beneficio.' }));
    } finally {
      setTemplateBusy(false);
    }
  }

  function handleEditTemplate(template: BenefitTemplate) {
    setEditingTemplateId(template.id);
    setTemplateEditorVisible(true);
    setActionError(null);
    setTemplateForm({
      code: template.code,
      name: template.name,
      description: template.description ?? '',
      accessStatus: template.accessStatus,
      effectivePlan: template.effectivePlan ?? '',
      active: template.active,
      allowsPermanent: template.allowsPermanent,
      defaultDurationDays: template.defaultDurationDays === null ? '' : String(template.defaultDurationDays),
    });
  }

  function handleDuplicateTemplate(template: BenefitTemplate) {
    setEditingTemplateId(null);
    setTemplateEditorVisible(true);
    setActionError(null);
    setTemplateForm({
      code: `${template.code}_COPY`,
      name: `${template.name} copia`,
      description: template.description ?? '',
      accessStatus: template.accessStatus,
      effectivePlan: template.effectivePlan ?? '',
      active: template.active,
      allowsPermanent: template.allowsPermanent,
      defaultDurationDays: template.defaultDurationDays === null ? '' : String(template.defaultDurationDays),
    });
  }

  async function handleToggleTemplateActive(template: BenefitTemplate) {
    try {
      setTemplateBusy(true);
      setActionError(null);
      await api.patch(`/system/benefits/templates/${template.id}`, {
        active: !template.active,
      });
      await loadPage(statusFilter);
    } catch (updateError) {
      setActionError(humanizeApiError(updateError, { fallback: 'No pudimos actualizar el estado del template.' }));
    } finally {
      setTemplateBusy(false);
    }
  }

  async function handleCodeSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!codeForm.benefitTemplateId) {
      setActionError('Seleccioná un beneficio asociado para el código.');
      return;
    }

    if (codeFormError) {
      setActionError(codeFormError);
      return;
    }

    setCodeBusy(true);
    setActionError(null);
    try {
      const payload = {
        code: codeForm.code,
        benefitTemplateId: codeForm.benefitTemplateId,
        scope: codeForm.scope,
        status: codeForm.status,
        maxUses: codeForm.maxUses ? Number(codeForm.maxUses) : null,
        startsAt: toIsoDateTime(codeForm.startsAt),
        expiresAt: toIsoDateTime(codeForm.expiresAt),
        reason: codeForm.reason.trim() || null,
      };

      if (editingCodeId) {
        await api.patch(`/system/benefits/codes/${editingCodeId}`, payload);
      } else {
        await api.post('/system/benefits/codes', payload);
      }

      setEditingCodeId(null);
      setCodeForm(createEmptyCodeForm(templates[0]?.id ?? ''));
      setCodeEditorVisible(false);
      await loadAssignments(statusFilter);
    } catch (submitError) {
      setActionError(humanizeApiError(submitError, { fallback: 'No pudimos guardar el código de beneficio.' }));
    } finally {
      setCodeBusy(false);
    }
  }

  function handleEditCode(code: BenefitCode) {
    setActiveTab('codes');
    setCodeEditorVisible(true);
    setActionError(null);
    setEditingCodeId(code.id);
    setCodeForm({
      code: code.code,
      benefitTemplateId: code.template.id,
      scope: code.scope,
      status: code.storedStatus ?? code.status,
      maxUses: code.maxUses === null ? '' : String(code.maxUses),
      startsAt: dateTimeLocalValue(code.startsAt),
      expiresAt: dateTimeLocalValue(code.expiresAt),
      reason: code.reason ?? '',
    });
  }

  function handleCancelCodeEdit() {
    setEditingCodeId(null);
    setCodeEditorVisible(false);
    setCodeForm(createEmptyCodeForm(templates[0]?.id ?? ''));
  }

  async function handleToggleCodeStatus(code: BenefitCode) {
    const nextStatus = code.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';

    try {
      setCodeActionBusyId(code.id);
      setActionError(null);
      await api.patch(`/system/benefits/codes/${code.id}/status`, { status: nextStatus });
      await loadAssignments(statusFilter);
    } catch (updateError) {
      setActionError(humanizeApiError(updateError, { fallback: 'No pudimos actualizar el estado del código.' }));
    } finally {
      setCodeActionBusyId(null);
    }
  }

  async function handleCopyCode(code: BenefitCode) {
    try {
      await navigator.clipboard?.writeText(buildBenefitCodeShareUrl(code));
      setCopiedCodeId(code.id);
      window.setTimeout(() => setCopiedCodeId((current) => (current === code.id ? null : current)), 1200);
    } catch {
      setActionError('No pudimos copiar el link al portapapeles.');
    }
  }

  async function handleApplyCode() {
    if (!codeApplyDraft) {
      return;
    }

    if (!selectedCodeAccount) {
      setActionError('Seleccioná una cuenta para aplicar el código.');
      return;
    }

    if (!codeApplyDraft.reason.trim()) {
      setActionError('Indicá el motivo operativo antes de aplicar el código.');
      return;
    }

    try {
      setCodeActionBusyId(codeApplyDraft.codeId);
      setActionError(null);
      await api.post(`/system/benefits/codes/${codeApplyDraft.codeId}/apply`, {
        accountId: selectedCodeAccount.id,
        reason: codeApplyDraft.reason.trim(),
      });
      setCodeApplyDraft(null);
      setSelectedCodeAccount(null);
      setCodeAccountQuery('');
      setCodeAccountResults([]);
      await loadAssignments(statusFilter);
    } catch (applyError) {
      setActionError(humanizeApiError(applyError, { fallback: 'No pudimos aplicar el código seleccionado.' }));
    } finally {
      setCodeActionBusyId(null);
    }
  }

  async function handleAssignmentSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAccount || !assignmentForm.templateId) {
      setActionError('Seleccioná una cuenta y un template para asignar el beneficio.');
      return;
    }

    if (!assignmentForm.reason.trim()) {
      setActionError('Indicá el motivo operativo antes de otorgar el beneficio.');
      return;
    }

    if (!assignmentForm.permanent && !assignmentForm.durationDays && !selectedTemplate?.defaultDurationDays) {
      setActionError('Definí una duración o usá un template con duración por defecto.');
      return;
    }

    setAssignBusy(true);
    setActionError(null);
    try {
      await api.post('/system/benefits/assignments', {
        templateId: assignmentForm.templateId,
        accountId: selectedAccount.id,
        permanent: assignmentForm.permanent,
        durationDays: assignmentForm.permanent || !assignmentForm.durationDays ? null : Number(assignmentForm.durationDays),
        reason: assignmentForm.reason.trim(),
      });
      setAssignmentForm(createEmptyAssignmentForm(assignmentForm.templateId));
      setSelectedAccount(null);
      setAccountQuery('');
      setAccountResults([]);
      setAssignmentEditorVisible(false);
      await loadAssignments(statusFilter);
    } catch (submitError) {
      setActionError(humanizeApiError(submitError, { fallback: 'No pudimos asignar el beneficio seleccionado.' }));
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleRevoke() {
    if (!revokeDraft) {
      return;
    }

    if (!revokeDraft.reason.trim()) {
      setActionError('La revocación requiere un motivo claro para auditoría.');
      return;
    }

    try {
      setRevokeBusyId(revokeDraft.assignmentId);
      setActionError(null);
      await api.post(`/system/benefits/assignments/${revokeDraft.assignmentId}/revoke`, {
        reason: revokeDraft.reason.trim(),
      });
      setRevokeDraft(null);
      await loadAssignments(statusFilter);
    } catch (revokeError) {
      setActionError(humanizeApiError(revokeError, { fallback: 'No pudimos revocar la asignación seleccionada.' }));
    } finally {
      setRevokeBusyId(null);
    }
  }

  async function handleStatusFilterChange(nextStatus: 'ACTIVE' | 'ALL' | 'REVOKED' | 'EXPIRED') {
    setStatusFilter(nextStatus);
    setLoading(true);
    try {
      await loadPage(nextStatus);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4 lg:space-y-6">
      <SystemBreadcrumb items={['Superadmin', 'Operación', 'Beneficios']} />
      <SystemPageHeader title="Beneficios y overlays" description="Base operativa para templates comerciales, asignaciones manuales y overlays de acceso compatibles con accessDecision sin tocar la suscripción real." />
      {error ? <div className={`rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{error}</div> : null}
      {actionError ? <div className={`rounded-3xl border p-4 text-sm ${toneClass('critical')}`}>{actionError}</div> : null}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {[
          { label: 'Templates', value: templates.length },
          { label: 'Códigos', value: codesSummary.total },
          { label: 'Activas', value: summary.active },
          { label: 'Revocadas', value: summary.revoked },
          { label: 'Vencidas', value: summary.expired },
        ].map((item) => (
          <div key={item.label} className="min-w-[8.5rem] shrink-0 rounded-[1.6rem] border border-stone-200 bg-white px-4 py-3 shadow-sm md:min-w-[9.5rem]">
            <p className="text-[11px] uppercase tracking-[0.18em] text-stone-500">{item.label}</p>
            <p className="mt-1.5 font-display text-[1.9rem] leading-none text-ink">{item.value}</p>
          </div>
        ))}
      </div>
      <section className="rounded-3xl border border-stone-200 bg-white p-3 shadow-sm sm:p-4 lg:p-5">
        <div role="tablist" aria-label="Dominios de beneficios" className="grid gap-2 sm:grid-cols-3">
          {[
            { id: 'templates', label: 'Templates', helper: `${templates.length} cargados` },
            { id: 'assignments', label: 'Asignaciones', helper: `${summary.total} en historial` },
            { id: 'codes', label: 'Códigos', helper: `${codesSummary.total} creados` },
          ].map((tab) => {
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id as BenefitWorkbenchTab)}
                className={`rounded-2xl border px-4 py-3 text-left transition ${isActive ? 'border-copper bg-copper/10 text-ink' : 'border-stone-200 bg-stone-50 text-stone-600 hover:border-stone-300 hover:bg-white'}`}
              >
                <span className="block text-[11px] uppercase tracking-[0.18em] text-current/70">Dominio</span>
                <span className="mt-1 block text-sm font-semibold text-current">{tab.label}</span>
                <span className="mt-1 block text-xs text-current/70">{tab.helper}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 space-y-4">
          {activeTab === 'templates' ? (
            <div className="space-y-4" role="tabpanel" aria-label="Templates">
              <section className="rounded-3xl border border-stone-200 bg-stone-50 p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="font-display text-2xl text-ink">Templates</h2>
                    <p className="mt-1 text-sm text-stone-600">Catálogo base para beneficios manuales. No modifica providers, webhooks ni cobros.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActionError(null);
                      setEditingTemplateId(null);
                      setTemplateEditorVisible((current) => {
                        if (current) {
                          setTemplateForm(createEmptyTemplateForm());
                        }

                        return !current;
                      });
                    }}
                    className={templateEditorVisible ? secondaryButtonClassName : primaryButtonClassName}
                  >
                    {templateEditorVisible ? 'Cerrar formulario' : 'Nuevo template'}
                  </button>
                </div>
                <div className="mt-4 space-y-3">
                  {templates.length === 0 ? <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-stone-500">Todavía no hay plantillas. Creá la primera para empezar a otorgar beneficios auditables.</div> : templates.map((template) => (
                    <article key={template.id} className="rounded-2xl border border-stone-200 bg-white p-3.5">
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div className="grid flex-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                          <div className="xl:col-span-2">
                            <p className="font-semibold text-stone-900">{template.name}</p>
                            <p className="mt-1 text-[11px] uppercase tracking-[0.18em] text-stone-500">{template.code}</p>
                            <p className="mt-2 text-sm text-stone-600">{template.description || 'Sin descripción cargada.'}</p>
                          </div>
                          <div>
                            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Status aplicado</p>
                            <p className="mt-1">
                              <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${toneClass(template.active ? 'ok' : 'warning')}`}>
                                {accessStatusLabel(template.accessStatus)}
                              </span>
                            </p>
                          </div>
                          <div>
                            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Plan efectivo</p>
                            <p className="mt-1 text-sm font-medium text-stone-900">{planLabel(template.effectivePlan)}</p>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                            <div>
                              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Duración</p>
                              <p className="mt-1 text-sm font-medium text-stone-900">{template.defaultDurationDays ? `${template.defaultDurationDays} días` : 'Sin duración'}</p>
                            </div>
                            <div>
                              <p className="text-sm font-medium text-stone-900">
                                <span className="text-xs uppercase tracking-[0.18em] text-stone-500">Permanente</span>{' '}
                                {template.allowsPermanent ? 'Sí' : 'No'}
                              </p>
                            </div>
                            <div>
                              <p className="text-sm font-medium text-stone-900">
                                <span className="text-xs uppercase tracking-[0.18em] text-stone-500">Códigos activos</span>{' '}
                                {template.activeCodesCount}
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="space-y-2 lg:w-52 lg:shrink-0">
                          <p className="text-xs text-stone-500">Beneficios ya aplicados: {template.appliedAssignmentsCount}</p>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => handleEditTemplate(template)} className={ghostButtonClassName}>Editar</button>
                            <button type="button" onClick={() => handleDuplicateTemplate(template)} className={ghostButtonClassName}>Duplicar</button>
                            <button type="button" onClick={() => { void handleToggleTemplateActive(template); }} className={ghostButtonClassName}>{template.active ? 'Desactivar' : 'Activar'}</button>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              {templateEditorVisible ? (
                <form onSubmit={handleTemplateSubmit} className="space-y-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h3 className="font-display text-2xl text-ink">{editingTemplateId ? 'Editar template' : 'Nuevo template'}</h3>
                      <p className="mt-1 text-sm text-stone-600">Definí el beneficio reutilizable que luego vas a asignar manualmente desde Superadmin.</p>
                    </div>
                    <button type="button" onClick={() => { setTemplateEditorVisible(false); setEditingTemplateId(null); setTemplateForm(createEmptyTemplateForm()); }} className={secondaryButtonClassName}>
                      Cancelar
                    </button>
                  </div>
                  {templateForm.active && templateForm.defaultDurationDays ? <p className="text-sm text-stone-500">Duración del beneficio: cantidad de días desde que se aplica a una cuenta.</p> : null}
                  {editingTemplateId && templateForm.active ? <p className="text-sm text-stone-500">Editar un template afecta futuros canjes. No recalcula overlays ni beneficios ya aplicados.</p> : null}
                  {editingTemplateId ? (() => {
                    const currentTemplate = templates.find((template) => template.id === editingTemplateId) ?? null;
                    if (!currentTemplate) {
                      return null;
                    }

                    return (
                      <div className="space-y-2">
                        {currentTemplate.activeCodesCount > 0 ? <div className={`rounded-2xl border p-4 text-sm ${toneClass('warning')}`}>Este template tiene {currentTemplate.activeCodesCount} códigos activos asociados. Los cambios afectarán nuevos canjes, no beneficios ya aplicados.</div> : null}
                        {currentTemplate.appliedAssignmentsCount > 0 ? <div className={`rounded-2xl border p-4 text-sm ${toneClass('warning')}`}>Este template tiene {currentTemplate.appliedAssignmentsCount} beneficios ya aplicados. Los cambios no modifican beneficios ya otorgados.</div> : null}
                      </div>
                    );
                  })() : null}
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Código</span>
                      <input value={templateForm.code} onChange={(event) => setTemplateForm((current) => ({ ...current, code: event.target.value }))} placeholder="overlay_cortesia" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Nombre</span>
                      <input value={templateForm.name} onChange={(event) => setTemplateForm((current) => ({ ...current, name: event.target.value }))} placeholder="Acceso cortesía" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Status de acceso</span>
                      <select value={templateForm.accessStatus} onChange={(event) => setTemplateForm((current) => ({ ...current, accessStatus: event.target.value as AccessStatus }))} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
                        <option value="ACTIVE">Activo</option>
                        <option value="TRIAL">Trial</option>
                        <option value="GRACE_PERIOD">Gracia</option>
                      </select>
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Plan efectivo</span>
                      <select value={templateForm.effectivePlan} onChange={(event) => setTemplateForm((current) => ({ ...current, effectivePlan: event.target.value as AccountPlan | '' }))} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
                        <option value="">Sin cambio</option>
                        <option value="INITIAL">Inicial</option>
                        <option value="PROFESSIONAL">Profesional</option>
                        <option value="MULTI_BRANCH">Multi Sucursal</option>
                      </select>
                    </label>
                    <label className="text-sm text-stone-700 md:col-span-2">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Descripción</span>
                      <textarea value={templateForm.description} onChange={(event) => setTemplateForm((current) => ({ ...current, description: event.target.value }))} rows={3} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none" />
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Estado</span>
                      <select value={templateForm.active ? 'ACTIVE' : 'INACTIVE'} onChange={(event) => setTemplateForm((current) => ({ ...current, active: event.target.value === 'ACTIVE' }))} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
                        <option value="ACTIVE">Activo</option>
                        <option value="INACTIVE">Inactivo</option>
                      </select>
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Duración por defecto (días)</span>
                      <input value={templateForm.defaultDurationDays} onChange={(event) => setTemplateForm((current) => ({ ...current, defaultDurationDays: event.target.value }))} inputMode="numeric" placeholder="30" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
                      <span className="mt-2 block text-xs text-stone-500">Duración del beneficio: cantidad de días desde que se aplica a una cuenta.</span>
                    </label>
                    <label className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
                      <input type="checkbox" checked={templateForm.allowsPermanent} onChange={(event) => setTemplateForm((current) => ({ ...current, allowsPermanent: event.target.checked }))} />
                      Permanente
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" disabled={templateBusy} className={primaryButtonClassName}>
                      {templateBusy ? 'Guardando...' : editingTemplateId ? 'Guardar template' : 'Crear template'}
                    </button>
                    <button type="button" onClick={() => { setTemplateEditorVisible(false); setEditingTemplateId(null); setTemplateForm(createEmptyTemplateForm()); }} className={secondaryButtonClassName}>
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : null}
            </div>
          ) : null}

          {activeTab === 'assignments' ? (
            <div className="space-y-4" role="tabpanel" aria-label="Asignaciones">
              <section className="rounded-3xl border border-stone-200 bg-stone-50 p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="font-display text-2xl text-ink">Asignaciones</h2>
                    <p className="mt-1 text-sm text-stone-600">Beneficios aplicados a cuentas. Pueden otorgar acceso temporal o permanente sin modificar la suscripción real.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActionError(null);
                      setAssignmentEditorVisible((current) => !current);
                    }}
                    className={assignmentEditorVisible ? secondaryButtonClassName : primaryButtonClassName}
                  >
                    {assignmentEditorVisible ? 'Cerrar formulario' : 'Nueva asignación'}
                  </button>
                </div>

                <div className="mt-4 rounded-2xl border border-stone-200 bg-white p-4">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <h3 className="font-semibold text-ink">Beneficios aplicados</h3>
                      <p className="mt-1 text-sm text-stone-600">Vista compacta por cuenta, beneficio y vigencia.</p>
                    </div>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Filtro</span>
                      <select value={statusFilter} onChange={(event) => { void handleStatusFilterChange(event.target.value as 'ACTIVE' | 'ALL' | 'REVOKED' | 'EXPIRED'); }} className="mt-2 rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
                        <option value="ACTIVE">Activas</option>
                        <option value="ALL">Todas</option>
                        <option value="REVOKED">Revocadas</option>
                        <option value="EXPIRED">Vencidas</option>
                      </select>
                    </label>
                  </div>
                  {loading ? (
                    <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-5 text-center text-sm text-stone-500">Cargando asignaciones...</div>
                  ) : assignments.length === 0 ? (
                    <div className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-5 text-center text-sm text-stone-500">No hay asignaciones para este filtro. Probá con otro estado o creá un beneficio nuevo.</div>
                  ) : (
                    <div className="mt-4 space-y-3">
                      <div className="hidden overflow-hidden rounded-2xl border border-stone-200 md:block">
                        <table className="min-w-full divide-y divide-stone-200 text-sm">
                          <thead className="bg-stone-50 text-left text-xs uppercase tracking-[0.18em] text-stone-500">
                            <tr>
                              <th className="px-4 py-3 font-medium">Cuenta</th>
                              <th className="px-4 py-3 font-medium">Beneficio</th>
                              <th className="px-4 py-3 font-medium">Plan efectivo</th>
                              <th className="px-4 py-3 font-medium">Inicio</th>
                              <th className="px-4 py-3 font-medium">Vencimiento</th>
                              <th className="px-4 py-3 font-medium">Creado por</th>
                              <th className="px-4 py-3 font-medium">Estado</th>
                              <th className="px-4 py-3 font-medium">Acciones</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-200 bg-white align-top">
                            {assignments.map((assignment) => {
                              const isRevokeOpen = revokeDraft?.assignmentId === assignment.id;

                              return (
                                <tr key={assignment.id}>
                                  <td className="px-4 py-3">
                                    <p className="font-semibold text-stone-900">{assignment.account.businessName}</p>
                                    <p className="mt-1 text-xs text-stone-500">{shortEmail(assignment.account.owner?.email)}</p>
                                  </td>
                                  <td className="px-4 py-3">
                                    <p className="font-semibold text-stone-900">{assignment.template.name}</p>
                                    <p className="mt-1 text-xs text-stone-500">{assignment.benefitCode?.code ?? assignment.template.code}</p>
                                  </td>
                                  <td className="px-4 py-3 text-stone-700">{planLabel(assignment.accessOverlay?.effectivePlan ?? assignment.template.effectivePlan)}</td>
                                  <td className="px-4 py-3 text-stone-700">{compactDateTimeLabel(assignment.startsAt)}</td>
                                  <td className="px-4 py-3 text-stone-700">{assignment.permanent ? 'Permanente' : compactDateTimeLabel(assignment.endsAt)}</td>
                                  <td className="px-4 py-3 text-stone-700">{createdBySummary(assignment)}</td>
                                  <td className="px-4 py-3">
                                    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(assignmentTone(assignment.status))}`}>
                                      {assignmentStatusLabel(assignment.status)}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex flex-wrap gap-2">
                                      <button type="button" onClick={() => setDetailAssignmentId(assignment.id)} className={ghostButtonClassName}>
                                        Ver detalle
                                      </button>
                                      {assignment.status === 'ACTIVE' ? (
                                        isRevokeOpen ? (
                                          <div className="w-full rounded-2xl border border-rose-200 bg-stone-50 p-3">
                                            <p className="text-xs font-semibold text-stone-900">Esta acción quitará el beneficio activo de esta cuenta. El código seguirá existiendo para nuevos canjes si continúa activo.</p>
                                            {assignment.permanent ? <p className="mt-2 text-xs text-stone-500">Este beneficio es permanente. Si lo revocás, la cuenta perderá el acceso otorgado por esta asignación.</p> : null}
                                            <label className="mt-3 block text-sm text-stone-700">
                                              <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Motivo de revocación</span>
                                              <textarea aria-label="Motivo de revocación" value={revokeDraft.reason} onChange={(event) => setRevokeDraft({ assignmentId: assignment.id, reason: event.target.value })} rows={3} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none" />
                                            </label>
                                            <div className="mt-3 flex flex-wrap gap-2">
                                              <button type="button" onClick={() => { void handleRevoke(); }} disabled={revokeBusyId === assignment.id} className="rounded-2xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60">
                                                {revokeBusyId === assignment.id ? 'Revocando...' : 'Confirmar revocación'}
                                              </button>
                                              <button type="button" onClick={() => setRevokeDraft(null)} className={ghostButtonClassName}>
                                                Cancelar
                                              </button>
                                            </div>
                                          </div>
                                        ) : (
                                          <button type="button" onClick={() => setRevokeDraft({ assignmentId: assignment.id, reason: '' })} className="rounded-2xl border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50">
                                            Revocar
                                          </button>
                                        )
                                      ) : null}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <div className="space-y-3 md:hidden">
                      {assignments.map((assignment) => {
                        const isRevokeOpen = revokeDraft?.assignmentId === assignment.id;

                        return (
                          <article key={assignment.id} data-testid="assignment-compact-item" className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
                            <div className="flex flex-col gap-4">
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Cuenta</p>
                                  <p className="mt-1 font-semibold text-stone-900">{assignment.account.businessName}</p>
                                  <p className="mt-1 text-xs text-stone-500">{shortEmail(assignment.account.owner?.email)}</p>
                                </div>
                                <div>
                                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Beneficio</p>
                                  <p className="mt-1 font-semibold text-stone-900">{assignment.template.name}</p>
                                  <p className="mt-1 text-xs text-stone-500">{assignment.benefitCode?.code ?? assignment.template.code}</p>
                                </div>
                                <div>
                                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Plan efectivo</p>
                                  <p className="mt-1 text-sm text-stone-900">{planLabel(assignment.accessOverlay?.effectivePlan ?? assignment.template.effectivePlan)}</p>
                                </div>
                                <div>
                                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Vigencia</p>
                                  <p className="mt-1 text-sm text-stone-900">Inicio {compactDateTimeLabel(assignment.startsAt)}</p>
                                  <p className="mt-1 text-xs text-stone-500">Vencimiento {assignment.permanent ? 'Permanente' : compactDateTimeLabel(assignment.endsAt)}</p>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Creado por</p>
                                  <p className="mt-1 text-sm text-stone-900">{createdBySummary(assignment)}</p>
                                </div>
                                <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(assignmentTone(assignment.status))}`}>
                                  {assignmentStatusLabel(assignment.status)}
                                </span>
                              </div>
                              <div className="space-y-3">
                                <button type="button" onClick={() => setDetailAssignmentId(assignment.id)} className={ghostButtonClassName}>
                                  Ver detalle
                                </button>
                                {assignment.status === 'ACTIVE' ? (
                                  isRevokeOpen ? (
                                    <div className="rounded-2xl border border-rose-200 bg-white p-3">
                                      <p className="text-sm font-semibold text-stone-900">Confirmar revocación</p>
                                      <p className="mt-1 text-xs text-stone-500">Esta acción quitará el beneficio activo de esta cuenta. El código seguirá existiendo para nuevos canjes si continúa activo.</p>
                                      {assignment.permanent ? <p className="mt-2 text-xs text-stone-500">Este beneficio es permanente. Si lo revocás, la cuenta perderá el acceso otorgado por esta asignación.</p> : null}
                                      <label className="mt-3 block text-sm text-stone-700">
                                        <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Motivo de revocación</span>
                                        <textarea aria-label="Motivo de revocación" value={revokeDraft.reason} onChange={(event) => setRevokeDraft({ assignmentId: assignment.id, reason: event.target.value })} rows={3} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none" />
                                      </label>
                                      <div className="mt-3 flex flex-wrap gap-2">
                                        <button type="button" onClick={() => { void handleRevoke(); }} disabled={revokeBusyId === assignment.id} className="rounded-2xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60">
                                          {revokeBusyId === assignment.id ? 'Revocando...' : 'Confirmar revocación'}
                                        </button>
                                        <button type="button" onClick={() => setRevokeDraft(null)} className={ghostButtonClassName}>
                                          Cancelar
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <button type="button" onClick={() => setRevokeDraft({ assignmentId: assignment.id, reason: '' })} className="rounded-2xl border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50">
                                      Revocar
                                    </button>
                                  )
                                ) : (
                                  <span className="text-xs text-stone-400">Sin acción disponible</span>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {detailAssignment ? (
                <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/40 p-3 sm:items-center">
                  <div role="dialog" aria-modal="true" aria-label="Detalle de asignación" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-stone-200 bg-white p-5 shadow-2xl">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-2xl text-ink">Detalle de asignación</h3>
                        <p className="mt-1 text-sm text-stone-600">Auditoría completa y datos técnicos del overlay.</p>
                      </div>
                      <button type="button" onClick={() => setDetailAssignmentId(null)} className={secondaryButtonClassName}>
                        Cerrar
                      </button>
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                        <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Cuenta</p>
                        <p className="mt-1 font-semibold text-stone-900">{detailAssignment.account.businessName}</p>
                        <p className="mt-1 text-sm text-stone-600">{detailAssignment.account.owner?.email ?? 'Sin owner'}</p>
                      </div>
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                        <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Beneficio</p>
                        <p className="mt-1 font-semibold text-stone-900">{detailAssignment.template.name}</p>
                        <p className="mt-1 text-sm text-stone-600">Template {detailAssignment.template.code}</p>
                        <p className="mt-1 text-sm text-stone-600">Codigo {detailAssignment.benefitCode?.code ?? 'No aplica'}</p>
                      </div>
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                        <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Auditoría</p>
                        <p className="mt-1 text-sm text-stone-900">Motivo: {detailAssignment.reason ?? detailAssignment.note ?? 'Sin motivo cargado'}</p>
                        <p className="mt-1 text-sm text-stone-600">Creado por: {actorLabel(detailAssignment.grantedByUser, detailAssignment.grantedByUserId)}</p>
                        <p className="mt-1 text-sm text-stone-600">Creado en: {formatDateTime(detailAssignment.startsAt)}</p>
                        <p className="mt-1 text-sm text-stone-600">Revocado por: {detailAssignment.revokedByUserId ? actorLabel(detailAssignment.revokedByUser, detailAssignment.revokedByUserId) : 'No aplica'}</p>
                        <p className="mt-1 text-sm text-stone-600">Motivo de revocación: {detailAssignment.revokeReason ?? 'No aplica'}</p>
                      </div>
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                        <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Overlay técnico</p>
                        <p className="mt-1 text-sm text-stone-900">Estado: {detailAssignment.accessOverlay?.status ?? detailAssignment.status}</p>
                        <p className="mt-1 text-sm text-stone-600">Plan efectivo: {planLabel(detailAssignment.accessOverlay?.effectivePlan ?? detailAssignment.template.effectivePlan)}</p>
                        <p className="mt-1 text-sm text-stone-600">Status de acceso: {accessStatusLabel(detailAssignment.accessOverlay?.accessStatus ?? detailAssignment.template.accessStatus)}</p>
                        <p className="mt-1 text-sm text-stone-600">Overlay ID: {detailAssignment.accessOverlay?.id ?? 'No aplica'}</p>
                        <p className="mt-1 text-sm text-stone-600">Reason code: {detailAssignment.accessOverlay?.reasonCode ?? 'No aplica'}</p>
                        <p className="mt-1 text-sm text-stone-600">Inicio: {formatDateTime(detailAssignment.accessOverlay?.startsAt ?? detailAssignment.startsAt)}</p>
                        <p className="mt-1 text-sm text-stone-600">Vencimiento: {detailAssignment.permanent ? 'Permanente' : formatDateTime(detailAssignment.accessOverlay?.endsAt ?? detailAssignment.endsAt)}</p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {assignmentEditorVisible ? (
                <form onSubmit={handleAssignmentSubmit} className="space-y-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h3 className="font-display text-2xl text-ink">Nueva asignación</h3>
                      <p className="mt-1 text-sm text-stone-600">Otorgá overlays auditables sin mezclar el flujo con la grilla principal.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAssignmentEditorVisible(false);
                        setAssignmentForm(createEmptyAssignmentForm(assignmentForm.templateId));
                        setSelectedAccount(null);
                        setAccountQuery('');
                        setAccountResults([]);
                      }}
                      className={secondaryButtonClassName}
                    >
                      Cancelar
                    </button>
                  </div>
                  <label className="text-sm text-stone-700">
                    <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Buscar cuenta</span>
                    <input aria-label="Buscar cuenta" value={accountQuery} onChange={(event) => setAccountQuery(event.target.value)} placeholder="Cuenta, owner o email" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
                  </label>
                  {selectedAccount ? (
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                      <p className="font-semibold">{selectedAccount.businessName}</p>
                      <p className="mt-1 text-xs">{selectedAccount.owner ? `${selectedAccount.owner.nombre} ${selectedAccount.owner.apellido} · ${selectedAccount.owner.email}` : 'Sin owner visible'} · {planLabel(selectedAccount.plan)}</p>
                    </div>
                  ) : null}
                  {!selectedAccount && accountResults.length > 0 ? (
                    <div className="space-y-2 rounded-2xl border border-stone-200 bg-stone-50 p-3">
                      {accountResults.map((item) => (
                        <button key={item.id} type="button" onClick={() => setSelectedAccount(item)} className="block w-full rounded-2xl border border-stone-200 bg-white px-3 py-2 text-left text-sm text-stone-800 transition hover:border-stone-300">
                          <span className="block font-semibold">{item.businessName}</span>
                          <span className="mt-1 block text-xs text-stone-500">{item.owner?.email ?? 'Sin owner'} · {planLabel(item.plan)} · ID {item.id}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {!selectedAccount && accountQuery.trim().length >= 2 && accountResults.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-500">
                      No encontramos cuentas para esa búsqueda. Probá con nombre comercial, owner o email.
                    </div>
                  ) : null}
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Template</span>
                      <select value={assignmentForm.templateId} onChange={(event) => setAssignmentForm((current) => ({ ...current, templateId: event.target.value, permanent: false }))} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
                        <option value="">Seleccionar</option>
                        {templates.filter((template) => template.active).map((template) => (
                          <option key={template.id} value={template.id}>{template.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Duración manual (días)</span>
                      <input aria-label="Duración manual" value={assignmentForm.durationDays} onChange={(event) => setAssignmentForm((current) => ({ ...current, durationDays: event.target.value }))} disabled={assignmentForm.permanent} inputMode="numeric" placeholder={selectedTemplate?.defaultDurationDays ? String(selectedTemplate.defaultDurationDays) : 'Ej. 14'} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none disabled:bg-stone-100" />
                    </label>
                    <label className="md:col-span-2 flex items-center gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
                      <input type="checkbox" checked={assignmentForm.permanent} disabled={!selectedTemplate?.allowsPermanent} onChange={(event) => setAssignmentForm((current) => ({ ...current, permanent: event.target.checked, durationDays: '' }))} />
                      Permanente sólo para acuerdos comerciales especiales
                    </label>
                    {assignmentForm.permanent ? (
                      <div className={`md:col-span-2 rounded-2xl border p-4 text-sm ${toneClass('warning')}`}>
                        Este beneficio no tiene vencimiento. Usalo sólo para acuerdos comerciales especiales. La acción quedará auditada.
                      </div>
                    ) : null}
                    <label className="md:col-span-2 text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Motivo operativo</span>
                      <textarea aria-label="Motivo de asignación" value={assignmentForm.reason} onChange={(event) => setAssignmentForm((current) => ({ ...current, reason: event.target.value }))} rows={3} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none" />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" disabled={assignBusy} className={primaryButtonClassName}>
                      {assignBusy ? 'Asignando...' : 'Asignar beneficio'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAssignmentEditorVisible(false);
                        setAssignmentForm(createEmptyAssignmentForm(assignmentForm.templateId));
                        setSelectedAccount(null);
                        setAccountQuery('');
                        setAccountResults([]);
                      }}
                      className={secondaryButtonClassName}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : null}
            </div>
          ) : null}

          {activeTab === 'codes' ? (
            <div className="space-y-4" role="tabpanel" aria-label="Códigos">
              <section className="rounded-3xl border border-stone-200 bg-stone-50 p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="font-display text-2xl text-ink">Códigos</h2>
                    <p className="mt-1 text-sm text-stone-600">Campañas y códigos manuales conectados a templates ya definidos, sin tocar pagos ni suscripción real.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActionError(null);
                      setEditingCodeId(null);
                      setCodeForm(createEmptyCodeForm(templates[0]?.id ?? ''));
                      setCodeEditorVisible((current) => !current || Boolean(editingCodeId));
                    }}
                    className={codeEditorVisible ? secondaryButtonClassName : primaryButtonClassName}
                  >
                    {codeEditorVisible ? 'Cerrar formulario' : 'Nuevo código'}
                  </button>
                </div>

                <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-2xl border border-stone-200 bg-white p-3.5">
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Activos</p>
                    <p className="mt-1.5 font-display text-xl text-ink">{codesSummary.active}</p>
                  </div>
                  <div className="rounded-2xl border border-stone-200 bg-white p-3.5">
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Inactivos</p>
                    <p className="mt-1.5 font-display text-xl text-ink">{codesSummary.inactive}</p>
                  </div>
                  <div className="rounded-2xl border border-stone-200 bg-white p-3.5">
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Vencidos</p>
                    <p className="mt-1.5 font-display text-xl text-ink">{codesSummary.expired}</p>
                  </div>
                  <div className="rounded-2xl border border-stone-200 bg-white p-3.5">
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Revocados</p>
                    <p className="mt-1.5 font-display text-xl text-ink">{codesSummary.revoked}</p>
                  </div>
                </div>

                <div className={`mt-4 rounded-2xl border p-4 text-sm ${toneClass('warning')}`}>
                  Aplicar un código crea una asignación de beneficio. Si el beneficio otorga acceso, también crea un overlay. No modifica Mercado Pago, Rebill ni la suscripción real.
                </div>

                {codes.length === 0 ? (
                  <div className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-stone-500">Todavía no hay códigos. Creá el primero para distribuir beneficios comerciales por campaña.</div>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {codes.map((code) => {
                      const isApplyOpen = codeApplyDraft?.codeId === code.id;

                      return (
                        <article key={code.id} className="rounded-2xl border border-stone-200 bg-white p-3.5">
                          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                            <div className="grid flex-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                              <div>
                                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Código</p>
                                <p className="mt-1 font-semibold text-stone-900">{code.code}</p>
                                <p className="mt-1 text-xs text-stone-500">{code.template.name}</p>
                              </div>
                              <div>
                                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Alcance</p>
                                <p className="mt-1 text-sm font-medium text-stone-900">{benefitCodeScopeLabel(code.scope)}</p>
                                <p className="mt-1 text-xs text-stone-500">Template {code.template.code}</p>
                              </div>
                              <div>
                                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Usos</p>
                                <p className="mt-1 text-sm font-medium text-stone-900">{code.usedCount}/{code.maxUses ?? '∞'}</p>
                                <p className="mt-1 text-xs text-stone-500">Restantes {code.remainingUses ?? 'Sin límite'}</p>
                              </div>
                              <div>
                                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Ventana</p>
                                <p className="mt-1 text-sm text-stone-900">Inicio {formatDateTime(code.startsAt)}</p>
                                <p className="mt-1 text-xs text-stone-500">Vencimiento {formatDateTime(code.expiresAt)}</p>
                              </div>
                              <div>
                                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado</p>
                                <span className={`mt-1 inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(benefitCodeTone(code.status))}`}>
                                  {benefitCodeStatusLabel(code.status)}
                                </span>
                              </div>
                            </div>
                            <div className="w-full space-y-3 xl:w-[20rem] xl:shrink-0">
                              <div className="flex flex-wrap gap-2">
                                <button type="button" onClick={() => handleEditCode(code)} className={ghostButtonClassName}>
                                  Editar
                                </button>
                                  <button type="button" onClick={() => { void handleToggleCodeStatus(code); }} disabled={codeActionBusyId === code.id || code.status === 'REVOKED'} className={`${ghostButtonClassName} disabled:opacity-60`}>
                                  {code.status === 'ACTIVE' ? 'Desactivar' : 'Activar'}
                                </button>
                                <button type="button" onClick={() => { setCodeApplyDraft({ codeId: code.id, reason: '' }); setActionError(null); }} className="rounded-2xl border border-emerald-300 px-4 py-2.5 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50">
                                  Aplicar a cuenta
                                </button>
                                <button type="button" title="Copia el link público para compartir este beneficio" onClick={() => { void handleCopyCode(code); }} className={ghostButtonClassName}>
                                  {copiedCodeId === code.id ? 'Link copiado' : 'Copiar link'}
                                </button>
                              </div>
                              {isApplyOpen ? (
                                <div className="rounded-2xl border border-emerald-200 bg-stone-50 p-3">
                                  <p className="text-sm font-semibold text-stone-900">Aplicar código</p>
                                  <p className="mt-1 text-xs text-stone-500">Seleccioná la cuenta destino y dejá motivo obligatorio de auditoría.</p>
                                  <label className="mt-3 block text-sm text-stone-700">
                                    <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Buscar cuenta</span>
                                    <input aria-label="Buscar cuenta para código" value={codeAccountQuery} onChange={(event) => setCodeAccountQuery(event.target.value)} placeholder="Cuenta, owner o email" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
                                  </label>
                                  {selectedCodeAccount ? (
                                    <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                                      <p className="font-semibold">{selectedCodeAccount.businessName}</p>
                                      <p className="mt-1 text-xs">{selectedCodeAccount.owner ? `${selectedCodeAccount.owner.nombre} ${selectedCodeAccount.owner.apellido} · ${selectedCodeAccount.owner.email}` : 'Sin owner visible'} · {planLabel(selectedCodeAccount.plan)}</p>
                                    </div>
                                  ) : null}
                                  {!selectedCodeAccount && codeAccountResults.length > 0 ? (
                                    <div className="mt-3 space-y-2 rounded-2xl border border-stone-200 bg-white p-3">
                                      {codeAccountResults.map((item) => (
                                        <button key={item.id} type="button" onClick={() => setSelectedCodeAccount(item)} className="block w-full rounded-2xl border border-stone-200 bg-white px-3 py-2 text-left text-sm text-stone-800 transition hover:border-stone-300">
                                          <span className="block font-semibold">{item.businessName}</span>
                                          <span className="mt-1 block text-xs text-stone-500">{item.owner?.email ?? 'Sin owner'} · {planLabel(item.plan)} · ID {item.id}</span>
                                        </button>
                                      ))}
                                    </div>
                                  ) : null}
                                  <label className="mt-3 block text-sm text-stone-700">
                                    <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Motivo obligatorio</span>
                                    <textarea aria-label="Motivo para aplicar código" value={codeApplyDraft.reason} onChange={(event) => setCodeApplyDraft({ codeId: code.id, reason: event.target.value })} rows={3} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none" />
                                  </label>
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    <button type="button" onClick={() => { void handleApplyCode(); }} disabled={codeActionBusyId === code.id} className="rounded-2xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60">
                                      {codeActionBusyId === code.id ? 'Aplicando...' : 'Confirmar aplicación'}
                                    </button>
                                    <button type="button" onClick={() => setCodeApplyDraft(null)} className={ghostButtonClassName}>
                                      Cancelar
                                    </button>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              {codeEditorVisible ? (
                <form onSubmit={handleCodeSubmit} className="space-y-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h3 className="font-display text-2xl text-ink">{editingCodeId ? 'Editar código' : 'Nuevo código'}</h3>
                      <p className="mt-1 text-sm text-stone-600">Formulario dedicado para alta o edición, separado de la lista operativa.</p>
                    </div>
                    <button type="button" onClick={handleCancelCodeEdit} className={secondaryButtonClassName}>
                      Cancelar
                    </button>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Código</span>
                      <input aria-label="Código de beneficio" value={codeForm.code} onChange={(event) => setCodeForm((current) => ({ ...current, code: normalizeBenefitCodeInput(event.target.value) }))} placeholder="EXPO2026" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Beneficio asociado</span>
                      <select value={codeForm.benefitTemplateId} onChange={(event) => setCodeForm((current) => ({ ...current, benefitTemplateId: event.target.value }))} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
                        <option value="">Seleccionar</option>
                        {templates.map((template) => (
                          <option key={template.id} value={template.id}>{template.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Alcance</span>
                      <select value={codeForm.scope} onChange={(event) => setCodeForm((current) => ({ ...current, scope: event.target.value as BenefitCodeScope }))} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
                        <option value="SUPERADMIN">Superadmin</option>
                        <option value="CAMPAIGN">Campaña</option>
                        <option value="PARTNER">Partner</option>
                        <option value="INTERNAL">Interno</option>
                      </select>
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Estado</span>
                      <select value={codeForm.status} onChange={(event) => setCodeForm((current) => ({ ...current, status: event.target.value as BenefitCodeStatus }))} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none">
                        <option value="ACTIVE">Activo</option>
                        <option value="INACTIVE">Inactivo</option>
                        <option value="REVOKED">Revocado</option>
                      </select>
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Máximo de usos</span>
                      <input aria-label="Máximo de usos" value={codeForm.maxUses} onChange={(event) => setCodeForm((current) => ({ ...current, maxUses: event.target.value }))} inputMode="numeric" placeholder="30" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
                      <span className="mt-2 block text-xs text-stone-500">Cantidad máxima de cuentas que pueden canjear este código. No define duración.</span>
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Inicio</span>
                      <input aria-label="Inicio del código" type="datetime-local" value={codeForm.startsAt} onChange={(event) => setCodeForm((current) => ({ ...current, startsAt: event.target.value }))} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
                    </label>
                    <label className="text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Vencimiento</span>
                      <input aria-label="Vencimiento del código" type="datetime-local" value={codeForm.expiresAt} onChange={(event) => setCodeForm((current) => ({ ...current, expiresAt: event.target.value }))} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
                      <span className="mt-2 block text-xs text-stone-500">Fecha límite para poder canjear este código. No define la duración del beneficio.</span>
                    </label>
                    <label className="md:col-span-2 text-sm text-stone-700">
                      <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Motivo / descripción</span>
                      <textarea aria-label="Motivo del código" value={codeForm.reason} onChange={(event) => setCodeForm((current) => ({ ...current, reason: event.target.value }))} rows={3} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none" />
                    </label>
                  </div>
                  {codeFormError ? <div className={`rounded-2xl border p-4 text-sm ${toneClass('critical')}`}>{codeFormError}</div> : null}
                  {!codeForm.maxUses ? <p className="text-sm text-stone-500">Sin límite de usos.</p> : null}
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" disabled={codeBusy} className={primaryButtonClassName}>
                      {codeBusy ? 'Guardando...' : editingCodeId ? 'Guardar código' : 'Crear código'}
                    </button>
                    <button type="button" onClick={handleCancelCodeEdit} className={secondaryButtonClassName}>
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
