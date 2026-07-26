import { useState, type FormEvent } from 'react';
import { UpgradePlanCard } from '../../components/UpgradePlanCard';
import { runMetaEmbeddedSignupFlow } from './metaEmbeddedSignup';

type OwnerWhatsAppChannelView = {
  status: string;
  statusLabel: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  phoneNumberIdMasked?: string | null;
  businessAccountIdMasked?: string | null;
  lastError: string | null;
  connectedAtLabel: string | null;
  webhookSubscribedAtLabel: string | null;
  disconnectedAtLabel?: string | null;
};

type OwnerWhatsAppSettingsProps = {
  canManageOwnerWhatsApp: boolean;
  realPlan?: string | null;
  effectivePlan?: string | null;
  accessDecisionStatus?: string | null;
  accessSource?: string | null;
  activeOverlayDisplayName?: string | null;
  loading: boolean;
  starting: boolean;
  disconnecting: boolean;
  sendingTest: boolean;
  channel: OwnerWhatsAppChannelView | null;
  latestDisconnectedChannel?: OwnerWhatsAppChannelView | null;
  message: string | null;
  onStartEmbeddedSignup: () => Promise<{
    clientConfig: {
      appId: string | null;
      configId: string | null;
    };
    graphApiVersion?: string | null;
    redirectUri?: string | null;
  }>;
  onCompleteEmbeddedSignup: (input: {
    code: string;
    redirectUri?: string | null;
    sessionInfo?: {
      wabaId?: string | null;
      phoneNumberId?: string | null;
      businessId?: string | null;
    } | null;
  }) => Promise<void>;
  onAuditEvent?: (input: {
    action: 'OWNER_WHATSAPP_FB_SDK_READY' | 'OWNER_WHATSAPP_EMBEDDED_SIGNUP_RESULT';
    metadata: Record<string, unknown>;
  }) => Promise<void>;
  onDisconnect: () => Promise<void>;
  onSendTest: (input: { to: string; message?: string }) => Promise<void>;
};

function statusTone(status: string | null | undefined) {
  switch (status) {
    case 'CONECTADO':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'CONECTANDO':
    case 'PENDIENTE_VERIFICACION':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'ERROR_PERMISOS':
    case 'FALTA_METODO_PAGO':
      return 'border-red-200 bg-red-50 text-red-800';
    default:
      return 'border-stone-200 bg-stone-100 text-stone-700';
  }
}

function formatPlanLabel(plan?: string | null) {
  switch (plan) {
    case 'INITIAL':
      return 'Inicial';
    case 'PROFESSIONAL':
      return 'Professional';
    case 'MULTI_BRANCH':
      return 'Multi Sucursal';
    default:
      return plan ?? 'Sin definir';
  }
}

function formatAccessStatusLabel(status?: string | null, accessSource?: string | null, activeOverlayDisplayName?: string | null) {
  if (accessSource === 'ACCESS_OVERLAY') {
    return activeOverlayDisplayName
      ? `Habilitado por beneficio activo: ${activeOverlayDisplayName}`
      : 'Habilitado por beneficio activo';
  }

  switch (status) {
    case 'TRIAL':
    case 'ACTIVE':
    case 'GRACE_PERIOD':
      return 'Operativo';
    case 'PENDING_PAYMENT':
    case 'PENDING_ACTIVATION':
    case 'PAST_DUE':
    case 'PAYMENT_FAILED':
      return 'Bloqueado por pago pendiente';
    case 'PAUSED':
      return 'Bloqueado por suscripción pausada';
    case 'SUSPENDED':
      return 'Bloqueado por suscripción suspendida';
    case 'CANCELLED':
      return 'Bloqueado por suscripción cancelada';
    default:
      return 'Sin acceso operativo';
  }
}

