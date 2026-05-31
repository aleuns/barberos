import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { SystemBreadcrumb, SystemPageHeader, formatDateTime, toneClass } from './SystemShared';

type AccessStatus = 'TRIAL' | 'ACTIVE' | 'GRACE_PERIOD';
type AccountPlan = 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';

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

type BenefitAssignment = {
  id: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  note: string | null;
  startsAt: string;
  endsAt: string | null;
  permanent: boolean;
  revokeReason: string | null;
  template: {
    id: string;
    code: string;
    name: string;
    accessStatus: AccessStatus;
    effectivePlan: AccountPlan | null;
    allowsPermanent: boolean;
  };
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

export function SystemBenefitsPage() {
  const [templates, setTemplates] = useState<BenefitTemplate[]>([]);
  const [assignments, setAssignments] = useState<BenefitAssignment[]>([]);
  const [summary, setSummary] = useState<AssignmentsResponse['summary']>({ total: 0, active: 0, revoked: 0, expired: 0 });
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ALL' | 'REVOKED' | 'EXPIRED'>('ACTIVE');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accountQuery, setAccountQuery] = useState('');
  const [accountResults, setAccountResults] = useState<BenefitAccountSearchItem[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<BenefitAccountSearchItem | null>(null);
  const [assignBusy, setAssignBusy] = useState(false);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [templateForm, setTemplateForm] = useState({
    code: '',
    name: '',
    description: '',
    accessStatus: 'ACTIVE' as AccessStatus,
    effectivePlan: 'PROFESSIONAL' as AccountPlan | '',
    allowsPermanent: false,
    defaultDurationDays: '',
  });
  const [assignmentForm, setAssignmentForm] = useState({
    templateId: '',
    permanent: false,
    durationDays: '',
    note: '',
  });

  const selectedTemplate = templates.find((template) => template.id === assignmentForm.templateId) ?? null;

  async function loadAssignments(nextStatus = statusFilter) {
    const { data } = await api.get<AssignmentsResponse>(`/system/benefits/assignments?status=${nextStatus}`);
    setAssignments(data.items);
    setSummary(data.summary);
  }

  async function loadPage(nextStatus = statusFilter) {
    setLoading(true);
    try {
      const [{ data: templatesData }, { data: assignmentsData }] = await Promise.all([
        api.get<{ items: BenefitTemplate[] }>('/system/benefits/templates'),
        api.get<AssignmentsResponse>(`/system/benefits/assignments?status=${nextStatus}`),
      ]);
      setTemplates(templatesData.items);
      setAssignments(assignmentsData.items);
      setSummary(assignmentsData.summary);
      setError(null);
      if (!assignmentForm.templateId && templatesData.items[0]) {
        setAssignmentForm((current) => ({ ...current, templateId: templatesData.items[0].id }));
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

  async function handleTemplateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTemplateBusy(true);
    setActionError(null);
    try {
      await api.post('/system/benefits/templates', {
        code: templateForm.code,
        name: templateForm.name,
        description: templateForm.description || null,
        accessStatus: templateForm.accessStatus,
        effectivePlan: templateForm.effectivePlan || null,
        allowsPermanent: templateForm.allowsPermanent,
        defaultDurationDays: templateForm.defaultDurationDays ? Number(templateForm.defaultDurationDays) : null,
      });
      setTemplateForm({
        code: '',
        name: '',
        description: '',
        accessStatus: 'ACTIVE',
        effectivePlan: 'PROFESSIONAL',
        allowsPermanent: false,
        defaultDurationDays: '',
      });
      await loadPage(statusFilter);
    } catch (submitError) {
      setActionError(humanizeApiError(submitError, { fallback: 'No pudimos crear el template de beneficio.' }));
    } finally {
      setTemplateBusy(false);
    }
  }

  async function handleAssignmentSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAccount || !assignmentForm.templateId) {
      setActionError('Seleccioná una cuenta y un template para asignar el beneficio.');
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
        note: assignmentForm.note || null,
      });
      setAssignmentForm((current) => ({ ...current, permanent: false, durationDays: '', note: '' }));
      setSelectedAccount(null);
      setAccountQuery('');
      setAccountResults([]);
      await loadAssignments(statusFilter);
    } catch (submitError) {
      setActionError(humanizeApiError(submitError, { fallback: 'No pudimos asignar el beneficio seleccionado.' }));
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleRevoke(assignmentId: string) {
    try {
      setActionError(null);
      await api.post(`/system/benefits/assignments/${assignmentId}/revoke`, {
        reason: 'Revocado por Superadmin',
      });
      await loadAssignments(statusFilter);
    } catch (revokeError) {
      setActionError(humanizeApiError(revokeError, { fallback: 'No pudimos revocar la asignación seleccionada.' }));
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
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Templates</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{templates.length}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Asignaciones activas</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{summary.active}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Revocadas</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{summary.revoked}</p>
        </div>
        <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm lg:p-5">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Vencidas</p>
          <p className="mt-2 font-display text-3xl text-ink lg:mt-3">{summary.expired}</p>
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)]">
        <form onSubmit={handleTemplateSubmit} className="space-y-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
          <div>
            <h2 className="font-display text-2xl text-ink">Nuevo template</h2>
            <p className="mt-1 text-sm text-stone-600">Definí el beneficio reutilizable que luego vas a asignar manualmente desde Superadmin.</p>
          </div>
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
              <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Duración por defecto (días)</span>
              <input value={templateForm.defaultDurationDays} onChange={(event) => setTemplateForm((current) => ({ ...current, defaultDurationDays: event.target.value }))} inputMode="numeric" placeholder="30" className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-2.5 outline-none" />
            </label>
            <label className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
              <input type="checkbox" checked={templateForm.allowsPermanent} onChange={(event) => setTemplateForm((current) => ({ ...current, allowsPermanent: event.target.checked }))} />
              Permite asignación permanente
            </label>
          </div>
          <button type="submit" disabled={templateBusy} className="rounded-2xl bg-stone-950 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
            {templateBusy ? 'Guardando...' : 'Crear template'}
          </button>
        </form>

        <form onSubmit={handleAssignmentSubmit} className="space-y-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
          <div>
            <h2 className="font-display text-2xl text-ink">Asignación manual</h2>
            <p className="mt-1 text-sm text-stone-600">Buscá una cuenta, elegí un template y creá el overlay sin tocar la suscripción real.</p>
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
              Permanente sólo Superadmin
            </label>
            <label className="md:col-span-2 text-sm text-stone-700">
              <span className="block text-xs uppercase tracking-[0.18em] text-stone-500">Nota</span>
              <textarea aria-label="Nota de asignación" value={assignmentForm.note} onChange={(event) => setAssignmentForm((current) => ({ ...current, note: event.target.value }))} rows={3} className="mt-2 w-full rounded-2xl border border-stone-300 px-4 py-3 outline-none" />
            </label>
          </div>
          <button type="submit" disabled={assignBusy} className="rounded-2xl bg-stone-950 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
            {assignBusy ? 'Asignando...' : 'Asignar beneficio'}
          </button>
        </form>
      </div>

      <section className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-display text-2xl text-ink">Templates activos</h2>
            <p className="mt-1 text-sm text-stone-600">Catálogo base para asignación manual. No modifica providers ni cobros.</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {templates.length === 0 ? <p className="text-sm text-stone-500">Todavía no hay templates creados.</p> : templates.map((template) => (
            <article key={template.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-stone-900">{template.name}</p>
                  <p className="mt-1 text-xs uppercase tracking-[0.18em] text-stone-500">{template.code}</p>
                </div>
                <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(template.active ? 'ok' : 'warning')}`}>
                  {template.active ? 'Activo' : 'Pausado'}
                </span>
              </div>
              <p className="mt-3 text-sm text-stone-600">{template.description || 'Sin descripción cargada.'}</p>
              <dl className="mt-4 grid gap-2 text-xs text-stone-500 sm:grid-cols-2">
                <div>
                  <dt>Status aplicado</dt>
                  <dd className="mt-1 text-sm font-medium text-stone-900">{accessStatusLabel(template.accessStatus)}</dd>
                </div>
                <div>
                  <dt>Plan efectivo</dt>
                  <dd className="mt-1 text-sm font-medium text-stone-900">{planLabel(template.effectivePlan)}</dd>
                </div>
                <div>
                  <dt>Duración por defecto</dt>
                  <dd className="mt-1 text-sm font-medium text-stone-900">{template.defaultDurationDays ? `${template.defaultDurationDays} días` : 'Sin default'}</dd>
                </div>
                <div>
                  <dt>Permanente</dt>
                  <dd className="mt-1 text-sm font-medium text-stone-900">{template.allowsPermanent ? 'Permitido' : 'No'}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-display text-2xl text-ink">Asignaciones vigentes e históricas</h2>
            <p className="mt-1 text-sm text-stone-600">Revisá overlays activos, vencidos o revocados con trazabilidad por cuenta.</p>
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
          <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">Cargando overlays...</div>
        ) : assignments.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">No encontramos asignaciones para este filtro.</div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-200 text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-[0.18em] text-stone-500">
                  <th className="px-3 py-3">Cuenta</th>
                  <th className="px-3 py-3">Template</th>
                  <th className="px-3 py-3">Overlay</th>
                  <th className="px-3 py-3">Vigencia</th>
                  <th className="px-3 py-3">Estado</th>
                  <th className="px-3 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {assignments.map((assignment) => (
                  <tr key={assignment.id}>
                    <td className="px-3 py-3 align-top">
                      <p className="font-semibold text-stone-900">{assignment.account.businessName}</p>
                      <p className="mt-1 text-xs text-stone-500">{assignment.account.owner?.email ?? 'Sin owner'} · {planLabel(assignment.account.plan)}</p>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <p className="font-semibold text-stone-900">{assignment.template.name}</p>
                      <p className="mt-1 text-xs text-stone-500">{assignment.template.code}</p>
                    </td>
                    <td className="px-3 py-3 align-top text-stone-700">
                      <p>{assignment.accessOverlay?.displayName ?? 'Sin overlay'}</p>
                      <p className="mt-1 text-xs text-stone-500">{accessStatusLabel(assignment.template.accessStatus)} · {planLabel(assignment.accessOverlay?.effectivePlan ?? assignment.template.effectivePlan)}</p>
                    </td>
                    <td className="px-3 py-3 align-top text-stone-700">
                      <p>Inicio: {formatDateTime(assignment.startsAt)}</p>
                      <p className="mt-1 text-xs text-stone-500">Fin: {assignment.permanent ? 'Permanente' : formatDateTime(assignment.endsAt)}</p>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(assignmentTone(assignment.status))}`}>
                        {assignment.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 align-top">
                      {assignment.status === 'ACTIVE' ? (
                        <button type="button" onClick={() => { void handleRevoke(assignment.id); }} className="rounded-2xl border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50">
                          Revocar
                        </button>
                      ) : (
                        <span className="text-xs text-stone-400">Sin acción</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
