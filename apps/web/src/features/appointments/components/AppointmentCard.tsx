import type { AppointmentRecord } from '../hooks/useAppointmentsBoard';
import { getAppointmentLayout, type OverlapAppointmentLayout } from '../utils/appointmentLayout';
import { appointmentVisualStyles, getAppointmentVisualState } from '../utils/appointmentStatusStyles';

type AppointmentCardProps = {
  turno: AppointmentRecord;
  layout?: OverlapAppointmentLayout;
  onClick: (turno: AppointmentRecord) => void;
};

export function AppointmentCard({ turno, layout: providedLayout, onClick }: AppointmentCardProps) {
  const layout = providedLayout ?? {
    ...getAppointmentLayout(turno.horaInicio, turno.horaFin),
    overlapColumnIndex: 0,
    overlapColumnCount: 1,
    leftPercent: 0,
    widthPercent: 100,
  };
  const visualState = getAppointmentVisualState(turno);
  const styles = appointmentVisualStyles[visualState];
  const compact = layout.height < 72;
  const clientName = turno.customerDisplayName?.trim() || `${turno.cliente.nombre} ${turno.cliente.apellido}`.trim();
  const clientPhone = turno.cliente.telefono?.trim() ?? '';

  return (
    <button
      type="button"
      className={`absolute overflow-hidden rounded-[1.1rem] border px-2 py-2.5 text-left shadow-sm transition hover:shadow-md sm:p-3 ${styles.cardClassName}`}
      style={{
        top: layout.top + 2,
        height: layout.height - 4,
        left: `calc(${layout.leftPercent}% + 4px)`,
        width: `calc(${layout.widthPercent}% - 8px)`,
      }}
      onClick={(event) => {
        event.stopPropagation();
        onClick(turno);
      }}
      title={`${clientName} · ${turno.servicio.nombre} · ${turno.horaInicio} - ${turno.horaFin}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={`truncate font-semibold ${compact ? 'text-xs' : 'text-sm'}`}>{clientName}</p>
          <p className={`truncate opacity-85 ${compact ? 'text-[11px]' : 'text-xs'}`}>{turno.servicio.nombre}</p>
        </div>
        <span className={`rounded-full bg-white/70 font-semibold uppercase tracking-wide ${compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'}`}>{styles.label}</span>
      </div>

      <div className={`mt-1 grid gap-1 ${compact ? 'text-[11px]' : 'text-xs'}`}>
        <p className="font-medium">{turno.horaInicio} - {turno.horaFin}</p>
        {clientPhone ? <p className="truncate opacity-90">Tel: {clientPhone}</p> : null}
      </div>

      {!compact ? (
        <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
          <span className="rounded-full bg-white/70 px-2 py-1">Estado: {turno.estado}</span>
          <span className="rounded-full bg-white/70 px-2 py-1">Servicio: {turno.servicio.nombre}</span>
        </div>
      ) : null}
    </button>
  );
}