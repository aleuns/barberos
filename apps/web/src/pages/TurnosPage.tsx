import { useEffect, useRef, useState } from 'react';
import { formatLocalDateInputValue } from '@barberos/shared';
import { useNavigate } from 'react-router-dom';
import { AppointmentsBoard } from '../features/appointments/components/AppointmentsBoard';
import { AppointmentColorLegendDialog } from '../features/appointments/components/AppointmentColorLegendDialog';
import { AppointmentDialog } from '../features/appointments/components/AppointmentDialog';
import { DayNavigator } from '../features/appointments/components/DayNavigator';
import { type AppointmentRecord, useAppointmentsBoard } from '../features/appointments/hooks/useAppointmentsBoard';
import { HALF_DAY_MINUTES, SHORT_SCROLL_MINUTES, SLOT_HEIGHT, SLOT_MINUTES, createTimeSlots } from '../features/appointments/utils/timeSlots';
import { useAuth } from '../lib/auth';
import { useI18n } from '../shared/i18n/i18n';

type DialogState = {
  turno?: AppointmentRecord | null;
  preset?: { fecha: string; horaInicio: string; horaFin: string; barberoId: string } | null;
};

function shiftDate(date: string, deltaDays: number) {
  const value = new Date(`${date}T00:00:00`);
  value.setDate(value.getDate() + deltaDays);
  return formatLocalDateInputValue(value);
}

export function TurnosPage() {
  const agenda = useAppointmentsBoard();
  const { sucursales, activeSucursalId, allSucursales } = useAuth();
  const navigate = useNavigate();
  const { t } = useI18n();
  const [dialogState, setDialogState] = useState<DialogState | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);
  const [pendingScrollTop, setPendingScrollTop] = useState<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const slotCount = createTimeSlots().length;
  const pixelsPerMinute = SLOT_HEIGHT / SLOT_MINUTES;
  const activeBranch = allSucursales ? { id: '__all__', nombre: 'Todas las sucursales', activa: true } : sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null;

  useEffect(() => {
    if (pendingScrollTop !== null && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: pendingScrollTop });
      setPendingScrollTop(null);
    }
  }, [agenda.selectedDate, pendingScrollTop]);

  function scrollByMinutes(minutes: number) {
    scrollContainerRef.current?.scrollBy({ top: minutes * pixelsPerMinute, behavior: 'smooth' });
  }

  function scrollHalfDay(direction: 1 | -1) {
    const container = scrollContainerRef.current;
    if (!container) return;

    const nextTop = container.scrollTop + direction * HALF_DAY_MINUTES * pixelsPerMinute;
    const maxTop = slotCount * SLOT_HEIGHT - container.clientHeight;

    if (nextTop < 0) {
      agenda.setSelectedDate(shiftDate(agenda.selectedDate, -1));
      setPendingScrollTop(Math.max(maxTop / 2, 0));
      return;
    }

    if (nextTop > maxTop) {
      agenda.setSelectedDate(shiftDate(agenda.selectedDate, 1));
      setPendingScrollTop(0);
      return;
    }

    container.scrollTo({ top: nextTop, behavior: 'smooth' });
  }

  if (!agenda.activeBarberiaId) {
    return (
      <div className="rounded-[2rem] border border-dashed border-stone-300 bg-white p-10 text-center shadow-sm">
        <p className="text-sm uppercase tracking-[0.18em] text-copper">{t('appointmentsPage.eyebrow')}</p>
        <h1 className="mt-2 font-display text-4xl text-ink">{t('appointmentsPage.title')}</h1>
        <p className="mx-auto mt-4 max-w-xl text-sm text-stone-600">{t('appointmentsPage.missingActiveBranch')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-[1.75rem] border border-stone-200 bg-white px-5 py-4 shadow-sm">
        <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Sucursal activa</p>
        <p className="mt-2 text-lg font-semibold text-ink">{activeBranch?.nombre ?? 'Sucursal no disponible'}</p>
        <p className="mt-1 text-sm text-stone-600">La agenda diaria y la disponibilidad se recargan con el contexto de esta sucursal.</p>
      </div>

      <DayNavigator
        date={agenda.selectedDate}
        loading={agenda.loading}
        onDateChange={agenda.setSelectedDate}
        onToday={() => agenda.setSelectedDate(formatLocalDateInputValue(new Date()))}
        onPrevDay={() => agenda.setSelectedDate(shiftDate(agenda.selectedDate, -1))}
        onNextDay={() => agenda.setSelectedDate(shiftDate(agenda.selectedDate, 1))}
        onScrollShortUp={() => scrollByMinutes(-SHORT_SCROLL_MINUTES)}
        onScrollShortDown={() => scrollByMinutes(SHORT_SCROLL_MINUTES)}
        onScrollHalfUp={() => scrollHalfDay(-1)}
        onScrollHalfDown={() => scrollHalfDay(1)}
        onOpenLegend={() => setLegendOpen(true)}
      />

      {agenda.error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{agenda.error}</div> : null}

      <AppointmentsBoard
        barberos={agenda.barberos}
        turnos={agenda.turnos}
        date={agenda.selectedDate}
        loading={agenda.loading}
        containerRef={scrollContainerRef}
        onOpenCreate={(preset) => setDialogState({ preset })}
        onOpenEdit={(turno) => setDialogState({ turno })}
      />

      <AppointmentDialog
        open={Boolean(dialogState)}
        turno={dialogState?.turno || null}
        preset={dialogState?.preset || null}
        clientes={agenda.clientes}
        servicios={agenda.servicios}
        barberos={agenda.barberos}
        onClose={() => setDialogState(null)}
        onSave={agenda.saveTurno}
        onMarkAtendido={agenda.markAtendido}
        onOpenFacturador={(turnoId) => navigate(`/app/ventas?turnoId=${turnoId}`)}
        onChangeEstado={agenda.changeTurnoEstado}
      />

      <AppointmentColorLegendDialog open={legendOpen} onClose={() => setLegendOpen(false)} />
    </div>
  );
}
