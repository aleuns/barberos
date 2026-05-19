import { type MouseEvent } from 'react';
import { AppointmentCard } from './AppointmentCard';
import type { AppointmentRecord, BarberRecord } from '../hooks/useAppointmentsBoard';
import { buildAppointmentOverlapLayout } from '../utils/appointmentLayout';
import type { TimeSlot } from '../utils/timeSlots';
import { getDayGridHeight, SLOT_HEIGHT } from '../utils/timeSlots';

type BarberScheduleColumnProps = {
  barbero: BarberRecord;
  slots: TimeSlot[];
  turnos: AppointmentRecord[];
  selection: { barberoId: string; startSlot: number; endSlot: number; valid: boolean } | null;
  onStartSelection: (barberoId: string, slotIndex: number) => void;
  onUpdateSelection: (barberoId: string, slotIndex: number) => void;
  onAppointmentClick: (turno: AppointmentRecord) => void;
};

export function BarberScheduleColumn({ barbero, slots, turnos, selection, onStartSelection, onUpdateSelection, onAppointmentClick }: BarberScheduleColumnProps) {
  const totalHeight = getDayGridHeight(slots.length);
  const activeSelection = selection?.barberoId === barbero.id ? selection : null;
  const positionedAppointments = buildAppointmentOverlapLayout(turnos);

  function getSlotIndex(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const y = event.clientY - rect.top;
    return Math.max(0, Math.min(slots.length - 1, Math.floor(y / SLOT_HEIGHT)));
  }

  const selectionTop = activeSelection ? Math.min(activeSelection.startSlot, activeSelection.endSlot) * SLOT_HEIGHT : 0;
  const selectionHeight = activeSelection ? (Math.abs(activeSelection.endSlot - activeSelection.startSlot) + 1) * SLOT_HEIGHT : 0;

  return (
    <div className="relative border-l border-stone-200">
      <div className="relative" style={{ height: totalHeight, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${SLOT_HEIGHT - 1}px, rgba(231,229,228,0.85) ${SLOT_HEIGHT - 1}px, rgba(231,229,228,0.85) ${SLOT_HEIGHT}px)` }}>
        <div className="absolute inset-0 z-0" onMouseDown={(event) => onStartSelection(barbero.id, getSlotIndex(event))} onMouseMove={(event) => { if (event.buttons === 1) onUpdateSelection(barbero.id, getSlotIndex(event)); }} />
        {activeSelection ? <div className={`pointer-events-none absolute left-2 right-2 rounded-[1.2rem] border-2 border-dashed ${activeSelection.valid ? 'border-copper bg-copper/12' : 'border-red-500 bg-red-100/70'}`} style={{ top: selectionTop + 2, height: Math.max(selectionHeight - 4, SLOT_HEIGHT - 4) }} /> : null}
        {positionedAppointments.map((turno) => <AppointmentCard key={turno.id} turno={turno} layout={turno} onClick={onAppointmentClick} />)}
      </div>
    </div>
  );
}