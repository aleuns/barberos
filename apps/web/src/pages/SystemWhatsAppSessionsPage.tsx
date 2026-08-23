import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { SystemPageHeader, SystemSectionNav, formatDateTime, toneClass } from './SystemShared';

type MaskedWhatsAppChannel = {
  id: string | null;
  provider: string;
  status: string;
  connectedAt: string | null;
  disconnectedAt: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  lastError: string | null;
  operational: boolean;
  ownerType: string;
  useCase: string;
};

type WahaLiveStatus = {
  status: string;
  instanceId: string | null;
  phone: string | null;
};

type ChannelAction = {
  busy: boolean;
  error: string | null;
};

const WAHA_PROVIDER = 'WAHA';

function friendlyWahaError(error: unknown) {
  const response = (error as { response?: { status?: number; data?: { message?: unknown; code?: unknown } } })?.response;
  const status = response?.status;
  const code = response?.data?.code;
  const serverMessage = response?.data?.message;

  if (status === 401) {
    return 'Tu sesión expiró. Volvé a iniciar sesión para continuar.';
  }
  if (status === 404) {
    return 'No encontramos el canal de WhatsApp solicitado.';
  }
  if (status === 400) {
    return 'Este canal no corresponde al provider WAHA.';
  }
  if (status === 503) {
    return code === 'WAHA_MISSING_CONFIGURATION'
      ? 'Falta configurar WAHA_API_URL o WAHA_API_KEY en el entorno.'
      : 'El servicio WAHA no está disponible en este momento.';
  }
  if (typeof serverMessage === 'string' && serverMessage.trim().length > 0) {
    return serverMessage;
  }
  return 'No pudimos completar la operación de sesión de WhatsApp.';
}

function channelStatusTone(status: string) {
  return status === 'CONECTADO' ? 'healthy' : 'warning';
}

function channelStatusLabel(status: string) {
  switch (status) {
    case 'CONECTADO':
      return 'Conectado';
    case 'DESCONECTADO':
      return 'Desconectado';
    default:
      return 'Sin conectar';
  }
}

function channelLabel(channel: MaskedWhatsAppChannel) {
  return channel.verifiedName || channel.displayPhoneNumber || 'Canal WAHA';
}

