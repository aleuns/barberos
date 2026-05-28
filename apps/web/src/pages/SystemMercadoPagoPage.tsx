import { FormEvent, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { SystemPageHeader, SystemSectionNav, toneClass } from './SystemShared';

type RuntimeConfigSource = 'database' | 'environment_fallback' | 'missing';
type EnvironmentSection = 'smtp' | 'mercadopago' | 'server';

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

type SmtpConfigResponse = {
  source: RuntimeConfigSource;
  sourceLabel: 'DB_ENCRYPTED' | 'ENVIRONMENT_FALLBACK' | 'MISSING';
  operational: boolean;
  host: string | null;
  port: number | null;
  secure: boolean | null;
  from: string | null;
  replyTo: string | null;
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
    user: { maskedValue: string | null; lastFour: string | null };
    pass: { maskedValue: string | null; lastFour: string | null };
  };
};

type RuntimeSecretsResponse = {
  jwtSecretConfigured: boolean;
  jwtSecretSource: {
    type: 'process' | 'env_file' | 'missing';
    label: string;
    fingerprint: string | null;
  };
  systemSecretEncryptionKeyConfigured: boolean;
  systemSecretEncryptionKeySource: {
    type: 'process' | 'env_file' | 'missing';
    label: string;
    fingerprint: string | null;
  };
  totpAvailable: boolean;
  loadedEnvFiles: string[];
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

type ImportEnvResponse<T> = {
  ok: boolean;
  message?: string;
  config?: T;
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

type SmtpTestResponse = {
  ok: boolean;
  message?: string;
  result?: {
    acceptedCount: number;
    rejectedCount: number;
    pendingCount: number;
    messageId: string | null;
  };
};

type MercadoPagoDraftState = {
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

type SmtpDraftState = {
  host: string;
  port: string;
  secure: boolean;
  from: string;
  replyTo: string;
  user: string;
  pass: string;
};

type VariableRow = {
  id: string;
  category: string;
  label: string;
  source: RuntimeConfigSource | 'environment_only';
  value: string;
  fullValue?: string | null;
  lastFour?: string | null;
  secret?: boolean;
  canEdit?: boolean;
  canReveal?: boolean;
};

const initialMercadoPagoDraft: MercadoPagoDraftState = {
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

const initialSmtpDraft: SmtpDraftState = {
  host: '',
  port: '587',
  secure: false,
  from: '',
  replyTo: '',
  user: '',
  pass: '',
};

function normalizeNullableString(value: string) {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function sourceBadge(source: RuntimeConfigSource | 'environment_only') {
  if (source === 'database') {
    return 'border-emerald-300 bg-emerald-50 text-emerald-900';
  }

  if (source === 'environment_fallback' || source === 'environment_only') {
    return 'border-amber-300 bg-amber-50 text-amber-900';
  }

  return 'border-rose-300 bg-rose-50 text-rose-900';
}

function sourceLabel(source: RuntimeConfigSource | 'environment_only') {
  if (source === 'database') {
    return 'DB_ENCRYPTED';
  }

  if (source === 'environment_fallback') {
    return 'ENVIRONMENT_FALLBACK';
  }

  if (source === 'environment_only') {
    return 'SERVER_ENV_ONLY';
  }

  return 'MISSING';
}

function renderValue(row: VariableRow, revealed: boolean) {
  if (row.secret) {
    if (!revealed) {
      return row.value;
    }

    return row.lastFour ? `Cifrado. Termina en ${row.lastFour}` : row.value;
  }

  if (!revealed && row.value.length > 56) {
    return `${row.value.slice(0, 56)}...`;
  }

  return row.fullValue ?? row.value;
}

function VariableTable({ rows, revealedRows, onToggleReveal, onEdit }: {
  rows: VariableRow[];
  revealedRows: Record<string, boolean>;
  onToggleReveal: (rowId: string) => void;
  onEdit: () => void;
}) {
  return (
    <div className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
      <div className="grid grid-cols-[1.1fr_1.2fr_2.2fr_1fr] gap-3 border-b border-stone-200 bg-stone-50 px-5 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">
        <span>Categoria</span>
        <span>Variable</span>
        <span>Valor</span>
        <span>Acciones</span>
      </div>
      <div>
        {rows.map((row) => (
          <div key={row.id} className="grid grid-cols-[1.1fr_1.2fr_2.2fr_1fr] gap-3 border-b border-stone-100 px-5 py-4 text-sm last:border-b-0">
            <div className="text-stone-600">{row.category}</div>
            <div className="font-semibold text-stone-900">{row.label}</div>
            <div className="space-y-2">
              <p className="break-all text-stone-700">{renderValue(row, Boolean(revealedRows[row.id]))}</p>
              <span className={`inline-flex rounded-full border px-3 py-1 text-[11px] font-semibold uppercase ${sourceBadge(row.source)}`}>{sourceLabel(row.source)}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {row.canEdit === false && row.canReveal === false ? (
                <span className="self-center text-xs font-medium text-stone-500">Solo estado</span>
              ) : null}
              {row.canEdit === false ? null : (
                <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700" onClick={onEdit}>
                  Editar
                </button>
              )}
              {row.canReveal === false ? null : (
                <button type="button" className="rounded-2xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700" onClick={() => onToggleReveal(row.id)}>
                  {revealedRows[row.id] ? 'Ocultar' : row.secret ? 'Detalle' : 'Ver'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SystemMercadoPagoPage() {
  const [activeSection, setActiveSection] = useState<EnvironmentSection>('smtp');
  const [runtimeSecrets, setRuntimeSecrets] = useState<RuntimeSecretsResponse | null>(null);
  const [smtpConfig, setSmtpConfig] = useState<SmtpConfigResponse | null>(null);
  const [mercadoPagoConfig, setMercadoPagoConfig] = useState<MercadoPagoConfigResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [smtpDraft, setSmtpDraft] = useState<SmtpDraftState>(initialSmtpDraft);
  const [mercadoPagoDraft, setMercadoPagoDraft] = useState<MercadoPagoDraftState>(initialMercadoPagoDraft);
  const [editingSmtp, setEditingSmtp] = useState(false);
  const [editingMercadoPago, setEditingMercadoPago] = useState(false);
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [savingMercadoPago, setSavingMercadoPago] = useState(false);
  const [importingSmtp, setImportingSmtp] = useState(false);
  const [importingMercadoPago, setImportingMercadoPago] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [testingSubscription, setTestingSubscription] = useState(false);
  const [smtpStatusMessage, setSmtpStatusMessage] = useState<string | null>(null);
  const [mercadoPagoStatusMessage, setMercadoPagoStatusMessage] = useState<string | null>(null);
  const [smtpTestTarget, setSmtpTestTarget] = useState('');
  const [smtpTestResult, setSmtpTestResult] = useState<SmtpTestResponse | null>(null);
  const [connectionResult, setConnectionResult] = useState<ConnectionTestResponse | null>(null);
  const [testPayerEmail, setTestPayerEmail] = useState('');
  const [testBusinessName, setTestBusinessName] = useState('BarberOS Test');
  const [testPlan, setTestPlan] = useState<'PROFESSIONAL' | 'MULTI_BRANCH'>('PROFESSIONAL');
  const [testSubscriptionResult, setTestSubscriptionResult] = useState<TestSubscriptionResponse | null>(null);
  const [revealedRows, setRevealedRows] = useState<Record<string, boolean>>({});
  const [showSecretInputs, setShowSecretInputs] = useState<Record<string, boolean>>({});
  const smtpEditorRef = useRef<HTMLFormElement | null>(null);
  const mercadoPagoEditorRef = useRef<HTMLFormElement | null>(null);

  function focusEditor(section: EnvironmentSection) {
    const target = section === 'smtp' ? smtpEditorRef.current : section === 'mercadopago' ? mercadoPagoEditorRef.current : null;
    if (!target) {
      return;
    }

    requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function startEditingSmtp() {
    setActiveSection('smtp');
    setEditingSmtp(true);
    focusEditor('smtp');
  }

  function startEditingMercadoPago() {
    setActiveSection('mercadopago');
    setEditingMercadoPago(true);
    focusEditor('mercadopago');
  }

  async function load() {
    try {
      const [runtimeSecretsResponse, smtpResponse, mercadoPagoResponse] = await Promise.all([
        api.get<RuntimeSecretsResponse>('/system/runtime-secrets'),
        api.get<SmtpConfigResponse>('/system/smtp'),
        api.get<MercadoPagoConfigResponse>('/system/mercadopago'),
      ]);

      setRuntimeSecrets(runtimeSecretsResponse.data);
      setSmtpConfig(smtpResponse.data);
      setMercadoPagoConfig(mercadoPagoResponse.data);
      setLoadError(null);
      setSmtpDraft({
        host: smtpResponse.data.host ?? '',
        port: smtpResponse.data.port ? String(smtpResponse.data.port) : '587',
        secure: Boolean(smtpResponse.data.secure),
        from: smtpResponse.data.from ?? '',
        replyTo: smtpResponse.data.replyTo ?? '',
        user: '',
        pass: '',
      });
      setMercadoPagoDraft({
        environment: mercadoPagoResponse.data.environment,
        sellerUserId: mercadoPagoResponse.data.sellerUserId ?? '',
        backUrl: mercadoPagoResponse.data.backUrl ?? '',
        notificationUrl: mercadoPagoResponse.data.notificationUrl ?? '',
        successUrl: mercadoPagoResponse.data.successUrl ?? '',
        failureUrl: mercadoPagoResponse.data.failureUrl ?? '',
        pendingUrl: mercadoPagoResponse.data.pendingUrl ?? '',
        enabledCountries: mercadoPagoResponse.data.enabledCountries.join(', '),
        accessToken: '',
        publicKey: '',
        clientSecret: '',
        webhookSecret: '',
      });
    } catch (error: any) {
      setLoadError(error?.response?.data?.message ?? 'No pudimos cargar Variables de Entorno.');
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function toggleReveal(rowId: string) {
    setRevealedRows((current) => ({
      ...current,
      [rowId]: !current[rowId],
    }));
  }

  function setSecretInputVisibility(key: string, visible: boolean) {
    setShowSecretInputs((current) => ({
      ...current,
      [key]: visible,
    }));
  }

  async function saveSmtpConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingSmtp(true);
    setSmtpStatusMessage(null);

    try {
      await api.put('/system/smtp', {
        host: normalizeNullableString(smtpDraft.host),
        port: smtpDraft.port.trim() ? Number(smtpDraft.port) : null,
        secure: smtpDraft.secure,
        from: normalizeNullableString(smtpDraft.from),
        replyTo: normalizeNullableString(smtpDraft.replyTo),
        user: normalizeNullableString(smtpDraft.user) ?? undefined,
        pass: normalizeNullableString(smtpDraft.pass) ?? undefined,
      });
      await load();
      setEditingSmtp(false);
      setSmtpDraft((current) => ({ ...current, user: '', pass: '' }));
      setSmtpStatusMessage('Configuracion SMTP actualizada.');
    } catch (error: any) {
      setSmtpStatusMessage(error?.response?.data?.message ?? 'No pudimos guardar la configuracion SMTP.');
    } finally {
      setSavingSmtp(false);
    }
  }

  async function importSmtpFromEnv() {
    if (!smtpConfig) {
      return;
    }

    setImportingSmtp(true);
    setSmtpStatusMessage(null);

    try {
      const replaceExisting = smtpConfig.databaseConfigured
        ? window.confirm('Ya existe configuracion SMTP en DB. Queres reemplazarla explicitamente con los valores actuales de .env?')
        : false;

      if (smtpConfig.databaseConfigured && !replaceExisting) {
        setSmtpStatusMessage('Importacion cancelada. La configuracion SMTP actual en DB no fue reemplazada.');
        return;
      }

      const response = await api.post<ImportEnvResponse<SmtpConfigResponse>>('/system/smtp/import-env', { replaceExisting });
      setSmtpStatusMessage(response.data.ok ? 'Configuracion SMTP importada desde .env a DB cifrada.' : response.data.message ?? 'No se pudo importar SMTP desde .env.');
      await load();
    } catch (error: any) {
      setSmtpStatusMessage(error?.response?.data?.message ?? 'No se pudo importar SMTP desde .env.');
      await load();
    } finally {
      setImportingSmtp(false);
    }
  }

  async function testSmtpSend() {
    setTestingSmtp(true);
    setSmtpStatusMessage(null);

    try {
      const response = await api.post<SmtpTestResponse>('/system/smtp/test-send', { to: smtpTestTarget });
      setSmtpTestResult(response.data);
      setSmtpStatusMessage(response.data.ok ? 'Email de prueba enviado.' : response.data.message ?? 'No se pudo enviar el email de prueba.');
      await load();
    } catch (error: any) {
      setSmtpTestResult(error?.response?.data ?? { ok: false, message: 'No se pudo enviar el email de prueba.' });
      setSmtpStatusMessage(error?.response?.data?.message ?? 'No se pudo enviar el email de prueba.');
      await load();
    } finally {
      setTestingSmtp(false);
    }
  }

  async function saveMercadoPagoConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingMercadoPago(true);
    setMercadoPagoStatusMessage(null);

    try {
      await api.put('/system/mercadopago', {
        environment: mercadoPagoDraft.environment,
        sellerUserId: normalizeNullableString(mercadoPagoDraft.sellerUserId),
        backUrl: normalizeNullableString(mercadoPagoDraft.backUrl),
        notificationUrl: normalizeNullableString(mercadoPagoDraft.notificationUrl),
        successUrl: normalizeNullableString(mercadoPagoDraft.successUrl),
        failureUrl: normalizeNullableString(mercadoPagoDraft.failureUrl),
        pendingUrl: normalizeNullableString(mercadoPagoDraft.pendingUrl),
        enabledCountries: mercadoPagoDraft.enabledCountries.split(',').map((item) => item.trim().toUpperCase()).filter(Boolean),
        accessToken: normalizeNullableString(mercadoPagoDraft.accessToken) ?? undefined,
        publicKey: normalizeNullableString(mercadoPagoDraft.publicKey) ?? undefined,
        clientSecret: normalizeNullableString(mercadoPagoDraft.clientSecret) ?? undefined,
        webhookSecret: normalizeNullableString(mercadoPagoDraft.webhookSecret) ?? undefined,
      });
      await load();
      setEditingMercadoPago(false);
      setMercadoPagoDraft((current) => ({
        ...current,
        accessToken: '',
        publicKey: '',
        clientSecret: '',
        webhookSecret: '',
      }));
      setMercadoPagoStatusMessage('Configuracion de Mercado Pago actualizada.');
    } catch (error: any) {
      setMercadoPagoStatusMessage(error?.response?.data?.message ?? 'No pudimos guardar la configuracion de Mercado Pago.');
    } finally {
      setSavingMercadoPago(false);
    }
  }

  async function importMercadoPagoFromEnv() {
    if (!mercadoPagoConfig) {
      return;
    }

    setImportingMercadoPago(true);
    setMercadoPagoStatusMessage(null);

    try {
      const replaceExisting = mercadoPagoConfig.databaseConfigured
        ? window.confirm('Ya existe configuracion de Mercado Pago en DB. Queres reemplazarla explicitamente con los valores actuales de .env?')
        : false;

      if (mercadoPagoConfig.databaseConfigured && !replaceExisting) {
        setMercadoPagoStatusMessage('Importacion cancelada. La configuracion actual en DB no fue reemplazada.');
        return;
      }

      const response = await api.post<ImportEnvResponse<MercadoPagoConfigResponse>>('/system/mercadopago/import-env', { replaceExisting });
      setMercadoPagoStatusMessage(response.data.ok ? 'Configuracion de Mercado Pago importada desde .env a DB cifrada.' : response.data.message ?? 'No se pudo importar desde .env.');
      await load();
    } catch (error: any) {
      setMercadoPagoStatusMessage(error?.response?.data?.message ?? 'No se pudo importar desde .env.');
      await load();
    } finally {
      setImportingMercadoPago(false);
    }
  }

  async function testMercadoPagoConnection() {
    setTestingConnection(true);
    setMercadoPagoStatusMessage(null);

    try {
      const response = await api.post<ConnectionTestResponse>('/system/mercadopago/test-connection');
      setConnectionResult(response.data);
      setMercadoPagoStatusMessage(response.data.ok ? 'Conexion validada contra users/me.' : response.data.message ?? 'Conexion invalida.');
      await load();
    } catch (error: any) {
      setConnectionResult(error?.response?.data ?? { ok: false, message: 'No pudimos validar la conexion.' });
      setMercadoPagoStatusMessage(error?.response?.data?.message ?? 'No pudimos validar la conexion.');
      await load();
    } finally {
      setTestingConnection(false);
    }
  }

  async function createTestSubscription() {
    setTestingSubscription(true);
    setMercadoPagoStatusMessage(null);

    try {
      const response = await api.post<TestSubscriptionResponse>('/system/mercadopago/test-subscription', {
        payerEmail: testPayerEmail,
        businessName: testBusinessName,
        plan: testPlan,
        countryCode: 'AR',
      });
      setTestSubscriptionResult(response.data);
      setMercadoPagoStatusMessage(response.data.ok ? 'Suscripcion de prueba creada.' : response.data.message ?? 'No se pudo crear la suscripcion de prueba.');
      await load();
    } catch (error: any) {
      setTestSubscriptionResult(error?.response?.data ?? { ok: false, message: 'No se pudo crear la suscripcion de prueba.' });
      setMercadoPagoStatusMessage(error?.response?.data?.message ?? 'No se pudo crear la suscripcion de prueba.');
      await load();
    } finally {
      setTestingSubscription(false);
    }
  }

  if ((!smtpConfig || !mercadoPagoConfig || !runtimeSecrets) && !loadError) {
    return <div className="text-stone-500">Cargando Variables de Entorno...</div>;
  }

  if (!smtpConfig || !mercadoPagoConfig || !runtimeSecrets) {
    return (
      <div className="space-y-6">
        <SystemPageHeader title="Variables de Entorno" description="Configuracion segura del sistema, organizada por dominio operativo y con origen explicito por variable." />
        <SystemSectionNav section="configuration" />
        <div className="rounded-3xl border border-rose-300 bg-rose-50 p-5 text-sm text-rose-900 shadow-sm">
          <p className="font-semibold">No pudimos cargar la configuracion del sistema.</p>
          <p className="mt-2">{loadError}</p>
          <button type="button" className="mt-4 rounded-2xl border border-rose-300 bg-white px-4 py-2 font-semibold text-rose-900" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  const smtpRows: VariableRow[] = [
    { id: 'smtp-host', category: 'Comunicaciones', label: 'SMTP_HOST', value: smtpConfig.host ?? 'Sin configurar', fullValue: smtpConfig.host, source: smtpConfig.sources.host },
    { id: 'smtp-port', category: 'Comunicaciones', label: 'SMTP_PORT', value: smtpConfig.port === null ? 'Sin configurar' : String(smtpConfig.port), fullValue: smtpConfig.port === null ? null : String(smtpConfig.port), source: smtpConfig.sources.port },
    { id: 'smtp-secure', category: 'Comunicaciones', label: 'SMTP_SECURE', value: smtpConfig.secure === null ? 'Sin configurar' : smtpConfig.secure ? 'true' : 'false', fullValue: smtpConfig.secure === null ? null : String(smtpConfig.secure), source: smtpConfig.sources.secure },
    { id: 'smtp-user', category: 'Comunicaciones', label: 'SMTP_USER', value: smtpConfig.secrets.user.maskedValue ?? 'Sin configurar', source: smtpConfig.sources.user, lastFour: smtpConfig.secrets.user.lastFour, secret: true },
    { id: 'smtp-pass', category: 'Comunicaciones', label: 'SMTP_PASS', value: smtpConfig.secrets.pass.maskedValue ?? 'Sin configurar', source: smtpConfig.sources.pass, lastFour: smtpConfig.secrets.pass.lastFour, secret: true },
    { id: 'smtp-from', category: 'Comunicaciones', label: 'SMTP_FROM', value: smtpConfig.from ?? 'Sin configurar', fullValue: smtpConfig.from, source: smtpConfig.sources.from },
    { id: 'smtp-reply-to', category: 'Comunicaciones', label: 'SMTP_REPLY_TO', value: smtpConfig.replyTo ?? 'Sin configurar', fullValue: smtpConfig.replyTo, source: smtpConfig.sources.replyTo },
  ];

  const mercadoPagoRows: VariableRow[] = [
    { id: 'mp-env', category: 'Pagos', label: 'MERCADOPAGO_ENV', value: mercadoPagoConfig.environment, fullValue: mercadoPagoConfig.environment, source: mercadoPagoConfig.sources.environment },
    { id: 'mp-access-token', category: 'Pagos', label: 'MERCADOPAGO_ACCESS_TOKEN', value: mercadoPagoConfig.secrets.accessToken.maskedValue ?? 'Sin configurar', source: mercadoPagoConfig.sources.accessToken, lastFour: mercadoPagoConfig.secrets.accessToken.lastFour, secret: true },
    { id: 'mp-public-key', category: 'Pagos', label: 'MERCADOPAGO_PUBLIC_KEY', value: mercadoPagoConfig.secrets.publicKey.maskedValue ?? 'Sin configurar', source: mercadoPagoConfig.sources.publicKey, lastFour: mercadoPagoConfig.secrets.publicKey.lastFour, secret: true },
    { id: 'mp-client-secret', category: 'Pagos', label: 'MERCADOPAGO_CLIENT_SECRET', value: mercadoPagoConfig.secrets.clientSecret.maskedValue ?? 'Sin configurar', source: mercadoPagoConfig.sources.clientSecret, lastFour: mercadoPagoConfig.secrets.clientSecret.lastFour, secret: true },
    { id: 'mp-webhook-secret', category: 'Pagos', label: 'MERCADOPAGO_WEBHOOK_SECRET', value: mercadoPagoConfig.secrets.webhookSecret.maskedValue ?? 'Sin configurar', source: mercadoPagoConfig.sources.webhookSecret, lastFour: mercadoPagoConfig.secrets.webhookSecret.lastFour, secret: true },
    { id: 'mp-seller-user-id', category: 'Pagos', label: 'MERCADOPAGO_SELLER_USER_ID', value: mercadoPagoConfig.sellerUserIdMasked ?? 'Sin configurar', fullValue: mercadoPagoConfig.sellerUserId, source: mercadoPagoConfig.sources.sellerUserId },
    { id: 'mp-back-url', category: 'Pagos', label: 'MERCADOPAGO_BACK_URL', value: mercadoPagoConfig.backUrl ?? 'Sin configurar', fullValue: mercadoPagoConfig.backUrl, source: mercadoPagoConfig.sources.backUrl },
    { id: 'mp-notification-url', category: 'Pagos', label: 'MERCADOPAGO_NOTIFICATION_URL', value: mercadoPagoConfig.notificationUrl ?? 'Sin configurar', fullValue: mercadoPagoConfig.notificationUrl, source: mercadoPagoConfig.sources.notificationUrl },
    { id: 'mp-success-url', category: 'Pagos', label: 'MERCADOPAGO_SUCCESS_URL', value: mercadoPagoConfig.successUrl ?? 'Sin configurar', fullValue: mercadoPagoConfig.successUrl, source: mercadoPagoConfig.sources.successUrl },
    { id: 'mp-failure-url', category: 'Pagos', label: 'MERCADOPAGO_FAILURE_URL', value: mercadoPagoConfig.failureUrl ?? 'Sin configurar', fullValue: mercadoPagoConfig.failureUrl, source: mercadoPagoConfig.sources.failureUrl },
    { id: 'mp-pending-url', category: 'Pagos', label: 'MERCADOPAGO_PENDING_URL', value: mercadoPagoConfig.pendingUrl ?? 'Sin configurar', fullValue: mercadoPagoConfig.pendingUrl, source: mercadoPagoConfig.sources.pendingUrl },
    { id: 'mp-countries', category: 'Pagos', label: 'MERCADOPAGO_ENABLED_COUNTRIES', value: mercadoPagoConfig.enabledCountries.join(', ') || 'Sin configurar', fullValue: mercadoPagoConfig.enabledCountries.join(', '), source: mercadoPagoConfig.sources.enabledCountries },
  ];

  const serverRows: VariableRow[] = [
    {
      id: 'server-jwt',
      category: 'Seguridad',
      label: 'JWT_SECRET',
      value: runtimeSecrets.jwtSecretConfigured
        ? `Configurada (${runtimeSecrets.jwtSecretSource.label}${runtimeSecrets.jwtSecretSource.fingerprint ? `, huella ${runtimeSecrets.jwtSecretSource.fingerprint}` : ''})`
        : 'Falta en el entorno',
      source: 'environment_only',
      canEdit: false,
      canReveal: false,
    },
    {
      id: 'server-master-key',
      category: 'Seguridad',
      label: 'SYSTEM_SECRET_ENCRYPTION_KEY',
      value: runtimeSecrets.systemSecretEncryptionKeyConfigured
        ? `Configurada (${runtimeSecrets.systemSecretEncryptionKeySource.label}${runtimeSecrets.systemSecretEncryptionKeySource.fingerprint ? `, huella ${runtimeSecrets.systemSecretEncryptionKeySource.fingerprint}` : ''})`
        : 'Falta en el entorno',
      source: 'environment_only',
      canEdit: false,
      canReveal: false,
    },
  ];

  const sectionButtons: Array<{ id: EnvironmentSection; label: string; description: string }> = [
    { id: 'smtp', label: 'SMTP', description: 'Email transaccional y 2FA por correo.' },
    { id: 'mercadopago', label: 'Mercado Pago', description: 'Cobros, validacion users/me y checkout de prueba.' },
    { id: 'server', label: 'Servidor y seguridad', description: 'Variables solo de entorno no editables.' },
  ];

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Variables de Entorno" description="Configuracion segura del sistema organizada por dominio. La UI prioriza DB cifrada, informa fallback a entorno y no expone secretos completos." />
      <SystemSectionNav section="configuration" />
      <div className="grid gap-3 md:grid-cols-3">
        {sectionButtons.map((section) => (
          <button
            key={section.id}
            type="button"
            className={activeSection === section.id
              ? 'rounded-3xl border border-stone-900 bg-stone-950 p-5 text-left text-white shadow-sm'
              : 'rounded-3xl border border-stone-200 bg-white p-5 text-left text-stone-900 shadow-sm'}
            onClick={() => setActiveSection(section.id)}
          >
            <p className="text-xs uppercase tracking-[0.18em] opacity-70">Categoria</p>
            <p className="mt-2 font-display text-2xl">{section.label}</p>
            <p className="mt-2 text-sm opacity-80">{section.description}</p>
          </button>
        ))}
      </div>

      {activeSection === 'smtp' ? (
        <div className="space-y-6">
          {smtpConfig.source === 'environment_fallback' ? (
            <div className="rounded-3xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <p className="font-semibold">SMTP esta usando credenciales desde .env.</p>
                <span className="cursor-help rounded-full border border-amber-400 px-3 py-1 text-xs font-semibold uppercase" title={smtpConfig.warningHint ?? undefined}>i</span>
              </div>
              <p className="mt-2">{smtpConfig.warningMessage}</p>
            </div>
          ) : null}

          <div className={`rounded-3xl border p-4 text-sm ${toneClass(smtpConfig.operational ? smtpConfig.source === 'environment_fallback' ? 'warning' : 'ok' : 'critical')}`}>
            <p className="font-semibold">Estado SMTP: {smtpConfig.operational ? 'Operativo' : 'No operativo'}</p>
            <p className="mt-1">Origen activo: <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase ${sourceBadge(smtpConfig.source)}`}>{sourceLabel(smtpConfig.source)}</span></p>
            <p className="mt-1">2FA por email: {smtpConfig.operational ? 'Disponible' : 'Bloqueado hasta completar SMTP'}</p>
            <p className="mt-1">Ultimo error sanitizado: {smtpConfig.lastError ?? 'Sin errores recientes'}</p>
            {smtpStatusMessage ? <p className="mt-2">{smtpStatusMessage}</p> : null}
          </div>

          <VariableTable rows={smtpRows} revealedRows={revealedRows} onToggleReveal={toggleReveal} onEdit={startEditingSmtp} />

          <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
            <form ref={smtpEditorRef} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm" onSubmit={(event) => void saveSmtpConfig(event)}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl text-ink">Editar SMTP</h2>
                  <p className="mt-2 text-sm text-stone-600">SMTP_PASS se guarda cifrada. JWT_SECRET y SYSTEM_SECRET_ENCRYPTION_KEY siguen siendo solo de entorno.</p>
                </div>
                <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => {
                  const nextValue = !editingSmtp;
                  setEditingSmtp(nextValue);
                  if (nextValue) {
                    focusEditor('smtp');
                  }
                }}>
                  {editingSmtp ? 'Cerrar edicion' : 'Editar'}
                </button>
              </div>
              {editingSmtp ? (
                <>
                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <label className="space-y-2 text-sm text-stone-700">
                      <span>SMTP_HOST</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={smtpDraft.host} onChange={(event) => setSmtpDraft((current) => ({ ...current, host: event.target.value }))} />
                    </label>
                    <label className="space-y-2 text-sm text-stone-700">
                      <span>SMTP_PORT</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={smtpDraft.port} onChange={(event) => setSmtpDraft((current) => ({ ...current, port: event.target.value }))} />
                    </label>
                    <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
                      <span>SMTP_FROM</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={smtpDraft.from} onChange={(event) => setSmtpDraft((current) => ({ ...current, from: event.target.value }))} />
                    </label>
                    <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
                      <span>SMTP_REPLY_TO</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={smtpDraft.replyTo} onChange={(event) => setSmtpDraft((current) => ({ ...current, replyTo: event.target.value }))} placeholder="Opcional" />
                    </label>
                    <label className="flex items-center gap-3 rounded-2xl border border-stone-200 px-4 py-3 text-sm text-stone-700 md:col-span-2">
                      <input type="checkbox" checked={smtpDraft.secure} onChange={(event) => setSmtpDraft((current) => ({ ...current, secure: event.target.checked }))} />
                      <span>SMTP_SECURE</span>
                    </label>
                    <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
                      <span>Reemplazar SMTP_USER</span>
                      <div className="flex gap-2">
                        <input type={showSecretInputs.smtpUser ? 'text' : 'password'} autoComplete="new-password" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={smtpDraft.user} onChange={(event) => setSmtpDraft((current) => ({ ...current, user: event.target.value }))} placeholder="Opcional. Se guarda cifrado en DB" />
                        <button
                          type="button"
                          className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"
                          onMouseDown={() => setSecretInputVisibility('smtpUser', true)}
                          onMouseUp={() => setSecretInputVisibility('smtpUser', false)}
                          onMouseLeave={() => setSecretInputVisibility('smtpUser', false)}
                          onTouchStart={() => setSecretInputVisibility('smtpUser', true)}
                          onTouchEnd={() => setSecretInputVisibility('smtpUser', false)}
                          onTouchCancel={() => setSecretInputVisibility('smtpUser', false)}
                        >Mantener para ver</button>
                      </div>
                    </label>
                    <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
                      <span>Reemplazar SMTP_PASS</span>
                      <div className="flex gap-2">
                        <input type={showSecretInputs.smtpPass ? 'text' : 'password'} autoComplete="new-password" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={smtpDraft.pass} onChange={(event) => setSmtpDraft((current) => ({ ...current, pass: event.target.value }))} placeholder="Se guarda cifrada en DB" />
                        <button
                          type="button"
                          className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"
                          onMouseDown={() => setSecretInputVisibility('smtpPass', true)}
                          onMouseUp={() => setSecretInputVisibility('smtpPass', false)}
                          onMouseLeave={() => setSecretInputVisibility('smtpPass', false)}
                          onTouchStart={() => setSecretInputVisibility('smtpPass', true)}
                          onTouchEnd={() => setSecretInputVisibility('smtpPass', false)}
                          onTouchCancel={() => setSecretInputVisibility('smtpPass', false)}
                        >Mantener para ver</button>
                      </div>
                    </label>
                  </div>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <button type="submit" disabled={savingSmtp} className="rounded-2xl bg-stone-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
                      {savingSmtp ? 'Guardando...' : 'Guardar SMTP'}
                    </button>
                    <button type="button" disabled={importingSmtp} className="rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void importSmtpFromEnv()}>
                      {importingSmtp ? 'Importando...' : 'Importar SMTP desde .env'}
                    </button>
                  </div>
                </>
              ) : null}
            </form>

            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-2xl text-ink">Probar envio</h2>
              <p className="mt-2 text-sm text-stone-600">Envia un correo de prueba con la configuracion activa y devuelve un resultado sanitizado.</p>
              <input className="mt-5 w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm" placeholder="destino@example.com" value={smtpTestTarget} onChange={(event) => setSmtpTestTarget(event.target.value)} />
              <button type="button" disabled={testingSmtp || !smtpTestTarget} className="mt-4 rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void testSmtpSend()}>
                {testingSmtp ? 'Enviando...' : 'Probar envio'}
              </button>
              {smtpTestResult ? (
                <div className={`mt-4 rounded-2xl border p-4 text-sm ${toneClass(smtpTestResult.ok ? 'ok' : 'critical')}`}>
                  <p>Resultado: {smtpTestResult.ok ? 'OK' : 'Error'}</p>
                  <p className="mt-1">Aceptados: {smtpTestResult.result?.acceptedCount ?? 0}</p>
                  <p className="mt-1">Rechazados: {smtpTestResult.result?.rejectedCount ?? 0}</p>
                  <p className="mt-1">Pendientes: {smtpTestResult.result?.pendingCount ?? 0}</p>
                  <p className="mt-1">Message ID: {smtpTestResult.result?.messageId ?? 'Sin datos'}</p>
                  {smtpTestResult.message ? <p className="mt-1">Detalle: {smtpTestResult.message}</p> : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {activeSection === 'mercadopago' ? (
        <div className="space-y-6">
          {mercadoPagoConfig.source === 'environment_fallback' ? (
            <div className="rounded-3xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <p className="font-semibold">Mercado Pago esta usando credenciales desde .env.</p>
                <span className="cursor-help rounded-full border border-amber-400 px-3 py-1 text-xs font-semibold uppercase" title={mercadoPagoConfig.warningHint ?? undefined}>i</span>
              </div>
              <p className="mt-2">{mercadoPagoConfig.warningMessage}</p>
            </div>
          ) : null}

          <div className={`rounded-3xl border p-4 text-sm ${toneClass(mercadoPagoConfig.operational ? mercadoPagoConfig.source === 'environment_fallback' ? 'warning' : 'ok' : 'critical')}`}>
            <p className="font-semibold">Estado Mercado Pago: {mercadoPagoConfig.operational ? 'Operativo' : 'No operativo'}</p>
            <p className="mt-1">Origen activo: <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase ${sourceBadge(mercadoPagoConfig.source)}`}>{sourceLabel(mercadoPagoConfig.source)}</span></p>
            <p className="mt-1">Validacion estricta por env: {mercadoPagoConfig.strictCredentialValidation ? 'Activa' : 'Inactiva'}</p>
            <p className="mt-1">Ultimo error sanitizado: {mercadoPagoConfig.lastError ?? 'Sin errores recientes'}</p>
            {mercadoPagoStatusMessage ? <p className="mt-2">{mercadoPagoStatusMessage}</p> : null}
          </div>

          <VariableTable rows={mercadoPagoRows} revealedRows={revealedRows} onToggleReveal={toggleReveal} onEdit={startEditingMercadoPago} />

          <form ref={mercadoPagoEditorRef} className="grid gap-6 xl:grid-cols-[1.3fr_0.9fr]" onSubmit={(event) => void saveMercadoPagoConfig(event)}>
            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl text-ink">Editar Mercado Pago</h2>
                  <p className="mt-2 text-sm text-stone-600">Se preservan users/me, importacion desde .env y suscripcion de prueba.</p>
                </div>
                <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => {
                  const nextValue = !editingMercadoPago;
                  setEditingMercadoPago(nextValue);
                  if (nextValue) {
                    focusEditor('mercadopago');
                  }
                }}>
                  {editingMercadoPago ? 'Cerrar edicion' : 'Editar'}
                </button>
              </div>
              {editingMercadoPago ? (
                <>
                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <label className="space-y-2 text-sm text-stone-700">
                      <span>Ambiente operativo</span>
                      <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={mercadoPagoDraft.environment} onChange={(event) => setMercadoPagoDraft((current) => ({ ...current, environment: event.target.value as 'sandbox' | 'production' }))}>
                        <option value="sandbox">Sandbox</option>
                        <option value="production">Production</option>
                      </select>
                    </label>
                    <label className="space-y-2 text-sm text-stone-700">
                      <span>MERCADOPAGO_SELLER_USER_ID</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={mercadoPagoDraft.sellerUserId} onChange={(event) => setMercadoPagoDraft((current) => ({ ...current, sellerUserId: event.target.value }))} />
                    </label>
                    <label className="space-y-2 text-sm text-stone-700">
                      <span>MERCADOPAGO_BACK_URL</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={mercadoPagoDraft.backUrl} onChange={(event) => setMercadoPagoDraft((current) => ({ ...current, backUrl: event.target.value }))} />
                    </label>
                    <label className="space-y-2 text-sm text-stone-700">
                      <span>MERCADOPAGO_NOTIFICATION_URL</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={mercadoPagoDraft.notificationUrl} onChange={(event) => setMercadoPagoDraft((current) => ({ ...current, notificationUrl: event.target.value }))} />
                    </label>
                    <label className="space-y-2 text-sm text-stone-700">
                      <span>MERCADOPAGO_SUCCESS_URL</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={mercadoPagoDraft.successUrl} onChange={(event) => setMercadoPagoDraft((current) => ({ ...current, successUrl: event.target.value }))} />
                    </label>
                    <label className="space-y-2 text-sm text-stone-700">
                      <span>MERCADOPAGO_FAILURE_URL</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={mercadoPagoDraft.failureUrl} onChange={(event) => setMercadoPagoDraft((current) => ({ ...current, failureUrl: event.target.value }))} />
                    </label>
                    <label className="space-y-2 text-sm text-stone-700">
                      <span>MERCADOPAGO_PENDING_URL</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={mercadoPagoDraft.pendingUrl} onChange={(event) => setMercadoPagoDraft((current) => ({ ...current, pendingUrl: event.target.value }))} />
                    </label>
                    <label className="space-y-2 text-sm text-stone-700">
                      <span>MERCADOPAGO_ENABLED_COUNTRIES</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={mercadoPagoDraft.enabledCountries} onChange={(event) => setMercadoPagoDraft((current) => ({ ...current, enabledCountries: event.target.value }))} />
                    </label>
                    {[
                      ['accessToken', 'Reemplazar access token'],
                      ['publicKey', 'Reemplazar public key'],
                      ['clientSecret', 'Reemplazar client secret'],
                      ['webhookSecret', 'Reemplazar webhook secret'],
                    ].map(([field, label]) => (
                      <label key={field} className="space-y-2 text-sm text-stone-700 md:col-span-2">
                        <span>{label}</span>
                        <div className="flex gap-2">
                          <input
                            type={showSecretInputs[field] ? 'text' : 'password'}
                            autoComplete="new-password"
                            className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                            value={mercadoPagoDraft[field as keyof Pick<MercadoPagoDraftState, 'accessToken' | 'publicKey' | 'clientSecret' | 'webhookSecret'>]}
                            onChange={(event) => setMercadoPagoDraft((current) => ({ ...current, [field]: event.target.value }))}
                            placeholder="Se guarda cifrado en DB"
                          />
                          <button
                            type="button"
                            className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"
                            onMouseDown={() => setSecretInputVisibility(field, true)}
                            onMouseUp={() => setSecretInputVisibility(field, false)}
                            onMouseLeave={() => setSecretInputVisibility(field, false)}
                            onTouchStart={() => setSecretInputVisibility(field, true)}
                            onTouchEnd={() => setSecretInputVisibility(field, false)}
                            onTouchCancel={() => setSecretInputVisibility(field, false)}
                          >Mantener para ver</button>
                        </div>
                      </label>
                    ))}
                  </div>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <button type="submit" disabled={savingMercadoPago} className="rounded-2xl bg-stone-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
                      {savingMercadoPago ? 'Guardando...' : 'Guardar Mercado Pago'}
                    </button>
                    <button type="button" disabled={importingMercadoPago} className="rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void importMercadoPagoFromEnv()}>
                      {importingMercadoPago ? 'Importando...' : 'Importar Mercado Pago desde .env'}
                    </button>
                  </div>
                </>
              ) : null}
            </div>
            <div className="space-y-6">
              <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                <h2 className="font-display text-2xl text-ink">Validacion</h2>
                <p className="mt-2 text-sm text-stone-600">Consulta users/me con el access token operativo y compara el owner contra el seller configurado.</p>
                <button type="button" disabled={testingConnection} className="mt-5 rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void testMercadoPagoConnection()}>
                  {testingConnection ? 'Validando...' : 'Probar conexion'}
                </button>
                {connectionResult ? (
                  <div className={`mt-4 rounded-2xl border p-4 text-sm ${toneClass(connectionResult.ok ? 'ok' : 'critical')}`}>
                    <p>Resultado: {connectionResult.ok ? 'OK' : 'Error'}</p>
                    <p className="mt-1">Fuente validada: {connectionResult.source ? sourceLabel(connectionResult.source) : 'Sin datos'}</p>
                    <p className="mt-1">Owner token: {connectionResult.tokenOwner?.userId ?? 'Sin datos'}</p>
                    <p className="mt-1">Match seller: {connectionResult.matchesConfiguredSeller === null || connectionResult.matchesConfiguredSeller === undefined ? 'No verificado' : connectionResult.matchesConfiguredSeller ? 'Si' : 'No'}</p>
                    {connectionResult.warningMessage ? <p className="mt-1">Aviso: {connectionResult.warningMessage}</p> : null}
                    {connectionResult.message ? <p className="mt-1">Detalle: {connectionResult.message}</p> : null}
                  </div>
                ) : null}
              </div>
              <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                <h2 className="font-display text-2xl text-ink">Suscripcion de prueba</h2>
                <div className="mt-4 space-y-3 text-sm">
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Email comprador test" value={testPayerEmail} onChange={(event) => setTestPayerEmail(event.target.value)} />
                  <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" placeholder="Business name" value={testBusinessName} onChange={(event) => setTestBusinessName(event.target.value)} />
                  <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={testPlan} onChange={(event) => setTestPlan(event.target.value as 'PROFESSIONAL' | 'MULTI_BRANCH')}>
                    <option value="PROFESSIONAL">Professional</option>
                    <option value="MULTI_BRANCH">Multi Sucursal</option>
                  </select>
                </div>
                <button type="button" disabled={testingSubscription || !testPayerEmail} className="mt-5 rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void createTestSubscription()}>
                  {testingSubscription ? 'Creando...' : 'Crear suscripcion de prueba'}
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
      ) : null}

      {activeSection === 'server' ? (
        <div className="space-y-6">
          <div className={`rounded-3xl border p-4 text-sm ${toneClass(runtimeSecrets.systemSecretEncryptionKeyConfigured ? 'ok' : 'warning')}`}>
            <p className="font-semibold">Variables solo de entorno</p>
            <p className="mt-1">JWT_SECRET nunca se expone ni se guarda en DB.</p>
            <p className="mt-1">Origen JWT_SECRET: {runtimeSecrets.jwtSecretSource.label}</p>
            <p className="mt-1">Huella JWT_SECRET: {runtimeSecrets.jwtSecretSource.fingerprint ?? 'No disponible'}</p>
            <p className="mt-1">SYSTEM_SECRET_ENCRYPTION_KEY nunca se expone ni se guarda en DB y bloquea TOTP e importacion cifrada si falta.</p>
            <p className="mt-1">Origen SYSTEM_SECRET_ENCRYPTION_KEY: {runtimeSecrets.systemSecretEncryptionKeySource.label}</p>
            <p className="mt-1">Huella SYSTEM_SECRET_ENCRYPTION_KEY: {runtimeSecrets.systemSecretEncryptionKeySource.fingerprint ?? 'No disponible'}</p>
            <p className="mt-1">TOTP disponible: {runtimeSecrets.totpAvailable ? 'Si' : 'No'}</p>
            <p className="mt-1">Archivos .env detectados: {runtimeSecrets.loadedEnvFiles.length > 0 ? runtimeSecrets.loadedEnvFiles.join(' | ') : 'Ninguno'}</p>
          </div>
          <VariableTable rows={serverRows} revealedRows={revealedRows} onToggleReveal={toggleReveal} onEdit={() => setActiveSection('server')} />
          <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm text-sm text-stone-700">
            <h2 className="font-display text-2xl text-ink">Reglas</h2>
            <div className="mt-4 space-y-3">
              <p>Si falta SYSTEM_SECRET_ENCRYPTION_KEY, no se pueden importar secretos SMTP o Mercado Pago a DB cifrada.</p>
              <p>Si SMTP no esta operativo, EMAIL_OTP queda bloqueado en seguridad de usuario.</p>
              <p>La precedencia operativa es: DB cifrada valida, luego fallback de entorno, y nunca se cae a entorno si DB existe pero es invalida.</p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
