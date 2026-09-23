import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, ClipboardList, Phone, RefreshCw, Send, UserRound } from 'lucide-react';
import { api } from '../lib/api';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useNotifications } from '../lib/notifications';

type ResolutionStatus = 'RESOLVED' | 'AMBIGUOUS' | 'UNRESOLVED';
type ConversationDirection = 'INBOUND' | 'OUTBOUND';
type ConversationChannel = 'WHATSAPP' | 'LANDING_ASSISTANT';
type ConversationMode = 'BOT_ACTIVE' | 'WAITING_USER' | 'HANDOFF_REQUESTED' | 'HUMAN_ACTIVE' | 'RESOLVED' | 'ERROR_RECOVERABLE';
type BookingSessionState = 'STARTED' | 'ASKING_BRANCH' | 'ASKING_SERVICE' | 'ASKING_PROFESSIONAL' | 'ASKING_SLOT' | 'READY_FOR_SLOT_SELECTION' | 'ASKING_CONFIRMATION' | 'REQUEST_CREATED' | 'BOOKING_CREATED' | 'HANDED_TO_HUMAN' | 'CANCELLED' | 'EXPIRED';

type ThreadListItem = {
  id: string;
  channel: ConversationChannel;
  provider: string;
  mode: ConversationMode;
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
  assignedToUserId?: string | null;
  handoffReason?: string | null;
  appointmentSummary?: {
    turnoId: string;
    appointmentStatus: string;
    startsAt: string;
    serviceName: string;
    professionalName: string | null;
    branchName: string | null;
    customerName: string | null;
    customerPhone: string | null;
  } | null;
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

type ConversationDelivery = {
  id: string;
  provider: string;
  recipientMasked: string;
  status: 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN';
  attemptCount: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type ThreadMessage = {
  id: string;
  direction: ConversationDirection;
  textBody: string | null;
  payloadJson?: unknown;
  actorKind: string;
  createdAt: string;
  deliveries?: ConversationDelivery[];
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

const INBOX_REFRESH_INTERVAL_MS = 10_000;

type ThreadDetailResponse = {
  thread: ThreadListItem & {
    externalContactId: string | null;
    participantUserId: string | null;
    barberoId: string | null;
    cuentaId: string | null;
    barberiaId: string | null;
    botPausedAt?: string | null;
    humanTakenAt?: string | null;
    resolvedAt?: string | null;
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
    assistant: {
      assistantName: string | null;
      lastIntent: string | null;
    } | null;
    bookingSession: {
      id: string;
      state: BookingSessionState;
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

function formatRelativeRequestMoment(value: string | null) {
  if (!value) {
    return 'Sin fecha';
  }

  const date = new Date(value);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((startOfTarget.getTime() - startOfToday.getTime()) / 86_400_000);
  const time = new Intl.DateTimeFormat('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);

  if (diffDays === 0) {
    return `hoy ${time}`;
  }

  if (diffDays === 1) {
    return `mañana ${time}`;
  }

  return `${new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit' }).format(date)} ${time}`;
}

function resolveAppointmentStatusLabel(status: string | null | undefined) {
  switch (status) {
    case 'CONFIRMADO':
      return 'Confirmado';
    case 'PENDIENTE':
      return 'Pendiente';
    case 'CANCELADO':
      return 'Cancelado';
    default:
      return status ?? 'Sin estado';
  }
}

function resolveAppointmentStatusTone(status: string | null | undefined) {
  switch (status) {
    case 'CONFIRMADO':
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    case 'PENDIENTE':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'CANCELADO':
      return 'border-stone-200 bg-stone-100 text-stone-700';
    default:
      return 'border-stone-200 bg-stone-50 text-stone-700';
  }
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

function resolveChannelLabel(channel: ConversationChannel) {
  return channel === 'LANDING_ASSISTANT' ? 'Asistente' : 'WhatsApp';
}

function resolveChannelAccent(channel: ConversationChannel) {
  return channel === 'LANDING_ASSISTANT'
    ? 'border-l-amber-300'
    : 'border-l-emerald-300';
}

function resolveModeBadge(mode: ConversationMode) {
  switch (mode) {
    case 'HANDOFF_REQUESTED':
      return { label: 'HUMANO', className: 'border-amber-200 bg-amber-50 text-amber-900' };
    case 'HUMAN_ACTIVE':
      return { label: 'ATENDIENDO', className: 'border-copper/40 bg-copper/10 text-copper' };
    case 'ERROR_RECOVERABLE':
      return { label: 'ERROR', className: 'border-red-200 bg-red-50 text-red-900' };
    case 'RESOLVED':
      return { label: 'RESUELTA', className: 'border-emerald-200 bg-emerald-50 text-emerald-900' };
    case 'WAITING_USER':
      return { label: 'ACCIÓN', className: 'border-sky-200 bg-sky-50 text-sky-900' };
    case 'BOT_ACTIVE':
    default:
      return { label: 'BOT', className: 'border-stone-200 bg-stone-50 text-stone-700' };
  }
}

function resolveOperationalBadge(thread: ThreadListItem) {
  if (thread.channel === 'LANDING_ASSISTANT' && thread.appointmentSummary) {
    if (thread.mode === 'RESOLVED') {
      return { label: 'RESUELTA', className: 'border-emerald-200 bg-emerald-50 text-emerald-900' };
    }

    return { label: 'TURNO', className: 'border-emerald-200 bg-emerald-50 text-emerald-900' };
  }

  return resolveModeBadge(thread.mode);
}

function resolveModeLabel(mode: ConversationMode) {
  switch (mode) {
    case 'HANDOFF_REQUESTED':
      return 'Esperando humano';
    case 'HUMAN_ACTIVE':
      return 'Humano activo';
    case 'RESOLVED':
      return 'Resuelta';
    case 'ERROR_RECOVERABLE':
      return 'Error recuperable';
    case 'WAITING_USER':
      return 'Esperando al cliente';
    case 'BOT_ACTIVE':
    default:
      return 'Bot activo';
  }
}

function resolveHandoffReasonLabel(value: unknown) {
  if (value === 'CUSTOMER_REQUESTED_HUMAN') {
    return 'Hablar con el negocio';
  }

  return 'Sin motivo explícito';
}

function resolveThreadOperationalLink(detail: ThreadDetailResponse | null) {
  if (!detail) {
    return 'Sin turno';
  }

  if (detail.context.turno?.id) {
    return 'Turno';
  }

  return 'Sin turno';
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

function resolveDeliveryStatus(status: ConversationDelivery['status']) {
  switch (status) {
    case 'SENT': return { label: 'Enviado', className: 'border-emerald-200 bg-emerald-50 text-emerald-900' };
    case 'PENDING': return { label: 'Pendiente', className: 'border-sky-200 bg-sky-50 text-sky-900' };
    case 'SENDING': return { label: 'Enviando', className: 'border-amber-200 bg-amber-50 text-amber-900' };
    case 'FAILED': return { label: 'Fallido', className: 'border-red-200 bg-red-50 text-red-900' };
    case 'UNKNOWN': return { label: 'Estado incierto', className: 'border-violet-200 bg-violet-50 text-violet-900' };
  }
}

function extractLandingSenderType(payload: unknown) {
  const metadata = payload && typeof payload === 'object'
    ? (payload as { metadata?: unknown }).metadata
    : null;
  if (!metadata || typeof metadata !== 'object') {
    return null;
  }

  const senderType = (metadata as { senderType?: unknown }).senderType;
  return typeof senderType === 'string' ? senderType : null;
}

function resolveMessageActorLabel(message: ThreadMessage, channel: ConversationChannel | null) {
  if (message.direction === 'INBOUND') {
    return 'Cliente';
  }

  if (channel === 'LANDING_ASSISTANT') {
    const landingSenderType = extractLandingSenderType(message.payloadJson);
    if (landingSenderType === 'STAFF' || message.actorKind === 'OWNER') {
      return 'Owner/Staff';
    }
    if (landingSenderType === 'BOT') {
      return 'Asistente';
    }
    if (landingSenderType === 'SYSTEM' || message.actorKind === 'UNKNOWN') {
      return 'Sistema';
    }
  }

  switch (message.actorKind) {
    case 'OWNER':
      return 'Owner/Staff';
    case 'ADMINISTRATOR':
      return 'Administrator';
    case 'PROFESIONAL':
      return 'Profesional';
    case 'CLIENTE':
      return 'Cliente';
    default:
      return 'Sistema';
  }
}

function resolveThreadPreview(thread: ThreadListItem) {
  const lastMessageText = thread.lastMessage?.textBody?.trim() || extractMessagePayloadText(thread.lastMessage?.payloadJson);
  if (lastMessageText) {
    return lastMessageText;
  }

  if (thread.channel === 'LANDING_ASSISTANT' && thread.appointmentSummary) {
    return `Turno confirmado · ${thread.appointmentSummary.serviceName} · ${formatRelativeRequestMoment(thread.appointmentSummary.startsAt)}`;
  }

  if (thread.channel === 'LANDING_ASSISTANT' && (thread.mode === 'HANDOFF_REQUESTED' || thread.mode === 'HUMAN_ACTIVE')) {
    return 'Quiere hablar con el negocio';
  }

  return 'Sin actividad visible';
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
  const operationService = detail.context.turno?.servicio.nombre || 'Sin servicio asociado';
  const operationDate = detail.context.turno
    ? `${formatAbsoluteDate(detail.context.turno.fecha)} · ${detail.context.turno.horaInicio}`
    : 'Sin fecha asociada';
  const operationStatus = detail.context.turno?.estado || 'Sin estado';
  const operationBarber = detail.context.turno
    ? `${detail.context.turno.barbero.nombre} ${detail.context.turno.barbero.apellido}`
    : 'Sin profesional';
  const operationSucursal = detail.context.sucursal?.nombre || detail.context.turno?.sucursal.nombre || 'Sin sucursal';

  return (
    <div className="space-y-3">
      <section className="rounded-[1.25rem] border border-stone-200 bg-white px-4 py-3 text-sm">
        <div className="flex items-center gap-2 font-semibold text-ink">
          <Phone size={16} aria-hidden="true" />
          Canal
        </div>
        {detail.thread.channel === 'LANDING_ASSISTANT' ? (
          <>
            <p className="mt-2 font-semibold text-ink">Asistente landing</p>
            <p className="mt-1 text-stone-600">{detail.context.assistant?.assistantName || 'Asistente del negocio'}</p>
            <div className="mt-3 space-y-2 rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-500">Estado de conversación</p>
                <p className="mt-1 text-sm font-semibold text-ink">{resolveModeLabel(detail.thread.mode)}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-500">Cliente</p>
                <p className="mt-1 text-sm font-semibold text-ink">{clienteNombre}</p>
                <p className="mt-1 text-sm text-stone-600">{clienteTelefono}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-500">Turno asociado</p>
                <p className="mt-1 text-sm font-semibold text-ink">
                  {detail.context.turno?.id ? 'Turno asociado' : 'Sin turno asociado'}
                </p>
                {detail.context.turno ? (
                  <p className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${resolveAppointmentStatusTone(detail.context.turno.estado)}`}>
                    {resolveAppointmentStatusLabel(detail.context.turno.estado)}
                  </p>
                ) : null}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-500">Servicio</p>
                  <p className="mt-1 text-sm text-stone-700">{operationService}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-500">Profesional</p>
                  <p className="mt-1 text-sm text-stone-700">{operationBarber}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-500">Sucursal</p>
                  <p className="mt-1 text-sm text-stone-700">{operationSucursal}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-500">{detail.context.turno?.id ? 'Fecha/hora' : 'Fecha/hora solicitada'}</p>
                  <p className="mt-1 text-sm text-stone-700">{operationDate}</p>
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 font-semibold text-ink">{detail.context.channel?.verifiedName || 'WhatsApp ACCOUNT'}</p>
            <p className="mt-1 text-stone-600">{detail.context.channel?.displayPhoneNumber || 'Sin número visible'}</p>
            <p className="mt-1 text-stone-500">Canal ACCOUNT {detail.context.channel?.status ? detail.context.channel.status.toLowerCase() : 'sin estado'}</p>
            <p className="mt-1 text-stone-500">Sin fallback PLATFORM</p>
          </>
        )}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-copper">
          {turnoHref ? (
            <Link to={turnoHref} className="transition hover:text-ink">
              Ver turno
            </Link>
          ) : null}
        </div>
      </section>

      {detail.thread.channel !== 'LANDING_ASSISTANT' ? (
        <>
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
          </section>
        </>
      ) : null}
    </div>
  );
}

export function WhatsAppInboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { pushToast } = useNotifications();
  const selectedThreadId = searchParams.get('thread') ?? '';
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [activeTab, setActiveTab] = useState<'ATENCION' | 'AUTOMATICAS' | 'TODAS'>(searchParams.get('tab') === 'AUTOMATICAS' || searchParams.get('tab') === 'TODAS' ? searchParams.get('tab') as 'AUTOMATICAS' | 'TODAS' : 'ATENCION');
  const [channelFilter, setChannelFilter] = useState<'ALL' | ConversationChannel>(searchParams.get('channel') === 'WHATSAPP' || searchParams.get('channel') === 'LANDING_ASSISTANT' ? searchParams.get('channel') as ConversationChannel : 'ALL');
  const [threads, setThreads] = useState<ThreadListItem[]>([]);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [detail, setDetail] = useState<ThreadDetailResponse | null>(null);
  const [composerText, setComposerText] = useState('');
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [refreshingThreads, setRefreshingThreads] = useState(false);
  const [refreshingDetail, setRefreshingDetail] = useState(false);
  const [sending, setSending] = useState(false);
  const [unknownDelivery, setUnknownDelivery] = useState<{ delivery: ConversationDelivery; message: ThreadMessage } | null>(null);
  const [unknownDecision, setUnknownDecision] = useState<'MARK_SENT' | 'RETRY' | 'DISCARD' | null>(null);
  const [unknownReason, setUnknownReason] = useState('');
  const [resolvingUnknown, setResolvingUnknown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMobileContext, setShowMobileContext] = useState(false);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const selectedThreadIdRef = useRef(selectedThreadId);
  const detailRequestVersionRef = useRef(0);
  const pendingScrollBehaviorRef = useRef<ScrollBehavior | null>(null);

  useEffect(() => {
    selectedThreadIdRef.current = selectedThreadId;
  }, [selectedThreadId]);

  function scrollTimelineToBottom(behavior: ScrollBehavior = 'smooth') {
    const container = timelineRef.current;
    if (!container || typeof container.scrollTo !== 'function') {
      return;
    }

    container.scrollTo({ top: container.scrollHeight, behavior });
  }

  function isTimelineNearBottom(threshold = 72) {
    const container = timelineRef.current;
    if (!container) {
      return true;
    }

    const remaining = container.scrollHeight - container.scrollTop - container.clientHeight;
    return remaining <= threshold;
  }

  async function loadThreads(query = searchParams.get('q') ?? '', options?: { background?: boolean }) {
    const isBackgroundRefresh = options?.background === true && threads.length > 0;
    if (isBackgroundRefresh) {
      setRefreshingThreads(true);
    } else {
      setLoadingThreads(true);
    }
    setError(null);
    try {
      const response = await api.get<ThreadListResponse>('/me/conversations', {
        params: query ? { search: query } : undefined,
      });
      const nextThreads = response.data.items ?? [];
      setThreads(nextThreads);

      const selectedStillExists = selectedThreadId
        ? nextThreads.some((thread) => thread.id === selectedThreadId)
        : false;

      if (!selectedThreadId && nextThreads.length > 0) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('thread', nextThreads[0]!.id);
        if (query) {
          nextParams.set('q', query);
        }
        setSearchParams(nextParams, { replace: true });
      } else if (selectedThreadId && !selectedStillExists) {
        const nextParams = new URLSearchParams(searchParams);
        if (nextThreads[0]?.id) {
          nextParams.set('thread', nextThreads[0].id);
        } else {
          nextParams.delete('thread');
        }
        setSearchParams(nextParams, { replace: true });
      }
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar la bandeja de WhatsApp.' }));
    } finally {
      if (isBackgroundRefresh) {
        setRefreshingThreads(false);
      } else {
        setLoadingThreads(false);
      }
    }
  }

  async function loadThread(threadId: string, options?: { background?: boolean }) {
    if (!threadId) {
      setDetail(null);
      setMessages([]);
      setLoadingDetail(false);
      setRefreshingDetail(false);
      return;
    }

    const requestVersion = detailRequestVersionRef.current + 1;
    detailRequestVersionRef.current = requestVersion;
    const hasCurrentThreadData = detail?.thread.id === threadId;
    const isBackgroundRefresh = options?.background === true && hasCurrentThreadData;
    const shouldShowInitialDetailLoading = !hasCurrentThreadData;
    const previousMessageCount = hasCurrentThreadData ? messages.length : 0;
    const shouldAutoScrollOnUpdate = !hasCurrentThreadData || isTimelineNearBottom();

    if (isBackgroundRefresh) {
      setRefreshingDetail(true);
    } else if (shouldShowInitialDetailLoading) {
      setLoadingDetail(true);
    }

    setError(null);
    try {
      const [detailResponse, messagesResponse] = await Promise.all([
        api.get<ThreadDetailResponse>(`/me/conversations/${threadId}`),
        api.get<ThreadMessagesResponse>(`/me/conversations/${threadId}/messages`, {
          params: { pageSize: 100 },
        }),
      ]);

      if (detailRequestVersionRef.current !== requestVersion || selectedThreadIdRef.current !== threadId) {
        return;
      }

      const nextMessages = [...(messagesResponse.data.items ?? [])].reverse();
      setDetail(detailResponse.data);
      setMessages(nextMessages);

      if (!hasCurrentThreadData) {
        pendingScrollBehaviorRef.current = 'auto';
      } else if (shouldAutoScrollOnUpdate && nextMessages.length > previousMessageCount) {
        pendingScrollBehaviorRef.current = 'smooth';
      }
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos abrir esta conversación.' }));
    } finally {
      if (detailRequestVersionRef.current === requestVersion) {
        setLoadingDetail(false);
        setRefreshingDetail(false);
      }
    }
  }

  useEffect(() => {
    setSearch(searchParams.get('q') ?? '');
    setActiveTab(searchParams.get('tab') === 'AUTOMATICAS' || searchParams.get('tab') === 'TODAS' ? searchParams.get('tab') as 'AUTOMATICAS' | 'TODAS' : 'ATENCION');
    setChannelFilter(searchParams.get('channel') === 'WHATSAPP' || searchParams.get('channel') === 'LANDING_ASSISTANT' ? searchParams.get('channel') as ConversationChannel : 'ALL');
    void loadThreads(searchParams.get('q') ?? '');
  }, [searchParams]);

  useEffect(() => {
    if (selectedThreadId) {
      void loadThread(selectedThreadId);
    } else {
      setDetail(null);
      setMessages([]);
      setLoadingDetail(false);
      setRefreshingDetail(false);
    }
  }, [selectedThreadId]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'hidden') {
        return;
      }

      void loadThreads(searchParams.get('q') ?? '', { background: true });
      if (selectedThreadId) {
        void loadThread(selectedThreadId, { background: true });
      }
    }, INBOX_REFRESH_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [searchParams, selectedThreadId]);

  useEffect(() => {
    setShowMobileContext(false);
  }, [selectedThreadId]);

  useEffect(() => {
    const pendingBehavior = pendingScrollBehaviorRef.current;
    if (pendingBehavior && messages.length > 0) {
      pendingScrollBehaviorRef.current = null;
      requestAnimationFrame(() => scrollTimelineToBottom(pendingBehavior));
    }
  }, [messages]);

  const selectedThread = useMemo(
    () => threads.find((thread) => thread.id === selectedThreadId) ?? null,
    [selectedThreadId, threads],
  );

  const filteredThreads = useMemo(() => {
    const byChannel = channelFilter === 'ALL'
      ? threads
      : threads.filter((thread) => thread.channel === channelFilter);

    const byTab = byChannel.filter((thread) => {
      if (activeTab === 'TODAS') {
        return true;
      }

      if (activeTab === 'ATENCION') {
        return thread.mode === 'HANDOFF_REQUESTED'
          || thread.mode === 'HUMAN_ACTIVE'
          || thread.mode === 'ERROR_RECOVERABLE'
          || (thread.unreadCount ?? 0) > 0;
      }

      return thread.mode === 'BOT_ACTIVE'
        || thread.mode === 'WAITING_USER'
        || thread.mode === 'RESOLVED';
    });

    return [...byTab].sort((left, right) => {
      const priority = (mode: ConversationMode) => {
        switch (mode) {
          case 'HANDOFF_REQUESTED':
            return 0;
          case 'HUMAN_ACTIVE':
            return 1;
          case 'ERROR_RECOVERABLE':
            return 2;
          case 'WAITING_USER':
            return 3;
          case 'BOT_ACTIVE':
            return 4;
          case 'RESOLVED':
          default:
            return 5;
        }
      };

      const delta = priority(left.mode) - priority(right.mode);
      if (delta !== 0) {
        return delta;
      }

      return (right.lastMessageAt ?? '').localeCompare(left.lastMessageAt ?? '');
    });
  }, [activeTab, channelFilter, threads]);

  const threadCounts = useMemo(() => {
    const byChannel = channelFilter === 'ALL'
      ? threads
      : threads.filter((thread) => thread.channel === channelFilter);

    return {
      ATENCION: byChannel.filter((thread) => thread.mode === 'HANDOFF_REQUESTED' || thread.mode === 'HUMAN_ACTIVE' || thread.mode === 'ERROR_RECOVERABLE' || (thread.unreadCount ?? 0) > 0).length,
      AUTOMATICAS: byChannel.filter((thread) => thread.mode === 'BOT_ACTIVE' || thread.mode === 'WAITING_USER' || thread.mode === 'RESOLVED').length,
      TODAS: byChannel.length,
    };
  }, [channelFilter, threads]);

  async function handleRefresh() {
    await loadThreads(searchParams.get('q') ?? '', { background: true });
    if (selectedThreadId) {
      await loadThread(selectedThreadId, { background: true });
    }
  }

  async function handleSendMessage() {
    if (!selectedThreadId || !composerText.trim()) {
      return;
    }

    setSending(true);
    setError(null);
    try {
      await api.post(`/me/conversations/${selectedThreadId}/messages`, {
        text: composerText.trim(),
      });
      setComposerText('');
      pushToast({
        severity: 'success',
        title: 'Mensaje enviado',
        message: detail?.thread.channel === 'LANDING_ASSISTANT'
          ? 'La respuesta quedó disponible en el asistente de la landing.'
          : 'La respuesta salió por el WhatsApp del negocio y quedó guardada en la conversación.',
      });
      await loadThreads(searchParams.get('q') ?? '', { background: true });
      await loadThread(selectedThreadId, { background: true });
      pendingScrollBehaviorRef.current = 'smooth';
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

  async function handleTakeConversation() {
    if (!selectedThreadId) {
      return;
    }

    await api.post(`/me/conversations/${selectedThreadId}/take`);
    await handleRefresh();
  }

  async function handleResolveConversation() {
    if (!selectedThreadId) {
      return;
    }

    await api.post(`/me/conversations/${selectedThreadId}/resolve`);
    await handleRefresh();
  }

  async function handleReturnToBot() {
    if (!selectedThreadId) {
      return;
    }

    await api.post(`/me/conversations/${selectedThreadId}/return-to-bot`);
    await handleRefresh();
  }

  function openUnknownResolution(delivery: ConversationDelivery, message: ThreadMessage) {
    setUnknownDelivery({ delivery, message });
    setUnknownDecision(null);
    setUnknownReason('');
  }

  function closeUnknownResolution() {
    setUnknownDelivery(null);
    setUnknownDecision(null);
    setUnknownReason('');
  }

  async function confirmUnknownResolution() {
    if (!selectedThreadId || !unknownDelivery || !unknownDecision || unknownReason.trim().length < 2) return;
    setResolvingUnknown(true);
    setError(null);
    try {
      await api.post(`/me/conversations/${selectedThreadId}/deliveries/${unknownDelivery.delivery.id}/resolve-unknown`, {
        decision: unknownDecision,
        reason: unknownReason.trim(),
      });
      pushToast({
        severity: 'success',
        title: unknownDecision === 'MARK_SENT' ? 'Entrega marcada manualmente' : unknownDecision === 'RETRY' ? 'Reintento autorizado' : 'Entrega descartada',
        message: unknownDecision === 'MARK_SENT'
          ? 'La decisión queda auditada; no confirma retrospectivamente al proveedor.'
          : unknownDecision === 'RETRY'
            ? 'La entrega vuelve a ser elegible. Puede producirse un mensaje duplicado.'
            : 'La entrega queda en el historial y no volverá a enviarse.',
      });
      closeUnknownResolution();
      await handleRefresh();
    } catch (resolutionError) {
      const message = humanizeApiError(resolutionError, { fallback: 'La entrega ya cambió o no está disponible para resolver.' });
      setError(message);
      pushToast({ severity: 'error', title: 'No se aplicó la decisión', message: 'Otro operador o el reconciliador pudo haber actualizado esta entrega. Refrescamos la conversación.' });
      await handleRefresh();
      closeUnknownResolution();
    } finally {
      setResolvingUnknown(false);
    }
  }

  const turnoHref = buildTurnoHref(detail);
  const hasThreadList = threads.length > 0;
  const activeThreadMatchesDetail = detail?.thread.id === selectedThreadId;
  const shouldShowDetailLoading = loadingDetail && !activeThreadMatchesDetail;
  const shouldShowDetailEmpty = !shouldShowDetailLoading && selectedThreadId.length === 0;
  const unknownDeliveries = messages.flatMap((message) => (message.deliveries ?? [])
    .filter((delivery) => delivery.status === 'UNKNOWN')
    .map((delivery) => ({ delivery, message })));

  return (
    <div className="space-y-4">
      <section className="rounded-[1.75rem] border border-stone-200 bg-white/90 p-5 shadow-[0_20px_60px_rgba(28,20,12,0.06)]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold text-ink">Conversaciones</h1>
            <p className="mt-1 text-sm text-stone-600">Chats, asistente y atención del negocio.</p>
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
            <div className="mb-3 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Vista</span>
                <select
                  value={activeTab}
                  onChange={(event) => {
                    const nextParams = new URLSearchParams(searchParams);
                    nextParams.set('tab', event.target.value);
                    setSearchParams(nextParams, { replace: true });
                  }}
                  className="w-full rounded-2xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm font-medium text-ink outline-none transition focus:border-copper"
                >
                  <option value="ATENCION">Atención {threadCounts.ATENCION}</option>
                  <option value="AUTOMATICAS">Automáticas {threadCounts.AUTOMATICAS}</option>
                  <option value="TODAS">Todas {threadCounts.TODAS}</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Canal</span>
                <select
                  value={channelFilter}
                  onChange={(event) => {
                    const nextParams = new URLSearchParams(searchParams);
                    if (event.target.value === 'ALL') {
                      nextParams.delete('channel');
                    } else {
                      nextParams.set('channel', event.target.value);
                    }
                    setSearchParams(nextParams, { replace: true });
                  }}
                  className="w-full rounded-2xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm font-medium text-ink outline-none transition focus:border-copper"
                >
                  <option value="ALL">Todos</option>
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="LANDING_ASSISTANT">Asistente</option>
                </select>
              </label>
            </div>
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
                placeholder="Buscar cliente, teléfono o mensaje"
                className="w-full rounded-2xl border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm text-ink outline-none transition focus:border-copper"
              />
            </label>
          </div>

          <div className="max-h-[72vh] overflow-y-auto p-2.5">
            {loadingThreads && !hasThreadList ? (
              <div className="rounded-[1.25rem] border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">
                Cargando conversaciones...
              </div>
            ) : null}

            {!loadingThreads && filteredThreads.length === 0 ? (
              <div className="rounded-[1.25rem] border border-dashed border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-500">
                No encontramos conversaciones para este filtro.
              </div>
            ) : null}

            <div className="space-y-2">
              {filteredThreads.map((thread) => {
                const active = thread.id === selectedThreadId;
                const statusBadge = resolveThreadStatusBadge({
                  pendingHuman: thread.pendingHuman,
                  unreadCount: thread.unreadCount,
                  sessionState: detail?.thread.id === thread.id ? detail.context.bookingSession?.state : null,
                });
                const modeBadge = resolveOperationalBadge(thread);
                const appointmentStatusLabel = thread.appointmentSummary ? resolveAppointmentStatusLabel(thread.appointmentSummary.appointmentStatus) : null;
                const appointmentStatusTone = thread.appointmentSummary ? resolveAppointmentStatusTone(thread.appointmentSummary.appointmentStatus) : null;
                const cardDisplayName = thread.appointmentSummary?.customerName || thread.displayName || thread.participantPhone || 'Visitante landing';
                const cardPhone = thread.appointmentSummary?.customerPhone || thread.participantPhone || thread.participantNormalizedPhone || '';

                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      const nextParams = new URLSearchParams(searchParams);
                      nextParams.set('thread', thread.id);
                      setSearchParams(nextParams);
                    }}
                    className={`${active
                      ? 'w-full rounded-[1.1rem] border border-copper bg-copper/10 px-3 py-2.5 text-left shadow-[0_12px_30px_rgba(183,107,53,0.10)]'
                      : 'w-full rounded-[1.1rem] border border-stone-200 bg-white px-3 py-2.5 text-left transition hover:border-stone-300 hover:bg-stone-50'} border-l-4 ${resolveChannelAccent(thread.channel)}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-stone-200 bg-stone-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-700">{resolveChannelLabel(thread.channel)}</span>
                          <p className="truncate text-sm font-semibold text-ink">{cardDisplayName}</p>
                        </div>
                        <p className="mt-1 truncate text-xs text-stone-500">{resolveThreadPreview(thread)}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                          <span>{formatCompactTime(thread.lastMessageAt) || 'Sin hora'}</span>
                          {thread.appointmentSummary
                            ? <span>Turno asociado</span>
                            : <span>{detail?.thread.id === thread.id ? resolveThreadOperationalLink(detail) : 'Sin turno'}</span>}
                          {appointmentStatusLabel ? (
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${appointmentStatusTone}`}>
                              {appointmentStatusLabel}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap justify-end gap-1">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${modeBadge.className}`}>
                          {modeBadge.label}
                        </span>
                        {!thread.appointmentSummary ? (
                          <>
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${resolveResolutionTone(thread.resolutionStatus)}`}>
                              {resolveResolutionLabel(thread.resolutionStatus)}
                            </span>
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${statusBadge.className}`}>
                              {statusBadge.label}
                            </span>
                          </>
                        ) : null}
                      </div>
                    </div>
                    {cardPhone ? (
                      <p className="mt-2 truncate text-[11px] text-stone-500">{cardPhone}</p>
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
              <div className="relative min-w-0 pr-24">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-copper">Conversación activa</p>
                <h2 className="mt-1 font-display text-xl text-ink">{selectedThread?.displayName || selectedThread?.participantPhone || 'Seleccioná una conversación'}</h2>
                <p className="mt-1 text-xs text-stone-500">{selectedThread?.participantPhone || selectedThread?.participantNormalizedPhone || 'El historial aparecerá acá.'}</p>
                {detail?.context.turno ? (
                  <p className="mt-2 text-xs font-medium text-stone-600">
                    Turno confirmado · {detail.context.turno.servicio.nombre} · {formatRelativeRequestMoment(`${detail.context.turno.fecha.slice(0, 10)}T${detail.context.turno.horaInicio}:00.000Z`)}
                  </p>
                ) : null}
                {refreshingDetail ? (
                  <span className="pointer-events-none absolute right-0 top-0 z-10 rounded-full border border-stone-200 bg-white/92 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500 shadow-sm backdrop-blur">
                    Actualizando
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                {selectedThread ? (
                  <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-stone-700">
                    {resolveChannelLabel(selectedThread.channel)}
                  </span>
                ) : null}
                {detail?.context.bookingSession ? (
                  <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-stone-700">
                    {resolveSessionLabel(detail.context.bookingSession.state)}
                  </span>
                ) : null}
                {detail ? (
                  <>
                    {detail.thread.mode === 'HANDOFF_REQUESTED' ? (
                      <button type="button" onClick={() => void handleTakeConversation()} className="rounded-full border border-copper/40 bg-copper/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-copper">
                        Tomar conversación
                      </button>
                    ) : null}
                    {detail.thread.mode === 'HUMAN_ACTIVE' ? (
                      <>
                        <button type="button" onClick={() => void handleResolveConversation()} className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-800">
                          Marcar resuelta
                        </button>
                        <button type="button" onClick={() => void handleReturnToBot()} className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-stone-700">
                          Volver al asistente
                        </button>
                      </>
                    ) : null}
                  </>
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
            {unknownDeliveries.length > 0 ? (
              <div className="mx-4 mt-4 rounded-[1.25rem] border border-violet-200 bg-violet-50 p-3 text-sm text-violet-950 sm:mx-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">Hay {unknownDeliveries.length === 1 ? 'una entrega con estado incierto' : `${unknownDeliveries.length} entregas con estado incierto`}.</p>
                    <p className="mt-1 text-xs text-violet-900">No sabemos si el proveedor envió el mensaje. Revisá cada entrega antes de decidir.</p>
                  </div>
                  <button type="button" onClick={() => openUnknownResolution(unknownDeliveries[0]!.delivery, unknownDeliveries[0]!.message)} className="rounded-xl border border-violet-300 bg-white px-3 py-2 text-xs font-semibold text-violet-950">
                    Resolver entrega
                  </button>
                </div>
              </div>
            ) : null}
            <div ref={timelineRef} className="flex-1 space-y-2 overflow-y-auto bg-[linear-gradient(180deg,#faf7f2_0%,#ffffff_20%)] px-4 py-4 pb-28 sm:px-5">
              {shouldShowDetailLoading ? (
                <div className="rounded-[1.25rem] border border-dashed border-stone-200 bg-white/80 p-6 text-center text-sm text-stone-500">
                  Cargando historial...
                </div>
              ) : null}

              {shouldShowDetailEmpty ? (
                <div className="rounded-[1.25rem] border border-dashed border-stone-200 bg-white/80 p-6 text-center text-sm text-stone-500">
                  Seleccioná una conversación para ver el historial y responder.
                </div>
              ) : null}

              {!shouldShowDetailLoading ? messages.map((message) => {
                const outbound = message.direction === 'OUTBOUND';
                const renderedText = resolveRenderedMessageText(message);
                const isAutomaticFallback = renderedText === 'Mensaje automático registrado';
                const actorLabel = resolveMessageActorLabel(message, detail?.thread.channel ?? selectedThread?.channel ?? null);

                return (
                  <div key={message.id} className={outbound ? 'flex justify-end' : 'flex justify-start'}>
                    <article className={outbound
                      ? 'max-w-[82%] rounded-[1.25rem] rounded-br-md bg-ink px-3 py-2.5 text-sm text-white shadow-[0_12px_28px_rgba(28,20,12,0.16)]'
                      : 'max-w-[82%] rounded-[1.25rem] rounded-bl-md border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-800 shadow-[0_12px_28px_rgba(28,20,12,0.06)]'}
                    >
                      <p className={isAutomaticFallback ? 'text-xs text-stone-400' : 'whitespace-pre-wrap leading-5'}>{renderedText}</p>
                      <div className={outbound ? 'mt-1.5 text-[10px] text-white/70' : 'mt-1.5 text-[10px] text-stone-500'}>
                        {actorLabel} · {formatAbsoluteDate(message.createdAt)}
                      </div>
                      {(message.deliveries ?? []).map((delivery) => {
                        const status = resolveDeliveryStatus(delivery.status);
                        return (
                          <div key={delivery.id} className={outbound ? 'mt-2 border-t border-white/15 pt-2 text-white/80' : 'mt-2 border-t border-stone-200 pt-2 text-stone-600'}>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${status.className}`}>{status.label}</span>
                              <span className="text-[10px]">{delivery.provider} · {delivery.recipientMasked} · {delivery.attemptCount} intento{delivery.attemptCount === 1 ? '' : 's'}</span>
                            </div>
                            {delivery.status === 'UNKNOWN' ? (
                              <>
                                <p className="mt-1 text-[11px]">{delivery.lastError || 'No se pudo confirmar el resultado del proveedor.'}</p>
                                <button type="button" onClick={() => openUnknownResolution(delivery, message)} className="mt-2 rounded-lg border border-violet-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-violet-950">
                                  Resolver entrega
                                </button>
                              </>
                            ) : null}
                          </div>
                        );
                      })}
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
                    placeholder={detail?.thread.channel === 'LANDING_ASSISTANT' ? 'Responder en el asistente de landing...' : 'Responder por WhatsApp...'}
                    disabled={detail?.thread.mode === 'BOT_ACTIVE' || detail?.thread.mode === 'HANDOFF_REQUESTED' || detail?.thread.mode === 'RESOLVED'}
                    className="h-10 w-full min-w-0 bg-transparent px-2 text-sm text-ink outline-none"
                    aria-label={detail?.thread.channel === 'LANDING_ASSISTANT' ? 'Responder en el asistente de landing' : 'Responder por WhatsApp'}
                  />
                  <button
                    type="button"
                    disabled={!selectedThreadId || !composerText.trim() || sending || detail?.thread.mode === 'BOT_ACTIVE' || detail?.thread.mode === 'HANDOFF_REQUESTED' || detail?.thread.mode === 'RESOLVED'}
                    onClick={() => void handleSendMessage()}
                    className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-ink px-3.5 text-sm font-semibold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Send size={15} aria-hidden="true" />
                    {sending ? 'Enviando...' : 'Responder'}
                  </button>
                </div>
                {!composerText.trim() ? (
                  <p className="mt-2 px-2 text-[11px] text-stone-500">
                    {detail?.thread.channel === 'LANDING_ASSISTANT'
                      ? 'Las respuestas del staff aparecen dentro del widget público, sin usar WhatsApp Cloud API.'
                      : 'Se envía por el canal ACCOUNT del negocio, sin fallback PLATFORM.'}
                  </p>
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

      {unknownDelivery ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/40 p-3 sm:items-center sm:justify-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="unknown-delivery-title">
          <div className="w-full max-w-lg rounded-[1.5rem] border border-stone-200 bg-white p-5 shadow-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-700">Entrega WAHA</p>
            <h3 id="unknown-delivery-title" className="mt-1 font-display text-xl text-ink">Resolver estado incierto</h3>
            <p className="mt-2 text-sm text-stone-700">TurnoGestor no puede demostrar si el proveedor recibió o envió este mensaje.</p>
            <dl className="mt-4 grid gap-2 rounded-xl bg-stone-50 p-3 text-xs text-stone-700 sm:grid-cols-2">
              <div><dt className="text-stone-500">Mensaje</dt><dd className="mt-0.5 font-medium text-ink">{resolveRenderedMessageText(unknownDelivery.message).slice(0, 180)}</dd></div>
              <div><dt className="text-stone-500">Destino</dt><dd className="mt-0.5 font-medium text-ink">{unknownDelivery.delivery.recipientMasked}</dd></div>
              <div><dt className="text-stone-500">Provider / conexión</dt><dd className="mt-0.5 font-medium text-ink">{unknownDelivery.delivery.provider} · {detail?.context.channel?.displayPhoneNumber || 'Canal ACCOUNT'}</dd></div>
              <div><dt className="text-stone-500">Intentos / última actualización</dt><dd className="mt-0.5 font-medium text-ink">{unknownDelivery.delivery.attemptCount} · {formatAbsoluteDate(unknownDelivery.delivery.updatedAt)}</dd></div>
              <div className="sm:col-span-2"><dt className="text-stone-500">Motivo</dt><dd className="mt-0.5 font-medium text-ink">{unknownDelivery.delivery.lastError || 'Resultado del transporte no confirmado'}</dd></div>
            </dl>

            <fieldset className="mt-4 space-y-2">
              <legend className="text-sm font-semibold text-ink">Decisión manual</legend>
              {([
                ['MARK_SENT', 'Marcar como enviado', 'Registra que considerás enviado el mensaje. No confirma retrospectivamente al proveedor.'],
                ['RETRY', 'Reintentar envío', 'El mensaje puede haber sido enviado aunque TurnoGestor no haya podido confirmarlo. Reintentar podría enviar un duplicado.'],
                ['DISCARD', 'Descartar envío', 'Conserva el historial y evita nuevos reintentos automáticos para esta entrega.'],
              ] as const).map(([decision, title, description]) => (
                <label key={decision} className={`block cursor-pointer rounded-xl border p-3 text-sm ${unknownDecision === decision ? 'border-violet-400 bg-violet-50' : 'border-stone-200 bg-white'}`}>
                  <input type="radio" name="unknown-delivery-decision" value={decision} checked={unknownDecision === decision} onChange={() => setUnknownDecision(decision)} className="mr-2" />
                  <span className="font-semibold text-ink">{title}</span>
                  <span className="mt-1 block text-xs text-stone-600">{description}</span>
                </label>
              ))}
            </fieldset>
            <label className="mt-4 block text-sm font-semibold text-ink">
              Motivo de la decisión
              <textarea value={unknownReason} onChange={(event) => setUnknownReason(event.target.value)} maxLength={500} rows={3} placeholder="Ej.: confirmado manualmente con el cliente" className="mt-2 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-normal outline-none focus:border-violet-500" />
            </label>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" disabled={resolvingUnknown} onClick={closeUnknownResolution} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 disabled:opacity-60">Cancelar</button>
              <button type="button" disabled={resolvingUnknown || !unknownDecision || unknownReason.trim().length < 2} onClick={() => void confirmUnknownResolution()} className="rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60">
                {resolvingUnknown ? 'Guardando...' : 'Confirmar decisión'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
