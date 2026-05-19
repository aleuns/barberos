import { parseTimeToMinutes, SLOT_HEIGHT, SLOT_MINUTES, BUSINESS_START_HOUR } from './timeSlots';

type AppointmentTimeRange = {
  horaInicio: string;
  horaFin: string;
};

export type OverlapAppointmentLayout = {
  overlapColumnIndex: number;
  overlapColumnCount: number;
  top: number;
  height: number;
  leftPercent: number;
  widthPercent: number;
};

export type PositionedAppointment<T extends AppointmentTimeRange> = T & OverlapAppointmentLayout;

export function getAppointmentLayout(horaInicio: string, horaFin: string) {
  const dayStartMinutes = BUSINESS_START_HOUR * 60;
  const startOffset = parseTimeToMinutes(horaInicio) - dayStartMinutes;
  const duration = parseTimeToMinutes(horaFin) - parseTimeToMinutes(horaInicio);

  return {
    top: (startOffset / SLOT_MINUTES) * SLOT_HEIGHT,
    height: Math.max((duration / SLOT_MINUTES) * SLOT_HEIGHT, SLOT_HEIGHT),
    duration,
  };
}

function appointmentsOverlap(left: AppointmentTimeRange, right: AppointmentTimeRange) {
  return parseTimeToMinutes(left.horaInicio) < parseTimeToMinutes(right.horaFin)
    && parseTimeToMinutes(left.horaFin) > parseTimeToMinutes(right.horaInicio);
}

export function buildAppointmentOverlapLayout<T extends AppointmentTimeRange>(appointments: T[]): PositionedAppointment<T>[] {
  const sortedAppointments = [...appointments].sort((left, right) => {
    const diff = parseTimeToMinutes(left.horaInicio) - parseTimeToMinutes(right.horaInicio);
    if (diff !== 0) {
      return diff;
    }

    return parseTimeToMinutes(left.horaFin) - parseTimeToMinutes(right.horaFin);
  });

  const positioned = new Map<T, PositionedAppointment<T>>();
  let cluster: T[] = [];
  let clusterEnd = -1;

  function flushCluster() {
    if (!cluster.length) {
      return;
    }

    const activeColumns: Array<{ columnIndex: number; appointment: T }> = [];
    let maxColumns = 0;

    for (const appointment of cluster) {
      for (let index = activeColumns.length - 1; index >= 0; index -= 1) {
        if (!appointmentsOverlap(activeColumns[index].appointment, appointment)) {
          activeColumns.splice(index, 1);
        }
      }

      let columnIndex = 0;
      while (activeColumns.some((item) => item.columnIndex === columnIndex)) {
        columnIndex += 1;
      }

      activeColumns.push({ columnIndex, appointment });
      maxColumns = Math.max(maxColumns, activeColumns.length);

      const baseLayout = getAppointmentLayout(appointment.horaInicio, appointment.horaFin);
      positioned.set(appointment, {
        ...appointment,
        ...baseLayout,
        overlapColumnIndex: columnIndex,
        overlapColumnCount: 1,
        leftPercent: 0,
        widthPercent: 100,
      });
    }

    for (const appointment of cluster) {
      const current = positioned.get(appointment);
      if (!current) {
        continue;
      }

      const widthPercent = 100 / Math.max(maxColumns, 1);
      positioned.set(appointment, {
        ...current,
        overlapColumnCount: Math.max(maxColumns, 1),
        leftPercent: widthPercent * current.overlapColumnIndex,
        widthPercent,
      });
    }

    cluster = [];
    clusterEnd = -1;
  }

  for (const appointment of sortedAppointments) {
    const appointmentStart = parseTimeToMinutes(appointment.horaInicio);
    const appointmentEnd = parseTimeToMinutes(appointment.horaFin);

    if (!cluster.length) {
      cluster.push(appointment);
      clusterEnd = appointmentEnd;
      continue;
    }

    if (appointmentStart < clusterEnd) {
      cluster.push(appointment);
      clusterEnd = Math.max(clusterEnd, appointmentEnd);
      continue;
    }

    flushCluster();
    cluster.push(appointment);
    clusterEnd = appointmentEnd;
  }

  flushCluster();

  return sortedAppointments.map((appointment) => positioned.get(appointment) ?? {
    ...appointment,
    ...getAppointmentLayout(appointment.horaInicio, appointment.horaFin),
    overlapColumnIndex: 0,
    overlapColumnCount: 1,
    leftPercent: 0,
    widthPercent: 100,
  });
}