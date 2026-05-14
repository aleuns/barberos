import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { humanizeApiError } from '../../../lib/humanizeApiError';

export type BarberRecord = {
  id: string;
  nombre: string;
  apellido: string;
  telefono: string;
  email?: string | null;
  fotoUrl?: string | null;
  colorCalendario: string;
  porcentajeComision: number;
};

export type ClienteRecord = {
  id: string;
  nombre: string;
  apellido: string;
  telefono?: string | null;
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
  createdAt?: string;
  updatedAt?: string;
  cliente: ClienteRecord;
  barbero: BarberRecord;
  servicio: ServicioRecord;
  movimientoCaja?: MovimientoRecord | null;
};

function todayString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function useAppointmentsBoard() {
  const { activeBarberiaId } = useAuth();
  const [selectedDate, setSelectedDate] = useState(todayString);
  const [turnos, setTurnos] = useState<AppointmentRecord[]>([]);
  const [barberos, setBarberos] = useState<BarberRecord[]>([]);
  const [clientes, setClientes] = useState<ClienteRecord[]>([]);
  const [servicios, setServicios] = useState<ServicioRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeBarberiaId) {
      setTurnos([]);
      setBarberos([]);
      setClientes([]);
      setServicios([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [turnosRes, barberosRes, clientesRes, serviciosRes] = await Promise.all([
        api.get('/turnos', { params: { fecha: selectedDate } }),
        api.get('/barberos'),
        api.get('/clientes'),
        api.get('/servicios'),
      ]);
      setTurnos(turnosRes.data);
      setBarberos(barberosRes.data);
      setClientes(clientesRes.data);
      setServicios(serviciosRes.data);
    } catch (loadError) {
      setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar la agenda. Intentá nuevamente en unos minutos.' }));
    } finally {
      setLoading(false);
    }
  }, [activeBarberiaId, selectedDate]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveTurno(payload: Record<string, unknown>, turnoId?: string) {
    if (turnoId) {
      await api.patch(`/turnos/${turnoId}`, payload);
    } else {
      await api.post('/turnos', payload);
    }
    await load();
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