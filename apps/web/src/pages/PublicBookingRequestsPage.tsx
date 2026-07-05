import axios from 'axios';
import { DEFAULT_BUSINESS_TIME_ZONE, formatUtcDateInputValue, formatUtcTimeInputValue, normalizeWhatsappPhone } from '@barberos/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AppointmentsBoard } from '../features/appointments/components/AppointmentsBoard';
import { useAppointmentsBoard, type AppointmentRecord } from '../features/appointments/hooks/useAppointmentsBoard';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { humanizeApiError } from '../lib/humanizeApiError';
import { useNotifications } from '../lib/notifications';
import { canAccessPermission } from '../lib/permissions';
import { MobileEditActionBar } from '../shared/components/mobile/MobileEditActionBar';
import { useIsMobileLayout } from '../shared/hooks/useIsMobileLayout';
import { useMobileOperationalChrome } from '../shared/mobile/MobileOperationalChromeContext';

type PublicBookingRequestStatus = 'PENDING' | 'WAITING_WHATSAPP_CONFIRMATION' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';
type PublicBookingRequestFilter = 'ACTIVE' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED' | 'ALL';

type PublicBookingRequestRow = {
  id: string;
  appointmentGridIntervalMinutes?: number | null;
  approvedTurnoId?: string | null;
  whatsappThreadId?: string | null;
  publicRef?: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  publicLastEmailSentAt?: string | null;
  requestedStartsAt: string;
  requestedEndsAt: string;
  requestedDateLocal?: string;
  requestedStartTimeLocal?: string;
  requestedEndTimeLocal?: string;
  timezone?: string;
  message?: string | null;
  status: PublicBookingRequestStatus;
  whatsappHandoffStatus?: string | null;
  customerCancelledAt?: string | null;
  customerChangeRequestedAt?: string | null;
  customerChangeRequestMessage?: string | null;
  barber?: { id: string; nombre: string; apellido: string } | null;
  service: { id: string; nombre: string; duracionMinutos: number; precio: number };
  sucursal: { id: string; nombre: string };
};

type PublicBookingRequestDetail = PublicBookingRequestRow & {
  customer?: { id: string; nombre: string; apellido: string; telefono: string; email?: string | null } | null;
  updateWarning?: string | null;
  updateEmailDelivery?: {
    attempted: boolean;
    sent: boolean;
    error?: string | null;
    from?: string | null;
    replyTo?: string | null;
  } | null;
  notification?: {
    whatsappUrl: string | null;
    emailUrl: string | null;
    subject?: string;
    messageText: string;
    portalUrl?: string | null;
    replyToEmail?: string | null;
    replyToConfigured?: boolean;
  } | null;
};

type PublicBookingNotifyResponse = {
  ok: boolean;
  channel: 'whatsapp' | 'email';
  sent: boolean;
  message?: string;
  messageId?: string | null;
  error?: string | null;
  from?: string | null;
  replyTo?: string | null;
  notification: {
    whatsappUrl: string | null;
    emailUrl: string | null;
    subject?: string;
    messageText: string;
    portalUrl?: string | null;
    replyToEmail?: string | null;
    replyToConfigured?: boolean;
  };
};

type PublicBookingApproveResponse = {
  ok: boolean;
  turnoId: string;
  turnSave?: {
    success: boolean;
    message: string;
  };
};

type RequestFormState = {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  requestedDate: string;
  horaInicio: string;
  horaFin: string;
  barberId: string;
  serviceId: string;
  message: string;
};

type OverlapResponse = {
  message: string;
  canForce: boolean;
  overlapPolicy: 'BLOCK' | 'WARN' | 'ALLOW';
  conflicts?: Array<{
    id: string;
    horaInicio: string;
    horaFin: string;
    cliente?: string;
    servicio: string;
    estado: string;
  }>;
};

const statusOptions: Array<{ value: PublicBookingRequestFilter; label: string }> = [
  { value: 'ACTIVE', label: 'Pendientes' },
  { value: 'APPROVED', label: 'Aprobadas' },
  { value: 'REJECTED', label: 'Rechazadas' },
  { value: 'CANCELLED', label: 'Canceladas' },
  { value: 'EXPIRED', label: 'Expiradas' },
  { value: 'ALL', label: 'Todas' },
];

function formatRequestFilterTitle(filter: PublicBookingRequestFilter) {
  switch (filter) {
    case 'ACTIVE':
      return 'Solicitudes pendientes';
    case 'APPROVED':
      return 'Solicitudes aprobadas';
    case 'REJECTED':
      return 'Solicitudes rechazadas';
    case 'CANCELLED':
      return 'Solicitudes canceladas';
    case 'EXPIRED':
      return 'Solicitudes expiradas';
    case 'ALL':
      return 'Todas las solicitudes';
    default:
      return 'Solicitudes';
  }
}

function formatRequestStatus(status: PublicBookingRequestStatus) {
  switch (status) {
    case 'PENDING':
      return 'Pendiente';
    case 'WAITING_WHATSAPP_CONFIRMATION':
      return 'Esperando WhatsApp';
    case 'APPROVED':
      return 'Aprobada';
    case 'REJECTED':
      return 'Rechazada';
    case 'CANCELLED':
      return 'Cancelada';
    case 'EXPIRED':
      return 'Expirada';
    default:
      return status;
  }
}

function resolveOperationalStatus(request: Pick<PublicBookingRequestRow, 'status' | 'customerCancelledAt'>) {
  if (request.customerCancelledAt && request.status !== 'CANCELLED') {
    return {
      label: 'Cancelación solicitada',
      className: 'border-amber-200 bg-amber-50 text-amber-900',
    };
  }

  if (request.status === 'WAITING_WHATSAPP_CONFIRMATION') {
    return {
      label: 'Pendiente',
      className: statusClasses('PENDING'),
    };
  }

  return {
    label: formatRequestStatus(request.status),
    className: statusClasses(request.status),
  };
}

function resolveEmailCommunicationLabel(request: Pick<PublicBookingRequestRow, 'customerEmail' | 'publicLastEmailSentAt'>) {
  if (!request.customerEmail) {
    return 'Sin email';
  }

  if (request.publicLastEmailSentAt) {
    return `Último envío ${formatRequestDateTimeDisplay(request.publicLastEmailSentAt)}`;
  }

  return 'Pendiente';
}

function resolveWhatsappCommunicationLabel(request: Pick<PublicBookingRequestRow, 'customerPhone' | 'status' | 'whatsappHandoffStatus'>) {
  if (!normalizeWhatsappPhone(request.customerPhone)) {
    return 'Sin WhatsApp';
  }

  if (request.status === 'WAITING_WHATSAPP_CONFIRMATION' || request.whatsappHandoffStatus === 'WAITING') {
    return 'Pendiente';
  }

  return 'Disponible';
}

