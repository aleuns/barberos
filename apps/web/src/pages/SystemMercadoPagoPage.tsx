import { DEFAULT_BILLING_COUNTRY } from '@barberos/shared';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { formatDateTime, SystemPageHeader, SystemSectionNav, toneClass } from './SystemShared';

type RuntimeConfigSource = 'database' | 'environment_fallback' | 'missing';
type EnvironmentSection = 'whatsapp' | 'smtp' | 'mercadopago' | 'rebill' | 'server';
type WhatsAppTab = 'status' | 'events' | 'configuration' | 'tests';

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

type WhatsAppConfigResponse = {
  source: RuntimeConfigSource;
  sourceLabel: 'DB_ENCRYPTED' | 'ENVIRONMENT_FALLBACK' | 'MISSING';
  operational: boolean;
  provider: 'META_CLOUD' | null;
  enabled: boolean;
  capabilities: {
    professionalInvitations: {
      whatsappEnabled: boolean;
      emailEnabled: boolean;
    };
  };
  phoneNumberId: string | null;
  businessAccountId: string | null;
  webhookUrl: string | null;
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
    verifyToken: { maskedValue: string | null; lastFour: string | null };
    appSecret: { maskedValue: string | null; lastFour: string | null };
  };
};

type RebillConfigResponse = {
  source: RuntimeConfigSource;
  operational: boolean;
  enabled: boolean;
  environment: 'sandbox' | 'production';
  apiBaseUrl: string | null;
  checkoutBaseUrl: string | null;
  webhookUrl: string | null;
  allowPlanSync: boolean;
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
    secretKey: { maskedValue: string | null; lastFour: string | null };
    publicKey: { maskedValue: string | null; lastFour: string | null };
    webhookSecret: { maskedValue: string | null; lastFour: string | null };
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

type RebillConnectionTestResponse = {
  ok: boolean;
  message?: string;
  source?: RuntimeConfigSource;
  organization?: {
    id: string | null;
    name: string | null;
    alias: string | null;
    status: string | null;
    environment: string | null;
  };
};

type WhatsAppTestResponse = {
  ok: boolean;
  message?: string;
  source?: RuntimeConfigSource;
  warningMessage?: string | null;
  phoneNumber?: {
    id: string;
    displayPhoneNumber: string | null;
    verifiedName: string | null;
    qualityRating: string | null;
    nameStatus: string | null;
  };
  delivery?: {
    accepted: boolean;
    messageId: string | null;
    recipient: string | null;
  };
};

type WhatsAppEventRecord = {
  id: string;
  channel: 'WHATSAPP';
  provider: string;
  eventType: string;
  providerEventId: string | null;
  phoneNumberId: string | null;
  externalContactId: string | null;
  processingStatus: 'RECEIVED' | 'PROCESSED' | 'FAILED';
  receivedAt: string;
  processedAt: string | null;
  rawBodyFingerprint: string | null;
  payloadJson: unknown;
};

type WhatsAppEventsResponse = {
  items: WhatsAppEventRecord[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

type WhatsAppEventFilters = {
  eventType: string;
  provider: string;
  processingStatus: '' | 'RECEIVED' | 'PROCESSED' | 'FAILED';
  phoneNumberId: string;
  externalContactId: string;
  from: string;
  to: string;
  page: number;
  pageSize: number;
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

type WhatsAppDraftState = {
  provider: 'META_CLOUD';
  enabled: boolean;
  phoneNumberId: string;
  businessAccountId: string;
  webhookUrl: string;
  accessToken: string;
  verifyToken: string;
  appSecret: string;
};

type RebillDraftState = {
  enabled: boolean;
  environment: 'sandbox' | 'production';
  apiBaseUrl: string;
  checkoutBaseUrl: string;
  webhookUrl: string;
  allowPlanSync: boolean;
  secretKey: string;
  publicKey: string;
  webhookSecret: string;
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
  enabledCountries: DEFAULT_BILLING_COUNTRY,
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

const initialWhatsAppDraft: WhatsAppDraftState = {
  provider: 'META_CLOUD',
  enabled: false,
  phoneNumberId: '',
  businessAccountId: '',
  webhookUrl: '',
  accessToken: '',
  verifyToken: '',
  appSecret: '',
};

const initialRebillDraft: RebillDraftState = {
  enabled: false,
  environment: 'sandbox',
  apiBaseUrl: 'https://api.rebill.com/v3',
  checkoutBaseUrl: '',
  webhookUrl: '',
  allowPlanSync: false,
  secretKey: '',
  publicKey: '',
  webhookSecret: '',
};

const initialWhatsAppEventFilters: WhatsAppEventFilters = {
  eventType: '',
  provider: 'META_CLOUD',
  processingStatus: '',
  phoneNumberId: '',
  externalContactId: '',
  from: '',
  to: '',
  page: 1,
  pageSize: 20,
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

function buildWhatsAppEventTypeBadge(eventType: string) {
  if (eventType === 'MESSAGE_TEXT') {
    return {
      label: 'MESSAGE_TEXT',
      className: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    };
  }

  if (eventType === 'RAW_WEBHOOK') {
    return {
      label: 'RAW_WEBHOOK',
      className: 'border-stone-300 bg-stone-100 text-stone-800',
    };
  }

  if (eventType.startsWith('STATUS_')) {
    return {
      label: 'STATUS',
      className: 'border-sky-300 bg-sky-50 text-sky-900',
    };
  }

  return {
    label: eventType,
    className: 'border-amber-300 bg-amber-50 text-amber-900',
  };
}

function buildProcessingStatusBadge(status: WhatsAppEventRecord['processingStatus']) {
  if (status === 'FAILED') {
    return 'border-rose-300 bg-rose-50 text-rose-900';
  }

  if (status === 'RECEIVED') {
    return 'border-amber-300 bg-amber-50 text-amber-900';
  }

  return 'border-emerald-300 bg-emerald-50 text-emerald-900';
}

function formatJsonPayload(value: unknown) {
  return JSON.stringify(value ?? {}, null, 2);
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
  const [activeSection, setActiveSection] = useState<EnvironmentSection>('whatsapp');
  const [activeWhatsAppTab, setActiveWhatsAppTab] = useState<WhatsAppTab>('events');
  const [runtimeSecrets, setRuntimeSecrets] = useState<RuntimeSecretsResponse | null>(null);
  const [whatsAppConfig, setWhatsAppConfig] = useState<WhatsAppConfigResponse | null>(null);
  const [smtpConfig, setSmtpConfig] = useState<SmtpConfigResponse | null>(null);
  const [mercadoPagoConfig, setMercadoPagoConfig] = useState<MercadoPagoConfigResponse | null>(null);
  const [rebillConfig, setRebillConfig] = useState<RebillConfigResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [whatsAppDraft, setWhatsAppDraft] = useState<WhatsAppDraftState>(initialWhatsAppDraft);
  const [smtpDraft, setSmtpDraft] = useState<SmtpDraftState>(initialSmtpDraft);
  const [mercadoPagoDraft, setMercadoPagoDraft] = useState<MercadoPagoDraftState>(initialMercadoPagoDraft);
  const [rebillDraft, setRebillDraft] = useState<RebillDraftState>(initialRebillDraft);
  const [editingWhatsApp, setEditingWhatsApp] = useState(false);
  const [editingSmtp, setEditingSmtp] = useState(false);
  const [editingMercadoPago, setEditingMercadoPago] = useState(false);
  const [editingRebill, setEditingRebill] = useState(false);
  const [savingWhatsApp, setSavingWhatsApp] = useState(false);
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [savingMercadoPago, setSavingMercadoPago] = useState(false);
  const [savingRebill, setSavingRebill] = useState(false);
  const [importingWhatsApp, setImportingWhatsApp] = useState(false);
  const [importingSmtp, setImportingSmtp] = useState(false);
  const [importingMercadoPago, setImportingMercadoPago] = useState(false);
  const [importingRebill, setImportingRebill] = useState(false);
  const [testingWhatsApp, setTestingWhatsApp] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [testingSubscription, setTestingSubscription] = useState(false);
  const [testingRebillConnection, setTestingRebillConnection] = useState(false);
  const [whatsAppStatusMessage, setWhatsAppStatusMessage] = useState<string | null>(null);
  const [smtpStatusMessage, setSmtpStatusMessage] = useState<string | null>(null);
  const [mercadoPagoStatusMessage, setMercadoPagoStatusMessage] = useState<string | null>(null);
  const [rebillStatusMessage, setRebillStatusMessage] = useState<string | null>(null);
  const [whatsAppTestTarget, setWhatsAppTestTarget] = useState('');
  const [whatsAppTestMessage, setWhatsAppTestMessage] = useState('Mensaje de prueba desde Superadmin de Barberos.Fashion.');
  const [whatsAppTestResult, setWhatsAppTestResult] = useState<WhatsAppTestResponse | null>(null);
  const [whatsAppEvents, setWhatsAppEvents] = useState<WhatsAppEventsResponse | null>(null);
  const [whatsAppEventFilters, setWhatsAppEventFilters] = useState<WhatsAppEventFilters>(initialWhatsAppEventFilters);
  const [selectedWhatsAppEvent, setSelectedWhatsAppEvent] = useState<WhatsAppEventRecord | null>(null);
  const [loadingWhatsAppEvents, setLoadingWhatsAppEvents] = useState(false);
  const [whatsAppEventsError, setWhatsAppEventsError] = useState<string | null>(null);
  const [smtpTestTarget, setSmtpTestTarget] = useState('');
  const [smtpTestResult, setSmtpTestResult] = useState<SmtpTestResponse | null>(null);
  const [connectionResult, setConnectionResult] = useState<ConnectionTestResponse | null>(null);
  const [rebillConnectionResult, setRebillConnectionResult] = useState<RebillConnectionTestResponse | null>(null);
  const [testPayerEmail, setTestPayerEmail] = useState('');
  const [testBusinessName, setTestBusinessName] = useState('BarberOS Test');
  const [testPlan, setTestPlan] = useState<'PROFESSIONAL' | 'MULTI_BRANCH'>('PROFESSIONAL');
  const [testSubscriptionResult, setTestSubscriptionResult] = useState<TestSubscriptionResponse | null>(null);
  const [revealedRows, setRevealedRows] = useState<Record<string, boolean>>({});
  const [showSecretInputs, setShowSecretInputs] = useState<Record<string, boolean>>({});
  const whatsAppEditorRef = useRef<HTMLFormElement | null>(null);
  const smtpEditorRef = useRef<HTMLFormElement | null>(null);
  const mercadoPagoEditorRef = useRef<HTMLFormElement | null>(null);
  const rebillEditorRef = useRef<HTMLFormElement | null>(null);

  function focusEditor(section: EnvironmentSection) {
    const target = section === 'whatsapp'
      ? whatsAppEditorRef.current
      : section === 'smtp'
      ? smtpEditorRef.current
      : section === 'mercadopago'
        ? mercadoPagoEditorRef.current
        : section === 'rebill'
          ? rebillEditorRef.current
          : null;
    if (!target) {
      return;
    }

    requestAnimationFrame(() => {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function startEditingWhatsApp() {
    setActiveSection('whatsapp');
    setActiveWhatsAppTab('configuration');
    setEditingWhatsApp(true);
    focusEditor('whatsapp');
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

  function startEditingRebill() {
    setActiveSection('rebill');
    setEditingRebill(true);
    focusEditor('rebill');
  }

  async function load() {
    try {
      const [runtimeSecretsResponse, whatsAppResponse, smtpResponse, mercadoPagoResponse, rebillResponse] = await Promise.all([
        api.get<RuntimeSecretsResponse>('/system/runtime-secrets'),
        api.get<WhatsAppConfigResponse>('/system/communications/whatsapp/status'),
        api.get<SmtpConfigResponse>('/system/smtp'),
        api.get<MercadoPagoConfigResponse>('/system/mercadopago'),
        api.get<RebillConfigResponse>('/system/rebill'),
      ]);

      setRuntimeSecrets(runtimeSecretsResponse.data);
      setWhatsAppConfig(whatsAppResponse.data);
      setSmtpConfig(smtpResponse.data);
      setMercadoPagoConfig(mercadoPagoResponse.data);
      setRebillConfig(rebillResponse.data);
      setLoadError(null);
      setWhatsAppDraft({
        provider: whatsAppResponse.data.provider ?? 'META_CLOUD',
        enabled: whatsAppResponse.data.enabled,
        phoneNumberId: whatsAppResponse.data.phoneNumberId ?? '',
        businessAccountId: whatsAppResponse.data.businessAccountId ?? '',
        webhookUrl: whatsAppResponse.data.webhookUrl ?? '',
        accessToken: '',
        verifyToken: '',
        appSecret: '',
      });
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
      setRebillDraft({
        enabled: rebillResponse.data.enabled,
        environment: rebillResponse.data.environment,
        apiBaseUrl: rebillResponse.data.apiBaseUrl ?? 'https://api.rebill.com/v3',
        checkoutBaseUrl: rebillResponse.data.checkoutBaseUrl ?? '',
        webhookUrl: rebillResponse.data.webhookUrl ?? '',
        allowPlanSync: rebillResponse.data.allowPlanSync,
        secretKey: '',
        publicKey: '',
        webhookSecret: '',
      });
    } catch (error: any) {
      setLoadError(error?.response?.data?.message ?? 'No pudimos cargar Variables de Entorno.');
    }
  }

  useEffect(() => {
    void load();
    void loadWhatsAppEvents(initialWhatsAppEventFilters);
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

  async function loadWhatsAppEvents(filters: WhatsAppEventFilters) {
    setLoadingWhatsAppEvents(true);
    setWhatsAppEventsError(null);

    try {
      const response = await api.get<WhatsAppEventsResponse>('/system/communications/whatsapp/events', {
        params: {
          ...(filters.eventType ? { eventType: filters.eventType } : {}),
          ...(filters.provider ? { provider: filters.provider } : {}),
          ...(filters.processingStatus ? { processingStatus: filters.processingStatus } : {}),
          ...(filters.phoneNumberId ? { phoneNumberId: filters.phoneNumberId } : {}),
          ...(filters.externalContactId ? { externalContactId: filters.externalContactId } : {}),
          ...(filters.from ? { from: new Date(filters.from).toISOString() } : {}),
          ...(filters.to ? { to: new Date(filters.to).toISOString() } : {}),
          page: filters.page,
          pageSize: filters.pageSize,
        },
      });

      setWhatsAppEvents(response.data);
      setSelectedWhatsAppEvent((current) => current
        ? response.data.items.find((item) => item.id === current.id) ?? current
        : null);
    } catch (error: any) {
      setWhatsAppEventsError(error?.response?.data?.message ?? 'No pudimos cargar los eventos de WhatsApp.');
    } finally {
      setLoadingWhatsAppEvents(false);
    }
  }

  async function refreshWhatsAppEvents(nextFilters?: WhatsAppEventFilters) {
    const effectiveFilters = nextFilters ?? whatsAppEventFilters;
    setWhatsAppEventFilters(effectiveFilters);
    await loadWhatsAppEvents(effectiveFilters);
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

  async function saveWhatsAppConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingWhatsApp(true);
    setWhatsAppStatusMessage(null);

    try {
      await api.put('/system/communications/whatsapp/config', {
        provider: whatsAppDraft.provider,
        enabled: whatsAppDraft.enabled,
        phoneNumberId: normalizeNullableString(whatsAppDraft.phoneNumberId),
        businessAccountId: normalizeNullableString(whatsAppDraft.businessAccountId),
        webhookUrl: normalizeNullableString(whatsAppDraft.webhookUrl),
        accessToken: normalizeNullableString(whatsAppDraft.accessToken) ?? undefined,
        verifyToken: normalizeNullableString(whatsAppDraft.verifyToken) ?? undefined,
        appSecret: normalizeNullableString(whatsAppDraft.appSecret) ?? undefined,
      });
      await load();
      setEditingWhatsApp(false);
      setActiveWhatsAppTab('configuration');
      setWhatsAppDraft((current) => ({
        ...current,
        accessToken: '',
        verifyToken: '',
        appSecret: '',
      }));
      setWhatsAppStatusMessage('Configuracion de WhatsApp actualizada.');
    } catch (error: any) {
      setWhatsAppStatusMessage(error?.response?.data?.message ?? 'No pudimos guardar la configuracion de WhatsApp.');
    } finally {
      setSavingWhatsApp(false);
    }
  }

  async function importWhatsAppFromEnv() {
    if (!whatsAppConfig) {
      return;
    }

    setImportingWhatsApp(true);
    setWhatsAppStatusMessage(null);

    try {
      const replaceExisting = whatsAppConfig.databaseConfigured
        ? window.confirm('Ya existe configuracion de WhatsApp en DB. Queres reemplazarla explicitamente con los valores actuales de .env?')
        : false;

      if (whatsAppConfig.databaseConfigured && !replaceExisting) {
        setWhatsAppStatusMessage('Importacion cancelada. La configuracion actual de WhatsApp en DB no fue reemplazada.');
        return;
      }

      const response = await api.post<ImportEnvResponse<WhatsAppConfigResponse>>('/system/communications/whatsapp/import-env', { replaceExisting });
      setWhatsAppStatusMessage(response.data.ok ? 'Configuracion de WhatsApp importada desde .env a DB cifrada.' : response.data.message ?? 'No se pudo importar WhatsApp desde .env.');
      await load();
    } catch (error: any) {
      setWhatsAppStatusMessage(error?.response?.data?.message ?? 'No se pudo importar WhatsApp desde .env.');
      await load();
    } finally {
      setImportingWhatsApp(false);
    }
  }

  async function testWhatsApp(mode: 'connection' | 'message') {
    setTestingWhatsApp(true);
    setWhatsAppStatusMessage(null);

    try {
      const response = await api.post<WhatsAppTestResponse>('/system/communications/whatsapp/test', mode === 'message'
        ? { mode, to: whatsAppTestTarget, message: whatsAppTestMessage }
        : { mode });
      setWhatsAppTestResult(response.data);
      setActiveWhatsAppTab('tests');
      setWhatsAppStatusMessage(mode === 'message'
        ? (response.data.ok ? 'Mensaje de prueba enviado.' : response.data.message ?? 'No se pudo enviar el mensaje de prueba.')
        : (response.data.ok ? 'Conexion validada contra Meta.' : response.data.message ?? 'No se pudo validar la conexion con Meta.'));
      await load();
    } catch (error: any) {
      setWhatsAppTestResult(error?.response?.data ?? { ok: false, message: 'No pudimos validar WhatsApp.' });
      setActiveWhatsAppTab('tests');
      setWhatsAppStatusMessage(error?.response?.data?.message ?? 'No pudimos validar WhatsApp.');
      await load();
    } finally {
      setTestingWhatsApp(false);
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

  async function saveRebillConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingRebill(true);
    setRebillStatusMessage(null);

    try {
      await api.put('/system/rebill', {
        enabled: rebillDraft.enabled,
        environment: rebillDraft.environment,
        apiBaseUrl: normalizeNullableString(rebillDraft.apiBaseUrl),
        checkoutBaseUrl: normalizeNullableString(rebillDraft.checkoutBaseUrl),
        webhookUrl: normalizeNullableString(rebillDraft.webhookUrl),
        allowPlanSync: rebillDraft.allowPlanSync,
        secretKey: normalizeNullableString(rebillDraft.secretKey) ?? undefined,
        publicKey: normalizeNullableString(rebillDraft.publicKey) ?? undefined,
        webhookSecret: normalizeNullableString(rebillDraft.webhookSecret) ?? undefined,
      });
      await load();
      setEditingRebill(false);
      setRebillDraft((current) => ({
        ...current,
        secretKey: '',
        publicKey: '',
        webhookSecret: '',
      }));
      setRebillStatusMessage('Configuracion de Rebill actualizada.');
    } catch (error: any) {
      setRebillStatusMessage(error?.response?.data?.message ?? 'No pudimos guardar la configuracion de Rebill.');
    } finally {
      setSavingRebill(false);
    }
  }

  async function importRebillFromEnv() {
    if (!rebillConfig) {
      return;
    }

    setImportingRebill(true);
    setRebillStatusMessage(null);

    try {
      const replaceExisting = rebillConfig.databaseConfigured
        ? window.confirm('Ya existe configuracion de Rebill en DB. Queres reemplazarla explicitamente con los valores actuales de .env?')
        : false;

      if (rebillConfig.databaseConfigured && !replaceExisting) {
        setRebillStatusMessage('Importacion cancelada. La configuracion actual de Rebill en DB no fue reemplazada.');
        return;
      }

      const response = await api.post<ImportEnvResponse<RebillConfigResponse>>('/system/rebill/import-env', { replaceExisting });
      setRebillStatusMessage(response.data.ok ? 'Configuracion de Rebill importada desde .env a DB cifrada.' : response.data.message ?? 'No se pudo importar Rebill desde .env.');
      await load();
    } catch (error: any) {
      setRebillStatusMessage(error?.response?.data?.message ?? 'No se pudo importar Rebill desde .env.');
      await load();
    } finally {
      setImportingRebill(false);
    }
  }

  async function testRebillConnection() {
    setTestingRebillConnection(true);
    setRebillStatusMessage(null);

    try {
      const response = await api.post<RebillConnectionTestResponse>('/system/rebill/test-connection');
      setRebillConnectionResult(response.data);
      setRebillStatusMessage(response.data.ok ? 'Conexion validada contra organizations/me.' : response.data.message ?? 'Conexion invalida.');
      await load();
    } catch (error: any) {
      setRebillConnectionResult(error?.response?.data ?? { ok: false, message: 'No pudimos validar la conexion con Rebill.' });
      setRebillStatusMessage(error?.response?.data?.message ?? 'No pudimos validar la conexion con Rebill.');
      await load();
    } finally {
      setTestingRebillConnection(false);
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

  if ((!whatsAppConfig || !smtpConfig || !mercadoPagoConfig || !rebillConfig || !runtimeSecrets) && !loadError) {
    return <div className="text-stone-500">Cargando Variables de Entorno...</div>;
  }

  if (!whatsAppConfig || !smtpConfig || !mercadoPagoConfig || !rebillConfig || !runtimeSecrets) {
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

  const whatsAppRows: VariableRow[] = [
    { id: 'whatsapp-provider', category: 'Comunicaciones', label: 'WHATSAPP_PROVIDER', value: whatsAppConfig.provider ?? 'Sin configurar', fullValue: whatsAppConfig.provider, source: whatsAppConfig.sources.provider },
    { id: 'whatsapp-enabled', category: 'Comunicaciones', label: 'WHATSAPP_ENABLED', value: whatsAppConfig.enabled ? 'true' : 'false', fullValue: whatsAppConfig.enabled ? 'true' : 'false', source: whatsAppConfig.sources.enabled },
    { id: 'whatsapp-phone-number-id', category: 'Comunicaciones', label: 'WHATSAPP_PHONE_NUMBER_ID', value: whatsAppConfig.phoneNumberId ?? 'Sin configurar', fullValue: whatsAppConfig.phoneNumberId, source: whatsAppConfig.sources.phoneNumberId },
    { id: 'whatsapp-business-account-id', category: 'Comunicaciones', label: 'WHATSAPP_BUSINESS_ACCOUNT_ID', value: whatsAppConfig.businessAccountId ?? 'Sin configurar', fullValue: whatsAppConfig.businessAccountId, source: whatsAppConfig.sources.businessAccountId },
    { id: 'whatsapp-webhook-url', category: 'Comunicaciones', label: 'WHATSAPP_WEBHOOK_URL', value: whatsAppConfig.webhookUrl ?? 'Sin configurar', fullValue: whatsAppConfig.webhookUrl, source: whatsAppConfig.sources.webhookUrl },
    { id: 'whatsapp-access-token', category: 'Comunicaciones', label: 'WHATSAPP_ACCESS_TOKEN', value: whatsAppConfig.secrets.accessToken.maskedValue ?? 'Sin configurar', source: whatsAppConfig.sources.accessToken, lastFour: whatsAppConfig.secrets.accessToken.lastFour, secret: true },
    { id: 'whatsapp-verify-token', category: 'Comunicaciones', label: 'WHATSAPP_VERIFY_TOKEN', value: whatsAppConfig.secrets.verifyToken.maskedValue ?? 'Sin configurar', source: whatsAppConfig.sources.verifyToken, lastFour: whatsAppConfig.secrets.verifyToken.lastFour, secret: true },
    { id: 'whatsapp-app-secret', category: 'Comunicaciones', label: 'WHATSAPP_APP_SECRET', value: whatsAppConfig.secrets.appSecret.maskedValue ?? 'Sin configurar', source: whatsAppConfig.sources.appSecret, lastFour: whatsAppConfig.secrets.appSecret.lastFour, secret: true },
  ];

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

  const rebillRows: VariableRow[] = [
    { id: 'rebill-enabled', category: 'Pagos', label: 'REBILL_ENABLED', value: rebillConfig.enabled ? 'true' : 'false', fullValue: rebillConfig.enabled ? 'true' : 'false', source: rebillConfig.sources.enabled },
    { id: 'rebill-env', category: 'Pagos', label: 'REBILL_ENV', value: rebillConfig.environment, fullValue: rebillConfig.environment, source: rebillConfig.sources.environment },
    { id: 'rebill-api-base-url', category: 'Pagos', label: 'REBILL_API_BASE_URL', value: rebillConfig.apiBaseUrl ?? 'Sin configurar', fullValue: rebillConfig.apiBaseUrl, source: rebillConfig.sources.apiBaseUrl },
    { id: 'rebill-checkout-base-url', category: 'Pagos', label: 'REBILL_CHECKOUT_BASE_URL', value: rebillConfig.checkoutBaseUrl ?? 'Sin configurar', fullValue: rebillConfig.checkoutBaseUrl, source: rebillConfig.sources.checkoutBaseUrl },
    { id: 'rebill-secret', category: 'Pagos', label: 'REBILL_SECRET_KEY', value: rebillConfig.secrets.secretKey.maskedValue ?? 'Sin configurar', source: rebillConfig.sources.secretKey, lastFour: rebillConfig.secrets.secretKey.lastFour, secret: true },
    { id: 'rebill-public', category: 'Pagos', label: 'REBILL_PUBLIC_KEY', value: rebillConfig.secrets.publicKey.maskedValue ?? 'Sin configurar', source: rebillConfig.sources.publicKey, lastFour: rebillConfig.secrets.publicKey.lastFour, secret: true },
    { id: 'rebill-webhook-secret', category: 'Pagos', label: 'REBILL_WEBHOOK_SECRET', value: rebillConfig.secrets.webhookSecret.maskedValue ?? 'Sin configurar', source: rebillConfig.sources.webhookSecret, lastFour: rebillConfig.secrets.webhookSecret.lastFour, secret: true },
    { id: 'rebill-webhook-url', category: 'Pagos', label: 'REBILL_WEBHOOK_URL', value: rebillConfig.webhookUrl ?? 'Sin configurar', fullValue: rebillConfig.webhookUrl, source: rebillConfig.sources.webhookUrl },
    { id: 'rebill-sync', category: 'Pagos', label: 'ALLOW_REBILL_PLAN_SYNC', value: rebillConfig.allowPlanSync ? 'true' : 'false', fullValue: rebillConfig.allowPlanSync ? 'true' : 'false', source: rebillConfig.sources.allowPlanSync },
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
    { id: 'whatsapp', label: 'WhatsApp', description: 'Cloud API oficial de Meta, webhook base y pruebas técnicas.' },
    { id: 'smtp', label: 'SMTP', description: 'Email transaccional y configuración técnica de correo.' },
    { id: 'mercadopago', label: 'Mercado Pago', description: 'Cobros, validacion users/me y checkout de prueba.' },
    { id: 'rebill', label: 'Rebill', description: 'Gateway SaaS multi-moneda, payment links y sync de planes.' },
    { id: 'server', label: 'Servidor y seguridad', description: 'Variables solo de entorno no editables.' },
  ];

  const activeSectionMeta = sectionButtons.find((section) => section.id === activeSection) ?? sectionButtons[0];

  const latestWhatsAppEvent = whatsAppEvents?.items[0] ?? null;
  const whatsappSourceLabel = sourceLabel(whatsAppConfig.source);
  const hasPhoneNumberId = Boolean(whatsAppConfig.phoneNumberId);
  const hasBusinessAccountId = Boolean(whatsAppConfig.businessAccountId);
  const hasAccessToken = whatsAppConfig.sources.accessToken !== 'missing';
  const hasVerifyToken = whatsAppConfig.sources.verifyToken !== 'missing';
  const hasAppSecret = whatsAppConfig.sources.appSecret !== 'missing';
  const compactWhatsAppBadges = [
    whatsAppConfig.operational && whatsAppConfig.enabled ? { label: 'OK', className: 'border-emerald-300 bg-emerald-50 text-emerald-900' } : null,
    !whatsAppConfig.enabled ? { label: 'Disabled', className: 'border-amber-300 bg-amber-50 text-amber-900' } : null,
    whatsAppConfig.source === 'environment_fallback' ? { label: 'Fallback env', className: 'border-amber-300 bg-amber-50 text-amber-900' } : null,
    whatsAppConfig.source === 'database' ? { label: 'DB cifrada', className: 'border-emerald-300 bg-emerald-50 text-emerald-900' } : null,
    (!hasPhoneNumberId || !hasBusinessAccountId || !hasAccessToken || !hasVerifyToken || !hasAppSecret)
      ? { label: 'Missing', className: 'border-rose-300 bg-rose-50 text-rose-900' }
      : null,
  ].filter((value): value is { label: string; className: string } => Boolean(value));
  const messageTestDisabledReason = !whatsAppConfig.enabled
    ? 'WHATSAPP_ENABLED=false. No se envían mensajes reales desde esta pantalla.'
    : !whatsAppTestTarget
      ? 'Indicá un número destino para habilitar el mensaje de prueba.'
      : null;

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Variables de Entorno" description="Infraestructura técnica del sistema: tokens, secrets, SMTP, WhatsApp técnico, Mercado Pago, Rebill y servidor. Las políticas funcionales de mensajería viven en Motor de Mensajería." />
      <SystemSectionNav section="configuration" />
      <div className="overflow-x-auto">
        <div className="flex min-w-max gap-2 pb-1">
          {sectionButtons.map((section) => (
            <button
              key={section.id}
              type="button"
              className={activeSection === section.id
                ? 'whitespace-nowrap rounded-full bg-stone-950 px-4 py-2 text-sm font-semibold text-white'
                : 'whitespace-nowrap rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700'}
              onClick={() => setActiveSection(section.id)}
              title={section.description}
            >
              {section.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Infraestructura técnica</p>
            <h2 className="mt-2 font-display text-2xl text-ink">{activeSectionMeta.label}</h2>
            <p className="mt-2 text-sm text-stone-600">{activeSectionMeta.description}</p>
          </div>
          <Link to="/app/sistema/configuraciones/mensajeria" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">
            Ir a Motor de Mensajería
          </Link>
        </div>
      </div>

      {activeSection === 'whatsapp' ? (
        <div className="space-y-6">
          {whatsAppConfig.source === 'environment_fallback' ? (
            <div className="rounded-3xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <p className="font-semibold">WhatsApp esta usando credenciales desde .env.</p>
                <span className="cursor-help rounded-full border border-amber-400 px-3 py-1 text-xs font-semibold uppercase" title={whatsAppConfig.warningHint ?? undefined}>i</span>
              </div>
              <p className="mt-2">{whatsAppConfig.warningMessage}</p>
            </div>
          ) : null}

          <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Canal técnico</p>
                <h2 className="font-display text-3xl text-ink">WhatsApp</h2>
                <p className="text-sm text-stone-600">Provider: {whatsAppConfig.provider ?? 'Sin configurar'}</p>
                <p className="text-sm text-stone-600">Webhook base: {whatsAppConfig.webhookUrl ?? 'Sin configurar'}</p>
                <p className="text-sm text-stone-600">Último evento: {latestWhatsAppEvent ? `${latestWhatsAppEvent.eventType} · ${formatDateTime(latestWhatsAppEvent.receivedAt)}` : 'Sin eventos todavía'}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {compactWhatsAppBadges.map((badge) => (
                  <span key={badge.label} className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase ${badge.className}`}>{badge.label}</span>
                ))}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => { void load(); void refreshWhatsAppEvents(); }}>
                Actualizar estado
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" disabled={testingWhatsApp} onClick={() => void testWhatsApp('connection')}>
                {testingWhatsApp && activeWhatsAppTab === 'tests' ? 'Validando...' : 'Probar conexión'}
              </button>
              <button type="button" className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white" onClick={startEditingWhatsApp}>
                Configurar
              </button>
              <Link to="/app/sistema/configuraciones/mensajeria" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">
                Políticas funcionales
              </Link>
            </div>

            {whatsAppStatusMessage ? <p className="mt-4 text-sm text-stone-600">{whatsAppStatusMessage}</p> : null}
          </div>

          <div className="flex flex-wrap gap-3">
            {[
              { id: 'status', label: 'Estado' },
              { id: 'events', label: 'Eventos' },
              { id: 'configuration', label: 'Configuración' },
              { id: 'tests', label: 'Pruebas' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={activeWhatsAppTab === tab.id
                  ? 'rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white'
                  : 'rounded-2xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700'}
                onClick={() => {
                  setActiveWhatsAppTab(tab.id as WhatsAppTab);
                  if (tab.id !== 'events') {
                    setSelectedWhatsAppEvent(null);
                  }
                  if (tab.id !== 'configuration') {
                    setEditingWhatsApp(false);
                  }
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeWhatsAppTab === 'status' ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[
                ['Enabled', whatsAppConfig.enabled ? 'Sí' : 'No'],
                ['Provider', whatsAppConfig.provider ?? 'Sin configurar'],
                ['Phone number ID', hasPhoneNumberId ? 'Presente' : 'Falta'],
                ['Business account ID', hasBusinessAccountId ? 'Presente' : 'Falta'],
                ['Webhook URL', whatsAppConfig.webhookUrl ?? 'Sin configurar'],
                ['Access token', hasAccessToken ? 'Configurado' : 'Missing'],
                ['Verify token', hasVerifyToken ? 'Configurado' : 'Missing'],
                ['App secret', hasAppSecret ? 'Configurado' : 'Missing'],
                ['Config source', whatsappSourceLabel],
              ].map(([label, value]) => (
                <div key={label} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">{label}</p>
                  <p className="mt-2 break-all text-sm font-semibold text-stone-900">{value}</p>
                </div>
              ))}
            </div>
          ) : null}

          {activeWhatsAppTab === 'events' ? (
            selectedWhatsAppEvent ? (
              <div className="space-y-5 rounded-[2rem] border border-stone-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Detalle técnico</p>
                    <h3 className="mt-2 font-display text-2xl text-ink">Evento {selectedWhatsAppEvent.id}</h3>
                  </div>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => setSelectedWhatsAppEvent(null)}>
                    Volver
                  </button>
                </div>

                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {[
                    ['Event type', selectedWhatsAppEvent.eventType],
                    ['Processing status', selectedWhatsAppEvent.processingStatus],
                    ['Provider', selectedWhatsAppEvent.provider],
                    ['Provider event ID', selectedWhatsAppEvent.providerEventId ?? 'Sin datos'],
                    ['Phone number ID', selectedWhatsAppEvent.phoneNumberId ?? 'Sin datos'],
                    ['External contact ID', selectedWhatsAppEvent.externalContactId ?? 'Sin datos'],
                    ['Received at', formatDateTime(selectedWhatsAppEvent.receivedAt)],
                    ['Processed at', formatDateTime(selectedWhatsAppEvent.processedAt)],
                    ['Raw body fingerprint', selectedWhatsAppEvent.rawBodyFingerprint ?? 'Sin datos'],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm">
                      <p className="text-xs uppercase tracking-[0.16em] text-stone-500">{label}</p>
                      <p className="mt-2 break-all font-semibold text-stone-900">{value}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-3xl border border-stone-200 bg-stone-950 p-4">
                  <p className="text-xs uppercase tracking-[0.16em] text-stone-300">payloadJson sanitizado</p>
                  <pre className="mt-3 overflow-x-auto text-xs text-stone-100">{formatJsonPayload(selectedWhatsAppEvent.payloadJson)}</pre>
                </div>
              </div>
            ) : (
              <div className="space-y-4 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                <details className="rounded-2xl border border-stone-200 bg-stone-50 p-4 md:hidden">
                  <summary className="cursor-pointer text-sm font-semibold text-stone-800">Filtros de eventos</summary>
                  <form className="mt-4 grid gap-3" onSubmit={(event) => {
                    event.preventDefault();
                    void refreshWhatsAppEvents({ ...whatsAppEventFilters, page: 1 });
                  }}>
                    <input className="rounded-2xl border border-stone-300 px-4 py-3 text-sm" value={whatsAppEventFilters.eventType} onChange={(event) => setWhatsAppEventFilters((current) => ({ ...current, eventType: event.target.value }))} placeholder="eventType" />
                    <input className="rounded-2xl border border-stone-300 px-4 py-3 text-sm" value={whatsAppEventFilters.phoneNumberId} onChange={(event) => setWhatsAppEventFilters((current) => ({ ...current, phoneNumberId: event.target.value }))} placeholder="phoneNumberId" />
                    <input className="rounded-2xl border border-stone-300 px-4 py-3 text-sm" value={whatsAppEventFilters.externalContactId} onChange={(event) => setWhatsAppEventFilters((current) => ({ ...current, externalContactId: event.target.value }))} placeholder="externalContactId" />
                    <button type="submit" className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white">Aplicar filtros</button>
                  </form>
                </details>

                <form className="hidden gap-3 md:grid md:grid-cols-2 xl:grid-cols-6" onSubmit={(event) => {
                  event.preventDefault();
                  void refreshWhatsAppEvents({ ...whatsAppEventFilters, page: 1 });
                }}>
                  <input className="rounded-2xl border border-stone-300 px-4 py-3 text-sm" value={whatsAppEventFilters.eventType} onChange={(event) => setWhatsAppEventFilters((current) => ({ ...current, eventType: event.target.value }))} placeholder="eventType" />
                  <select className="rounded-2xl border border-stone-300 px-4 py-3 text-sm" value={whatsAppEventFilters.processingStatus} onChange={(event) => setWhatsAppEventFilters((current) => ({ ...current, processingStatus: event.target.value as WhatsAppEventFilters['processingStatus'] }))}>
                    <option value="">Todos</option>
                    <option value="RECEIVED">RECEIVED</option>
                    <option value="PROCESSED">PROCESSED</option>
                    <option value="FAILED">FAILED</option>
                  </select>
                  <input className="rounded-2xl border border-stone-300 px-4 py-3 text-sm" value={whatsAppEventFilters.phoneNumberId} onChange={(event) => setWhatsAppEventFilters((current) => ({ ...current, phoneNumberId: event.target.value }))} placeholder="phoneNumberId" />
                  <input className="rounded-2xl border border-stone-300 px-4 py-3 text-sm" value={whatsAppEventFilters.externalContactId} onChange={(event) => setWhatsAppEventFilters((current) => ({ ...current, externalContactId: event.target.value }))} placeholder="externalContactId" />
                  <input type="datetime-local" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm" value={whatsAppEventFilters.from} onChange={(event) => setWhatsAppEventFilters((current) => ({ ...current, from: event.target.value }))} />
                  <div className="flex gap-2">
                    <button type="submit" className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white">Filtrar</button>
                    <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => void refreshWhatsAppEvents(initialWhatsAppEventFilters)}>Limpiar</button>
                  </div>
                </form>

                {whatsAppEventsError ? <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{whatsAppEventsError}</div> : null}

                <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-stone-600">
                  <p>{loadingWhatsAppEvents ? 'Cargando eventos...' : `${whatsAppEvents?.total ?? 0} eventos encontrados`}</p>
                  <p>Última carga: {latestWhatsAppEvent ? formatDateTime(latestWhatsAppEvent.receivedAt) : 'Sin eventos'}</p>
                </div>

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {whatsAppEvents?.items.length ? whatsAppEvents.items.map((item) => {
                    const eventBadge = buildWhatsAppEventTypeBadge(item.eventType);
                    return (
                      <button key={item.id} type="button" className="rounded-[2rem] border border-stone-200 bg-stone-50 p-5 text-left shadow-sm transition hover:border-stone-300 hover:bg-white" onClick={() => setSelectedWhatsAppEvent(item)}>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase ${eventBadge.className}`}>{eventBadge.label}</span>
                          <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase ${buildProcessingStatusBadge(item.processingStatus)}`}>{item.processingStatus}</span>
                        </div>
                        <div className="mt-4 space-y-2 text-sm text-stone-600">
                          <p><span className="font-semibold text-stone-900">Provider:</span> {item.provider}</p>
                          <p><span className="font-semibold text-stone-900">Phone number ID:</span> {item.phoneNumberId ?? 'Sin datos'}</p>
                          <p><span className="font-semibold text-stone-900">External contact:</span> {item.externalContactId ?? 'Sin datos'}</p>
                          <p><span className="font-semibold text-stone-900">Recibido:</span> {formatDateTime(item.receivedAt)}</p>
                        </div>
                        <p className="mt-4 text-sm font-semibold text-copper">Ver detalle</p>
                      </button>
                    );
                  }) : <div className="rounded-3xl border border-dashed border-stone-300 bg-stone-50 p-5 text-sm text-stone-600 md:col-span-2 xl:col-span-3">No encontramos eventos con los filtros actuales.</div>}
                </div>

                <div className="flex flex-wrap gap-3">
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-50" disabled={(whatsAppEvents?.page ?? whatsAppEventFilters.page) <= 1 || loadingWhatsAppEvents} onClick={() => void refreshWhatsAppEvents({ ...whatsAppEventFilters, page: Math.max(1, (whatsAppEvents?.page ?? whatsAppEventFilters.page) - 1) })}>Página anterior</button>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-50" disabled={loadingWhatsAppEvents || !whatsAppEvents || whatsAppEvents.page >= whatsAppEvents.totalPages} onClick={() => void refreshWhatsAppEvents({ ...whatsAppEventFilters, page: (whatsAppEvents?.page ?? whatsAppEventFilters.page) + 1 })}>Página siguiente</button>
                </div>
              </div>
            )
          ) : null}

          {activeWhatsAppTab === 'configuration' ? (
            editingWhatsApp ? (
              <form ref={whatsAppEditorRef} className="space-y-5 rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm" onSubmit={(event) => void saveWhatsAppConfig(event)}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Editar configuración</p>
                    <h3 className="mt-2 font-display text-2xl text-ink">WhatsApp</h3>
                    <p className="mt-2 text-sm text-stone-600">Los secretos se guardan cifrados en DB si `SYSTEM_SECRET_ENCRYPTION_KEY` está configurado.</p>
                  </div>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => setEditingWhatsApp(false)}>
                    Volver
                  </button>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <label className="space-y-2 text-sm text-stone-700">
                    <span>WHATSAPP_PROVIDER</span>
                    <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={whatsAppDraft.provider} readOnly />
                  </label>
                  <label className="flex items-center gap-3 rounded-2xl border border-stone-200 px-4 py-3 text-sm text-stone-700">
                    <input type="checkbox" checked={whatsAppDraft.enabled} onChange={(event) => setWhatsAppDraft((current) => ({ ...current, enabled: event.target.checked }))} />
                    <span>WHATSAPP_ENABLED</span>
                  </label>
                  <label className="space-y-2 text-sm text-stone-700">
                    <span>WHATSAPP_PHONE_NUMBER_ID</span>
                    <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={whatsAppDraft.phoneNumberId} onChange={(event) => setWhatsAppDraft((current) => ({ ...current, phoneNumberId: event.target.value }))} />
                  </label>
                  <label className="space-y-2 text-sm text-stone-700">
                    <span>WHATSAPP_BUSINESS_ACCOUNT_ID</span>
                    <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={whatsAppDraft.businessAccountId} onChange={(event) => setWhatsAppDraft((current) => ({ ...current, businessAccountId: event.target.value }))} />
                  </label>
                  <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
                    <span>WHATSAPP_WEBHOOK_URL</span>
                    <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={whatsAppDraft.webhookUrl} onChange={(event) => setWhatsAppDraft((current) => ({ ...current, webhookUrl: event.target.value }))} />
                  </label>
                  <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
                    <span>Reemplazar WHATSAPP_ACCESS_TOKEN</span>
                    <input type="password" autoComplete="new-password" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={whatsAppDraft.accessToken} onChange={(event) => setWhatsAppDraft((current) => ({ ...current, accessToken: event.target.value }))} placeholder="Se guarda cifrado en DB" />
                  </label>
                  <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
                    <span>Reemplazar WHATSAPP_VERIFY_TOKEN</span>
                    <input type="password" autoComplete="new-password" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={whatsAppDraft.verifyToken} onChange={(event) => setWhatsAppDraft((current) => ({ ...current, verifyToken: event.target.value }))} placeholder="Se guarda cifrado en DB" />
                  </label>
                  <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
                    <span>Reemplazar WHATSAPP_APP_SECRET</span>
                    <input type="password" autoComplete="new-password" className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={whatsAppDraft.appSecret} onChange={(event) => setWhatsAppDraft((current) => ({ ...current, appSecret: event.target.value }))} placeholder="Se guarda cifrado en DB" />
                  </label>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button type="submit" disabled={savingWhatsApp} className="rounded-2xl bg-stone-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
                    {savingWhatsApp ? 'Guardando...' : 'Guardar WhatsApp'}
                  </button>
                  <Link to="/app/sistema/configuraciones/mensajeria" className="rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700">
                    Gestionar políticas funcionales
                  </Link>
                </div>
                <p className="text-sm text-stone-500">Esta pantalla sólo edita infraestructura técnica. Los casos de uso y políticas de canales viven en Motor de Mensajería.</p>
              </form>
            ) : (
              <div className="space-y-5 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-2xl text-ink">Configuración</h3>
                    <p className="mt-2 text-sm text-stone-600">Vista resumida por bloques. No se muestran secretos completos.</p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white" onClick={startEditingWhatsApp}>Editar configuración</button>
                    <button type="button" disabled={importingWhatsApp} className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void importWhatsAppFromEnv()}>
                      {importingWhatsApp ? 'Importando...' : 'Importar desde .env'}
                    </button>
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Identificación</p>
                    <div className="mt-3 space-y-3 text-sm text-stone-700">
                      <p><span className="font-semibold text-stone-900">WHATSAPP_PROVIDER:</span> {whatsAppConfig.provider ?? 'Missing'} · {sourceLabel(whatsAppConfig.sources.provider)}</p>
                      <p><span className="font-semibold text-stone-900">WHATSAPP_PHONE_NUMBER_ID:</span> {hasPhoneNumberId ? 'Configurado' : 'Missing'} · {sourceLabel(whatsAppConfig.sources.phoneNumberId)}</p>
                      <p><span className="font-semibold text-stone-900">WHATSAPP_BUSINESS_ACCOUNT_ID:</span> {hasBusinessAccountId ? 'Configurado' : 'Missing'} · {sourceLabel(whatsAppConfig.sources.businessAccountId)}</p>
                    </div>
                  </div>
                  <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Webhook</p>
                    <div className="mt-3 space-y-3 text-sm text-stone-700">
                      <p><span className="font-semibold text-stone-900">WHATSAPP_WEBHOOK_URL:</span> {whatsAppConfig.webhookUrl ? 'Configurado' : 'Missing'} · {sourceLabel(whatsAppConfig.sources.webhookUrl)}</p>
                      <p><span className="font-semibold text-stone-900">WHATSAPP_VERIFY_TOKEN:</span> {hasVerifyToken ? 'Configurado' : 'Missing'} · {sourceLabel(whatsAppConfig.sources.verifyToken)}</p>
                    </div>
                  </div>
                  <div className="rounded-3xl border border-stone-200 bg-stone-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Secretos</p>
                    <div className="mt-3 space-y-3 text-sm text-stone-700">
                      <p><span className="font-semibold text-stone-900">WHATSAPP_ACCESS_TOKEN:</span> {hasAccessToken ? 'Configurado' : 'Missing'} · {sourceLabel(whatsAppConfig.sources.accessToken)}</p>
                      <p><span className="font-semibold text-stone-900">WHATSAPP_APP_SECRET:</span> {hasAppSecret ? 'Configurado' : 'Missing'} · {sourceLabel(whatsAppConfig.sources.appSecret)}</p>
                    </div>
                  </div>
                </div>
              </div>
            )
          ) : null}

          {activeWhatsAppTab === 'tests' ? (
            <div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
              <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                <h3 className="font-display text-2xl text-ink">Probar conexión</h3>
                <p className="mt-2 text-sm text-stone-600">Consulta el número configurado contra Meta sin enviar mensajes.</p>
                <button type="button" disabled={testingWhatsApp} className="mt-5 rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void testWhatsApp('connection')}>
                  {testingWhatsApp ? 'Validando...' : 'Probar conexión'}
                </button>
                {whatsAppTestResult?.phoneNumber ? (
                  <div className={`mt-4 rounded-2xl border p-4 text-sm ${toneClass(whatsAppTestResult.ok ? 'ok' : 'critical')}`}>
                    <p>Display phone: {whatsAppTestResult.phoneNumber.displayPhoneNumber ?? 'Sin datos'}</p>
                    <p className="mt-1">Verified name: {whatsAppTestResult.phoneNumber.verifiedName ?? 'Sin datos'}</p>
                    <p className="mt-1">Quality rating: {whatsAppTestResult.phoneNumber.qualityRating ?? 'Sin datos'}</p>
                    <p className="mt-1">Name status: {whatsAppTestResult.phoneNumber.nameStatus ?? 'Sin datos'}</p>
                  </div>
                ) : null}
              </div>

              <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                <h3 className="font-display text-2xl text-ink">Mensaje de prueba</h3>
                <p className="mt-2 text-sm text-stone-600">No se envían mensajes reales si `WHATSAPP_ENABLED=false`.</p>
                <input className="mt-5 w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm" placeholder="54911..." value={whatsAppTestTarget} onChange={(event) => setWhatsAppTestTarget(event.target.value)} />
                <textarea className="mt-4 min-h-[120px] w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm" value={whatsAppTestMessage} onChange={(event) => setWhatsAppTestMessage(event.target.value)} />
                <button type="button" disabled={testingWhatsApp || Boolean(messageTestDisabledReason)} className="mt-4 rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void testWhatsApp('message')}>
                  {testingWhatsApp ? 'Enviando...' : 'Enviar mensaje de prueba'}
                </button>
                {messageTestDisabledReason ? <p className="mt-3 text-sm text-amber-800">{messageTestDisabledReason}</p> : null}
                {whatsAppTestResult?.delivery ? (
                  <div className={`mt-4 rounded-2xl border p-4 text-sm ${toneClass(whatsAppTestResult.ok ? 'ok' : 'critical')}`}>
                    <p>Destinatario: {whatsAppTestResult.delivery.recipient ?? 'Sin datos'}</p>
                    <p className="mt-1">Message ID: {whatsAppTestResult.delivery.messageId ?? 'Sin datos'}</p>
                    {whatsAppTestResult.message ? <p className="mt-1">Detalle: {whatsAppTestResult.message}</p> : null}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : activeSection === 'smtp' ? (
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

      {activeSection === 'rebill' ? (
        <div className="space-y-6">
          {rebillConfig.source === 'environment_fallback' ? (
            <div className="rounded-3xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <p className="font-semibold">Rebill esta usando credenciales desde .env.</p>
                <span className="cursor-help rounded-full border border-amber-400 px-3 py-1 text-xs font-semibold uppercase" title={rebillConfig.warningHint ?? undefined}>i</span>
              </div>
              <p className="mt-2">{rebillConfig.warningMessage}</p>
            </div>
          ) : null}

          <div className={`rounded-3xl border p-4 text-sm ${toneClass(rebillConfig.operational ? rebillConfig.source === 'environment_fallback' ? 'warning' : 'ok' : 'critical')}`}>
            <p className="font-semibold">Estado Rebill: {rebillConfig.operational ? 'Operativo' : rebillConfig.enabled ? 'Config incompleta' : 'Deshabilitado'}</p>
            <p className="mt-1">Origen activo: <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold uppercase ${sourceBadge(rebillConfig.source)}`}>{sourceLabel(rebillConfig.source)}</span></p>
            <p className="mt-1">Sync de planes en produccion: {rebillConfig.allowPlanSync ? 'Permitido' : 'Bloqueado'}</p>
            <p className="mt-1">Ultimo error sanitizado: {rebillConfig.lastError ?? 'Sin errores recientes'}</p>
            {rebillStatusMessage ? <p className="mt-2">{rebillStatusMessage}</p> : null}
          </div>

          <VariableTable rows={rebillRows} revealedRows={revealedRows} onToggleReveal={toggleReveal} onEdit={startEditingRebill} />

          <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
            <form ref={rebillEditorRef} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm" onSubmit={(event) => void saveRebillConfig(event)}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl text-ink">Editar Rebill</h2>
                  <p className="mt-2 text-sm text-stone-600">Las claves se guardan cifradas en DB. Rebill no se activa por default; primero se configura y luego se usa de forma explícita.</p>
                </div>
                <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => {
                  const nextValue = !editingRebill;
                  setEditingRebill(nextValue);
                  if (nextValue) {
                    focusEditor('rebill');
                  }
                }}>
                  {editingRebill ? 'Cerrar edicion' : 'Editar'}
                </button>
              </div>
              {editingRebill ? (
                <>
                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <label className="flex items-center gap-3 rounded-2xl border border-stone-200 px-4 py-3 text-sm text-stone-700 md:col-span-2">
                      <input type="checkbox" checked={rebillDraft.enabled} onChange={(event) => setRebillDraft((current) => ({ ...current, enabled: event.target.checked }))} />
                      <span>REBILL_ENABLED</span>
                    </label>
                    <label className="space-y-2 text-sm text-stone-700">
                      <span>REBILL_ENV</span>
                      <select className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={rebillDraft.environment} onChange={(event) => setRebillDraft((current) => ({ ...current, environment: event.target.value as 'sandbox' | 'production' }))}>
                        <option value="sandbox">Sandbox</option>
                        <option value="production">Production</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-3 rounded-2xl border border-stone-200 px-4 py-3 text-sm text-stone-700">
                      <input type="checkbox" checked={rebillDraft.allowPlanSync} onChange={(event) => setRebillDraft((current) => ({ ...current, allowPlanSync: event.target.checked }))} />
                      <span>ALLOW_REBILL_PLAN_SYNC</span>
                    </label>
                    <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
                      <span>REBILL_API_BASE_URL</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={rebillDraft.apiBaseUrl} onChange={(event) => setRebillDraft((current) => ({ ...current, apiBaseUrl: event.target.value }))} placeholder="https://api.rebill.com/v3" />
                    </label>
                    <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
                      <span>REBILL_CHECKOUT_BASE_URL</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={rebillDraft.checkoutBaseUrl} onChange={(event) => setRebillDraft((current) => ({ ...current, checkoutBaseUrl: event.target.value }))} placeholder="https://pay.rebill.com/barberos-sandbox" />
                    </label>
                    <label className="space-y-2 text-sm text-stone-700 md:col-span-2">
                      <span>REBILL_WEBHOOK_URL</span>
                      <input className="w-full rounded-2xl border border-stone-300 px-4 py-3" value={rebillDraft.webhookUrl} onChange={(event) => setRebillDraft((current) => ({ ...current, webhookUrl: event.target.value }))} />
                    </label>
                    {[
                      ['rebillSecretKey', 'secretKey', 'Reemplazar secret key'],
                      ['rebillPublicKey', 'publicKey', 'Reemplazar public key'],
                      ['rebillWebhookSecret', 'webhookSecret', 'Reemplazar webhook secret'],
                    ].map(([visibilityKey, field, label]) => (
                      <label key={field} className="space-y-2 text-sm text-stone-700 md:col-span-2">
                        <span>{label}</span>
                        <div className="flex gap-2">
                          <input
                            type={showSecretInputs[visibilityKey] ? 'text' : 'password'}
                            autoComplete="new-password"
                            className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                            value={rebillDraft[field as keyof Pick<RebillDraftState, 'secretKey' | 'publicKey' | 'webhookSecret'>]}
                            onChange={(event) => setRebillDraft((current) => ({ ...current, [field]: event.target.value }))}
                            placeholder="Se guarda cifrada en DB"
                          />
                          <button
                            type="button"
                            className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"
                            onMouseDown={() => setSecretInputVisibility(visibilityKey, true)}
                            onMouseUp={() => setSecretInputVisibility(visibilityKey, false)}
                            onMouseLeave={() => setSecretInputVisibility(visibilityKey, false)}
                            onTouchStart={() => setSecretInputVisibility(visibilityKey, true)}
                            onTouchEnd={() => setSecretInputVisibility(visibilityKey, false)}
                            onTouchCancel={() => setSecretInputVisibility(visibilityKey, false)}
                          >Mantener para ver</button>
                        </div>
                      </label>
                    ))}
                  </div>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <button type="submit" disabled={savingRebill} className="rounded-2xl bg-stone-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
                      {savingRebill ? 'Guardando...' : 'Guardar Rebill'}
                    </button>
                    <button type="button" disabled={importingRebill} className="rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void importRebillFromEnv()}>
                      {importingRebill ? 'Importando...' : 'Importar Rebill desde .env'}
                    </button>
                  </div>
                </>
              ) : null}
            </form>

            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-2xl text-ink">Probar conexion</h2>
              <p className="mt-2 text-sm text-stone-600">Valida la secret key activa contra `organizations/me` y devuelve el estado operativo de la organización.</p>
              <button type="button" disabled={testingRebillConnection} className="mt-5 rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-800 disabled:opacity-60" onClick={() => void testRebillConnection()}>
                {testingRebillConnection ? 'Validando...' : 'Probar conexion'}
              </button>
              {rebillConnectionResult ? (
                <div className={`mt-4 rounded-2xl border p-4 text-sm ${toneClass(rebillConnectionResult.ok ? 'ok' : 'critical')}`}>
                  <p>Resultado: {rebillConnectionResult.ok ? 'OK' : 'Error'}</p>
                  <p className="mt-1">Organizacion: {rebillConnectionResult.organization?.name ?? 'Sin datos'}</p>
                  <p className="mt-1">Alias: {rebillConnectionResult.organization?.alias ?? 'Sin datos'}</p>
                  <p className="mt-1">Estado: {rebillConnectionResult.organization?.status ?? 'Sin datos'}</p>
                  <p className="mt-1">Entorno remoto: {rebillConnectionResult.organization?.environment ?? 'Sin datos'}</p>
                  {rebillConnectionResult.message ? <p className="mt-1">Detalle: {rebillConnectionResult.message}</p> : null}
                </div>
              ) : null}
            </div>
          </div>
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
