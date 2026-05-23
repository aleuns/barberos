import { FormEvent, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { SystemPageHeader, SystemSectionNav, toneClass } from './SystemShared';

type ConfigSource = 'db' | 'env' | 'missing';
type RuntimeConfigSource = 'database' | 'environment_fallback' | 'missing';

type MercadoPagoConfigResponse = {
  source: RuntimeConfigSource;
  operational: boolean;
  environment: 'sandbox' | 'production';
  strictCredentialValidation: boolean;
  sellerUserId: string | null;
  sellerUserIdMasked: string | null;
  backUrl: string | null;
  notificationUrl: string | null;
  successUrl: string | null;
  failureUrl: string | null;
  pendingUrl: string | null;
  enabledCountries: string[];
  lastError: string | null;
  databaseConfigured: boolean;
  environmentFallbackAvailable: boolean;
  warningCode: string | null;
  warningMessage: string | null;
  warningHint: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  sources: Record<string, RuntimeConfigSource>;
  secrets: {
    accessToken: { maskedValue: string | null; lastFour: string | null };
    publicKey: { maskedValue: string | null; lastFour: string | null };
    clientSecret: { maskedValue: string | null; lastFour: string | null };
    webhookSecret: { maskedValue: string | null; lastFour: string | null };
  };
};

type ConnectionTestResponse = {
  ok: boolean;
  message?: string;
  source?: RuntimeConfigSource;
  warningMessage?: string | null;
  tokenOwner?: {
    userId: string;
    nickname: string | null;
    emailMasked: string | null;
    countryId: string | null;
    siteId: string | null;
  };
  matchesConfiguredSeller?: boolean | null;
};

type ImportEnvResponse = {
  ok: boolean;
  message?: string;
  config?: MercadoPagoConfigResponse;
};

type TestSubscriptionResponse = {
  ok: boolean;
  message?: string;
  preapproval?: {
    preapprovalId: string;
    collectorId: string | number | null;
    applicationId: string | number | null;
    status: string | null;
    hasSandboxInitPoint: boolean;
    hasInitPoint: boolean;
    finalCheckoutUrl: string | null;
  };
};

type DraftState = {
  environment: 'sandbox' | 'production';
  sellerUserId: string;
  backUrl: string;
  notificationUrl: string;
  successUrl: string;
  failureUrl: string;
  pendingUrl: string;
  enabledCountries: string;
  accessToken: string;
  publicKey: string;
  clientSecret: string;
  webhookSecret: string;
};

const initialDraft: DraftState = {
  environment: 'sandbox',
  sellerUserId: '',
  backUrl: '',
  notificationUrl: '',
  successUrl: '',
  failureUrl: '',
  pendingUrl: '',
  enabledCountries: 'AR, UY, CL',
  accessToken: '',
  publicKey: '',
  clientSecret: '',
  webhookSecret: '',
};

function sourceBadge(source: ConfigSource) {
  if (source === 'db') {
    return 'border-emerald-300 bg-emerald-50 text-emerald-900';
  }

  if (source === 'env') {
    return 'border-amber-300 bg-amber-50 text-amber-900';
  }

  return 'border-stone-300 bg-stone-100 text-stone-700';
}

function runtimeSourceBadge(source: RuntimeConfigSource) {
  if (source === 'database') {
    return 'border-emerald-300 bg-emerald-50 text-emerald-900';
  }

  if (source === 'environment_fallback') {
    return 'border-amber-300 bg-amber-50 text-amber-900';
  }

  return 'border-rose-300 bg-rose-50 text-rose-900';
}

function normalizeNullableString(value: string) {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function SystemMercadoPagoPage() {
  const [config, setConfig] = useState<MercadoPagoConfigResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftState>(initialDraft);
  const [saving, setSaving] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [testingSubscription, setTestingSubscription] = useState(false);
  const [importingEnv, setImportingEnv] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [connectionResult, setConnectionResult] = useState<ConnectionTestResponse | null>(null);
  const [testPayerEmail, setTestPayerEmail] = useState('');
  const [testBusinessName, setTestBusinessName] = useState('BarberOS Test');
  const [testPlan, setTestPlan] = useState<'PROFESSIONAL' | 'MULTI_BRANCH'>('PROFESSIONAL');
  const [testSubscriptionResult, setTestSubscriptionResult] = useState<TestSubscriptionResponse | null>(null);

  async function load() {
    try {
      const response = await api.get<MercadoPagoConfigResponse>('/system/mercadopago');
      const nextConfig = response.data;
      setConfig(nextConfig);
      setLoadError(null);
      setDraft({
        environment: nextConfig.environment,
        sellerUserId: nextConfig.sellerUserId ?? '',
        backUrl: nextConfig.backUrl ?? '',
        notificationUrl: nextConfig.notificationUrl ?? '',
        successUrl: nextConfig.successUrl ?? '',
        failureUrl: nextConfig.failureUrl ?? '',
        pendingUrl: nextConfig.pendingUrl ?? '',
        enabledCountries: nextConfig.enabledCountries.join(', '),
        accessToken: '',
        publicKey: '',
        clientSecret: '',
        webhookSecret: '',
      });
    } catch (error: any) {
      setConfig(null);
      setLoadError(error?.response?.data?.message ?? 'No pudimos cargar la configuración de Mercado Pago.');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function saveConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setStatusMessage(null);

    try {
      await api.put('/system/mercadopago', {
        environment: draft.environment,
        sellerUserId: normalizeNullableString(draft.sellerUserId),
        backUrl: normalizeNullableString(draft.backUrl),
        notificationUrl: normalizeNullableString(draft.notificationUrl),
        successUrl: normalizeNullableString(draft.successUrl),
        failureUrl: normalizeNullableString(draft.failureUrl),
        pendingUrl: normalizeNullableString(draft.pendingUrl),
        enabledCountries: draft.enabledCountries.split(',').map((item) => item.trim().toUpperCase()).filter(Boolean),
        accessToken: normalizeNullableString(draft.accessToken) ?? undefined,
        publicKey: normalizeNullableString(draft.publicKey) ?? undefined,
        clientSecret: normalizeNullableString(draft.clientSecret) ?? undefined,
        webhookSecret: normalizeNullableString(draft.webhookSecret) ?? undefined,
      });

      await load();
      setDraft((current) => ({
        ...current,
        accessToken: '',
        publicKey: '',
        clientSecret: '',
        webhookSecret: '',
      }));
      setStatusMessage('Configuración actualizada.');
    } catch (error) {
      setStatusMessage('No pudimos guardar la configuración de Mercado Pago.');
    } finally {
      setSaving(false);
    }
  }

  async function testConnection() {
    setTestingConnection(true);
    setStatusMessage(null);

    try {
      const response = await api.post<ConnectionTestResponse>('/system/mercadopago/test-connection');
      setConnectionResult(response.data);
      setStatusMessage(response.data.ok ? 'Conexión validada contra users/me.' : response.data.message ?? 'Conexión inválida.');
      await load();
    } catch (error: any) {
      setConnectionResult(error?.response?.data ?? { ok: false, message: 'No pudimos validar la conexión.' });
      setStatusMessage(error?.response?.data?.message ?? 'No pudimos validar la conexión.');
      await load();
    } finally {
      setTestingConnection(false);
    }
  }

  async function createTestSubscription() {
    setTestingSubscription(true);
    setStatusMessage(null);

    try {
      const response = await api.post<TestSubscriptionResponse>('/system/mercadopago/test-subscription', {
        payerEmail: testPayerEmail,
        businessName: testBusinessName,
        plan: testPlan,
        countryCode: 'AR',
      });
      setTestSubscriptionResult(response.data);
      setStatusMessage(response.data.ok ? 'Suscripción de prueba creada.' : response.data.message ?? 'No se pudo crear la suscripción de prueba.');
      await load();
    } catch (error: any) {
      setTestSubscriptionResult(error?.response?.data ?? { ok: false, message: 'No se pudo crear la suscripción de prueba.' });
      setStatusMessage(error?.response?.data?.message ?? 'No se pudo crear la suscripción de prueba.');
      await load();
    } finally {
      setTestingSubscription(false);
    }
  }

  async function importFromEnv() {
    setImportingEnv(true);
    setStatusMessage(null);

    try {
      const replaceExisting = config?.databaseConfigured
        ? window.confirm('Ya existe configuración en DB. ¿Querés reemplazarla explícitamente con los valores actuales de .env?')
        : false;

      if (config?.databaseConfigured && !replaceExisting) {
        setStatusMessage('Importación cancelada. La configuración actual en DB no fue reemplazada.');
        return;
      }

      const response = await api.post<ImportEnvResponse>('/system/mercadopago/import-env', {
        replaceExisting,
      });
      setStatusMessage(response.data.ok ? 'Configuración importada desde .env a DB cifrada.' : response.data.message ?? 'No se pudo importar desde .env.');
      await load();
    } catch (error: any) {
      setStatusMessage(error?.response?.data?.message ?? 'No se pudo importar desde .env.');
      await load();
    } finally {
      setImportingEnv(false);
    }
  }

  if (!config && !loadError) {
    return <div className="text-stone-500">Cargando configuración de Mercado Pago...</div>;
  }

  if (!config) {
    return (
      <div className="space-y-6">
        <SystemPageHeader title="Mercado Pago" description="Credenciales operativas, settings no secretos, validación contra users/me y pruebas controladas de suscripción recurrente." />
        <SystemSectionNav />
        <div className="rounded-3xl border border-rose-300 bg-rose-50 p-5 text-sm text-rose-900 shadow-sm">
          <p className="font-semibold">No pudimos cargar Mercado Pago.</p>
          <p className="mt-2">{loadError}</p>
          <button type="button" className="mt-4 rounded-2xl border border-rose-300 bg-white px-4 py-2 font-semibold text-rose-900" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  const valueCards = [
    { label: 'Access token', value: config.secrets.accessToken.maskedValue ?? 'Sin configurar', source: config.sources.accessToken },
    { label: 'Public key', value: config.secrets.publicKey.maskedValue ?? 'Sin configurar', source: config.sources.publicKey },
    { label: 'Webhook secret', value: config.secrets.webhookSecret.maskedValue ?? 'Sin configurar', source: config.sources.webhookSecret },
    { label: 'Seller user id', value: config.sellerUserIdMasked ?? 'Sin configurar', source: config.sources.sellerUserId },
    { label: 'Back URL', value: config.backUrl ?? 'Sin configurar', source: config.sources.backUrl },
    { label: 'Notification URL', value: config.notificationUrl ?? 'Sin configurar', source: config.sources.notificationUrl },
  ];

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Mercado Pago" description="Credenciales operativas, settings no secretos, validación contra users/me y pruebas controladas de suscripción recurrente." />
      <SystemSectionNav />
      {config.source === 'environment_fallback' ? (
        <div className="rounded-3xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-semibold">Mercado Pago está usando credenciales desde .env.</p>
            <span className="cursor-help rounded-full border border-amber-400 px-3 py-1 text-xs font-semibold uppercase" title={config.warningHint ?? undefined}>i</span>
          </div>
          <p className="mt-2">{config.warningMessage}</p>
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {valueCards.map((item) => (
          <div key={item.label} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{item.label}</p>
              <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase ${runtimeSourceBadge(item.source)}`}>{item.source}</span>
            </div>
            <p className="mt-3 break-all text-sm font-semibold text-stone-900">{item.value}</p>
          </div>
        ))}
      </div>
      <div className={`rounded-3xl border p-4 text-sm ${toneClass(config.operational ? (statusMessage && statusMessage.toLowerCase().includes('no pud') ? 'critical' : config.source === 'environment_fallback' ? 'warning' : 'ok') : 'critical')}`}>
        <p className="font-semibold">Ambiente activo: {config.environment}</p>
        <p className="mt-1">Fuente activa: <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase ${runtimeSourceBadge(config.source)}`}>{config.source}</span></p>
        <p className="mt-1">Operativa: {config.operational ? 'Sí' : 'No'}</p>
        <p className="mt-1">Validación estricta por env: {config.strictCredentialValidation ? 'Activa' : 'Inactiva'}</p>
        <p className="mt-1">Error actual: {config.errorMessage ?? 'Sin errores de configuración'}</p>
        <p className="mt-1">Último error sanitizado: {config.lastError ?? 'Sin errores recientes'}</p>
        {statusMessage ? <p className="mt-2">{statusMessage}</p> : null}
      </div>
      <form className="grid gap-6 xl:grid-cols-[1.4fr_1fr]" onSubmit={(event) => void saveConfig(event)}>
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <h2 className="font-display text-2xl text-ink">Configuración segura</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <label className="space-y-2 text-sm text-stone-700">
              <span>Ambiente operativo</span>
              <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.environment} onChange={(event) => setDraft((current) => ({ ...current, environment: event.target.value as 'sandbox' | 'production' }))}>
                <option value="sandbox">Sandbox</option>
                <option value="production">Production</option>
              </select>
            </label>
            <label className="space-y-2 text-sm text-stone-700">
              <span>Seller user id</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.sellerUserId} onChange={(event) => setDraft((current) => ({ ...current, sellerUserId: event.target.value }))} />
            </label>
            <label className="space-y-2 text-sm text-stone-700">
              <span>Back URL</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.backUrl} onChange={(event) => setDraft((current) => ({ ...current, backUrl: event.target.value }))} />
            </label>
            <label className="space-y-2 text-sm text-stone-700">
              <span>Notification URL</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.notificationUrl} onChange={(event) => setDraft((current) => ({ ...current, notificationUrl: event.target.value }))} />
            </label>
            <label className="space-y-2 text-sm text-stone-700">
              <span>Success URL</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.successUrl} onChange={(event) => setDraft((current) => ({ ...current, successUrl: event.target.value }))} />
            </label>
            <label className="space-y-2 text-sm text-stone-700">
              <span>Failure URL</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.failureUrl} onChange={(event) => setDraft((current) => ({ ...current, failureUrl: event.target.value }))} />
            </label>
            <label className="space-y-2 text-sm text-stone-700">
              <span>Pending URL</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.pendingUrl} onChange={(event) => setDraft((current) => ({ ...current, pendingUrl: event.target.value }))} />
            </label>
            <label className="space-y-2 text-sm text-stone-700">
              <span>Países habilitados</span>
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.enabledCountries} onChange={(event) => setDraft((current) => ({ ...current, enabledCountries: event.target.value }))} />
            </label>
            <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
              <span>Reemplazar access token</span>
              <input type="password" autoComplete="new-password" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.accessToken} onChange={(event) => setDraft((current) => ({ ...current, accessToken: event.target.value }))} placeholder="Se guarda cifrado en DB" />
            </label>
            <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
              <span>Reemplazar public key</span>
              <input type="password" autoComplete="new-password" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.publicKey} onChange={(event) => setDraft((current) => ({ ...current, publicKey: event.target.value }))} placeholder="Se guarda cifrado en DB" />
            </label>
            <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
              <span>Reemplazar client secret</span>
              <input type="password" autoComplete="new-password" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.clientSecret} onChange={(event) => setDraft((current) => ({ ...current, clientSecret: event.target.value }))} placeholder="Opcional" />
            </label>
            <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
              <span>Reemplazar webhook secret</span>
              <input type="password" autoComplete="new-password" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={draft.webhookSecret} onChange={(event) => setDraft((current) => ({ ...current, webhookSecret: event.target.value }))} placeholder="Opcional" />
            </label>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="submit" disabled={saving} className="rounded-2xl bg-stone-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
              {saving ? 'Guardando...' : 'Guardar configuración'}
            </button>
            <button type="button" disabled={importingEnv} className="rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void importFromEnv()}>
              {importingEnv ? 'Importando...' : 'Importar desde .env'}
            </button>
          </div>
        </div>
        <div className="space-y-6">
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl text-ink">Validación</h2>
            <p className="mt-2 text-sm text-stone-600">Consulta `users/me` con el access token operativo y compara el owner contra el seller configurado.</p>
            <button type="button" disabled={testingConnection} className="mt-5 rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void testConnection()}>
              {testingConnection ? 'Validando...' : 'Probar conexión'}
            </button>
            {connectionResult ? (
              <div className={`mt-4 rounded-2xl border p-4 text-sm ${toneClass(connectionResult.ok ? 'ok' : 'critical')}`}>
                <p>Resultado: {connectionResult.ok ? 'OK' : 'Error'}</p>
                <p className="mt-1">Fuente validada: {connectionResult.source ?? 'Sin datos'}</p>
                <p className="mt-1">Owner token: {connectionResult.tokenOwner?.userId ?? 'Sin datos'}</p>
                <p className="mt-1">Match seller: {connectionResult.matchesConfiguredSeller === null || connectionResult.matchesConfiguredSeller === undefined ? 'No verificado' : connectionResult.matchesConfiguredSeller ? 'Sí' : 'No'}</p>
                {connectionResult.warningMessage ? <p className="mt-1">Aviso: {connectionResult.warningMessage}</p> : null}
                {connectionResult.message ? <p className="mt-1">Detalle: {connectionResult.message}</p> : null}
              </div>
            ) : null}
          </div>
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-display text-2xl text-ink">Suscripción de prueba</h2>
            <div className="mt-4 space-y-3 text-sm">
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Email comprador test" value={testPayerEmail} onChange={(event) => setTestPayerEmail(event.target.value)} />
              <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Business name" value={testBusinessName} onChange={(event) => setTestBusinessName(event.target.value)} />
              <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={testPlan} onChange={(event) => setTestPlan(event.target.value as 'PROFESSIONAL' | 'MULTI_BRANCH')}>
                <option value="PROFESSIONAL">Professional</option>
                <option value="MULTI_BRANCH">Multi Sucursal</option>
              </select>
            </div>
            <button type="button" disabled={testingSubscription || !testPayerEmail} className="mt-5 rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void createTestSubscription()}>
              {testingSubscription ? 'Creando...' : 'Crear suscripción de prueba'}
            </button>
            {testSubscriptionResult ? (
              <div className={`mt-4 rounded-2xl border p-4 text-sm ${toneClass(testSubscriptionResult.ok ? 'ok' : 'critical')}`}>
                <p>Resultado: {testSubscriptionResult.ok ? 'OK' : 'Error'}</p>
                <p className="mt-1">Preapproval: {testSubscriptionResult.preapproval?.preapprovalId ?? 'Sin datos'}</p>
                <p className="mt-1">Estado: {testSubscriptionResult.preapproval?.status ?? testSubscriptionResult.message ?? 'Sin datos'}</p>
                {testSubscriptionResult.preapproval?.finalCheckoutUrl ? <a className="mt-2 inline-block text-sm font-semibold text-copper underline" href={testSubscriptionResult.preapproval.finalCheckoutUrl} target="_blank" rel="noreferrer">Abrir checkout</a> : null}
              </div>
            ) : null}
          </div>
        </div>
      </form>
    </div>
  );
}