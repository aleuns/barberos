import { FormEvent, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { SystemPageHeader, SystemSectionNav, formatDateTime, toneClass } from './SystemShared';

type Provider = 'MERCADO_PAGO' | 'REBILL' | 'MANUAL';
type BillingCycle = 'monthly' | 'annual';
type AccountPlan = 'LITE' | 'BASIC' | 'PROFESSIONAL' | 'PREMIUM' | 'ENTERPRISE';

type PolicyCountry = {
  countryCode: string;
  currency: string;
  providerDefault: Provider;
  providerRecommended: Provider;
  status: 'RECOMMENDED' | 'CUSTOM';
  enabled: boolean;
};

type ProviderOperationalStatus = {
  mercadoPago: {
    enabled: boolean;
    configured: boolean;
    operational: boolean;
    warningCode: string | null;
    warningMessage: string | null;
    errorCode: string | null;
    errorMessage: string | null;
  };
  rebill: {
    enabled: boolean;
    configured: boolean;
    operational: boolean;
    warningCode: string | null;
    warningMessage: string | null;
    errorCode: string | null;
    errorMessage: string | null;
    plans: Array<{
      plan: string;
      monthly: {
        remotePlanIdSandbox: string | null;
        remotePlanIdProduction: string | null;
        currencies: string[];
      };
      annual: {
        remotePlanIdSandbox: string | null;
        remotePlanIdProduction: string | null;
        currencies: string[];
      };
    }>;
  };
  warnings: string[];
};

type AuditItem = {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ip: string | null;
  createdAt: string;
};

type PolicySummaryResponse = {
  policy: Record<string, Provider>;
  defaults: Record<string, Provider>;
  countries: PolicyCountry[];
  operationalStatus: ProviderOperationalStatus;
  audit: AuditItem[];
  updatedAt: string | null;
  updatedBy: string | null;
};

type OverrideResponse = {
  accountId: string;
  account: {
    businessName: string;
    countryCode: string;
    owner: {
      id: string;
      nombre: string;
      apellido: string;
      email: string;
    } | null;
  };
  overrideProvider: Provider | null;
  effectiveProvider: Provider | null;
  reason: string;
  message: string;
  existingProvider: Provider | null;
  updatedAt: string | null;
  updatedBy: string | null;
};

type PreviewResponse = {
  decision: 'SELECTED' | 'BLOCKED';
  code?: 'PROVIDER_SELECTION_BLOCKED';
  provider: Provider | null;
  reason: string;
  message: string;
  countryCode: string;
  currency: string;
  plan: AccountPlan;
  billingCycle: BillingCycle;
  diagnostics: {
    existingProvider: Provider | null;
    accountOverrideProvider: Provider | null;
    countryPolicyProvider: Provider | null;
    rebillEnabled: boolean;
    mercadoPagoEnabled: boolean;
    rebillRemotePlanIdPresent: boolean;
  };
};

const providerOptions: Array<{ value: Provider; label: string }> = [
  { value: 'MERCADO_PAGO', label: 'Mercado Pago' },
  { value: 'REBILL', label: 'Rebill' },
  { value: 'MANUAL', label: 'Manual' },
];

const accountPlanOptions: AccountPlan[] = ['LITE', 'BASIC', 'PROFESSIONAL', 'PREMIUM', 'ENTERPRISE'];

const initialPreviewForm = {
  accountId: '',
  countryCode: 'AR',
  plan: 'PROFESSIONAL' as AccountPlan,
  billingCycle: 'monthly' as BillingCycle,
};

function getErrorMessage(error: unknown) {
  if (typeof error === 'object' && error !== null) {
    const maybeResponse = error as { response?: { data?: { message?: string } } ; message?: string };
    return maybeResponse.response?.data?.message ?? maybeResponse.message ?? 'No pudimos completar la operación.';
  }

  return 'No pudimos completar la operación.';
}

function statusBadge(operational: boolean, configured: boolean) {
  if (!configured) {
    return 'border-amber-300 bg-amber-50 text-amber-900';
  }

  return operational ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-rose-300 bg-rose-50 text-rose-900';
}

export function SystemProviderSelectionPage() {
  const [summary, setSummary] = useState<PolicySummaryResponse | null>(null);
  const [policyDraft, setPolicyDraft] = useState<Record<string, Provider>>({});
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyFeedback, setPolicyFeedback] = useState<string | null>(null);
  const [accountIdInput, setAccountIdInput] = useState('');
  const [loadingOverride, setLoadingOverride] = useState(false);
  const [overrideData, setOverrideData] = useState<OverrideResponse | null>(null);
  const [overrideDraft, setOverrideDraft] = useState<Provider | ''>('');
  const [overrideFeedback, setOverrideFeedback] = useState<string | null>(null);
  const [savingOverride, setSavingOverride] = useState(false);
  const [previewForm, setPreviewForm] = useState(initialPreviewForm);
  const [previewResult, setPreviewResult] = useState<PreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  async function loadSummary() {
    setLoading(true);
    setPageError(null);
    try {
      const response = await api.get<PolicySummaryResponse>('/system/subscription-provider-selection');
      setSummary(response.data);
      setPolicyDraft(response.data.policy ?? {});
    } catch (error) {
      setPageError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadSummary();
  }, []);

  async function handlePolicySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingPolicy(true);
    setPolicyFeedback(null);
    try {
      await api.put('/system/subscription-provider-policy', { policy: policyDraft });
      setPolicyFeedback('Policy actualizada y auditada.');
      await loadSummary();
    } catch (error) {
      setPolicyFeedback(getErrorMessage(error));
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handleOverrideLookup() {
    if (!accountIdInput.trim()) {
      setOverrideFeedback('Ingresá un accountId para consultar el override.');
      return;
    }

    setLoadingOverride(true);
    setOverrideFeedback(null);
    try {
      const response = await api.get<OverrideResponse>(`/system/accounts/${accountIdInput.trim()}/subscription-provider-override`);
      setOverrideData(response.data);
      setOverrideDraft(response.data.overrideProvider ?? '');
      setPreviewForm((current) => ({
        ...current,
        accountId: response.data.accountId,
        countryCode: response.data.account.countryCode,
      }));
    } catch (error) {
      setOverrideData(null);
      setOverrideDraft('');
      setOverrideFeedback(getErrorMessage(error));
    } finally {
      setLoadingOverride(false);
    }
  }

  async function handleOverrideSubmit(provider: Provider | null) {
    if (!overrideData) {
      setOverrideFeedback('Primero consultá una cuenta.');
      return;
    }

    setSavingOverride(true);
    setOverrideFeedback(null);
    try {
      const response = await api.put<OverrideResponse>(`/system/accounts/${overrideData.accountId}/subscription-provider-override`, {
        provider,
      });
      setOverrideData(response.data);
      setOverrideDraft(response.data.overrideProvider ?? '');
      setOverrideFeedback(provider ? 'Override actualizado y auditado.' : 'Override limpiado. La cuenta vuelve a resolver por existing provider o policy.');
      await loadSummary();
    } catch (error) {
      setOverrideFeedback(getErrorMessage(error));
    } finally {
      setSavingOverride(false);
    }
  }

  async function handlePreviewSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const payload = previewForm.accountId.trim().length > 0
        ? { ...previewForm, accountId: previewForm.accountId.trim() }
        : {
            countryCode: previewForm.countryCode,
            plan: previewForm.plan,
            billingCycle: previewForm.billingCycle,
          };
      const response = await api.post<PreviewResponse>('/system/subscription-provider-selection/preview', payload);
      setPreviewResult(response.data);
    } catch (error) {
      setPreviewResult(null);
      setPreviewError(getErrorMessage(error));
    } finally {
      setPreviewLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <SystemPageHeader
        title="Providers SaaS"
        description="Policy global por país, overrides puntuales por cuenta y preview operativo del selector de provider sin crear checkouts ni side effects."
      />
      <SystemSectionNav section="configuration" />

      {pageError ? (
        <div className="rounded-3xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          {pageError}
        </div>
      ) : null}

      <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-ink">Policy global por país</h2>
            <p className="text-sm text-stone-600">Override del default recomendado por país. No cambia cuentas existentes con provider sticky.</p>
          </div>
          <div className="text-sm text-stone-500">
            Última actualización: {formatDateTime(summary?.updatedAt)}
          </div>
        </div>
        <form className="mt-5 space-y-4" onSubmit={(event) => void handlePolicySubmit(event)}>
          <div className="overflow-hidden rounded-2xl border border-stone-200">
            <table className="min-w-full divide-y divide-stone-200 text-sm">
              <thead className="bg-stone-50 text-left text-stone-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">País</th>
                  <th className="px-4 py-3 font-semibold">Moneda</th>
                  <th className="px-4 py-3 font-semibold">Recomendado</th>
                  <th className="px-4 py-3 font-semibold">Policy actual</th>
                  <th className="px-4 py-3 font-semibold">Estado</th>
                  <th className="px-4 py-3 font-semibold">Web</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {(summary?.countries ?? []).map((item) => (
                  <tr key={item.countryCode}>
                    <td className="px-4 py-3 font-medium text-stone-900">{item.countryCode}</td>
                    <td className="px-4 py-3 text-stone-600">{item.currency}</td>
                    <td className="px-4 py-3 text-stone-700">{item.providerRecommended}</td>
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Provider ${item.countryCode}`}
                        value={policyDraft[item.countryCode] ?? item.providerDefault}
                        onChange={(event) => {
                          const value = event.target.value as Provider;
                          setPolicyDraft((current) => ({ ...current, [item.countryCode]: value }));
                        }}
                        className="w-full rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                      >
                        {providerOptions.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${item.status === 'CUSTOM' ? 'border-copper/30 bg-copper/10 text-copper' : 'border-emerald-300 bg-emerald-50 text-emerald-900'}`}>
                        {item.status === 'CUSTOM' ? 'Custom' : 'Recomendado'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${item.enabled ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
                        {item.enabled ? 'Activo en web' : 'Inactivo por ahora'}
                      </span>
                    </td>
                  </tr>
                ))}
                {!loading && (summary?.countries ?? []).length === 0 ? (
                  <tr>
                    <td className="px-4 py-4 text-stone-500" colSpan={6}>No hay países configurados.</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={savingPolicy || loading}
              className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingPolicy ? 'Guardando...' : 'Guardar policy'}
            </button>
            {policyFeedback ? <p className="text-sm text-stone-600">{policyFeedback}</p> : null}
          </div>
        </form>
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div>
            <h2 className="text-lg font-semibold text-ink">Override por cuenta</h2>
            <p className="text-sm text-stone-600">Consulta y edición puntual de provider para una cuenta existente.</p>
          </div>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <input
              value={accountIdInput}
              onChange={(event) => setAccountIdInput(event.target.value)}
              placeholder="accountId"
              className="flex-1 rounded-2xl border border-stone-300 px-4 py-2 text-sm text-stone-900"
            />
            <button
              type="button"
              onClick={() => void handleOverrideLookup()}
              disabled={loadingOverride}
              className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loadingOverride ? 'Consultando...' : 'Consultar override'}
            </button>
          </div>
          {overrideFeedback ? <p className="mt-3 text-sm text-stone-600">{overrideFeedback}</p> : null}
          {overrideData ? (
            <div className="mt-5 space-y-4 rounded-2xl border border-stone-200 bg-stone-50 p-4">
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Cuenta</p>
                  <p className="mt-1 text-sm font-semibold text-stone-900">{overrideData.account.businessName}</p>
                  <p className="text-sm text-stone-600">{overrideData.account.countryCode}</p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Owner</p>
                  <p className="mt-1 text-sm font-semibold text-stone-900">{overrideData.account.owner ? `${overrideData.account.owner.nombre} ${overrideData.account.owner.apellido}` : 'Sin owner'}</p>
                  <p className="text-sm text-stone-600">{overrideData.account.owner?.email ?? 'Sin email'}</p>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-2 text-sm text-stone-700">
                  <span className="block font-medium">Override</span>
                  <select
                    value={overrideDraft}
                    onChange={(event) => setOverrideDraft(event.target.value as Provider | '')}
                    className="w-full rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                  >
                    <option value="">Sin override</option>
                    {providerOptions.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <div className="space-y-2 text-sm text-stone-700">
                  <p className="font-medium">Resultado actual</p>
                  <p className="text-stone-900">Provider efectivo: {overrideData.effectiveProvider ?? 'Bloqueado'}</p>
                  <p className="text-stone-600">Razón: {overrideData.reason}</p>
                  <p className="text-stone-600">Mensaje: {overrideData.message}</p>
                  <p className="text-stone-600">Existing provider: {overrideData.existingProvider ?? 'Ninguno'}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={savingOverride}
                  onClick={() => void handleOverrideSubmit(overrideDraft || null)}
                  className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {savingOverride ? 'Guardando...' : 'Guardar override'}
                </button>
                <button
                  type="button"
                  disabled={savingOverride}
                  onClick={() => void handleOverrideSubmit(null)}
                  className="rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Limpiar override
                </button>
                <p className="text-sm text-stone-500">Actualizado: {formatDateTime(overrideData.updatedAt)}</p>
              </div>
            </div>
          ) : null}
        </div>

        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div>
            <h2 className="text-lg font-semibold text-ink">Preview de selección</h2>
            <p className="text-sm text-stone-600">Simula la decisión del selector sin crear checkout ni payment-link.</p>
          </div>
          <form className="mt-5 space-y-4" onSubmit={(event) => void handlePreviewSubmit(event)}>
            <label className="block space-y-2 text-sm text-stone-700">
              <span className="font-medium">accountId opcional</span>
              <input
                value={previewForm.accountId}
                onChange={(event) => setPreviewForm((current) => ({ ...current, accountId: event.target.value }))}
                placeholder="Si se informa, se usa el contexto real de la cuenta"
                className="w-full rounded-2xl border border-stone-300 px-4 py-2 text-sm text-stone-900"
              />
            </label>
            <div className="grid gap-4 md:grid-cols-3">
              <label className="space-y-2 text-sm text-stone-700">
                <span className="block font-medium">País</span>
                <input
                  value={previewForm.countryCode}
                  onChange={(event) => setPreviewForm((current) => ({ ...current, countryCode: event.target.value.toUpperCase() }))}
                  maxLength={2}
                  className="w-full rounded-2xl border border-stone-300 px-3 py-2 text-sm text-stone-900"
                />
              </label>
              <label className="space-y-2 text-sm text-stone-700">
                <span className="block font-medium">Plan</span>
                <select
                  value={previewForm.plan}
                  onChange={(event) => setPreviewForm((current) => ({ ...current, plan: event.target.value as AccountPlan }))}
                  className="w-full rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                >
                  {accountPlanOptions.map((plan) => (
                    <option key={plan} value={plan}>{plan}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-2 text-sm text-stone-700">
                <span className="block font-medium">Billing cycle</span>
                <select
                  value={previewForm.billingCycle}
                  onChange={(event) => setPreviewForm((current) => ({ ...current, billingCycle: event.target.value as BillingCycle }))}
                  className="w-full rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                >
                  <option value="monthly">Mensual</option>
                  <option value="annual">Anual</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={previewLoading}
                className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {previewLoading ? 'Calculando...' : 'Ejecutar preview'}
              </button>
              {previewError ? <p className="text-sm text-rose-700">{previewError}</p> : null}
            </div>
          </form>
          {previewResult ? (
            <div className="mt-5 space-y-4 rounded-2xl border border-stone-200 bg-stone-50 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${toneClass(previewResult.decision === 'BLOCKED' ? 'failed' : 'ok')}`}>
                  {previewResult.decision}
                </span>
                {previewResult.code ? (
                  <span className="inline-flex rounded-full border border-rose-300 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-900">
                    {previewResult.code}
                  </span>
                ) : null}
                <p className="text-sm font-semibold text-stone-900">{previewResult.provider ?? 'Sin provider'}</p>
                <p className="text-sm text-stone-600">{previewResult.reason}</p>
              </div>
              <p className="text-sm text-stone-700">{previewResult.message}</p>
              {previewResult.diagnostics.existingProvider ? (
                <p className="rounded-2xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                  Existing provider preservado: {previewResult.diagnostics.existingProvider}. El selector no migra cuentas existentes automaticamente.
                </p>
              ) : null}
              <div className="grid gap-2 text-sm text-stone-600 md:grid-cols-2">
                <p>País: {previewResult.countryCode}</p>
                <p>Moneda: {previewResult.currency}</p>
                <p>Plan: {previewResult.plan}</p>
                <p>Ciclo: {previewResult.billingCycle}</p>
                <p>Existing provider: {previewResult.diagnostics.existingProvider ?? 'Ninguno'}</p>
                <p>Override cuenta: {previewResult.diagnostics.accountOverrideProvider ?? 'Ninguno'}</p>
                <p>Policy país: {previewResult.diagnostics.countryPolicyProvider ?? 'Sin policy'}</p>
                <p>Decisión por override: {previewResult.reason === 'ACCOUNT_OVERRIDE' ? 'Sí' : 'No'}</p>
                <p>Decisión por policy: {previewResult.reason === 'COUNTRY_DEFAULT' ? 'Sí' : 'No'}</p>
                <p>Rebill remote plan: {previewResult.diagnostics.rebillRemotePlanIdPresent ? 'Disponible' : 'Faltante'}</p>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-ink">Estado operativo</h2>
              <p className="text-sm text-stone-600">Disponibilidad actual de los providers y cobertura de planes remotos.</p>
            </div>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-stone-900">Mercado Pago</h3>
                <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusBadge(Boolean(summary?.operationalStatus.mercadoPago.operational), Boolean(summary?.operationalStatus.mercadoPago.configured))}`}>
                  {summary?.operationalStatus.mercadoPago.operational ? 'Operativo' : summary?.operationalStatus.mercadoPago.configured ? 'Con error' : 'Sin config'}
                </span>
              </div>
              <div className="mt-3 space-y-2 text-sm text-stone-600">
                <p>Configurado: {summary?.operationalStatus.mercadoPago.configured ? 'Sí' : 'No'}</p>
                <p>Enabled: {summary?.operationalStatus.mercadoPago.enabled ? 'Sí' : 'No'}</p>
                {summary?.operationalStatus.mercadoPago.warningMessage ? <p>{summary.operationalStatus.mercadoPago.warningMessage}</p> : null}
                {summary?.operationalStatus.mercadoPago.errorMessage ? <p className="text-rose-700">{summary.operationalStatus.mercadoPago.errorMessage}</p> : null}
              </div>
            </div>
            <div className="rounded-2xl border border-stone-200 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-stone-900">Rebill</h3>
                <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusBadge(Boolean(summary?.operationalStatus.rebill.operational), Boolean(summary?.operationalStatus.rebill.configured))}`}>
                  {summary?.operationalStatus.rebill.operational ? 'Operativo' : summary?.operationalStatus.rebill.configured ? 'Con error' : 'Sin config'}
                </span>
              </div>
              <div className="mt-3 space-y-2 text-sm text-stone-600">
                <p>Configurado: {summary?.operationalStatus.rebill.configured ? 'Sí' : 'No'}</p>
                <p>Enabled: {summary?.operationalStatus.rebill.enabled ? 'Sí' : 'No'}</p>
                {summary?.operationalStatus.rebill.warningMessage ? <p>{summary.operationalStatus.rebill.warningMessage}</p> : null}
                {summary?.operationalStatus.rebill.errorMessage ? <p className="text-rose-700">{summary.operationalStatus.rebill.errorMessage}</p> : null}
              </div>
            </div>
          </div>
          <div className="mt-5 overflow-hidden rounded-2xl border border-stone-200">
            <table className="min-w-full divide-y divide-stone-200 text-sm">
              <thead className="bg-stone-50 text-left text-stone-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Plan</th>
                  <th className="px-4 py-3 font-semibold">Mensual</th>
                  <th className="px-4 py-3 font-semibold">Anual</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {(summary?.operationalStatus.rebill.plans ?? []).map((item) => (
                  <tr key={item.plan}>
                    <td className="px-4 py-3 font-medium text-stone-900">{item.plan}</td>
                    <td className="px-4 py-3 text-stone-600">{item.monthly.remotePlanIdSandbox || item.monthly.remotePlanIdProduction ? 'OK' : 'Faltante'}</td>
                    <td className="px-4 py-3 text-stone-600">{item.annual.remotePlanIdSandbox || item.annual.remotePlanIdProduction ? 'OK' : 'Faltante'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(summary?.operationalStatus.warnings ?? []).length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {summary?.operationalStatus.warnings.map((warning) => (
                <span key={warning} className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">{warning}</span>
              ))}
            </div>
          ) : null}
        </div>

        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div>
            <h2 className="text-lg font-semibold text-ink">Auditoría reciente</h2>
            <p className="text-sm text-stone-600">Cambios manuales de policy y override realizados desde Superadmin.</p>
          </div>
          <div className="mt-5 space-y-3">
            {(summary?.audit ?? []).map((item) => (
              <article key={item.id} className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-stone-900">{item.action}</p>
                  <p className="text-xs text-stone-500">{formatDateTime(item.createdAt)}</p>
                </div>
                <div className="mt-2 space-y-1 text-sm text-stone-600">
                  <p>Entidad: {item.entityType}{item.entityId ? ` #${item.entityId}` : ''}</p>
                  <p>Usuario: {item.actorUserId ?? 'Sistema'}</p>
                  <p>IP: {item.ip ?? 'Sin datos'}</p>
                </div>
              </article>
            ))}
            {!loading && (summary?.audit ?? []).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 px-4 py-6 text-sm text-stone-500">
                Todavía no hay movimientos auditados para provider selection.
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
