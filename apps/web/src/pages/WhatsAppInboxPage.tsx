import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, ClipboardList, Phone, RefreshCw, Send, UserRound } from 'lucide-react';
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
    payloadJson?: unknown;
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
  payloadJson?: unknown;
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

function formatCompactTime(value: string | null) {
  if (!value) {
    return '';
  }

  return new Intl.DateTimeFormat('es-AR', {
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
      return 'Solicitud creada';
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

function normalizeCompactText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function extractMessagePayloadText(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const directCandidates = [record.text, record.body, record.message, record.caption, record.content];
  for (const candidate of directCandidates) {
    const text = normalizeCompactText(candidate);
    if (text) {
      return text;
    }
  }

  const nestedCandidates = [record.payload, record.messageData, record.metadata, record.interactive, record.template];
  for (const nested of nestedCandidates) {
    const text = extractMessagePayloadText(nested);
    if (text) {
      return text;
    }
  }

  return null;
}

function resolveRenderedMessageText(message: ThreadMessage) {
  return message.textBody?.trim() || extractMessagePayloadText(message.payloadJson) || 'Mensaje automático registrado';
}

function resolveThreadPreview(thread: ThreadListItem) {
  return thread.lastMessage?.textBody?.trim() || 'Sin mensaje visible';
}

function buildTurnoHref(detail: ThreadDetailResponse | null) {
  if (!detail?.context.turno) {
    return null;
  }

  const turno = detail.context.turno;
  return `/app/turnos?appointmentDate=${encodeURIComponent(turno.fecha.slice(0, 10))}&openNewAppointment=1&appointmentStart=${encodeURIComponent(turno.horaInicio)}&appointmentEnd=${encodeURIComponent(turno.horaFin)}&appointmentBarberId=${encodeURIComponent(turno.barbero.id)}&selectedClientId=${encodeURIComponent(detail.thread.clienteId ?? '')}&selectedServiceId=${encodeURIComponent(turno.servicio.id)}`;
}

function ContextContent({ detail, turnoHref }: { detail: ThreadDetailResponse; turnoHref: string | null }) {
  const clienteNombre = detail.context.cliente
    ? `${detail.context.cliente.nombre} ${detail.context.cliente.apellido}`
    : detail.context.bookingSession?.customerName || detail.thread.displayName || 'Sin cliente vinculado';
  const clienteTelefono = detail.context.cliente?.telefono || detail.context.bookingSession?.customerPhone || detail.thread.participantPhone || 'Sin teléfono';
  const clienteEmail = detail.context.cliente?.email || 'Sin email';
  const operationService = detail.context.turno?.servicio.nombre || detail.context.request?.service.nombre || 'Sin servicio asociado';
  const operationDate = detail.context.turno
    ? `${formatAbsoluteDate(detail.context.turno.fecha)} · ${detail.context.turno.horaInicio}`
    : detail.context.request
      ? formatAbsoluteDate(detail.context.request.requestedStartsAt)
      : 'Sin fecha asociada';
  const operationStatus = detail.context.turno?.estado || detail.context.request?.status || 'Sin estado';
  const operationBarber = detail.context.turno
    ? `${detail.context.turno.barbero.nombre} ${detail.context.turno.barbero.apellido}`
    : detail.context.request?.barber
      ? `${detail.context.request.barber.nombre} ${detail.context.request.barber.apellido}`
      : 'Sin profesional';
  const operationSucursal = detail.context.sucursal?.nombre || detail.context.request?.sucursal.nombre || detail.context.turno?.sucursal.nombre || 'Sin sucursal';

  return (
    <div className="space-y-3">
      <section className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <UserRound size={16} aria-hidden="true" />
          Cliente
        </div>
        <p className="mt-2 truncate text-sm font-semibold text-ink">{clienteNombre}</p>
        <p className="mt-1 truncate text-sm text-stone-600">{clienteTelefono}</p>
        <p className="mt-1 truncate text-sm text-stone-500">{clienteEmail}</p>
      </section>

      <section className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
          <ClipboardList size={16} aria-hidden="true" />
          Reserva / solicitud
        </div>
        <div className="mt-2 space-y-1 text-sm">
          <p className="font-semibold text-ink">{operationService}</p>
          <p className="text-stone-600">Estado: {operationStatus}</p>
          <p className="text-stone-600">Fecha: {operationDate}</p>
          <p className="text-stone-600">Profesional: {operationBarber}</p>
          <p className="text-stone-600">Sucursal: {operationSucursal}</p>
          {!detail.context.turno ? <p className="pt-1 text-xs text-stone-500">Sin turno confirmado asociado.</p> : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-copper">
          {detail.context.request?.id ? (
            <Link to={`/app/solicitudes-publicas?requestId=${encodeURIComponent(detail.context.request.id)}`} className="transition hover:text-ink">
              Ver solicitud
            </Link>
          ) : null}
          {turnoHref ? (
            <Link to={turnoHref} className="transition hover:text-ink">
              Ver turno
            </Link>
          ) : null}
        </div>
      </section>

      <section className="rounded-[1.25rem] border border-stone-200 bg-white px-4 py-3 text-sm">
        <div className="flex items-center gap-2 font-semibold text-ink">
          <Phone size={16} aria-hidden="true" />
          Canal
        </div>
        <p className="mt-2 font-semibold text-ink">{detail.context.channel?.verifiedName || 'WhatsApp ACCOUNT'}</p>
        <p className="mt-1 text-stone-600">{detail.context.channel?.displayPhoneNumber || 'Sin número visible'}</p>
        <p className="mt-1 text-stone-500">Canal ACCOUNT {detail.context.channel?.status ? detail.context.channel.status.toLowerCase() : 'sin estado'}</p>
        <p className="mt-1 text-stone-500">Sin fallback PLATFORM</p>
      </section>
    </div>
  );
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
  const [showMobileContext, setShowMobileContext] = useState(false);
  const timelineRef = useRef<HTMLDivElement | null>(null);

  function scrollTimelineToBottom(behavior: ScrollBehavior = 'smooth') {
    const container = timelineRef.current;
    if (!container || typeof container.scrollTo !== 'function') {
      return;
    }

    container.scrollTo({ top: container.scrollHeight, behavior });
  }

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

  useEffect(() => {
    setShowMobileContext(false);
  }, [selectedThreadId]);

  useEffect(() => {
    if (!loadingDetail && messages.length > 0) {
      scrollTimelineToBottom(messages.length > 8 ? 'auto' : 'smooth');
    }
  }, [loadingDetail, messages]);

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
      requestAnimationFrame(() => scrollTimelineToBottom('smooth'));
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

  const turnoHref = buildTurnoHref(detail);

  return (
    <div className="space-y-4">
      <section className="rounded-[1.75rem] border border-stone-200 bg-white/90 p-5 shadow-[0_20px_60px_rgba(28,20,12,0.06)]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold text-ink">WhatsApp</h1>
            <p className="mt-1 text-sm text-stone-600">Conversaciones del WhatsApp del salón.</p>
          </div>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            <RefreshCw size={16} aria-hidden="true" />
            Actualizar
          </button>
        </div>
      </section>

      {error ? (
        <div className="rounded-[1.75rem] border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</div>
      ) : null}

      <section className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_300px]">
        <div className="rounded-[1.75rem] border border-stone-200 bg-white shadow-[0_18px_50px_rgba(28,20,12,0.06)]">
          <div className="border-b border-stone-200 p-4">
            <label className="block">
              <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Buscar conversación</span>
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
                className="w-full rounded-2xl border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm text-ink outline-none transition focus:border-copper"
              />
            </label>
          </div>

          <div className="max-h-[72vh] overflow-y-auto p-2.5">
            {loadingThreads ? (
              <div className="rounded-[1.25rem] border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">
                Cargando conversaciones...
              </div>
            ) : null}

            {!loadingThreads && threads.length === 0 ? (
              <div className="rounded-[1.25rem] border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">
                No encontramos conversaciones para este filtro.
              </div>
            ) : null}

            <div className="space-y-2">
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
                      ? 'w-full rounded-[1.25rem] border border-copper bg-copper/10 px-3 py-3 text-left shadow-[0_12px_30px_rgba(183,107,53,0.10)]'
                      : 'w-full rounded-[1.25rem] border border-stone-200 bg-white px-3 py-3 text-left transition hover:border-stone-300 hover:bg-stone-50'}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">{thread.displayName || thread.participantPhone || 'Contacto sin nombre'}</p>
                        <p className="mt-1 truncate text-xs text-stone-500">{resolveThreadPreview(thread)} · {formatCompactTime(thread.lastMessageAt) || 'Sin hora'}</p>
                      </div>
                      <div className="flex flex-wrap justify-end gap-1">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${resolveResolutionTone(thread.resolutionStatus)}`}>
                          {resolveResolutionLabel(thread.resolutionStatus)}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${statusBadge.className}`}>
                          {statusBadge.label}
                        </span>
                      </div>
                    </div>
                    {thread.displayName ? (
                      <p className="mt-2 truncate text-[11px] text-stone-500">{thread.participantPhone || thread.participantNormalizedPhone || ''}</p>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="rounded-[1.75rem] border border-stone-200 bg-white shadow-[0_18px_50px_rgba(28,20,12,0.06)]">
          <div className="border-b border-stone-200 px-4 py-3 sm:px-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-copper">Conversación activa</p>
                <h2 className="mt-1 font-display text-xl text-ink">{selectedThread?.displayName || selectedThread?.participantPhone || 'Seleccioná una conversación'}</h2>
                <p className="mt-1 text-xs text-stone-500">{selectedThread?.participantPhone || selectedThread?.participantNormalizedPhone || 'El historial aparecerá acá.'}</p>
              </div>
              <div className="flex items-center gap-2">
                {detail?.context.bookingSession ? (
                  <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-stone-700">
                    {resolveSessionLabel(detail.context.bookingSession.state)}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowMobileContext(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-stone-700 transition hover:bg-stone-100 xl:hidden"
                >
                  Ver operación
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <div className="relative flex min-h-[62vh] flex-col">
            <div ref={timelineRef} className="flex-1 space-y-2 overflow-y-auto bg-[linear-gradient(180deg,#faf7f2_0%,#ffffff_20%)] px-4 py-4 pb-28 sm:px-5">
              {loadingDetail ? (
                <div className="rounded-[1.25rem] border border-dashed border-stone-200 bg-white/80 p-6 text-center text-sm text-stone-500">
                  Cargando historial...
                </div>
              ) : null}

              {!loadingDetail && messages.length === 0 ? (
                <div className="rounded-[1.25rem] border border-dashed border-stone-200 bg-white/80 p-6 text-center text-sm text-stone-500">
                  Seleccioná una conversación para ver el historial y responder.
                </div>
              ) : null}

              {!loadingDetail ? messages.map((message) => {
                const outbound = message.direction === 'OUTBOUND';
                const renderedText = resolveRenderedMessageText(message);
                const isAutomaticFallback = renderedText === 'Mensaje automático registrado';

                return (
                  <div key={message.id} className={outbound ? 'flex justify-end' : 'flex justify-start'}>
                    <article className={outbound
                      ? 'max-w-[82%] rounded-[1.25rem] rounded-br-md bg-ink px-3 py-2.5 text-sm text-white shadow-[0_12px_28px_rgba(28,20,12,0.16)]'
                      : 'max-w-[82%] rounded-[1.25rem] rounded-bl-md border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-800 shadow-[0_12px_28px_rgba(28,20,12,0.06)]'}
                    >
                      <p className={isAutomaticFallback ? 'text-xs text-stone-400' : 'whitespace-pre-wrap leading-5'}>{renderedText}</p>
                      <div className={outbound ? 'mt-1.5 text-[10px] text-white/70' : 'mt-1.5 text-[10px] text-stone-500'}>
                        {message.actorKind} · {formatAbsoluteDate(message.createdAt)}
                      </div>
                    </article>
                  </div>
                );
              }) : null}
            </div>

            <div className="sticky bottom-0 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-5">
              <div className="rounded-[1.25rem] border border-stone-200 bg-stone-50 px-3 py-2">
                <div className="flex items-center gap-2">
                  <input
                    value={composerText}
                    onChange={(event) => setComposerText(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault();
                        void handleSendMessage();
                      }
                    }}
                    placeholder="Responder por WhatsApp..."
                    className="h-10 w-full min-w-0 bg-transparent px-2 text-sm text-ink outline-none"
                    aria-label="Responder por WhatsApp"
                  />
                  <button
                    type="button"
                    disabled={!selectedThreadId || !composerText.trim() || sending}
                    onClick={() => void handleSendMessage()}
                    className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-ink px-3.5 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Send size={15} aria-hidden="true" />
                    {sending ? 'Enviando...' : 'Responder'}
                  </button>
                </div>
                {!composerText.trim() ? (
                  <p className="mt-2 px-2 text-[11px] text-stone-500">Se envía por el canal ACCOUNT del salón, sin fallback PLATFORM.</p>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        <aside className="hidden rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-[0_18px_50px_rgba(28,20,12,0.06)] xl:block">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-copper">Contexto</p>
          <h2 className="mt-1 font-display text-xl text-ink">Cliente y operación</h2>
          <p className="mt-1 text-sm text-stone-600">Datos útiles para responder y operar sin salir del chat.</p>

          {!detail ? (
            <div className="mt-4 rounded-[1.25rem] border border-dashed border-stone-200 bg-stone-50 p-5 text-sm text-stone-500">
              Abrí una conversación para ver cliente y operación asociados.
            </div>
          ) : (
            <div className="mt-4">
              <ContextContent detail={detail} turnoHref={turnoHref} />
            </div>
          )}
        </aside>
      </section>

      {showMobileContext ? (
        <aside className="fixed inset-0 z-30 bg-black/30 p-3 sm:p-4 xl:hidden">
          <div className="ml-auto flex h-full w-full max-w-sm flex-col rounded-[1.75rem] border border-stone-200 bg-white shadow-[0_18px_50px_rgba(28,20,12,0.16)]">
            <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-copper">Contexto</p>
                <h3 className="mt-1 font-display text-lg text-ink">Operación</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileContext(false)}
                className="rounded-full border border-stone-200 px-3 py-1.5 text-xs font-semibold text-stone-700"
              >
                Cerrar
              </button>
            </div>
            <div className="overflow-y-auto p-4">
              {detail ? (
                <ContextContent detail={detail} turnoHref={turnoHref} />
              ) : (
                <div className="rounded-[1.25rem] border border-dashed border-stone-200 bg-stone-50 p-5 text-sm text-stone-500">
                  Abrí una conversación para ver cliente y operación asociados.
                </div>
              )}
            </div>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
