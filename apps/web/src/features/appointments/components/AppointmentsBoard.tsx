import { useMemo, type RefObject } from 'react';
import { BarberColumnHeader } from './BarberColumnHeader';
import { BarberScheduleColumn } from './BarberScheduleColumn';
import { CalendarTimeColumn } from './CalendarTimeColumn';
import { useDragTimeSelection } from '../hooks/useDragTimeSelection';
import type { AppointmentRecord, BarberRecord } from '../hooks/useAppointmentsBoard';
import { createTimeSlots, parseTimeToMinutes, SLOT_MINUTES, slotIndexToTime } from '../utils/timeSlots';

type AppointmentsBoardProps = {
  barberos: BarberRecord[];
  turnos: AppointmentRecord[];
  date: string;
  loading: boolean;
  containerRef: RefObject<HTMLDivElement>;
  onOpenCreate: (preset: { fecha: string; horaInicio: string; horaFin: string; barberoId: string }) => void;
  onOpenEdit: (turno: AppointmentRecord) => void;
  professionalSingular?: string;
};

export function AppointmentsBoard({ barberos, turnos, date, loading, containerRef, onOpenCreate, onOpenEdit, professionalSingular = 'Barbero' }: AppointmentsBoardProps) {
  const timeColumnWidth = 64;
  const barberColumnWidth = 220;
  const slots = useMemo(() => createTimeSlots(), []);
  const disabledSlotIndicesByBarber = useMemo(() => new Map(barberos.map((barbero) => {
    const dayOfWeek = new Date(`${date}T12:00:00`).getDay();
    const dayRanges = barbero.availability.filter((range) => range.dayOfWeek === dayOfWeek);
    const disabledIndices = slots
      .filter((slot) => {
        const slotStart = slot.minutes;
        const slotEnd = slot.minutes + SLOT_MINUTES;
        return !dayRanges.some((range) => slotStart >= parseTimeToMinutes(range.startTime) && slotEnd <= parseTimeToMinutes(range.endTime));
      })
      .map((slot) => slot.index);

    return [barbero.id, disabledIndices];
  })), [barberos, date, slots]);
  const groupedAppointments = useMemo(() => {
    const map = new Map<string, AppointmentRecord[]>();
    for (const turno of turnos) {
      const list = map.get(turno.barbero.id) ?? [];
      list.push(turno);
      map.set(turno.barbero.id, list);
    }
    return map;
  }, [turnos]);

  const dragSelection = useDragTimeSelection(({ barberoId, startSlot, endSlot }) => {
    const horaInicio = slotIndexToTime(startSlot);
    const horaFin = slotIndexToTime(endSlot + 1);
    const finalEnd = startSlot === endSlot ? slotIndexToTime(endSlot + 2) : horaFin;
    onOpenCreate({ fecha: date, horaInicio, horaFin: finalEnd, barberoId });
  });

  const gridTemplateColumns = `${timeColumnWidth}px repeat(${Math.max(barberos.length, 1)}, minmax(${barberColumnWidth}px, 1fr))`;

  return (
    <div className="rounded-[2rem] border border-stone-200 bg-white shadow-sm">
      <div ref={containerRef} className="max-h-[72vh] overflow-auto rounded-[2rem]">
        <div className="min-w-full" style={{ minWidth: timeColumnWidth + barberos.length * barberColumnWidth }}>
          <div className="grid border-b border-stone-200 bg-white lg:sticky lg:top-0 lg:z-30" style={{ gridTemplateColumns }}>
            <div className="sticky left-0 z-10 flex min-h-24 items-center border-r border-stone-200 bg-white px-2 py-4 sm:px-4 lg:z-40">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-copper">Horas</p>
              </div>
            </div>
            {barberos.map((barbero) => <BarberColumnHeader key={barbero.id} barbero={barbero} />)}
          </div>

          {barberos.length ? (
            <div className="grid" style={{ gridTemplateColumns }}>
              <CalendarTimeColumn slots={slots} />
              {barberos.map((barbero) => (
                <BarberScheduleColumn
                  key={barbero.id}
                  barbero={barbero}
                  date={date}
                  slots={slots}
                  turnos={groupedAppointments.get(barbero.id) ?? []}
                  disabledSlotIndices={disabledSlotIndicesByBarber.get(barbero.id) ?? []}
                  selection={dragSelection.selection}
                  onStartSelection={dragSelection.startSelection}
                  onUpdateSelection={dragSelection.updateSelection}
                  onAppointmentClick={onOpenEdit}
                  onCreateSlot={(barberoId, slotIndex) => {
                    const horaInicio = slotIndexToTime(slotIndex);
                    const horaFin = slotIndexToTime(slotIndex + 2);
                    onOpenCreate({ fecha: date, horaInicio, horaFin, barberoId });
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="p-10 text-sm text-stone-500">Necesitás al menos un {professionalSingular.toLocaleLowerCase('es-AR')} activo para mostrar la agenda.</div>
          )}
        </div>
      </div>
      {loading ? <div className="border-t border-stone-200 px-4 py-3 text-sm text-stone-500">Actualizando agenda del día...</div> : null}
    </div>
  );
}