export function SystemWhatsAppSessionsPage() {
  const [channels, setChannels] = useState<MaskedWhatsAppChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actions, setActions] = useState<Record<string, ChannelAction>>({});
  const [liveStatus, setLiveStatus] = useState<Record<string, WahaLiveStatus | null>>({});
  const [qrChannel, setQrChannel] = useState<MaskedWhatsAppChannel | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  async function fetchChannels() {
    const response = await api.get<{ items: MaskedWhatsAppChannel[] }>('/system/communications/whatsapp/channels');
    return (response.data.items ?? []).filter((channel) => channel.provider === WAHA_PROVIDER);
  }

  async function loadChannels() {
    setLoading(true);
    setLoadError(null);
    try {
      setChannels(await fetchChannels());
    } catch (error) {
      setLoadError(friendlyWahaError(error));
    } finally {
      setLoading(false);
    }
  }

  async function refreshChannels() {
    try {
      setChannels(await fetchChannels());
    } catch (error) {
      setMessage(friendlyWahaError(error));
    }
  }

  useEffect(() => {
    void loadChannels();
  }, []);

  function setChannelAction(channelId: string, busy: boolean, error: string | null = null) {
    setActions((current) => ({ ...current, [channelId]: { busy, error } }));
  }

  async function handleStart(channel: MaskedWhatsAppChannel) {
    const channelId = channel.id;
    if (!channelId) return;
    setChannelAction(channelId, true, null);
    setMessage(null);
    try {
      await api.post(`/system/communications/whatsapp/channels/${channelId}/waha/start`);
      setMessage(`Sesión iniciada en ${channelLabel(channel)}.`);
      await refreshChannels();
      setChannelAction(channelId, false, null);
    } catch (error) {
      setChannelAction(channelId, false, friendlyWahaError(error));
    }
  }

  async function handleStop(channel: MaskedWhatsAppChannel) {
    const channelId = channel.id;
    if (!channelId) return;
    setChannelAction(channelId, true, null);
    setMessage(null);
    try {
      await api.post(`/system/communications/whatsapp/channels/${channelId}/waha/stop`);
      setMessage(`Sesión detenida en ${channelLabel(channel)}.`);
      await refreshChannels();
      setChannelAction(channelId, false, null);
    } catch (error) {
      setChannelAction(channelId, false, friendlyWahaError(error));
    }
  }

  async function handleStatus(channel: MaskedWhatsAppChannel) {
    const channelId = channel.id;
    if (!channelId) return;
    setChannelAction(channelId, true, null);
    try {
      const response = await api.get<{ status: string; instanceId: string | null; phone: string | null }>(
        `/system/communications/whatsapp/channels/${channelId}/waha/status`,
      );
      setLiveStatus((current) => ({
        ...current,
        [channelId]: {
          status: response.data.status,
          instanceId: response.data.instanceId,
          phone: response.data.phone,
        },
      }));
      setChannelAction(channelId, false, null);
    } catch (error) {
      setChannelAction(channelId, false, friendlyWahaError(error));
    }
  }

  async function handleShowQr(channel: MaskedWhatsAppChannel) {
    const channelId = channel.id;
    if (!channelId) return;
    setQrChannel(channel);
    setQrDataUrl(null);
    setQrError(null);
    setQrLoading(true);
    try {
      const response = await api.get<{ qrDataUrl: string }>(`/system/communications/whatsapp/channels/${channelId}/waha/qr`);
      // El QR se renderiza como imagen pero nunca se persiste ni se loguea en el cliente.
      setQrDataUrl(response.data.qrDataUrl);
    } catch (error) {
      setQrError(friendlyWahaError(error));
    } finally {
      setQrLoading(false);
    }
  }

  async function handleRefreshQr() {
    const channelId = qrChannel?.id;
    if (!channelId) return;
    setQrDataUrl(null);
    setQrError(null);
    setQrLoading(true);
    try {
      const response = await api.get<{ qrDataUrl: string }>(`/system/communications/whatsapp/channels/${channelId}/waha/qr`);
      setQrDataUrl(response.data.qrDataUrl);
    } catch (error) {
      setQrError(friendlyWahaError(error));
    } finally {
      setQrLoading(false);
    }
  }

  function closeQr() {
    setQrChannel(null);
    setQrDataUrl(null);
    setQrError(null);
  }

  return (
    <div className="space-y-6">
      <SystemPageHeader
        title="Sesiones de WhatsApp"
        description="Vinculá y administrá las sesiones WAHA de los canales WhatsApp del provider WAHA: iniciar sesión, ver el QR de vinculación, consultar el estado live y detener la sesión."
      />
      <SystemSectionNav section="configuration" />

      {message ? <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900">{message}</div> : null}
      {loading ? <div className="rounded-2xl border border-stone-200 bg-white p-5 text-sm text-stone-500 shadow-sm">Cargando sesiones de WhatsApp...</div> : null}
      {!loading && loadError ? <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{loadError}</div> : null}
      {!loading && !loadError && channels.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-6 text-sm text-stone-600 shadow-sm">
          No hay canales de WhatsApp del provider WAHA configurados.
        </div>
      ) : null}

      {!loading && channels.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {channels.map((channel) => {
            const channelId = channel.id ?? 'anonymous';
            const action = actions[channelId] ?? { busy: false, error: null };
            const live = liveStatus[channelId] ?? null;
            const connected = channel.status === 'CONECTADO';
            const disabled = !channel.id || action.busy;

            return (
              <article key={channelId} className="flex flex-col rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Canal WhatsApp</p>
                    <h2 className="mt-1 break-words font-display text-2xl text-ink">{channelLabel(channel)}</h2>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold uppercase ${toneClass(channelStatusTone(channel.status))}`}>
                        {channelStatusLabel(channel.status)}
                      </span>
                      {connected && channel.connectedAt ? <span className="text-xs text-stone-500">Conectado {formatDateTime(channel.connectedAt)}</span> : null}
                      {!connected && channel.disconnectedAt ? <span className="text-xs text-stone-500">Desconectado {formatDateTime(channel.disconnectedAt)}</span> : null}
                    </div>
                  </div>
                  <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-stone-500">WAHA</span>
                </div>

                {channel.displayPhoneNumber ? <p className="mt-3 text-sm text-stone-600">Número: {channel.displayPhoneNumber}</p> : null}
                {channel.lastError ? <p className="mt-2 text-sm text-rose-700">{channel.lastError}</p> : null}

                {live ? (
                  <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-4 text-sm">
                    <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Estado de sesión</p>
                    <div className="mt-2 space-y-1 text-stone-700">
                      <p><span className="font-semibold">Estado:</span> {live.status}</p>
                      {live.instanceId ? <p><span className="font-semibold">Instancia:</span> {live.instanceId}</p> : null}
                      {live.phone ? <p><span className="font-semibold">Número:</span> {live.phone}</p> : null}
                    </div>
                  </div>
                ) : null}

                {action.error ? <div className="mt-3 rounded-2xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">{action.error}</div> : null}

                <div className="mt-auto flex flex-wrap gap-2 pt-5">
                  {connected ? (
                    <button type="button" disabled={disabled} onClick={() => void handleStop(channel)} className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">Detener sesión</button>
                  ) : (
                    <button type="button" disabled={disabled} onClick={() => void handleStart(channel)} className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">Iniciar sesión</button>
                  )}
                  <button type="button" disabled={disabled} onClick={() => void handleShowQr(channel)} className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">Ver QR</button>
                  <button type="button" disabled={disabled} onClick={() => void handleStatus(channel)} className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">Consultar estado</button>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {qrChannel ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`QR de ${channelLabel(qrChannel)}`}
          onClick={closeQr}
        >
          <div className="w-full max-w-sm rounded-3xl border border-stone-200 bg-white p-6 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Vincular dispositivo</p>
            <h2 className="mt-1 font-display text-2xl text-ink">QR de {channelLabel(qrChannel)}</h2>
            <p className="mt-2 text-sm text-stone-600">Escanéalo con WhatsApp para vincular la sesión WAHA.</p>
            <div className="mt-5 flex items-center justify-center py-4">
              {qrLoading ? (
                <div className="text-sm text-stone-500">Cargando QR...</div>
              ) : qrError ? (
                <div className="text-sm text-rose-700">{qrError}</div>
              ) : qrDataUrl ? (
                <img src={qrDataUrl} alt="QR de vinculación de WhatsApp" className="max-h-72 w-full max-w-[280px] object-contain" />
              ) : null}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" disabled={qrLoading} onClick={() => void handleRefreshQr()} className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">Recargar QR</button>
              <button type="button" onClick={closeQr} className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700">Cerrar</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
