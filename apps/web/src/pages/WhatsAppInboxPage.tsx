import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MessageCircleMore, Phone, RefreshCw, Send, UserRound, CalendarClock, ClipboardList, Store } from 'lucide-react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useNotifications } from '../lib/notifications';

type ResolutionStatus = 'RESOLVED' | 'AMBIGUOUS' | 'UNRESOLVED';
type ConversationDirection = 'INBOUND' | 'OUTBOUND';
type BookingSessionState = 'STARTED' | 'ASKING_BRANCH' | 'ASKING_SERVICE' | 'ASKING_PROFESSIONAL' | 'ASKING_SLOT' | 'READY_FOR_SLOT_SELECTION' | 'ASKING_CONFIRMATION' | 'REQUEST_CREATED' | 'BOOKING_CREATED' | 'HANDED_TO_HUMAN' | 'CANCELLED' | 'EXPIRED';

type ThreadListItem = {
  id: string;
  displayName: string | null;
  participantPhone: string | null;
  participantNormalizedPhone: string | null;
  resolutionStatus: ResolutionStatus;
  clienteId: string | null;
  sucursalId: string | null;
  lastMessageAt: string | null;
  messageCount: number | null;
  pendingHuman: boolean | null;
  unreadCount: number | null;
  lastMessage: {
    id: string;
    direction: ConversationDirection;
    kind: string;
    textBody: string | null;
    externalStatus: string | null;
    createdAt: string;
  } | null;
};

