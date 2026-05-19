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

  return (
    <button
      type="button"
      className={`absolute overflow-hidden rounded-[1.1rem] border p-3 text-left shadow-sm transition hover:shadow-md ${styles.cardClassName}`}
      style={{
        top: layout.top + 2,
        height: layout.height - 4,
        left: `calc(${layout.leftPercent}% + 8px)`,
        width: `calc(${layout.widthPercent}% - 12px)`,
      }}
      onClick={(event) => {
        event.stopPropagation();
        onClick(turno);
      }}
      title={`${turno.cliente.nombre} ${turno.cliente.apellido} · ${turno.servicio.nombre} · ${turno.horaInicio} - ${turno.horaFin}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={`truncate font-semibold ${compact ? 'text-xs' : 'text-sm'}`}>{turno.cliente.nombre} {turno.cliente.apellido}</p>
          <p className={`truncate opacity-85 ${compact ? 'text-[11px]' : 'text-xs'}`}>{turno.servicio.nombre}</p>
        </div>
        <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">{styles.label}</span>
      </div>
      <p className={`mt-1 ${compact ? 'text-[11px]' : 'text-xs'}`}>{turno.horaInicio} - {turno.horaFin}</p>
      {!compact ? (
        <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
          <span className="rounded-full bg-white/70 px-2 py-1">Atención: {turno.estadoAtencion || 'PENDIENTE'}</span>
          <span className="rounded-full bg-white/70 px-2 py-1">Cobro: {turno.estadoCobro || 'PENDIENTE'}</span>
        </div>
      ) : null}
    </button>
  );
}