export function OwnerWhatsAppSettings({
  canManageOwnerWhatsApp,
  realPlan,
  effectivePlan,
  accessDecisionStatus,
  accessSource,
  activeOverlayDisplayName,
  loading,
  starting,
  disconnecting,
  sendingTest,
  channel,
  latestDisconnectedChannel,
  message,
  onStartEmbeddedSignup,
  onCompleteEmbeddedSignup,
  onAuditEvent,
  onDisconnect,
  onSendTest,
}: OwnerWhatsAppSettingsProps) {
  const [testDestination, setTestDestination] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [connectFeedback, setConnectFeedback] = useState<string | null>(null);

  const connected = channel?.status === 'CONECTADO';
  const hasActiveError = Boolean(channel) && !connected;
  const primaryStatusLabel = connected
    ? channel.statusLabel
    : hasActiveError
      ? channel?.statusLabel ?? 'Sin conectar'
      : 'Sin conectar';
  const primaryStatusTone = connected
    ? channel?.status
    : hasActiveError
      ? channel?.status
      : 'NO_CONECTADO';
  const accessSummary = `Plan real: ${formatPlanLabel(realPlan)}. Plan efectivo: ${formatPlanLabel(effectivePlan ?? realPlan)}. Acceso operativo: ${formatAccessStatusLabel(accessDecisionStatus, accessSource, activeOverlayDisplayName)}.`;
  const connectButtonLabel = connected
    ? 'Cambiar número'
    : channel?.status === 'DESCONECTADO'
      ? 'Conectar WhatsApp del salón'
      : hasActiveError
        ? 'Reconectar'
        : 'Conectar WhatsApp del salón';

  async function handleConnect() {
    try {
      setConnectFeedback(null);

      const embeddedSignup = await onStartEmbeddedSignup();
      const result = await runMetaEmbeddedSignupFlow({
        appId: embeddedSignup.clientConfig.appId,
        configId: embeddedSignup.clientConfig.configId,
        graphApiVersion: embeddedSignup.graphApiVersion ?? null,
        redirectUri: embeddedSignup.redirectUri ?? null,
        onAuditEvent,
      });

      if (result.kind === 'missing_config' || result.kind === 'sdk_error') {
        await onAuditEvent?.({
          action: 'OWNER_WHATSAPP_EMBEDDED_SIGNUP_RESULT',
          metadata: {
            eventType: result.kind,
            returnedBusinessId: null,
            returnedWabaId: null,
            returnedPhoneNumberId: null,
            returnedCodePresent: false,
            returnedPhoneDisplayNumber: null,
            rawResultKeys: [],
          },
        });
        setConnectFeedback(result.message);
        return;
      }

      if (result.kind === 'cancelled') {
        setConnectFeedback('La conexión de WhatsApp del salón no se completó.');
        return;
      }

      if (result.kind !== 'completed') {
        return;
      }

      await onCompleteEmbeddedSignup({
        code: result.code,
        redirectUri: result.redirectUri,
        sessionInfo: result.sessionInfo,
      });
    } catch (error) {
      const message = typeof error === 'object' && error && 'message' in error && typeof error.message === 'string'
        ? error.message
        : 'No pudimos iniciar la conexión del WhatsApp del salón.';
      setConnectFeedback(message);
    }
  }

  async function handleSubmitTest(event: FormEvent) {
    event.preventDefault();
    await onSendTest({
      to: testDestination,
      ...(testMessage.trim() ? { message: testMessage.trim() } : {}),
    });
  }

  if (!canManageOwnerWhatsApp) {
    return (
      <div className="space-y-4">
        <UpgradePlanCard
          eyebrow="WhatsApp del salón"
          title="Tu acceso efectivo actual no habilita la gestión del WhatsApp del salón"
          description={effectivePlan === 'INITIAL'
            ? 'El acceso efectivo actual no incluye la gestión del WhatsApp del salón. Para pruebas necesitás acceso efectivo Professional o Multi Sucursal.'
            : 'La conexión del canal ACCOUNT depende del acceso efectivo de la cuenta. Si esperabas probar Professional con un beneficio activo, verificá el overlay aplicado y su vigencia.'}
          badgeLabel="Acceso efectivo requerido"
          ctaLabel="Ver plan y estado"
          ctaTo="/app/configuracion/plan/estado"
          note={accessSummary}
        />
        <p className="text-sm text-stone-500">{accessSummary}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-copper">WhatsApp del salón</p>
            <h2 className="font-display text-3xl text-ink">WhatsApp del salón</h2>
            <p className="mt-2 max-w-3xl text-sm text-stone-600">Conectá el WhatsApp Business de tu salón para enviar confirmaciones, recordatorios, cancelaciones y avisos de turnos a tus clientes.</p>
            <p className="mt-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">Los mensajes a clientes finales salen desde el número del salón. La plataforma no usa tu número institucional como reemplazo.</p>
            <p className="mt-3 text-sm text-stone-500">{accessSummary}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            {!connected ? (
              <button
                type="button"
                disabled={starting || loading}
                className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
                onClick={() => void handleConnect()}
              >
                {starting ? 'Conectando...' : connectButtonLabel}
              </button>
            ) : null}
            {connected ? (
              <button
                type="button"
                disabled={starting || loading}
                className="rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700 disabled:opacity-60"
                onClick={() => void handleConnect()}
              >
                {starting ? 'Cambiando...' : 'Cambiar número'}
              </button>
            ) : null}
            {connected ? (
              <button
                type="button"
                disabled={disconnecting}
                className="rounded-2xl border border-red-300 px-5 py-3 text-sm font-semibold text-red-700 disabled:opacity-60"
                onClick={() => void onDisconnect()}
              >
                {disconnecting ? 'Desconectando...' : 'Desconectar'}
              </button>
            ) : null}
          </div>
        </div>

        {loading ? <p className="mt-5 text-sm text-stone-500">Cargando estado del WhatsApp del salón...</p> : null}
        {message ? <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{message}</p> : null}
        {connectFeedback ? <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{connectFeedback}</p> : null}

        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-copper">Estado</p>
            <p className={`mt-3 inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] ${statusTone(primaryStatusTone)}`}>{primaryStatusLabel}</p>
            <p className="mt-3 text-sm text-stone-600">{connected ? 'Tu WhatsApp está conectado y listo para mensajes operativos del salón.' : hasActiveError ? 'El canal del salón requiere atención antes de volver a operar.' : 'No hay WhatsApp activo para este salón.'}</p>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-copper">Número</p>
            <p className="mt-3 text-lg font-semibold text-ink">{connected || hasActiveError ? channel?.displayPhoneNumber ?? 'Sin número conectado' : 'No hay WhatsApp activo para este salón.'}</p>
            <p className="mt-2 text-sm text-stone-500">Visible para confirmaciones, recordatorios y cancelaciones sólo cuando el canal del salón está operativo.</p>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-copper">Nombre verificado</p>
            <p className="mt-3 text-lg font-semibold text-ink">{connected || hasActiveError ? channel?.verifiedName ?? 'Sin nombre verificado' : 'Sin nombre verificado'}</p>
            <p className="mt-2 text-sm text-stone-500">Meta puede mostrar este nombre en lugar del número según el estado del activo.</p>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-copper">WABA ID</p>
            <p className="mt-3 text-lg font-semibold text-ink">{connected || hasActiveError ? channel?.businessAccountIdMasked ?? 'Sin WABA asociado' : 'Sin WABA activo'}</p>
            <p className="mt-2 text-sm text-stone-500">Identificador de la cuenta de WhatsApp Business devuelto por Meta.</p>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-copper">Phone Number ID</p>
            <p className="mt-3 text-lg font-semibold text-ink">{connected || hasActiveError ? channel?.phoneNumberIdMasked ?? 'Sin Phone Number ID' : 'Sin Phone Number ID activo'}</p>
            <p className="mt-2 text-sm text-stone-500">Se usa para enviar mensajes desde el número elegido en Embedded Signup.</p>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-copper">Fecha de conexión</p>
            <p className="mt-3 text-lg font-semibold text-ink">{connected || hasActiveError ? channel?.connectedAtLabel ?? 'Sin registro todavía' : 'Sin registro todavía'}</p>
            <p className="mt-2 text-sm text-stone-500">Se actualiza cuando el canal ACCOUNT queda conectado en Meta.</p>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-copper">Webhook</p>
            <p className="mt-3 text-lg font-semibold text-ink">{connected || hasActiveError ? channel?.webhookSubscribedAtLabel ?? 'Sin suscripción registrada' : 'Sin suscripción registrada'}</p>
            <p className="mt-2 text-sm text-stone-500">Referencia interna de la última suscripción operativa asociada al canal.</p>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 md:col-span-2 xl:col-span-1">
            <p className="text-xs uppercase tracking-[0.18em] text-copper">Último error</p>
            <p className="mt-3 text-sm font-medium text-ink">{channel?.lastError ?? latestDisconnectedChannel?.lastError ?? 'Sin errores registrados'}</p>
            <p className="mt-2 text-sm text-stone-500">Si Meta o la configuración del entorno bloquean la operación, el último error legible aparece acá.</p>
          </div>
        </div>

        {!connected && latestDisconnectedChannel ? (
          <div className="mt-6 rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <p className="text-xs uppercase tracking-[0.18em] text-copper">Último canal desconectado</p>
            <p className="mt-3 text-lg font-semibold text-ink">{latestDisconnectedChannel.displayPhoneNumber ?? 'Sin número visible'}{latestDisconnectedChannel.verifiedName ? ` — ${latestDisconnectedChannel.verifiedName}` : ''}</p>
            <p className="mt-2 text-sm text-stone-600">Motivo: {latestDisconnectedChannel.lastError ?? 'Sin motivo registrado.'}</p>
            {latestDisconnectedChannel.disconnectedAtLabel ? <p className="mt-2 text-sm text-stone-500">Desconectado: {latestDisconnectedChannel.disconnectedAtLabel}</p> : null}
          </div>
        ) : null}
      </section>

      {connected ? (
        <form onSubmit={(event) => void handleSubmitTest(event)} className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-copper">Prueba segura</p>
            <h3 className="font-display text-3xl text-ink">Enviar mensaje de prueba</h3>
            <p className="mt-2 max-w-3xl text-sm text-stone-600">Probá el canal ACCOUNT sin exponer secretos. El mensaje sale desde el número conectado del salón.</p>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <label className="text-sm text-stone-700">
              <span className="mb-2 block font-medium">Número destino</span>
              <input
                required
                className="w-full rounded-2xl border border-stone-300 px-4 py-3"
                placeholder="Ej: +5491122334455"
                value={testDestination}
                onChange={(event) => setTestDestination(event.target.value)}
              />
            </label>

            <label className="text-sm text-stone-700 md:col-span-2">
              <span className="mb-2 block font-medium">Mensaje opcional</span>
              <textarea
                className="min-h-28 w-full rounded-2xl border border-stone-300 px-4 py-3"
                placeholder="Si lo dejás vacío, se usa el mensaje de prueba por defecto."
                value={testMessage}
                onChange={(event) => setTestMessage(event.target.value)}
              />
            </label>
          </div>

          <div className="mt-6 flex justify-end">
            <button type="submit" disabled={sendingTest} className="rounded-2xl bg-ink px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
              {sendingTest ? 'Enviando prueba...' : 'Enviar mensaje de prueba'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
