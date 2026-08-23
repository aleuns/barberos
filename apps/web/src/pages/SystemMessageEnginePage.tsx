import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { SystemPageHeader, SystemSectionNav, toneClass } from './SystemShared';

type RuntimeConfigSource = 'database' | 'environment_fallback' | 'missing';
type MessageEngineTab = 'summary' | 'channels' | 'use-cases' | 'templates' | 'deliveries' | 'events';
type DefaultChannelMode = 'EMAIL' | 'WHATSAPP' | 'EMAIL_WHATSAPP';

type ChannelCard = {
  title: string;
  status: string;
  detail: string;
  linkLabel: string;
  sessionLink?: string;
};

type WhatsAppMessagingStatus = {
  source: RuntimeConfigSource;
  operational: boolean;
  provider: 'META_CLOUD' | null;
  enabled: boolean;
  phoneNumberId: string | null;
  businessAccountId: string | null;
  warningMessage: string | null;
  errorMessage: string | null;
  capabilities: {
    professionalInvitations: {
      whatsappEnabled: boolean;
      emailEnabled: boolean;
      defaultChannelMode: DefaultChannelMode;
    };
  };
};

type SmtpStatus = {
  source: RuntimeConfigSource;
  operational: boolean;
  warningMessage: string | null;
  errorMessage: string | null;
};

type InvitationPolicyDraft = {
  whatsappEnabled: boolean;
  emailEnabled: boolean;
  defaultChannelMode: DefaultChannelMode;
};

const initialDraft: InvitationPolicyDraft = {
  whatsappEnabled: true,
  emailEnabled: true,
  defaultChannelMode: 'EMAIL_WHATSAPP',
};

function resolveWhatsAppOperationalLabel(config: WhatsAppMessagingStatus | null) {
  if (!config || config.source === 'missing' || !config.provider || !config.phoneNumberId || !config.businessAccountId) {
    return { label: 'Pendiente de configuración', tone: 'warning' as const };
  }

  if (!config.enabled) {
    return { label: 'Deshabilitado', tone: 'warning' as const };
  }

  if (config.operational) {
    return { label: 'Operativo', tone: 'healthy' as const };
  }

  return { label: 'Pendiente de configuración', tone: 'warning' as const };
}

function resolveSmtpOperationalLabel(config: SmtpStatus | null) {
  return config?.operational
    ? { label: 'Operativo', tone: 'healthy' as const }
    : { label: 'Deshabilitado', tone: 'warning' as const };
}

function formatDefaultChannelMode(mode: DefaultChannelMode) {
  switch (mode) {
    case 'EMAIL':
      return 'Solo correo electrónico';
    case 'WHATSAPP':
      return 'Solo WhatsApp';
    default:
      return 'Correo electrónico y WhatsApp';
  }
}

function includesChannel(mode: DefaultChannelMode, channel: 'EMAIL' | 'WHATSAPP') {
  return mode === 'EMAIL_WHATSAPP' || mode === channel;
}

