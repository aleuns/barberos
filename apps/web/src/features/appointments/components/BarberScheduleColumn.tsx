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
  disabledSlotIndices: number[];
  selection: { barberoId: string; startSlot: number; endSlot: number; valid: boolean } | null;
  onStartSelection: (barberoId: string, slotIndex: number, valid?: boolean) => void;
  onUpdateSelection: (barberoId: string, slotIndex: number, valid?: boolean) => void;
  onAppointmentClick: (turno: AppointmentRecord) => void;
};

export function BarberScheduleColumn({ barbero, slots, turnos, disabledSlotIndices, selection, onStartSelection, onUpdateSelection, onAppointmentClick }: BarberScheduleColumnProps) {
  const totalHeight = getDayGridHeight(slots.length);
  const activeSelection = selection?.barberoId === barbero.id ? selection : null;
  const positionedAppointments = buildAppointmentOverlapLayout(turnos);
  const disabledSlotIndexSet = new Set(disabledSlotIndices);

  function getSlotIndex(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const y = event.clientY - rect.top;
    return Math.max(0, Math.min(slots.length - 1, Math.floor(y / SLOT_HEIGHT)));
  }

  function isRangeEnabled(startSlot: number, endSlot: number) {
    const minSlot = Math.min(startSlot, endSlot);
    const maxSlot = Math.max(startSlot, endSlot);

    for (let index = minSlot; index <= maxSlot; index += 1) {
      if (disabledSlotIndexSet.has(index)) {
        return false;
      }
    }

    return true;
  }

  const selectionTop = activeSelection ? Math.min(activeSelection.startSlot, activeSelection.endSlot) * SLOT_HEIGHT : 0;
  const selectionHeight = activeSelection ? (Math.abs(activeSelection.endSlot - activeSelection.startSlot) + 1) * SLOT_HEIGHT : 0;

  return (
    <div className="relative border-l border-stone-200">
      <div className="relative" style={{ height: totalHeight, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${SLOT_HEIGHT - 1}px, rgba(231,229,228,0.85) ${SLOT_HEIGHT - 1}px, rgba(231,229,228,0.85) ${SLOT_HEIGHT}px)` }}>
        {slots.map((slot) => disabledSlotIndexSet.has(slot.index) ? (
          <div key={`${barbero.id}-${slot.index}`} className="pointer-events-none absolute inset-x-0 z-0 bg-stone-300/35" style={{ top: slot.index * SLOT_HEIGHT, height: SLOT_HEIGHT }} />
        ) : null)}
        <div
          className="absolute inset-0 z-10"
          onMouseDown={(event) => {
            const slotIndex = getSlotIndex(event);
            if (disabledSlotIndexSet.has(slotIndex)) {
              return;
            }
            onStartSelection(barbero.id, slotIndex, true);
          }}
          onMouseMove={(event) => {
            if (event.buttons !== 1 || !activeSelection) {
              return;
            }

            const slotIndex = getSlotIndex(event);
            onUpdateSelection(barbero.id, slotIndex, isRangeEnabled(activeSelection.startSlot, slotIndex));
          }}
        />
        {activeSelection ? <div className={`pointer-events-none absolute left-2 right-2 rounded-[1.2rem] border-2 border-dashed ${activeSelection.valid ? 'border-copper bg-copper/12' : 'border-red-500 bg-red-100/70'}`} style={{ top: selectionTop + 2, height: Math.max(selectionHeight - 4, SLOT_HEIGHT - 4) }} /> : null}
        {positionedAppointments.map((turno) => <AppointmentCard key={turno.id} turno={turno} layout={turno} onClick={onAppointmentClick} />)}
      </div>
    </div>
  );
}