type ThreadListResponse = {
  items: ThreadListItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

type ThreadMessage = {
  id: string;
  direction: ConversationDirection;
  textBody: string | null;
  actorKind: string;
  createdAt: string;
};

type ThreadMessagesResponse = {
  items: ThreadMessage[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    order: 'desc';
  };
};

type ThreadDetailResponse = {
  thread: ThreadListItem & {
    externalContactId: string | null;
    participantUserId: string | null;
    barberoId: string | null;
    cuentaId: string | null;
    barberiaId: string | null;
  };
  context: {
    channel: {
      id: string;
      ownerType: string;
      useCase: string;
      status: string;
      phoneNumberId: string | null;
      displayPhoneNumber: string | null;
      verifiedName: string | null;
    } | null;
    bookingSession: {
      id: string;
      state: BookingSessionState;
      createdPublicBookingRequestId: string | null;
      createdTurnoId: string | null;
      selectedSucursalId: string | null;
      customerName: string | null;
      customerPhone: string | null;
      handedToHumanAt: string | null;
      updatedAt: string;
    } | null;
    cliente: {
      id: string;
      nombre: string;
      apellido: string;
      telefono: string;
      email: string | null;
    } | null;
    request: {
      id: string;
      status: string;
      publicRef: string | null;
      whatsappThreadId: string | null;
      customerName: string;
      customerPhone: string | null;
      requestedStartsAt: string;
      requestedEndsAt: string;
      message: string | null;
      approvedTurnoId: string | null;
      service: {
        id: string;
        nombre: string;
        duracionMinutos: number;
      };
      barber: {
        id: string;
        nombre: string;
        apellido: string;
      } | null;
      sucursal: {
        id: string;
        nombre: string;
      };
    } | null;
    turno: {
      id: string;
      fecha: string;
      horaInicio: string;
      horaFin: string;
      estado: string;
      estadoAtencion: string;
      estadoCobro: string;
      observaciones: string | null;
      servicio: {
        id: string;
        nombre: string;
        duracionMinutos: number;
      };
      barbero: {
        id: string;
        nombre: string;
        apellido: string;
      };
      sucursal: {
        id: string;
        nombre: string;
      };
    } | null;
    sucursal: {
      id: string;
      nombre: string;
      telefono: string | null;
      direccion: string | null;
    } | null;
  };
};

function formatDateTime(value: string | null) {
  if (!value) {
    return 'Sin fecha';
  }

  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatAbsoluteDate(value: string) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function resolveResolutionTone(status: ResolutionStatus) {
  switch (status) {
    case 'RESOLVED':
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    case 'AMBIGUOUS':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'UNRESOLVED':
    default:
      return 'border-sky-200 bg-sky-50 text-sky-900';
  }
}

function resolveResolutionLabel(status: ResolutionStatus) {
  switch (status) {
    case 'RESOLVED':
      return 'Resuelto';
    case 'AMBIGUOUS':
      return 'Ambiguo';
    case 'UNRESOLVED':
    default:
      return 'Pendiente';
  }
}

function resolveSessionLabel(state: BookingSessionState | null | undefined) {
  switch (state) {
    case 'HANDED_TO_HUMAN':
      return 'En atención humana';
    case 'BOOKING_CREATED':
      return 'Turno creado';
    case 'REQUEST_CREATED':
      return 'Solicitud creada';
    case 'ASKING_CONFIRMATION':
      return 'Esperando confirmación';
    case 'ASKING_SLOT':
    case 'READY_FOR_SLOT_SELECTION':
      return 'Buscando horario';
    case 'CANCELLED':
      return 'Cancelado';
    case 'EXPIRED':
      return 'Expirado';
    case 'STARTED':
      return 'Inicio';
    default:
      return state ?? 'Sin sesión';
  }
}

function resolveThreadStatusBadge(input: { pendingHuman: boolean | null; unreadCount: number | null; sessionState?: BookingSessionState | null }) {
  if (input.pendingHuman || input.sessionState === 'HANDED_TO_HUMAN') {
    return {
      label: 'Esperando humano',
      className: 'border-amber-200 bg-amber-50 text-amber-900',
    };
  }

  if ((input.unreadCount ?? 0) > 0) {
    return {
      label: 'Sin leer',
      className: 'border-sky-200 bg-sky-50 text-sky-900',
    };
  }

  return {
    label: 'Al día',
    className: 'border-stone-200 bg-stone-50 text-stone-700',
  };
}

export function WhatsAppInboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useNotifications();
  const selectedThreadId = searchParams.get('thread') ?? '';
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [threads, setThreads] = useState<ThreadListItem[]>([]);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [detail, setDetail] = useState<ThreadDetailResponse | null>(null);
  const [composerText, setComposerText] = useState('');
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadThreads(query = searchParams.get('q') ?? '') {
    setLoadingThreads(true);
    setError(null);
    try {
      const response = await api.get<ThreadListResponse>('/me/communications/whatsapp/inbox/threads', {
        params: query ? { search: query } : undefined,
      });
      const nextThreads = response.data.items ?? [];
      setThreads(nextThreads);
      if (!selectedThreadId && nextThreads.length > 0) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('thread', nextThreads[0]!.id);
        if (query) {
          nextParams.set('q', query);
        }
        setSearchParams(nextParams, { replace: true });
      }
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar la bandeja de WhatsApp.' }));
    } finally {
      setLoadingThreads(false);
    }
  }

  async function loadThread(threadId: string) {
    if (!threadId) {
      setDetail(null);
      setMessages([]);
      return;
    }

    setLoadingDetail(true);
    setError(null);
    try {
      const [detailResponse, messagesResponse] = await Promise.all([
        api.get<ThreadDetailResponse>(`/me/communications/whatsapp/inbox/threads/${threadId}`),
        api.get<ThreadMessagesResponse>(`/me/communications/whatsapp/inbox/threads/${threadId}/messages`, {
          params: { pageSize: 100 },
        }),
      ]);
      setDetail(detailResponse.data);
      setMessages([...(messagesResponse.data.items ?? [])].reverse());
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos abrir esta conversación.' }));
    } finally {
      setLoadingDetail(false);
    }
  }

  useEffect(() => {
    void loadThreads(searchParams.get('q') ?? '');
  }, [searchParams]);

  useEffect(() => {
    if (selectedThreadId) {
      void loadThread(selectedThreadId);
    }
  }, [selectedThreadId]);

  const selectedThread = useMemo(
    () => threads.find((thread) => thread.id === selectedThreadId) ?? null,
    [selectedThreadId, threads],
  );

  async function handleRefresh() {
    await loadThreads(searchParams.get('q') ?? '');
    if (selectedThreadId) {
      await loadThread(selectedThreadId);
    }
  }

  async function handleSendMessage() {
    if (!selectedThreadId || !composerText.trim()) {
      return;
    }

    setSending(true);
    setError(null);
    try {
      await api.post(`/me/communications/whatsapp/inbox/threads/${selectedThreadId}/messages`, {
        text: composerText.trim(),
      });
      setComposerText('');
      pushToast({
        severity: 'success',
        title: 'Mensaje enviado',
        message: 'La respuesta salió por el WhatsApp del salón y quedó guardada en la conversación.',
      });
      await loadThreads(searchParams.get('q') ?? '');
      await loadThread(selectedThreadId);
    } catch (sendError) {
      const message = humanizeApiError(sendError, { fallback: 'No pudimos enviar el mensaje manual.' });
      setError(message);
      pushToast({
        severity: 'error',
        title: 'No se pudo enviar',
        message,
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[2rem] border border-stone-200 bg-white/90 p-6 shadow-[0_20px_60px_rgba(28,20,12,0.06)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-copper">Canal humano</p>
            <h1 className="mt-2 font-display text-3xl font-semibold text-ink">WhatsApp</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-stone-600">
              Bandeja operativa para conversaciones de reservas por WhatsApp del salón. Desde acá podés ver historial, responder manualmente y consultar el contexto comercial sin salir de BarberOS.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-100"
            >
              <RefreshCw size={16} aria-hidden="true" />
              Actualizar
            </button>
          </div>
        </div>
      </section>

      {error ? (
        <div className="rounded-[1.75rem] border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</div>
      ) : null}

      <section className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)_340px]">
        <div className="rounded-[2rem] border border-stone-200 bg-white shadow-[0_18px_50px_rgba(28,20,12,0.06)]">
          <div className="border-b border-stone-200 p-4">
            <label className="block">
              <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Buscar conversación</span>
              <div className="flex gap-2">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      const nextParams = new URLSearchParams(searchParams);
                      if (search.trim()) {
                        nextParams.set('q', search.trim());
                      } else {
                        nextParams.delete('q');
                      }
                      setSearchParams(nextParams);
                    }
                  }}
                  placeholder="Nombre, teléfono o contacto"
                  className="w-full rounded-2xl border border-stone-300 bg-stone-50 px-4 py-3 text-sm text-ink outline-none transition focus:border-copper"
                />
              </div>
            </label>
          </div>

          <div className="max-h-[68vh] overflow-y-auto p-3">
            {loadingThreads ? (
              <div className="rounded-[1.5rem] border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">
                Cargando conversaciones...
              </div>
            ) : null}

            {!loadingThreads && threads.length === 0 ? (
              <div className="rounded-[1.5rem] border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">
                No encontramos conversaciones para este filtro.
              </div>
            ) : null}

            <div className="space-y-3">
              {threads.map((thread) => {
                const active = thread.id === selectedThreadId;
                const statusBadge = resolveThreadStatusBadge({
                  pendingHuman: thread.pendingHuman,
                  unreadCount: thread.unreadCount,
                  sessionState: detail?.thread.id === thread.id ? detail.context.bookingSession?.state : null,
                });
                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      const nextParams = new URLSearchParams(searchParams);
                      nextParams.set('thread', thread.id);
                      setSearchParams(nextParams);
                    }}
                    className={active
                      ? 'w-full rounded-[1.5rem] border border-copper bg-copper/10 p-4 text-left shadow-[0_12px_30px_rgba(183,107,53,0.10)]'
                      : 'w-full rounded-[1.5rem] border border-stone-200 bg-white p-4 text-left transition hover:border-stone-300 hover:bg-stone-50'}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">{thread.displayName || thread.participantPhone || 'Contacto sin nombre'}</p>
                        <p className="mt-1 truncate text-xs text-stone-500">{thread.participantPhone || thread.participantNormalizedPhone || 'Sin teléfono visible'}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${resolveResolutionTone(thread.resolutionStatus)}`}>
                          {resolveResolutionLabel(thread.resolutionStatus)}
                        </span>
                        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${statusBadge.className}`}>
                          {statusBadge.label}
                        </span>
                      </div>
                    </div>
                    <p className="mt-3 line-clamp-2 text-sm leading-5 text-stone-600">{thread.lastMessage?.textBody || 'Sin mensaje visible todavía.'}</p>
                    <div className="mt-3 flex items-center justify-between text-xs text-stone-500">
                      <span>{thread.messageCount ?? 0} mensajes{(thread.unreadCount ?? 0) > 0 ? ` · ${thread.unreadCount} sin leer` : ''}</span>
                      <span>{formatDateTime(thread.lastMessageAt)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="rounded-[2rem] border border-stone-200 bg-white shadow-[0_18px_50px_rgba(28,20,12,0.06)]">
          <div className="border-b border-stone-200 p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-copper">Conversación activa</p>
                <h2 className="mt-2 font-display text-2xl text-ink">{selectedThread?.displayName || selectedThread?.participantPhone || 'Seleccioná una conversación'}</h2>
                <p className="mt-1 text-sm text-stone-500">{selectedThread?.participantPhone || selectedThread?.participantNormalizedPhone || 'El historial aparecerá acá.'}</p>
              </div>
              {detail?.context.bookingSession ? (
                <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-700">
                  {resolveSessionLabel(detail.context.bookingSession.state)}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex min-h-[56vh] flex-col">
            <div className="flex-1 space-y-3 overflow-y-auto bg-[linear-gradient(180deg,#faf7f2_0%,#ffffff_20%)] p-5">
              {loadingDetail ? (
                <div className="rounded-[1.5rem] border border-dashed border-stone-200 bg-white/80 p-6 text-center text-sm text-stone-500">
                  Cargando historial...
                </div>
              ) : null}

              {!loadingDetail && messages.length === 0 ? (
                <div className="rounded-[1.5rem] border border-dashed border-stone-200 bg-white/80 p-6 text-center text-sm text-stone-500">
                  Seleccioná una conversación para ver el historial y responder.
                </div>
              ) : null}

              {!loadingDetail ? messages.map((message) => {
                const outbound = message.direction === 'OUTBOUND';
                return (
                  <div key={message.id} className={outbound ? 'flex justify-end' : 'flex justify-start'}>
                    <article className={outbound
                      ? 'max-w-[85%] rounded-[1.5rem] rounded-br-md bg-ink px-4 py-3 text-sm text-white shadow-[0_12px_28px_rgba(28,20,12,0.16)]'
                      : 'max-w-[85%] rounded-[1.5rem] rounded-bl-md border border-stone-200 bg-white px-4 py-3 text-sm text-stone-800 shadow-[0_12px_28px_rgba(28,20,12,0.06)]'}>
                      <p className="whitespace-pre-wrap leading-6">{message.textBody || 'Mensaje sin cuerpo de texto.'}</p>
                      <div className={outbound ? 'mt-2 text-[11px] text-white/70' : 'mt-2 text-[11px] text-stone-500'}>
                        {message.actorKind} · {formatAbsoluteDate(message.createdAt)}
                      </div>
                    </article>
                  </div>
                );
              }) : null}
            </div>

            <div className="border-t border-stone-200 p-4">
              <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-3">
                <textarea
                  value={composerText}
                  onChange={(event) => setComposerText(event.target.value)}
                  placeholder="Escribí una respuesta humana desde BarberOS. El cliente la recibe en el WhatsApp del salón."
                  rows={4}
                  className="w-full resize-none bg-transparent px-2 py-2 text-sm leading-6 text-ink outline-none"
                />
                <div className="mt-3 flex items-center justify-between gap-3">
                  <p className="text-xs text-stone-500">Se envía por el canal ACCOUNT del salón y queda persistido en el historial.</p>
                  <button
                    type="button"
                    disabled={!selectedThreadId || !composerText.trim() || sending}
                    onClick={() => void handleSendMessage()}
                    className="inline-flex items-center gap-2 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Send size={16} aria-hidden="true" />
                    {sending ? 'Enviando...' : 'Responder'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <aside className="rounded-[2rem] border border-stone-200 bg-white p-5 shadow-[0_18px_50px_rgba(28,20,12,0.06)]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-copper">Contexto</p>
          <h2 className="mt-2 font-display text-2xl text-ink">Cliente y operación</h2>
          <p className="mt-2 text-sm leading-6 text-stone-600">Datos útiles para responder sin perder el hilo comercial ni operativo.</p>

          {!detail ? (
            <div className="mt-5 rounded-[1.5rem] border border-dashed border-stone-200 bg-stone-50 p-5 text-sm text-stone-500">
              Abrí una conversación para ver cliente, solicitud, turno y Sucursal asociados.
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <section className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <UserRound size={16} aria-hidden="true" />
                  Cliente
                </div>
                <p className="mt-3 text-sm font-semibold text-ink">
                  {detail.context.cliente ? `${detail.context.cliente.nombre} ${detail.context.cliente.apellido}` : detail.context.bookingSession?.customerName || detail.thread.displayName || 'Sin cliente vinculado'}
                </p>
                <p className="mt-1 text-sm text-stone-600">{detail.context.cliente?.telefono || detail.context.bookingSession?.customerPhone || detail.thread.participantPhone || 'Sin teléfono'}</p>
                <p className="mt-1 text-sm text-stone-500">{detail.context.cliente?.email || 'Sin email cargado'}</p>
              </section>

              <section className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Store size={16} aria-hidden="true" />
                  Sucursal
                </div>
                <p className="mt-3 text-sm font-semibold text-ink">{detail.context.sucursal?.nombre || detail.context.request?.sucursal.nombre || detail.context.turno?.sucursal.nombre || 'Sin Sucursal definida'}</p>
                <p className="mt-1 text-sm text-stone-600">{detail.context.sucursal?.telefono || 'Sin teléfono de Sucursal'}</p>
                <p className="mt-1 text-sm text-stone-500">{detail.context.sucursal?.direccion || 'Sin dirección visible'}</p>
              </section>

              <section className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <ClipboardList size={16} aria-hidden="true" />
                  Solicitud pública
                </div>
                {detail.context.request ? (
                  <>
                    <p className="mt-3 text-sm font-semibold text-ink">{detail.context.request.service.nombre}</p>
                    <p className="mt-1 text-sm text-stone-600">{formatAbsoluteDate(detail.context.request.requestedStartsAt)}</p>
                    <p className="mt-1 text-sm text-stone-500">Estado: {detail.context.request.status}</p>
                    {detail.context.request.barber ? (
                      <p className="mt-1 text-sm text-stone-500">Profesional: {detail.context.request.barber.nombre} {detail.context.request.barber.apellido}</p>
                    ) : null}
                    {detail.context.request.id ? (
                      <Link to={`/app/solicitudes-publicas?requestId=${encodeURIComponent(detail.context.request.id)}`} className="mt-3 inline-flex text-sm font-semibold text-copper transition hover:text-ink">
                        Ver solicitud
                      </Link>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-3 text-sm text-stone-500">No hay una solicitud pública asociada a esta conversación.</p>
                )}
              </section>

              <section className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <CalendarClock size={16} aria-hidden="true" />
                  Turno
                </div>
                {detail.context.turno ? (
                  <>
                    <p className="mt-3 text-sm font-semibold text-ink">{detail.context.turno.servicio.nombre}</p>
                    <p className="mt-1 text-sm text-stone-600">{formatAbsoluteDate(detail.context.turno.fecha)} · {detail.context.turno.horaInicio} a {detail.context.turno.horaFin}</p>
                    <p className="mt-1 text-sm text-stone-500">Estado: {detail.context.turno.estado}</p>
                    <p className="mt-1 text-sm text-stone-500">Profesional: {detail.context.turno.barbero.nombre} {detail.context.turno.barbero.apellido}</p>
                    <Link to={`/app/turnos?appointmentDate=${encodeURIComponent(detail.context.turno.fecha.slice(0, 10))}&openNewAppointment=1&appointmentStart=${encodeURIComponent(detail.context.turno.horaInicio)}&appointmentEnd=${encodeURIComponent(detail.context.turno.horaFin)}&appointmentBarberId=${encodeURIComponent(detail.context.turno.barbero.id)}&selectedClientId=${encodeURIComponent(detail.thread.clienteId ?? '')}&selectedServiceId=${encodeURIComponent(detail.context.turno.servicio.id)}`} className="mt-3 inline-flex text-sm font-semibold text-copper transition hover:text-ink">
                      Ver turno
                    </Link>
                  </>
                ) : (
                  <p className="mt-3 text-sm text-stone-500">No hay un turno confirmado asociado a este thread.</p>
                )}
              </section>

              <section className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Phone size={16} aria-hidden="true" />
                  Canal del salón
                </div>
                <p className="mt-3 text-sm font-semibold text-ink">{detail.context.channel?.verifiedName || 'WhatsApp ACCOUNT'}</p>
                <p className="mt-1 text-sm text-stone-600">{detail.context.channel?.displayPhoneNumber || 'Sin display phone number'}</p>
                <p className="mt-1 text-sm text-stone-500">Estado: {detail.context.channel?.status || 'Sin canal asociado'}</p>
                {detail.context.bookingSession?.handedToHumanAt ? (
                  <p className="mt-3 inline-flex rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-900">
                    Derivado a humano {formatDateTime(detail.context.bookingSession.handedToHumanAt)}
                  </p>
                ) : null}
              </section>

              <section className="rounded-[1.5rem] border border-dashed border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
                <div className="flex items-center gap-2 font-semibold text-ink">
                  <MessageCircleMore size={16} aria-hidden="true" />
                  Regla de envío
                </div>
                <p className="mt-2 leading-6">Este inbox responde sólo por canales ACCOUNT/TENANT_BOOKING del salón. No usa PLATFORM como fallback.</p>
              </section>
            </div>
          )}
        </aside>
      </section>
    </div>
  );
}