export function SystemMessageEnginePage() {
  const [activeTab, setActiveTab] = useState<MessageEngineTab>('summary');
  const [loading, setLoading] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [whatsAppStatus, setWhatsAppStatus] = useState<WhatsAppMessagingStatus | null>(null);
  const [smtpStatus, setSmtpStatus] = useState<SmtpStatus | null>(null);
  const [draft, setDraft] = useState<InvitationPolicyDraft>(initialDraft);

  async function load() {
    setLoading(true);
    try {
      const [whatsAppResponse, smtpResponse] = await Promise.all([
        api.get<WhatsAppMessagingStatus>('/system/communications/whatsapp/status'),
        api.get<SmtpStatus>('/system/smtp'),
      ]);

      setWhatsAppStatus(whatsAppResponse.data);
      setSmtpStatus(smtpResponse.data);
      setDraft({
        whatsappEnabled: whatsAppResponse.data.capabilities.professionalInvitations.whatsappEnabled,
        emailEnabled: whatsAppResponse.data.capabilities.professionalInvitations.emailEnabled,
        defaultChannelMode: whatsAppResponse.data.capabilities.professionalInvitations.defaultChannelMode,
      });
      setMessage(null);
    } catch (error: any) {
      setMessage(error?.response?.data?.message ?? 'No pudimos cargar el resumen funcional del Motor de Mensajería.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function saveInvitationPolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingPolicy(true);
    setMessage(null);

    try {
      await api.put('/system/communications/whatsapp/config', {
        capabilities: {
          professionalInvitations: {
            whatsappEnabled: draft.whatsappEnabled,
            emailEnabled: draft.emailEnabled,
            defaultChannelMode: draft.defaultChannelMode,
          },
        },
      });
      await load();
      setMessage('Política funcional del Motor de Mensajería actualizada.');
    } catch (error: any) {
      setMessage(error?.response?.data?.message ?? 'No pudimos guardar la política funcional del Motor de Mensajería.');
    } finally {
      setSavingPolicy(false);
    }
  }

  const whatsAppOperational = resolveWhatsAppOperationalLabel(whatsAppStatus);
  const smtpOperational = resolveSmtpOperationalLabel(smtpStatus);
  const functionalWarnings = useMemo(() => {
    const warnings: string[] = [];

    if (whatsAppStatus && !whatsAppStatus.enabled) {
      warnings.push('WhatsApp técnico está deshabilitado. Ningún caso de uso enviará mensajes reales por ese canal hasta habilitarlo en Variables de entorno.');
    }

    if (includesChannel(draft.defaultChannelMode, 'WHATSAPP') && !draft.whatsappEnabled) {
      warnings.push('El canal predeterminado incluye WhatsApp, pero la capacidad funcional de invitaciones profesionales por WhatsApp está deshabilitada.');
    }

    if (includesChannel(draft.defaultChannelMode, 'EMAIL') && !draft.emailEnabled) {
      warnings.push('El canal predeterminado incluye correo electrónico, pero la capacidad funcional de invitaciones profesionales por correo está deshabilitada.');
    }

    if (smtpStatus && !smtpStatus.operational) {
      warnings.push('SMTP no está operativo. Los casos de uso que dependan de correo quedarán degradados hasta completar la configuración técnica.');
    }

    warnings.push('WHATSAPP_ENABLED=true no activa automáticamente recordatorios, campañas o IA. Cada caso de uso debe habilitarse por su propia política funcional.');

    return warnings;
  }, [draft.defaultChannelMode, draft.emailEnabled, draft.whatsappEnabled, smtpStatus, whatsAppStatus]);

  const tabs: Array<{ id: MessageEngineTab; label: string }> = [
    { id: 'summary', label: 'Resumen' },
    { id: 'channels', label: 'Canales' },
    { id: 'use-cases', label: 'Casos de uso' },
    { id: 'templates', label: 'Templates' },
    { id: 'deliveries', label: 'Envíos' },
    { id: 'events', label: 'Eventos' },
  ];

  const useCases = [
    { title: 'Validación de teléfono / OTP', status: 'Activo controlado', description: 'El flujo existe y depende del canal operativo disponible. Su activación no se hereda automáticamente del estado técnico de WhatsApp.' },
    { title: 'Invitaciones de Profesionales', status: draft.whatsappEnabled || draft.emailEnabled ? 'Activo' : 'Deshabilitado', description: `Canal predeterminado global: ${formatDefaultChannelMode(draft.defaultChannelMode)}.` },
    { title: 'Turnos públicos', status: 'Pendiente', description: 'La confirmación de un turno sigue separada del estado operativo de WhatsApp y SMTP.' },
    { title: 'Turnos y recordatorios', status: 'Pendiente', description: 'No se activan por tener un canal operativo; requieren política funcional explícita.' },
    { title: 'Avisos SaaS', status: 'Pendiente', description: 'Reservado para comunicaciones transaccionales internas de la plataforma.' },
    { title: 'Campañas', status: 'Deshabilitado', description: 'Quedan fuera de la activación automática del motor hasta definir consentimiento y reglas de uso.' },
    { title: 'IA / Recepcionista', status: 'Pendiente', description: 'Se mantiene separado del canal técnico para no activar automatizaciones por error.' },
  ];

  return (
    <div className="space-y-6">
      <SystemPageHeader
        title="Motor de Mensajería"
        description="Políticas funcionales, canales y casos de uso que se apoyan sobre WhatsApp, SMTP e In-App. La edición técnica de variables, tokens y secrets sigue en Variables de entorno."
      />
      <SystemSectionNav section="configuration" />

      <div className="overflow-x-auto">
        <div className="flex min-w-max gap-2 pb-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={activeTab === tab.id
                ? 'whitespace-nowrap rounded-full bg-stone-950 px-4 py-2 text-sm font-semibold text-white'
                : 'whitespace-nowrap rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700'}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {message ? <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">{message}</div> : null}
      {loading ? <div className="rounded-2xl border border-stone-200 bg-white p-5 text-sm text-stone-500 shadow-sm">Cargando Motor de Mensajería...</div> : null}

      {!loading && activeTab === 'summary' ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {[
              { label: 'WhatsApp', value: whatsAppOperational.label, tone: whatsAppOperational.tone },
              { label: 'SMTP', value: smtpOperational.label, tone: smtpOperational.tone },
              { label: 'In-App', value: 'Activo', tone: 'healthy' as const },
              { label: 'Canal predeterminado global', value: formatDefaultChannelMode(draft.defaultChannelMode), tone: 'healthy' as const },
              { label: 'Política de invitaciones', value: draft.whatsappEnabled || draft.emailEnabled ? 'Disponible' : 'Deshabilitada', tone: (draft.whatsappEnabled || draft.emailEnabled) ? 'healthy' as const : 'warning' as const },
            ].map((item) => (
              <article key={item.label} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{item.label}</p>
                <p className={`mt-3 inline-flex rounded-full border px-3 py-1 text-xs font-semibold uppercase ${toneClass(item.tone)}`}>{item.value}</p>
              </article>
            ))}
          </div>

          <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Advertencias funcionales</p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {functionalWarnings.map((warning) => (
                <div key={warning} className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">{warning}</div>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {!loading && activeTab === 'channels' ? (
        <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
          <section className="grid gap-4 md:grid-cols-3">
            {([
              {
                title: 'WhatsApp',
                status: whatsAppOperational.label,
                detail: 'Canal operativo centralizado sobre Meta Cloud API. La edición técnica sigue en Variables de entorno.',
                linkLabel: 'Configurar WhatsApp',
                sessionLink: '/app/sistema/configuraciones/sesiones-whatsapp',
              },
              {
                title: 'SMTP',
                status: smtpOperational.label,
                detail: 'Canal de correo transaccional. La infraestructura SMTP y los secrets permanecen en Variables de entorno.',
                linkLabel: 'Configurar SMTP',
              },
              {
                title: 'In-App',
                status: 'Activo',
                detail: 'Canal interno persistido para señalización y seguimiento dentro del panel.',
                linkLabel: 'Ver Variables de entorno',
              },
            ] as ChannelCard[]).map((channel) => (
              <article key={channel.title} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Canal</p>
                <h2 className="mt-2 font-display text-3xl text-ink">{channel.title}</h2>
                <p className={`mt-3 inline-flex rounded-full border px-3 py-1 text-xs font-semibold uppercase ${toneClass(channel.status === 'Activo' || channel.status === 'Operativo' ? 'healthy' : 'warning')}`}>{channel.status}</p>
                <p className="mt-4 text-sm text-stone-600">{channel.detail}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Link to="/app/sistema/configuraciones/variables-entorno" className="inline-flex rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">
                    {channel.linkLabel}
                  </Link>
                  {channel.sessionLink ? (
                    <Link to={channel.sessionLink} className="inline-flex rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">
                      Gestionar sesiones WAHA
                    </Link>
                  ) : null}
                </div>
              </article>
            ))}
          </section>

          <form className="space-y-5 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm" onSubmit={(event) => void saveInvitationPolicy(event)}>
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Política funcional</p>
              <h2 className="mt-2 font-display text-3xl text-ink">Invitaciones de Profesionales</h2>
              <p className="mt-3 text-sm text-stone-600">Separá disponibilidad de canal de la activación de caso de uso. Este panel no toca tokens, webhooks ni credenciales técnicas.</p>
            </div>

            <div className="grid gap-4">
              <label className="flex items-center gap-3 rounded-2xl border border-stone-200 px-4 py-3 text-sm text-stone-700">
                <input type="checkbox" checked={draft.whatsappEnabled} onChange={(event) => setDraft((current) => ({ ...current, whatsappEnabled: event.target.checked }))} />
                <span>Habilitar invitaciones de Profesionales por WhatsApp</span>
              </label>
              <label className="flex items-center gap-3 rounded-2xl border border-stone-200 px-4 py-3 text-sm text-stone-700">
                <input type="checkbox" checked={draft.emailEnabled} onChange={(event) => setDraft((current) => ({ ...current, emailEnabled: event.target.checked }))} />
                <span>Habilitar invitaciones de Profesionales por correo electrónico</span>
              </label>
              <label className="space-y-2 text-sm text-stone-700">
                <span>Canal predeterminado global</span>
                <select
                  className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                  value={draft.defaultChannelMode}
                  onChange={(event) => setDraft((current) => ({ ...current, defaultChannelMode: event.target.value as DefaultChannelMode }))}
                >
                  <option value="EMAIL_WHATSAPP">Correo electrónico y WhatsApp</option>
                  <option value="EMAIL">Solo correo electrónico</option>
                  <option value="WHATSAPP">Solo WhatsApp</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={savingPolicy} className="rounded-2xl bg-stone-950 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
                {savingPolicy ? 'Guardando...' : 'Guardar política funcional'}
              </button>
              <button type="button" className="rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700" onClick={() => void load()}>
                Releer resumen
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {!loading && activeTab === 'use-cases' ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {useCases.map((item) => (
            <article key={item.title} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Caso de uso</p>
              <h2 className="mt-2 font-display text-2xl text-ink">{item.title}</h2>
              <p className={`mt-3 inline-flex rounded-full border px-3 py-1 text-xs font-semibold uppercase ${toneClass(item.status === 'Activo' || item.status === 'Activo controlado' ? 'healthy' : item.status === 'Deshabilitado' ? 'warning' : 'running')}`}>{item.status}</p>
              <p className="mt-4 text-sm text-stone-600">{item.description}</p>
            </article>
          ))}
        </div>
      ) : null}

      {!loading && activeTab === 'templates' ? (
        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Templates</p>
          <h2 className="mt-2 font-display text-3xl text-ink">Catálogo funcional inicial</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {['OTP verificación móvil', 'Invitación profesional', 'Confirmación de solicitud de turno', 'Recordatorio de turno'].map((item) => (
              <div key={item} className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">{item}</div>
            ))}
          </div>
          <p className="mt-4 text-sm text-stone-600">La aprobación técnica, variables y credenciales siguen en Variables de entorno. Este tab sólo organiza el catálogo funcional esperado.</p>
        </section>
      ) : null}

      {!loading && activeTab === 'deliveries' ? (
        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Envíos</p>
          <h2 className="mt-2 font-display text-3xl text-ink">Separación entre canal y uso</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">El estado operativo del canal no activa automáticamente campañas, recordatorios ni IA.</div>
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">Las pruebas técnicas, reintentos y mensajes de prueba siguen en Variables de entorno &gt; WhatsApp / SMTP.</div>
          </div>
          <Link to="/app/sistema/configuraciones/variables-entorno" className="mt-5 inline-flex rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">
            Ver panel técnico de envíos
          </Link>
        </section>
      ) : null}

      {!loading && activeTab === 'events' ? (
        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Eventos</p>
          <h2 className="mt-2 font-display text-3xl text-ink">Observabilidad funcional y técnica</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">Los eventos técnicos de webhook, deduplicación y fallas de provider se consultan desde Variables de entorno &gt; WhatsApp &gt; Eventos.</div>
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">Las alertas funcionales deben interpretarse por caso de uso: tener canal operativo no implica que el caso esté habilitado.</div>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/app/sistema/configuraciones/variables-entorno" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">
              Ver eventos técnicos
            </Link>
            <Link to="/app/sistema/configuraciones/auditoria-tecnica" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">
              Ver auditoría técnica
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}