import { useMemo, useState } from 'react';
import { AppointmentCard } from './AppointmentCard';
import type { AppointmentRecord, BarberRecord } from '../hooks/useAppointmentsBoard';
import { buildAppointmentOverlapLayout } from '../utils/appointmentLayout';
import type { TimeSlot } from '../utils/timeSlots';
import { getAppointmentVisualState } from '../utils/appointmentStatusStyles';
import { getDayGridHeight, parseTimeToMinutes, SLOT_HEIGHT } from '../utils/timeSlots';

type BarberScheduleColumnProps = {
  barbero: BarberRecord;
  date: string;
  slots: TimeSlot[];
  turnos: AppointmentRecord[];
  disabledSlotIndices: number[];
  selection: { barberoId: string; startSlot: number; endSlot: number; valid: boolean } | null;
  onStartSelection: (barberoId: string, slotIndex: number, valid?: boolean) => void;
  onUpdateSelection: (barberoId: string, slotIndex: number, valid?: boolean) => void;
  onAppointmentClick: (turno: AppointmentRecord) => void;
  onCreateSlot: (barberoId: string, slotIndex: number) => void;
};

export function BarberScheduleColumn({ barbero, date, slots, turnos, disabledSlotIndices, selection, onStartSelection, onUpdateSelection, onAppointmentClick, onCreateSlot }: BarberScheduleColumnProps) {
  const totalHeight = getDayGridHeight(slots.length);
  const activeSelection = selection?.barberoId === barbero.id ? selection : null;
  const positionedAppointments = buildAppointmentOverlapLayout(turnos);
  const disabledSlotIndexSet = new Set(disabledSlotIndices);
  const [hoveredSlotIndex, setHoveredSlotIndex] = useState<number | null>(null);

  const todayKey = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, []);
  const nowMinutes = useMemo(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }, []);

  const slotVisuals = useMemo(() => slots.map((slot) => {
    const slotStart = slot.minutes;
    const slotEnd = slot.minutes + 15;
    const overlappingAppointments = turnos.filter((turno) => parseTimeToMinutes(turno.horaInicio) < slotEnd && parseTimeToMinutes(turno.horaFin) > slotStart);
    const primaryAppointment = overlappingAppointments[0] ?? null;
    const primaryVisualState = primaryAppointment ? getAppointmentVisualState(primaryAppointment) : null;
    const isBlocked = disabledSlotIndexSet.has(slot.index) || primaryVisualState === 'bloqueado';
    const isPending = primaryVisualState === 'pendiente';
    const isOccupied = Boolean(primaryAppointment) && !isPending && !isBlocked;
    const isPast = date < todayKey || (date === todayKey && slotStart < nowMinutes);
    const isSelected = activeSelection ? slot.index >= Math.min(activeSelection.startSlot, activeSelection.endSlot) && slot.index <= Math.max(activeSelection.startSlot, activeSelection.endSlot) : false;
    const isAvailable = !isBlocked && !isOccupied && !isPending && !isPast;

    let title = `Horario no disponible a las ${slot.time}`;
    let ariaLabel = title;

    if (isAvailable) {
      title = `Crear turno a las ${slot.time}`;
      ariaLabel = `Horario disponible a las ${slot.time}. Click para crear turno.`;
    } else if (isPending && primaryAppointment) {
      title = 'Solicitud pendiente de aprobación';
      ariaLabel = `Horario con solicitud pendiente a las ${slot.time}. ${primaryAppointment.cliente.nombre} ${primaryAppointment.cliente.apellido}.`;
    } else if (isOccupied && primaryAppointment) {
      title = `${primaryAppointment.cliente.nombre} ${primaryAppointment.cliente.apellido} · ${primaryAppointment.servicio.nombre}`;
      ariaLabel = `Horario ocupado a las ${slot.time} por ${primaryAppointment.cliente.nombre} ${primaryAppointment.cliente.apellido}.`;
    } else if (isPast) {
      title = `Horario pasado a las ${slot.time}`;
      ariaLabel = title;
    }

    return {
      slot,
      isBlocked,
      isPending,
      isOccupied,
      isPast,
      isSelected,
      isAvailable,
      title,
      ariaLabel,
    };
  }), [activeSelection, date, disabledSlotIndexSet, nowMinutes, slots, todayKey, turnos]);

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

  const hoveredSlot = hoveredSlotIndex !== null ? slotVisuals.find((slot) => slot.slot.index === hoveredSlotIndex) ?? null : null;

  function createSingleSlot(slotIndex: number) {
    onCreateSlot(barbero.id, slotIndex);
  }

  return (
    <div className="relative border-l border-stone-200">
      <div className="relative" style={{ height: totalHeight, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${SLOT_HEIGHT - 1}px, rgba(231,229,228,0.85) ${SLOT_HEIGHT - 1}px, rgba(231,229,228,0.85) ${SLOT_HEIGHT}px)` }}>
        {slotVisuals.map((slotState) => (
          <button
            key={`${barbero.id}-${slotState.slot.index}`}
            type="button"
            aria-label={slotState.ariaLabel}
            title={slotState.title}
            disabled={!slotState.isAvailable}
            onFocus={() => setHoveredSlotIndex(slotState.slot.index)}
            onBlur={() => setHoveredSlotIndex((current) => current === slotState.slot.index ? null : current)}
            onMouseEnter={() => setHoveredSlotIndex(slotState.slot.index)}
            onMouseLeave={() => setHoveredSlotIndex((current) => current === slotState.slot.index ? null : current)}
            onMouseDown={() => {
              if (!slotState.isAvailable) {
                return;
              }
              onStartSelection(barbero.id, slotState.slot.index, true);
            }}
            onMouseMove={(event) => {
              if ((event.buttons ?? 0) !== 1 || !activeSelection || !slotState.isAvailable) {
                return;
              }

              onUpdateSelection(barbero.id, slotState.slot.index, isRangeEnabled(activeSelection.startSlot, slotState.slot.index));
            }}
            onTouchStart={() => {
              if (!slotState.isAvailable) {
                return;
              }
              onStartSelection(barbero.id, slotState.slot.index, true);
            }}
            onClick={() => {
              if (!slotState.isAvailable) {
                return;
              }

              createSingleSlot(slotState.slot.index);
            }}
            onKeyDown={(event) => {
              if (!slotState.isAvailable || (event.key !== 'Enter' && event.key !== ' ')) {
                return;
              }

              event.preventDefault();
              createSingleSlot(slotState.slot.index);
            }}
            className={`absolute inset-x-0 z-0 w-full border-t px-2 text-left outline-none transition ${
              slotState.isAvailable
                ? 'cursor-pointer border-emerald-100 bg-emerald-50/70 hover:bg-emerald-100/80 focus-visible:ring-2 focus-visible:ring-emerald-400'
                : slotState.isPending
                  ? 'cursor-default border-amber-100 bg-amber-50/75'
                  : slotState.isOccupied
                    ? 'cursor-default border-sky-100 bg-sky-50/70'
                    : slotState.isBlocked
                      ? 'cursor-not-allowed border-stone-200 bg-stone-200/80 opacity-85'
                      : 'cursor-default border-stone-100 bg-white opacity-55'
            } ${slotState.isSelected ? 'ring-2 ring-copper/50' : ''}`}
            style={{ top: slotState.slot.index * SLOT_HEIGHT, height: SLOT_HEIGHT }}
          >
            <span className="sr-only">{slotState.ariaLabel}</span>
            {slotState.isAvailable ? <span className="pointer-events-none inline-flex h-full items-center text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-700 sm:hidden">Libre</span> : null}
            {slotState.isPending ? <span className="pointer-events-none inline-flex h-full items-center text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-700 sm:hidden">Pend.</span> : null}
          </button>
        ))}
        {activeSelection ? <div className={`pointer-events-none absolute left-2 right-2 rounded-[1.2rem] border-2 border-dashed ${activeSelection.valid ? 'border-copper bg-copper/12' : 'border-red-500 bg-red-100/70'}`} style={{ top: selectionTop + 2, height: Math.max(selectionHeight - 4, SLOT_HEIGHT - 4) }} /> : null}
        {positionedAppointments.map((turno) => <AppointmentCard key={turno.id} turno={turno} layout={turno} onClick={onAppointmentClick} />)}
        {hoveredSlot ? (
          <div className="pointer-events-none absolute bottom-2 left-2 right-2 z-20 rounded-xl bg-black/75 px-2 py-1 text-[10px] font-medium text-white sm:text-xs">
            {hoveredSlot.isAvailable ? `Crear turno a las ${hoveredSlot.slot.time}` : hoveredSlot.title}
          </div>
        ) : null}
      </div>
    </div>
  );
}