function buildWhatsAppConversationHref(request: Pick<PublicBookingRequestRow, 'whatsappThreadId' | 'customerName' | 'customerPhone'>) {
  if (request.whatsappThreadId) {
    return `/app/whatsapp?thread=${encodeURIComponent(request.whatsappThreadId)}`;
  }

  const fallbackSearch = request.customerPhone?.trim() || request.customerName.trim();
  if (!fallbackSearch) {
    return null;
  }

  return `/app/whatsapp?q=${encodeURIComponent(fallbackSearch)}`;
}

function statusClasses(status: PublicBookingRequestStatus) {
  switch (status) {
    case 'PENDING':
      return 'border-amber-200 bg-amber-50 text-amber-900';
    case 'WAITING_WHATSAPP_CONFIRMATION':
      return 'border-sky-200 bg-sky-50 text-sky-900';
    case 'APPROVED':
      return 'border-emerald-200 bg-emerald-50 text-emerald-900';
    case 'REJECTED':
      return 'border-red-200 bg-red-50 text-red-900';
    case 'CANCELLED':
      return 'border-stone-200 bg-stone-100 text-stone-700';
    case 'EXPIRED':
      return 'border-slate-200 bg-slate-100 text-slate-700';
    default:
      return 'border-stone-200 bg-stone-50 text-stone-700';
  }
}

function padDatePart(value: number) {
  return String(value).padStart(2, '0');
}

export function formatLocalDateInput(dateLike: string | Date) {
  return formatUtcDateInputValue(dateLike);
}

export function formatLocalTimeInput(dateLike: string | Date) {
  return formatUtcTimeInputValue(dateLike);
}

function formatRequestDateDisplay(dateLike: string | Date) {
  const [year, month, day] = formatUtcDateInputValue(dateLike).split('-');
  return `${day}/${month}/${year}`;
}

function formatRequestDateTimeDisplay(dateLike: string | Date) {
  return `${formatRequestDateDisplay(dateLike)} ${formatUtcTimeInputValue(dateLike)}`;
}

function buildFormState(request: PublicBookingRequestDetail | null): RequestFormState {
  if (!request) {
    return {
      customerName: '',
      customerPhone: '',
      customerEmail: '',
      requestedDate: '',
      horaInicio: '09:00',
      horaFin: '09:30',
      barberId: '',
      serviceId: '',
      message: '',
    };
  }

  return {
    customerName: request.customerName,
    customerPhone: request.customerPhone,
    customerEmail: request.customerEmail ?? '',
    requestedDate: request.requestedDateLocal ?? formatLocalDateInput(request.requestedStartsAt),
    horaInicio: request.requestedStartTimeLocal ?? formatLocalTimeInput(request.requestedStartsAt),
    horaFin: request.requestedEndTimeLocal ?? formatLocalTimeInput(request.requestedEndsAt),
    barberId: request.barber?.id ?? '',
    serviceId: request.service.id,
    message: request.message ?? '',
  };
}

function toMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function normalizeAppointmentGridIntervalMinutes(value: number | null | undefined) {
  return Number.isFinite(value) && Number(value) > 0 ? Number(value) : 15;
}

