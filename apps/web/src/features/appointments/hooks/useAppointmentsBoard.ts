import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_BUSINESS_TIME_ZONE, getLocalDateString } from '@barberos/shared';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { humanizeApiError } from '../../../lib/humanizeApiError';

export type AppointmentOverlapConflict = {
  id: string;
  horaInicio: string;
  horaFin: string;
  estado: string;
  servicio: string;
};

export type AppointmentOverlapError = {
  kind: 'appointment-overlap';
  code: 'APPOINTMENT_OVERLAP_WARNING' | 'APPOINTMENT_OVERLAP_BLOCKED';
  message: string;
  overlap: true;
  canForce: boolean;
  overlapPolicy: 'BLOCK' | 'WARN' | 'ALLOW';
  conflictingAppointments: AppointmentOverlapConflict[];
};

export type SaveTurnoOptions = {
  turnoId?: string;
  forceOverlap?: boolean;
};

export type BarberRecord = {
  id: string;
  nombre: string;
  apellido: string;
  telefono: string;
  email?: string | null;
  fotoUrl?: string | null;
  colorCalendario: string;
  porcentajeComision: number;
  serviceIds: string[];
  availability: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
  }>;
};

export type ClienteRecord = {
  id: string;
  nombre: string;
  apellido: string;
  telefono?: string | null;
  email?: string | null;
};

export type ServicioRecord = {
  id: string;
  nombre: string;
  precio: number;
  duracionMinutos: number;
};

export type MovimientoRecord = {
  id: string;
  medioPago: string;
  importe: number;
  estado: string;
};

export type AppointmentRecord = {
  id: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  estado: string;
  estadoAtencion?: string;
  estadoCobro?: string;
  precioEstimado: number;
  precioFinal?: number | null;
  observaciones?: string | null;
  movimientoCajaId?: string | null;
  customerDisplayName?: string;
  linkedCustomerName?: string | null;
  publicBookingRequest?: {
    id: string;
    customerName: string;
  } | null;
  createdAt?: string;
  updatedAt?: string;
  cliente: ClienteRecord;
  barbero: BarberRecord;
  servicio: ServicioRecord;
  movimientoCaja?: MovimientoRecord | null;
};

export type AppointmentSaveNotification = {
  subject: string;
  messageText: string;
  whatsappUrl: string | null;
  emailUrl: string | null;
};

export type AppointmentSaveResponse = AppointmentRecord & {
  notification?: AppointmentSaveNotification | null;
};

type UseAppointmentsBoardOptions = {
  sucursalIdOverride?: string | null;
};

export function isAppointmentOverlapError(error: unknown): error is AppointmentOverlapError {
  return typeof error === 'object'
    && error !== null
    && 'kind' in error
    && (error as { kind?: string }).kind === 'appointment-overlap';
}

function extractAppointmentOverlapError(error: unknown): AppointmentOverlapError | null {
  if (!axios.isAxiosError(error) || error.response?.status !== 409) {
    return null;
  }

  const payload = error.response.data as Partial<AppointmentOverlapError> | undefined;
  if (!payload || (payload.code !== 'APPOINTMENT_OVERLAP_WARNING' && payload.code !== 'APPOINTMENT_OVERLAP_BLOCKED')) {
    return null;
  }

  return {
    kind: 'appointment-overlap',
    code: payload.code,
    message: payload.message ?? 'Este horario se superpone con otro turno.',
    overlap: true,
    canForce: Boolean(payload.canForce),
    overlapPolicy: payload.overlapPolicy ?? 'BLOCK',
    conflictingAppointments: Array.isArray(payload.conflictingAppointments) ? payload.conflictingAppointments : [],
  };
}

function todayString() {
  return getLocalDateString(new Date(), DEFAULT_BUSINESS_TIME_ZONE);
}

export function useAppointmentsBoard(options: UseAppointmentsBoardOptions = {}) {
  const { activeBarberiaId, activeSucursalId } = useAuth();
  const [selectedDate, setSelectedDate] = useState(todayString);
  const [turnos, setTurnos] = useState<AppointmentRecord[]>([]);
  const [barberos, setBarberos] = useState<BarberRecord[]>([]);
  const [clientes, setClientes] = useState<ClienteRecord[]>([]);
  const [servicios, setServicios] = useState<ServicioRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadRequestIdRef = useRef(0);

  const effectiveSucursalId = options.sucursalIdOverride ?? activeSucursalId;

  const load = useCallback(async () => {
    if (!activeBarberiaId) {
      setTurnos([]);
      setBarberos([]);
      setClientes([]);
      setServicios([]);
      setLoading(false);
      return;
    }

    const loadRequestId = loadRequestIdRef.current + 1;
    loadRequestIdRef.current = loadRequestId;
    setLoading(true);
    setError(null);
    setTurnos([]);
    try {
      const [turnosRes, barberosRes, clientesRes, serviciosRes] = await Promise.all([
        api.get('/turnos', { params: { fecha: selectedDate, sucursalId: effectiveSucursalId ?? undefined } }),
        api.get('/barberos', { params: { sucursalId: effectiveSucursalId ?? undefined } }),
        api.get('/clientes'),
        api.get('/servicios'),
      ]);

      if (loadRequestIdRef.current !== loadRequestId) {
        return;
      }

      setTurnos(turnosRes.data);
      setBarberos(barberosRes.data);
      setClientes(clientesRes.data);
      setServicios(serviciosRes.data);
    } catch (loadError) {
      if (loadRequestIdRef.current !== loadRequestId) {
        return;
      }

      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar la agenda. Intentá nuevamente en unos minutos.' }));
    } finally {
      if (loadRequestIdRef.current === loadRequestId) {
        setLoading(false);
      }
    }
  }, [activeBarberiaId, effectiveSucursalId, selectedDate]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveTurno(payload: Record<string, unknown>, options?: SaveTurnoOptions): Promise<AppointmentSaveResponse> {
    try {
      const response = options?.turnoId
        ? await api.patch<AppointmentSaveResponse>(`/turnos/${options.turnoId}`, {
            ...payload,
            forceOverlap: options.forceOverlap,
          })
        : await api.post<AppointmentSaveResponse>('/turnos', {
            ...payload,
            forceOverlap: options?.forceOverlap,
          });

      await load();
      return response.data;
    } catch (error) {
      const overlapError = extractAppointmentOverlapError(error);
      if (overlapError) {
        throw overlapError;
      }

      throw new Error(humanizeApiError(error, { fallback: 'No se pudo guardar el turno. Revisá los datos e intentá nuevamente.' }));
    }
  }

  async function changeTurnoEstado(turnoId: string, payload: Record<string, unknown>) {
    await api.patch(`/turnos/${turnoId}/estado`, payload);
    await load();
  }

  async function markAtendido(turnoId: string) {
    await api.post(`/turnos/${turnoId}/marcar-atendido`);
    await load();
  }

  async function generateMovimiento(turnoId: string, medioPago: string) {
    await api.post(`/turnos/${turnoId}/generar-movimiento`, { medioPago });
    await load();
  }

  return {
    activeBarberiaId,
    activeSucursalId: effectiveSucursalId,
    selectedDate,
    setSelectedDate,
    turnos,
    barberos,
    clientes,
    servicios,
    loading,
    error,
    refresh: load,
    saveTurno,
    changeTurnoEstado,
    markAtendido,
    generateMovimiento,
  };
}