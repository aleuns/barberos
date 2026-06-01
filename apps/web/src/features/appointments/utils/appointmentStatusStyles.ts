type AppointmentShape = {
  estado: string;
  estadoAtencion?: string;
  estadoCobro?: string;
  movimientoCajaId?: string | null;
};

export type AppointmentVisualState =
  | 'pendiente'
  | 'confirmado'
  | 'enAtencion'
  | 'atendidoPendiente'
  | 'atendidoCobrado'
  | 'cancelado'
  | 'ausente'
  | 'bloqueado';

export const appointmentVisualStyles: Record<AppointmentVisualState, { label: string; description: string; cardClassName: string; dotClassName: string }> = {
  pendiente: {
    label: 'Pendiente',
    description: 'Turno reservado pendiente de confirmación.',
    cardClassName: 'border-amber-300 bg-amber-100 text-amber-950',
    dotClassName: 'bg-amber-500',
  },
  confirmado: {
    label: 'Confirmado',
    description: 'Turno confirmado para atención.',
    cardClassName: 'border-teal-300 bg-teal-100 text-teal-950',
    dotClassName: 'bg-teal-500',
  },
  enAtencion: {
    label: 'En atención',
    description: 'Servicio en curso.',
    cardClassName: 'border-amber-300 bg-amber-100 text-amber-950',
    dotClassName: 'bg-amber-500',
  },
  atendidoPendiente: {
    label: 'Atendido sin cobrar',
    description: 'El turno ya fue atendido, falta registrar el cobro.',
    cardClassName: 'border-orange-300 bg-orange-100 text-orange-950',
    dotClassName: 'bg-orange-500',
  },
  atendidoCobrado: {
    label: 'Atendido y cobrado',
    description: 'Servicio finalizado y movimiento de caja registrado.',
    cardClassName: 'border-emerald-300 bg-emerald-100 text-emerald-950',
    dotClassName: 'bg-emerald-500',
  },
  cancelado: {
    label: 'Cancelado',
    description: 'Turno cancelado por el negocio o el cliente.',
    cardClassName: 'border-rose-300 bg-rose-100 text-rose-950 line-through',
    dotClassName: 'bg-rose-500',
  },
  ausente: {
    label: 'Ausente',
    description: 'Cliente ausente o turno no asistido.',
    cardClassName: 'border-red-400 bg-red-100 text-red-950',
    dotClassName: 'bg-red-600',
  },
  bloqueado: {
    label: 'Bloqueado',
    description: 'Bloque horario no disponible o reservado internamente.',
    cardClassName: 'border-stone-300 bg-stone-200 text-stone-800',
    dotClassName: 'bg-stone-500',
  },
};

export function getAppointmentVisualState(turno: AppointmentShape): AppointmentVisualState {
  if (turno.estado === 'BLOQUEADO') return 'bloqueado';
  if (turno.estado === 'CANCELADO' || turno.estadoAtencion === 'CANCELADO') return 'cancelado';
  if (turno.estado === 'NO_ASISTIO' || turno.estadoAtencion === 'NO_ASISTIO') return 'ausente';
  if (turno.estado === 'EN_ATENCION' || turno.estadoAtencion === 'EN_ATENCION') return 'enAtencion';
  if (turno.estado === 'ATENDIDO' || turno.estadoAtencion === 'ATENDIDO') {
    return turno.estadoCobro === 'COBRADO' || Boolean(turno.movimientoCajaId) ? 'atendidoCobrado' : 'atendidoPendiente';
  }
  if (turno.estado === 'CONFIRMADO') return 'confirmado';
  return 'pendiente';
}

export const appointmentLegendItems = Object.entries(appointmentVisualStyles).map(([key, value]) => ({
  key: key as AppointmentVisualState,
  ...value,
}));