function formatTimeOption(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function buildTimeOptions(intervalMinutes: number, currentValues: string[]) {
  const safeInterval = normalizeAppointmentGridIntervalMinutes(intervalMinutes);
  const options = new Set<string>();

  for (let minutes = 0; minutes < 24 * 60; minutes += safeInterval) {
    options.add(formatTimeOption(minutes));
  }

  for (const value of currentValues) {
    if (typeof value === 'string' && /^\d{2}:\d{2}$/.test(value)) {
      options.add(value);
    }
  }

  return [...options].sort((left, right) => toMinutes(left) - toMinutes(right));
}

function extractRequestedServicesSummary(message: string, primaryServiceName: string) {
  const marker = 'Servicios seleccionados:';
  const markerIndex = message.indexOf(marker);

  if (markerIndex === -1) {
    return [primaryServiceName];
  }

  const summary = message.slice(markerIndex + marker.length).trim();
  const normalized = summary.endsWith('.') ? summary.slice(0, -1) : summary;
  const values = normalized.split(',').map((item) => item.trim()).filter(Boolean);

  return values.length ? values : [primaryServiceName];
}

function stripRequestedServicesSummary(message: string) {
  const marker = 'Servicios seleccionados:';
  const markerIndex = message.indexOf(marker);
  if (markerIndex === -1) {
    return message.trim();
  }

  return message.slice(0, markerIndex).trim();
}

function mergeMessageWithRequestedServices(messageBody: string, services: string[]) {
  const trimmedBody = messageBody.trim();
  const servicesSummary = services.length ? `Servicios seleccionados: ${services.join(', ')}.` : '';

  if (trimmedBody && servicesSummary) {
    return `${trimmedBody}\n\n${servicesSummary}`;
  }

  return trimmedBody || servicesSummary;
}

function humanizePublicBookingRequestError(error: unknown, fallback: string) {
  if (axios.isAxiosError(error)) {
    const backendMessage = typeof error.response?.data === 'object' && error.response?.data && 'message' in error.response.data
      ? String(error.response.data.message ?? '').trim()
      : '';

    if (backendMessage) {
      return backendMessage;
    }
  }

  return humanizeApiError(error, { fallback });
}

export function PublicBookingRequestsPage() {
  const { account, activeBarberiaId, activeSucursalId, allSucursales, impersonation, sucursales, effectiveRole, loading: authLoading } = useAuth();
  const isMobileLayout = useIsMobileLayout();
  const { markEntityAsRead } = useNotifications();
  const boardContainerRef = useRef<HTMLDivElement | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [requests, setRequests] = useState<PublicBookingRequestRow[]>([]);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [selectedRequest, setSelectedRequest] = useState<PublicBookingRequestDetail | null>(null);
  const [requestForm, setRequestForm] = useState<RequestFormState>(buildFormState(null));
  const [isEditingRequest, setIsEditingRequest] = useState(false);
  const [statusFilter, setStatusFilter] = useState<PublicBookingRequestFilter>('ACTIVE');
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftStatusFilter, setDraftStatusFilter] = useState<PublicBookingRequestFilter>('ACTIVE');
  const [draftSearch, setDraftSearch] = useState('');
  const [draftDateFilter, setDraftDateFilter] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [savingRequest, setSavingRequest] = useState(false);
  const [processingAction, setProcessingAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [overlapWarning, setOverlapWarning] = useState<OverlapResponse | null>(null);
  const [agendaRefreshPending, setAgendaRefreshPending] = useState(false);
  const agenda = useAppointmentsBoard({ sucursalIdOverride: selectedRequest?.sucursal.id ?? null });

  const activeBranch = useMemo(
    () => allSucursales
      ? { id: '__all__', nombre: 'Todas las sucursales', activa: true }
      : sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null,
    [activeSucursalId, allSucursales, sucursales],
  );
  const canManagePublicBookingSettings = canAccessPermission(effectiveRole, 'settings');
  const requestedRequestId = searchParams.get('requestId');
  const mobileDetailMode = isMobileLayout && Boolean(selectedRequestId);
  const mobileFiltersActiveCount = (statusFilter !== 'ACTIVE' ? 1 : 0) + (search.trim() ? 1 : 0) + (dateFilter ? 1 : 0);
  const isRequestsContextReady = !authLoading
    && Boolean(activeBarberiaId)
    && (allSucursales || sucursales.length === 0 || Boolean(activeSucursalId));
  const openRequest = useCallback((requestId: string) => {
    setSelectedRequestId(requestId);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set('requestId', requestId);
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  useMobileOperationalChrome(useMemo(() => {
    if (!isMobileLayout) {
      return null;
    }

    return {
      title: mobileDetailMode ? 'Solicitud' : 'Solicitudes',
      actions: mobileDetailMode ? undefined : (
        <button type="button" className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white" onClick={() => {
          setDraftStatusFilter(statusFilter);
          setDraftSearch(search);
          setDraftDateFilter(dateFilter);
          setFiltersOpen(true);
        }}>
          Filtros{mobileFiltersActiveCount ? ` (${mobileFiltersActiveCount})` : ''}
        </button>
      ),
      filtersSheet: mobileDetailMode ? null : {
        open: filtersOpen,
        title: 'Filtros de solicitudes',
        description: 'Refiná la bandeja por texto, estado y fecha antes de abrir un caso.',
        content: (
          <div className="space-y-4">
            <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Buscar</span>
              <input
                type="search"
                className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none"
                placeholder="Cliente, teléfono, servicio, barbero o sucursal"
                value={draftSearch}
                onChange={(event) => setDraftSearch(event.target.value)}
              />
            </label>

            <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Estado</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {statusOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`rounded-full px-3 py-2 text-xs font-semibold ${draftStatusFilter === option.value ? 'bg-ink text-white' : 'border border-stone-200 bg-white text-stone-700'}`}
                    onClick={() => setDraftStatusFilter(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Fecha</span>
              <input type="date" className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none" value={draftDateFilter} onChange={(event) => setDraftDateFilter(event.target.value)} />
            </label>
          </div>
        ),
        activeCount: mobileFiltersActiveCount,
        onApply: () => {
          setStatusFilter(draftStatusFilter);
          setSearch(draftSearch);
          setDateFilter(draftDateFilter);
          setFiltersOpen(false);
        },
        onClear: () => {
          setDraftStatusFilter('ACTIVE');
          setDraftSearch('');
          setDraftDateFilter('');
        },
        onClose: () => {
          setDraftStatusFilter(statusFilter);
          setDraftSearch(search);
          setDraftDateFilter(dateFilter);
          setFiltersOpen(false);
        },
        clearDisabled: draftStatusFilter === 'ACTIVE' && !draftSearch.trim() && !draftDateFilter,
      },
    };
  }, [dateFilter, draftDateFilter, draftSearch, draftStatusFilter, filtersOpen, isMobileLayout, mobileDetailMode, mobileFiltersActiveCount, search, statusFilter]));

  const closeRequest = useCallback(() => {
    setIsEditingRequest(false);
    setSelectedRequestId(null);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('requestId');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  useEffect(() => {
    if (!filtersOpen) {
      setDraftStatusFilter(statusFilter);
      setDraftSearch(search);
      setDraftDateFilter(dateFilter);
    }
  }, [dateFilter, filtersOpen, search, statusFilter]);

  const loadRequests = useCallback(async () => {
    if (!isRequestsContextReady) {
      return;
    }

    try {
      setLoadingList(true);
      setError(null);
      const response = await api.get<PublicBookingRequestRow[]>('/public-booking-requests', {
        params: {
          status: statusFilter === 'ALL' ? undefined : statusFilter,
          date: dateFilter || undefined,
          sucursalId: allSucursales ? undefined : activeSucursalId ?? undefined,
        },
      });
      setRequests(response.data ?? []);
    } catch (loadError) {
      setError(humanizePublicBookingRequestError(loadError, 'No pudimos cargar las solicitudes públicas.'));
      setRequests([]);
    } finally {
      setLoadingList(false);
    }
  }, [activeSucursalId, allSucursales, dateFilter, isRequestsContextReady, statusFilter]);

  const loadSelectedRequestDetail = useCallback(async (requestId: string) => {
    setLoadingDetail(true);
    setError(null);

    try {
      const response = await api.get<PublicBookingRequestDetail>(`/public-booking-requests/${requestId}`);
      setSelectedRequest(response.data);
      setRequestForm(buildFormState(response.data));
      setIsEditingRequest(false);
      setOverlapWarning(null);
      setAgendaRefreshPending(true);
      return response.data;
    } catch (loadError) {
      setError(humanizePublicBookingRequestError(loadError, 'No pudimos cargar el detalle de la solicitud.'));
      setSelectedRequest(null);
      return null;
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (!isRequestsContextReady) {
      setLoadingList(true);
      setRequests([]);
      setError(null);
      return;
    }

    void loadRequests();
  }, [isRequestsContextReady, loadRequests]);

  useEffect(() => {
    if (!selectedRequestId) {
      setIsEditingRequest(false);
      setSelectedRequest(null);
      setRequestForm(buildFormState(null));
      return;
    }

    const currentSelectedRequestId = selectedRequestId;
    let cancelled = false;

    async function loadRequestDetail() {
      const detail = await loadSelectedRequestDetail(currentSelectedRequestId);
      if (cancelled && detail) {
        return;
      }
    }

    void loadRequestDetail();

    return () => {
      cancelled = true;
    };
  }, [loadSelectedRequestDetail, selectedRequestId]);

  useEffect(() => {
    if (!selectedRequest) {
      return;
    }

    const nextDate = formatLocalDateInput(selectedRequest.requestedStartsAt);
    if (agenda.selectedDate !== nextDate) {
      agenda.setSelectedDate(nextDate);
    }
  }, [agenda, selectedRequest]);

  useEffect(() => {
    if (!agendaRefreshPending || !selectedRequest) {
      return;
    }

    const nextDate = formatLocalDateInput(selectedRequest.requestedStartsAt);
    if (agenda.activeSucursalId !== selectedRequest.sucursal.id || agenda.selectedDate !== nextDate) {
      return;
    }

    let cancelled = false;

    async function refreshSyncedAgenda() {
      await agenda.refresh();
      if (!cancelled) {
        setAgendaRefreshPending(false);
      }
    }

    void refreshSyncedAgenda();

    return () => {
      cancelled = true;
    };
  }, [agenda.activeSucursalId, agenda.refresh, agenda.selectedDate, agendaRefreshPending, selectedRequest]);

  const filteredRequests = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) {
      return requests;
    }

    return requests.filter((item) => {
      const haystack = [
        item.customerName,
        item.customerPhone,
        item.customerEmail ?? '',
        item.service.nombre,
        item.sucursal.nombre,
        item.barber ? `${item.barber.nombre} ${item.barber.apellido}` : '',
      ].join(' ').toLowerCase();
      return haystack.includes(normalized);
    });
  }, [requests, search]);

  useEffect(() => {
    if (!requestedRequestId) {
      return;
    }

    if (selectedRequestId !== requestedRequestId) {
      setSelectedRequestId(requestedRequestId);
    }
  }, [requestedRequestId, requests, selectedRequestId]);

  useEffect(() => {
    if (!selectedRequestId) {
      return;
    }

    void markEntityAsRead('PUBLIC_BOOKING_REQUEST', selectedRequestId);
  }, [markEntityAsRead, selectedRequestId]);

  const detailBarberos = useMemo(() => {
    if (!selectedRequest?.barber || agenda.barberos.some((item) => item.id === selectedRequest.barber?.id)) {
      return agenda.barberos;
    }

    return [
      {
        id: selectedRequest.barber.id,
        nombre: selectedRequest.barber.nombre,
        apellido: selectedRequest.barber.apellido,
        telefono: '',
        email: null,
        fotoUrl: null,
        colorCalendario: '#000000',
        porcentajeComision: 0,
        serviceIds: requestForm.serviceId ? [requestForm.serviceId] : [],
        availability: [],
      },
      ...agenda.barberos,
    ];
  }, [agenda.barberos, requestForm.serviceId, selectedRequest]);

  const visibleBarberos = useMemo(() => {
    if (!requestForm.barberId) {
      return [];
    }

    return detailBarberos.filter((item) => item.id === requestForm.barberId);
  }, [detailBarberos, requestForm.barberId]);
  const selectedBarber = useMemo(
    () => detailBarberos.find((item) => item.id === requestForm.barberId) ?? null,
    [detailBarberos, requestForm.barberId],
  );
  const isAgendaSynced = useMemo(() => {
    if (!selectedRequest || !requestForm.requestedDate) {
      return false;
    }

    return agenda.activeSucursalId === selectedRequest.sucursal.id
      && agenda.selectedDate === requestForm.requestedDate;
  }, [agenda.activeSucursalId, agenda.selectedDate, requestForm.requestedDate, selectedRequest]);
  const availableServices = useMemo(() => {
    if (!selectedBarber) {
      return agenda.servicios;
    }

    return agenda.servicios.filter((item) => selectedBarber.serviceIds.includes(item.id));
  }, [agenda.servicios, selectedBarber]);
  const boardTurnos = useMemo<AppointmentRecord[]>(() => {
    if (!requestForm.barberId || !isAgendaSynced) {
      return [];
    }

    return agenda.turnos.filter((item) => item.barbero.id === requestForm.barberId);
  }, [agenda.turnos, isAgendaSynced, requestForm.barberId]);
  const appointmentGridIntervalMinutes = useMemo(
    () => normalizeAppointmentGridIntervalMinutes(selectedRequest?.appointmentGridIntervalMinutes),
    [selectedRequest?.appointmentGridIntervalMinutes],
  );
  const requestTimeOptions = useMemo(
    () => buildTimeOptions(appointmentGridIntervalMinutes, [requestForm.horaInicio, requestForm.horaFin]),
    [appointmentGridIntervalMinutes, requestForm.horaFin, requestForm.horaInicio],
  );

  async function handleSaveRequest() {
    if (!selectedRequestId) {
      return;
    }

    try {
      setSavingRequest(true);
      setError(null);
      setSuccessMessage(null);
      setWarningMessage(null);
      const response = await api.patch<PublicBookingRequestDetail>(`/public-booking-requests/${selectedRequestId}`, {
        customerName: requestForm.customerName,
        customerPhone: requestForm.customerPhone,
        customerEmail: requestForm.customerEmail || null,
        requestedDate: requestForm.requestedDate,
        horaInicio: requestForm.horaInicio,
        horaFin: requestForm.horaFin,
        timezone: selectedRequest?.timezone ?? DEFAULT_BUSINESS_TIME_ZONE,
        barberId: requestForm.barberId || null,
        serviceId: requestForm.serviceId,
        message: requestForm.message || null,
      });
      setSelectedRequest(response.data);
      setRequestForm(buildFormState(response.data));
      setIsEditingRequest(false);
      setAgendaRefreshPending(true);
      setRequests((current) => current.map((item) => item.id === response.data.id ? response.data : item));
      await loadRequests();
      const nextDate = formatLocalDateInput(response.data.requestedStartsAt);
      if (agenda.selectedDate !== nextDate) {
        agenda.setSelectedDate(nextDate);
      }
      setOverlapWarning(null);
      if (response.data.updateWarning) {
        setWarningMessage(response.data.updateWarning);
      } else if (response.data.updateEmailDelivery?.attempted && !response.data.updateEmailDelivery.sent) {
        setWarningMessage(response.data.updateEmailDelivery.error ?? 'La solicitud se guardó, pero no se pudo enviar el email transaccional.');
      }

      if (response.data.updateEmailDelivery?.sent) {
        setSuccessMessage('Cambios guardados y email transaccional enviado al cliente.');
      } else {
        setSuccessMessage('Cambios de la solicitud guardados correctamente.');
      }
    } catch (saveError) {
      setError(humanizePublicBookingRequestError(saveError, 'No pudimos guardar los cambios de la solicitud.'));
    } finally {
      setSavingRequest(false);
    }
  }

  async function handleApprove(forceOverlap = false) {
    if (!selectedRequestId) {
      return;
    }

    try {
      setProcessingAction('approve');
      setError(null);
      setSuccessMessage(null);
      setWarningMessage(null);
      const response = await api.post<PublicBookingApproveResponse>(`/public-booking-requests/${selectedRequestId}/approve`, forceOverlap ? { forceOverlap: true } : {});
      setOverlapWarning(null);
      await loadRequests();
      const refreshedDetail = await loadSelectedRequestDetail(selectedRequestId);
      const nextDate = refreshedDetail ? formatLocalDateInput(refreshedDetail.requestedStartsAt) : requestForm.requestedDate;
      if (nextDate && agenda.selectedDate !== nextDate) {
        agenda.setSelectedDate(nextDate);
      }
      setSuccessMessage(response.data.turnSave?.message ?? `Turno creado correctamente (ID: ${response.data.turnoId}).`);
    } catch (approveError) {
      if (axios.isAxiosError(approveError) && approveError.response?.status === 409) {
        const payload = approveError.response.data as OverlapResponse;
        if (payload?.message) {
          setOverlapWarning(payload);
          return;
        }
      }

      setError(humanizePublicBookingRequestError(approveError, 'No pudimos aprobar la solicitud pública.'));
    } finally {
      setProcessingAction(null);
    }
  }

  async function handleReject() {
    if (!selectedRequestId) {
      return;
    }

    try {
      setProcessingAction('reject');
      setError(null);
      setWarningMessage(null);
      await api.post(`/public-booking-requests/${selectedRequestId}/reject`, { rejectionReason: null });
      if (selectedRequest) {
        const rejectedRequest = {
          ...selectedRequest,
          status: 'REJECTED' as const,
        };

        setSelectedRequest(rejectedRequest);
        setRequests((current) => current.map((item) => item.id === selectedRequestId ? { ...item, status: 'REJECTED' as const } : item));
      }
      setOverlapWarning(null);
    } catch (rejectError) {
      setError(humanizePublicBookingRequestError(rejectError, 'No pudimos rechazar la solicitud pública.'));
    } finally {
      setProcessingAction(null);
    }
  }

  async function handleNotify(channel: 'whatsapp' | 'email') {
    if (!selectedRequestId) {
      return;
    }

    try {
      setProcessingAction(`notify:${channel}`);
      setError(null);
      setSuccessMessage(null);
      setWarningMessage(null);
      const response = await api.post<PublicBookingNotifyResponse>(`/public-booking-requests/${selectedRequestId}/notify`, {
        channel,
      });

      if (channel === 'whatsapp') {
        const targetUrl = response.data.notification.whatsappUrl;
        if (targetUrl) {
          window.open(targetUrl, '_blank', 'noopener,noreferrer');
          setSuccessMessage('Se preparó el mensaje de WhatsApp para reenvío manual.');
          return;
        }

        await navigator.clipboard.writeText(response.data.notification.messageText);
        setError('No pudimos preparar el enlace de WhatsApp. Revisá la configuración o usá Copiar resumen.');
        return;
      }

      if (response.data.sent) {
        const replyToMessage = response.data.replyTo
          ? ` Reply-To activo: ${response.data.replyTo}.`
          : ' Sin Reply-To público del salón configurado.';
        setSuccessMessage(`Email reenviado por SMTP desde ${response.data.from ?? 'la cuenta configurada'}.${replyToMessage}`);
      } else {
        setError(response.data.error ?? 'No se pudo reenviar el email por SMTP.');
      }
    } catch (notifyError) {
      setError(humanizePublicBookingRequestError(notifyError, 'No pudimos preparar la re-notificación para el cliente.'));
    } finally {
      setProcessingAction(null);
    }
  }

  const selectedNotification = selectedRequest?.notification ?? null;
  const hasWhatsappTarget = Boolean(selectedNotification?.whatsappUrl || normalizeWhatsappPhone(requestForm.customerPhone));
  const hasEmailTarget = Boolean(requestForm.customerEmail);
  const isWaitingWhatsappConfirmation = selectedRequest?.status === 'WAITING_WHATSAPP_CONFIRMATION';
  const hasCustomerRequestedChange = Boolean(selectedRequest?.customerChangeRequestedAt);
  const hasCustomerRequestedCancellation = Boolean(selectedRequest?.customerCancelledAt && selectedRequest.status !== 'CANCELLED');
  const hasExistingApprovedTurn = Boolean(selectedRequest?.approvedTurnoId);
  const canManageRequest = Boolean(selectedRequest && ['PENDING', 'WAITING_WHATSAPP_CONFIRMATION'].includes(selectedRequest.status));
  const canResolveWithCurrentApproveFlow = Boolean(canManageRequest && !(hasCustomerRequestedChange && hasExistingApprovedTurn));
  const canRejectWithCurrentFlow = Boolean(canManageRequest && !(hasCustomerRequestedChange && hasExistingApprovedTurn) && !hasCustomerRequestedCancellation);
  const operationalStatus = selectedRequest ? resolveOperationalStatus(selectedRequest) : null;
  const primaryActionLabel = hasCustomerRequestedChange
    ? (canResolveWithCurrentApproveFlow ? 'Aprobar cambio' : 'Editar solicitud')
    : 'Aprobar y crear turno';
  const secondaryActionLabel = hasCustomerRequestedChange ? 'Rechazar cambio' : 'Rechazar';
  const selectedRequestServices = useMemo(
    () => selectedRequest ? extractRequestedServicesSummary(selectedRequest.message ?? '', selectedRequest.service.nombre) : [],
    [selectedRequest],
  );
  const compactMessage = useMemo(
    () => stripRequestedServicesSummary(requestForm.message),
    [requestForm.message],
  );
  const missingDetailBarber = Boolean(
    selectedRequest?.barber
    && requestForm.barberId === selectedRequest.barber.id
    && !agenda.barberos.some((item) => item.id === selectedRequest.barber?.id),
  );
  const approvalDisabledReason = useMemo(() => {
    if (!selectedRequest) {
      return null;
    }

    if (hasCustomerRequestedChange && hasExistingApprovedTurn) {
      return 'Esta solicitud volvió a pendiente por reprogramación, pero ya tiene un turno creado. En este slice sólo simplificamos la bandeja y la revisión del caso.';
    }

    if (!canManageRequest) {
      return 'Esta solicitud ya fue resuelta y no admite una nueva aprobación.';
    }

    if (!requestForm.serviceId) {
      return 'Seleccioná un servicio principal antes de aprobar la solicitud.';
    }

    if (!requestForm.requestedDate || !requestForm.horaInicio || !requestForm.horaFin) {
      return 'Completá fecha y horario antes de aprobar la solicitud.';
    }

    if (toMinutes(requestForm.horaFin) <= toMinutes(requestForm.horaInicio)) {
      return 'La hora de fin debe ser mayor a la hora de inicio para aprobar la solicitud.';
    }

    return null;
  }, [canManageRequest, hasCustomerRequestedChange, hasExistingApprovedTurn, requestForm.horaFin, requestForm.horaInicio, requestForm.requestedDate, requestForm.serviceId, selectedRequest]);

  async function handleCopySummary() {
    if (!selectedNotification?.messageText) {
      return;
    }

    try {
      await navigator.clipboard.writeText(selectedNotification.messageText);
      setError(null);
      setWarningMessage(null);
      setSuccessMessage('Resumen copiado al portapapeles para continuar la conversación.');
    } catch {
      setError('No pudimos copiar el resumen al portapapeles.');
    }
  }

  return (
    <div className="space-y-6">
      {!selectedRequestId ? (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.2em] text-copper">Reservas públicas</p>
            <h1 className="font-display text-4xl text-ink">Solicitudes publicas</h1>
            <p className="mt-2 text-sm text-stone-600">
              {impersonation?.active
                ? `Estás viendo la misma bandeja operativa que usa el Owner de ${impersonation.targetBusinessName ?? account?.businessName ?? 'esta cuenta'}.`
                : 'Mostrá sólo lo necesario para decidir qué solicitud requiere acción.'}
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-600 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Sucursal activa</p>
            <p className="mt-2 font-semibold text-ink">{activeBranch?.nombre ?? 'Sucursal no disponible'}</p>
          </div>
        </div>
      ) : null}

      {error ? <div className="rounded-3xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-900">{error}</div> : null}
      {warningMessage ? <div className="rounded-3xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-950">{warningMessage}</div> : null}
      {successMessage ? <div className="rounded-3xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-900">{successMessage}</div> : null}

      {!selectedRequestId ? (
        <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-stone-200 pb-4">
            <div>
              <p className="text-sm uppercase tracking-[0.18em] text-copper">Bandeja</p>
              <h2 className="font-display text-2xl text-ink">{formatRequestFilterTitle(statusFilter)}</h2>
              <p className="mt-2 text-sm text-stone-600">{loadingList ? 'Actualizando solicitudes...' : `${filteredRequests.length} ${filteredRequests.length === 1 ? 'caso visible' : 'casos visibles'} para el filtro actual.`}</p>
            </div>
          </div>

          {!isMobileLayout ? (
            <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
              <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Buscar</span>
                <input
                  type="search"
                  className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none"
                  placeholder="Cliente, teléfono, servicio, barbero o sucursal"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>

              <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Fecha</span>
                <input
                  type="date"
                  className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink outline-none"
                  value={dateFilter}
                  onChange={(event) => setDateFilter(event.target.value)}
                />
              </label>

              <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4 lg:col-span-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Estado</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {statusOptions.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          className={`rounded-full px-3 py-2 text-xs font-semibold ${statusFilter === option.value ? 'bg-ink text-white' : 'border border-stone-200 bg-white text-stone-700'}`}
                          onClick={() => setStatusFilter(option.value)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-60"
                    disabled={statusFilter === 'ACTIVE' && !search.trim() && !dateFilter}
                    onClick={() => {
                      setStatusFilter('ACTIVE');
                      setSearch('');
                      setDateFilter('');
                    }}
                  >
                    Limpiar filtros
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {loadingList ? <div className="px-4 py-6 text-sm text-stone-500">Cargando solicitudes...</div> : null}
          {!loadingList && filteredRequests.length === 0 ? <div className="px-4 py-6 text-sm text-stone-500">No hay solicitudes para los filtros actuales.</div> : null}

          {!loadingList && filteredRequests.length > 0 ? (
            <div className="mt-5 space-y-3">
              {filteredRequests.map((request) => {
                const requestOperationalStatus = resolveOperationalStatus(request);

                return (
                  <button
                    key={request.id}
                    type="button"
                    className="w-full rounded-2xl border border-stone-200 bg-white px-4 py-4 text-left transition hover:border-stone-300 hover:bg-stone-50"
                    onClick={() => openRequest(request.id)}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-base font-semibold text-ink">{request.customerName}</p>
                          <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${requestOperationalStatus.className}`}>{requestOperationalStatus.label}</span>
                          <span className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-semibold text-stone-700">{request.sucursal.nombre}</span>
                        </div>
                        <p className="mt-2 text-sm text-stone-600">
                          <span>{request.requestedDateLocal ? request.requestedDateLocal.split('-').reverse().join('/') : formatRequestDateDisplay(request.requestedStartsAt)}</span>
                          <span>{' · '}</span>
                          <span>{request.requestedStartTimeLocal ?? formatLocalTimeInput(request.requestedStartsAt)} - {request.requestedEndTimeLocal ?? formatLocalTimeInput(request.requestedEndsAt)}</span>
                        </p>
                        <p className="mt-1 text-sm text-stone-600">{request.barber ? `${request.barber.nombre} ${request.barber.apellido}` : 'Sin profesional'} · {request.service.nombre}</p>
                        {request.customerChangeRequestedAt ? <p className="mt-2 text-sm font-medium text-sky-700">Pidió reprogramar</p> : null}
                        {request.customerCancelledAt && request.status !== 'CANCELLED' ? <p className="mt-2 text-sm font-medium text-amber-700">Cliente pidió cancelación</p> : null}
                      </div>
                      <span className="text-sm font-semibold text-copper">Abrir</span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)]">
          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            {!selectedRequest ? (
              <div className="px-4 py-8 text-sm text-stone-500">Cargando solicitud...</div>
            ) : (
              <div className={`space-y-4 ${isMobileLayout ? 'pb-[calc(env(safe-area-inset-bottom,0px)+6.5rem)]' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 pb-4">
                  <div>
                    <p className="text-sm uppercase tracking-[0.18em] text-copper">Solicitud</p>
                    <h2 className="font-display text-2xl text-ink">Solicitud de {selectedRequest.customerName}</h2>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-stone-600">
                      <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${operationalStatus?.className ?? statusClasses(selectedRequest.status)}`}>{operationalStatus?.label ?? formatRequestStatus(selectedRequest.status)}</span>
                      <span>{selectedRequest.sucursal.nombre}</span>
                    </div>
                  </div>
                  <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={closeRequest}>
                    Volver a la lista
                  </button>
                </div>

                {selectedRequest.customerCancelledAt ? (
                  <div className={`rounded-2xl border px-4 py-4 text-sm ${selectedRequest.status === 'CANCELLED' ? 'border-stone-200 bg-stone-50 text-stone-700' : 'border-amber-200 bg-amber-50 text-amber-950'}`}>
                    <p className="font-semibold">{selectedRequest.status === 'CANCELLED' ? 'La cancelación fue registrada desde el portal.' : 'El cliente pidió cancelar desde el portal.'}</p>
                    <p className="mt-2">Registrado el {formatRequestDateTimeDisplay(selectedRequest.customerCancelledAt)}.</p>
                  </div>
                ) : null}

                {selectedRequest.customerChangeRequestedAt ? (
                  <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-4 text-sm text-sky-950">
                    <p className="font-semibold">El cliente pidió reprogramar desde el portal.</p>
                    <p className="mt-2">Registrado el {formatRequestDateTimeDisplay(selectedRequest.customerChangeRequestedAt)}.</p>
                    {selectedRequest.customerChangeRequestMessage ? <p className="mt-2 whitespace-pre-wrap">{selectedRequest.customerChangeRequestMessage}</p> : null}
                  </div>
                ) : null}

                {overlapWarning ? (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-900">
                    <p className="font-semibold">{overlapWarning.message}</p>
                    {overlapWarning.conflicts?.length ? (
                      <div className="mt-3 space-y-2">
                        {overlapWarning.conflicts.map((conflict) => (
                          <div key={conflict.id} className="rounded-xl border border-amber-200 bg-white/80 px-3 py-2 text-xs">
                            <span className="font-semibold">{conflict.horaInicio} - {conflict.horaFin}</span>
                            <span> · {conflict.servicio}</span>
                            <span> · {conflict.estado}</span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button type="button" className="rounded-2xl border border-amber-300 px-4 py-2 font-semibold text-amber-900" onClick={() => setOverlapWarning(null)}>
                        Revisar horario
                      </button>
                      {overlapWarning.canForce ? (
                        <button type="button" className="rounded-2xl bg-amber-500 px-4 py-2 font-semibold text-white disabled:opacity-60" onClick={() => void handleApprove(true)} disabled={processingAction === 'approve'}>
                          Forzar de todas formas
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {!isEditingRequest ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Fecha</p><p className="mt-2 font-semibold text-ink">{selectedRequest.requestedDateLocal ? selectedRequest.requestedDateLocal.split('-').reverse().join('/') : formatRequestDateDisplay(selectedRequest.requestedStartsAt)}</p></div>
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Horario</p><p className="mt-2 font-semibold text-ink">{selectedRequest.requestedStartTimeLocal ?? formatLocalTimeInput(selectedRequest.requestedStartsAt)} - {selectedRequest.requestedEndTimeLocal ?? formatLocalTimeInput(selectedRequest.requestedEndsAt)}</p></div>
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Duración</p><p className="mt-2 font-semibold text-ink">{selectedRequest.service.duracionMinutos} min</p></div>
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Profesional</p><p className="mt-2 font-semibold text-ink">{selectedRequest.barber ? `${selectedRequest.barber.nombre} ${selectedRequest.barber.apellido}` : 'Sin profesional'}</p></div>
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Servicio</p><p className="mt-2 font-semibold text-ink">{selectedRequest.service.nombre}</p></div>
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Cliente</p><p className="mt-2 font-semibold text-ink">{selectedRequest.customerName}</p></div>
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Teléfono</p><p className="mt-2 font-semibold text-ink">{selectedRequest.customerPhone}</p></div>
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Email</p><p className="mt-2 font-semibold text-ink">{selectedRequest.customerEmail || 'Sin email'}</p></div>
                    </div>

                    <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Mensaje</p>
                      <p className="mt-2 whitespace-pre-wrap text-ink">{stripRequestedServicesSummary(selectedRequest.message ?? '') || 'Sin mensaje.'}</p>
                      {selectedRequest.customer && `${selectedRequest.customer.nombre} ${selectedRequest.customer.apellido}`.trim() !== selectedRequest.customerName.trim() ? (
                        <p className="mt-3 text-xs text-stone-500">Cliente vinculado: <span className="font-semibold text-ink">{selectedRequest.customer.nombre} {selectedRequest.customer.apellido}</span></p>
                      ) : null}
                    </div>

                    <div className="rounded-2xl border border-stone-200 bg-white px-4 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Comunicación</p>
                          <div className="mt-2 space-y-1 text-sm text-stone-700">
                            <p>WhatsApp: <span className="font-semibold text-ink">{resolveWhatsappCommunicationLabel(selectedRequest)}</span></p>
                            <p>Email: <span className="font-semibold text-ink">{resolveEmailCommunicationLabel(selectedRequest)}</span></p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {buildWhatsAppConversationHref(selectedRequest) ? (
                            <Link to={buildWhatsAppConversationHref(selectedRequest)!} className="rounded-2xl border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50">
                              Ver conversación WhatsApp
                            </Link>
                          ) : null}
                          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleNotify('whatsapp')} disabled={processingAction !== null || !hasWhatsappTarget}>
                            Reenviar WhatsApp
                          </button>
                          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={() => void handleNotify('email')} disabled={processingAction !== null || !hasEmailTarget}>
                            Reenviar email
                          </button>
                          {selectedNotification?.messageText ? (
                            <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => void handleCopySummary()}>
                              Copiar resumen
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {selectedRequest ? (
                        <button type="button" className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => setIsEditingRequest(true)}>
                          Editar solicitud
                        </button>
                      ) : null}
                      {!isMobileLayout && primaryActionLabel !== 'Editar solicitud' ? (
                        <button type="button" className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => canResolveWithCurrentApproveFlow ? void handleApprove() : setIsEditingRequest(true)} disabled={processingAction !== null || Boolean(canResolveWithCurrentApproveFlow && approvalDisabledReason)}>
                          {primaryActionLabel}
                        </button>
                      ) : null}
                      {!isMobileLayout && canRejectWithCurrentFlow ? (
                        <button type="button" className="rounded-2xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-600 disabled:opacity-60" onClick={() => void handleReject()} disabled={processingAction !== null}>
                          {secondaryActionLabel}
                        </button>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-sm text-stone-700">
                        <span className="mb-1 block font-medium">Cliente</span>
                        <input className="w-full rounded-2xl border border-stone-300 px-3 py-2.5" value={requestForm.customerName} onChange={(event) => setRequestForm((current) => ({ ...current, customerName: event.target.value }))} />
                      </label>
                      <label className="text-sm text-stone-700">
                        <span className="mb-1 block font-medium">Teléfono</span>
                        <input className="w-full rounded-2xl border border-stone-300 px-3 py-2.5" value={requestForm.customerPhone} onChange={(event) => setRequestForm((current) => ({ ...current, customerPhone: event.target.value }))} />
                      </label>
                      <label className="text-sm text-stone-700 sm:col-span-2">
                        <span className="mb-1 block font-medium">Email</span>
                        <input className="w-full rounded-2xl border border-stone-300 px-3 py-2.5" value={requestForm.customerEmail} onChange={(event) => setRequestForm((current) => ({ ...current, customerEmail: event.target.value }))} />
                      </label>
                    </div>

                    {selectedRequest.customer && `${selectedRequest.customer.nombre} ${selectedRequest.customer.apellido}`.trim() !== selectedRequest.customerName.trim() ? (
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
                        Cliente vinculado: <span className="font-semibold text-ink">{selectedRequest.customer.nombre} {selectedRequest.customer.apellido}</span>
                      </div>
                    ) : null}

                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="text-sm text-stone-700">
                        <span className="mb-1 block font-medium">Fecha</span>
                        <input type="date" className="w-full rounded-2xl border border-stone-300 px-3 py-2.5" value={requestForm.requestedDate} onChange={(event) => setRequestForm((current) => ({ ...current, requestedDate: event.target.value }))} />
                      </label>
                      <label className="text-sm text-stone-700">
                        <span className="mb-1 block font-medium">Desde</span>
                        <select
                          className="w-full rounded-2xl border border-stone-300 px-3 py-2.5"
                          value={requestForm.horaInicio}
                          onChange={(event) => setRequestForm((current) => {
                            const nextHoraInicio = event.target.value;
                            const currentDuration = Math.max(toMinutes(current.horaFin) - toMinutes(current.horaInicio), appointmentGridIntervalMinutes);
                            const currentHoraFin = toMinutes(current.horaFin);
                            const nextHoraInicioMinutes = toMinutes(nextHoraInicio);
                            const nextSuggestedHoraFin = formatTimeOption(Math.min(nextHoraInicioMinutes + currentDuration, (24 * 60) - appointmentGridIntervalMinutes));

                            return {
                              ...current,
                              horaInicio: nextHoraInicio,
                              horaFin: currentHoraFin > nextHoraInicioMinutes ? current.horaFin : nextSuggestedHoraFin,
                            };
                          })}
                        >
                          {requestTimeOptions.map((timeOption) => (
                            <option key={`start-${timeOption}`} value={timeOption}>{timeOption}</option>
                          ))}
                        </select>
                      </label>
                      <label className="text-sm text-stone-700">
                        <span className="mb-1 block font-medium">Hasta</span>
                        <select className="w-full rounded-2xl border border-stone-300 px-3 py-2.5" value={requestForm.horaFin} onChange={(event) => setRequestForm((current) => ({ ...current, horaFin: event.target.value }))}>
                          {requestTimeOptions.map((timeOption) => (
                            <option key={`end-${timeOption}`} value={timeOption}>{timeOption}</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-sm text-stone-700">
                        <span className="mb-1 block font-medium">Profesional</span>
                        <select className="w-full rounded-2xl border border-stone-300 px-3 py-2.5" value={requestForm.barberId} onChange={(event) => setRequestForm((current) => ({ ...current, barberId: event.target.value }))}>
                          <option value="">Sin profesional fijo</option>
                          {detailBarberos.map((barbero) => (
                            <option key={barbero.id} value={barbero.id}>{barbero.nombre} {barbero.apellido}</option>
                          ))}
                        </select>
                      </label>
                      <label className="text-sm text-stone-700">
                        <span className="mb-1 block font-medium">Servicio principal</span>
                        <select className="w-full rounded-2xl border border-stone-300 px-3 py-2.5" value={requestForm.serviceId} onChange={(event) => setRequestForm((current) => ({ ...current, serviceId: event.target.value }))}>
                          <option value="">Seleccioná un servicio</option>
                          {availableServices.map((service) => (
                            <option key={service.id} value={service.id}>{service.nombre}</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="block text-sm text-stone-700">
                      <span className="mb-1 block font-medium">Mensaje / observación</span>
                      <textarea className="min-h-24 w-full rounded-2xl border border-stone-300 px-3 py-2.5" value={compactMessage} onChange={(event) => setRequestForm((current) => ({ ...current, message: mergeMessageWithRequestedServices(event.target.value, selectedRequestServices) }))} />
                    </label>

                    <div className="rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">
                      <p>Duración solicitada: <span className="font-semibold text-ink">{Math.max(toMinutes(requestForm.horaFin) - toMinutes(requestForm.horaInicio), 0)} min</span></p>
                      {missingDetailBarber ? <p className="mt-2 text-xs text-amber-700">El profesional de esta solicitud no está disponible en la sucursal seleccionada.</p> : null}
                    </div>
                  </>
                )}

                {isEditingRequest && !isMobileLayout ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700"
                      onClick={() => {
                        setIsEditingRequest(false);
                        setRequestForm(buildFormState(selectedRequest));
                      }}
                    >
                      Cancelar edición
                    </button>
                    <button
                      type="button"
                      className="rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
                      onClick={() => void handleSaveRequest()}
                      disabled={savingRequest}
                    >
                      {savingRequest ? 'Guardando...' : 'Guardar cambios'}
                    </button>
                  </div>
                ) : null}

                {approvalDisabledReason ? <p className="text-sm text-amber-700">{approvalDisabledReason}</p> : null}
                {isMobileLayout ? (
                  <MobileEditActionBar
                    fixedBottom
                    secondaryLabel={isEditingRequest ? (savingRequest ? 'Guardando...' : 'Guardar') : 'Editar'}
                    primaryLabel={isEditingRequest ? 'Cerrar' : (primaryActionLabel === 'Aprobar y crear turno' ? 'Aprobar' : primaryActionLabel)}
                    onSecondary={() => {
                      if (isEditingRequest) {
                        void handleSaveRequest();
                        return;
                      }

                      setIsEditingRequest(true);
                    }}
                    onPrimary={() => {
                      if (isEditingRequest) {
                        setIsEditingRequest(false);
                        return;
                      }

                      if (canResolveWithCurrentApproveFlow) {
                        void handleApprove();
                        return;
                      }

                      setIsEditingRequest(true);
                    }}
                    primaryDisabled={!isEditingRequest && (processingAction !== null || Boolean(canResolveWithCurrentApproveFlow && approvalDisabledReason))}
                    loading={!isEditingRequest && processingAction === 'approve'}
                  />
                ) : null}
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-stone-200 pb-4">
            <div>
              <p className="text-sm uppercase tracking-[0.18em] text-copper">Agenda</p>
              <h2 className="font-display text-2xl text-ink">Agenda de {selectedBarber ? `${selectedBarber.nombre} ${selectedBarber.apellido}` : 'profesional'}</h2>
              <p className="mt-2 text-sm text-stone-600">
                <span>{requestForm.requestedDate || agenda.selectedDate}</span>
                <span>{' · '}</span>
                <span>{selectedRequest?.sucursal.nombre ?? activeBranch?.nombre ?? 'Sin sucursal'}</span>
              </p>
            </div>
            {canManagePublicBookingSettings ? (
              <Link to="/app/configuracion/reservas-publicas" className="text-sm font-semibold text-copper underline underline-offset-4">
                Ver reglas públicas
              </Link>
            ) : null}
          </div>

            {!requestForm.barberId ? <div className="mt-6 rounded-2xl border border-dashed border-stone-300 px-4 py-6 text-sm text-stone-500">Seleccioná un profesional en el detalle para ver su agenda confirmada.</div> : null}

            {requestForm.barberId ? (
              <div className="mt-5 space-y-4">
                <AppointmentsBoard
                  key={`${selectedRequest?.sucursal.id ?? 'no-branch'}:${agenda.selectedDate}:${requestForm.barberId}`}
                  barberos={visibleBarberos}
                  turnos={boardTurnos}
                  date={agenda.selectedDate}
                  loading={agenda.loading || !isAgendaSynced}
                  containerRef={boardContainerRef}
                  onOpenCreate={() => undefined}
                  onOpenEdit={() => undefined}
                />
              </div>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
