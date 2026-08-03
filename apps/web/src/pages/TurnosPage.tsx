import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_BUSINESS_TIME_ZONE, formatLocalDateInputValue, getLocalDateString, getLocalTimeMinutes } from '@barberos/shared';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppointmentsBoard } from '../features/appointments/components/AppointmentsBoard';
import { AppointmentColorLegendDialog } from '../features/appointments/components/AppointmentColorLegendDialog';
import { AppointmentDialog } from '../features/appointments/components/AppointmentDialog';
import { DayNavigator } from '../features/appointments/components/DayNavigator';
import { type AppointmentRecord, type BarberRecord, useAppointmentsBoard } from '../features/appointments/hooks/useAppointmentsBoard';
import { appointmentLegendItems } from '../features/appointments/utils/appointmentStatusStyles';
import { HALF_DAY_MINUTES, SHORT_SCROLL_MINUTES, SLOT_HEIGHT, SLOT_MINUTES, createTimeSlots, parseTimeToMinutes } from '../features/appointments/utils/timeSlots';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canAccessPermission } from '../lib/permissions';
import { resolveProductTerminology } from '../lib/productTerminology';
import { buildTurnosCreateResourceUrl } from '../lib/turnosReturn';
import { useIsMobileLayout } from '../shared/hooks/useIsMobileLayout';
import { useI18n } from '../shared/i18n/i18n';
import { useMobileOperationalChrome } from '../shared/mobile/MobileOperationalChromeContext';

type DialogState = {
  turno?: AppointmentRecord | null;
  preset?: { fecha: string; horaInicio: string; horaFin: string; barberoId: string } | null;
  initialClienteId?: string | null;
  initialServicioId?: string | null;
};

function shiftDate(date: string, deltaDays: number) {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + deltaDays);
  return getLocalDateString(value, DEFAULT_BUSINESS_TIME_ZONE);
}

function todayDateString() {
  return getLocalDateString(new Date(), DEFAULT_BUSINESS_TIME_ZONE);
}

function getDayOfWeek(date: string) {
  return new Date(`${date}T12:00:00`).getDay();
}

function hasAvailableSlotsForDate(barberos: BarberRecord[], date: string, options?: { respectCurrentTime?: boolean }) {
  const slots = createTimeSlots();
  const dayOfWeek = getDayOfWeek(date);
  const todayDate = todayDateString();
  const nowMinutes = getLocalTimeMinutes(new Date(), DEFAULT_BUSINESS_TIME_ZONE);

  return barberos.some((barbero) => {
    const dayRanges = barbero.availability.filter((range) => range.dayOfWeek === dayOfWeek);
    if (!dayRanges.length) {
      return false;
    }

    return slots.some((slot) => {
      const slotStart = slot.minutes;
      const slotEnd = slot.minutes + SLOT_MINUTES;
      const withinAvailability = dayRanges.some((range) => slotStart >= parseTimeToMinutes(range.startTime) && slotEnd <= parseTimeToMinutes(range.endTime));
      if (!withinAvailability) {
        return false;
      }

      if (!options?.respectCurrentTime || date !== todayDate) {
        return true;
      }

      return slotStart >= nowMinutes;
    });
  });
}

function findNextDateWithAvailability(barberos: BarberRecord[], startDate: string, options?: { respectCurrentTime?: boolean; maxDaysAhead?: number }) {
  const maxDaysAhead = options?.maxDaysAhead ?? 14;
  for (let offset = 0; offset < maxDaysAhead; offset += 1) {
    const candidateDate = shiftDate(startDate, offset);
    if (hasAvailableSlotsForDate(barberos, candidateDate, { respectCurrentTime: options?.respectCurrentTime && offset === 0 })) {
      return candidateDate;
    }
  }

  return null;
}

export function TurnosPage() {
  const agenda = useAppointmentsBoard();
  const { account, sucursales, activeSucursalId, allSucursales, effectiveRole } = useAuth();
  const navigate = useNavigate();
  const isMobileLayout = useIsMobileLayout();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useI18n();
  const [dialogState, setDialogState] = useState<DialogState | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftFilterDate, setDraftFilterDate] = useState(() => todayDateString());
  const [pendingScrollTop, setPendingScrollTop] = useState<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const slotCount = createTimeSlots().length;
  const pixelsPerMinute = SLOT_HEIGHT / SLOT_MINUTES;
  const todayDate = todayDateString();
  const isProfessionalPortal = effectiveRole === 'BARBERO';
  const terminology = resolveProductTerminology(account?.productProfile);
  const canCreateClientes = canAccessPermission(effectiveRole, 'customers');
  const canCreateServicios = canAccessPermission(effectiveRole, 'services');
  const activeBranch = allSucursales ? { id: '__all__', nombre: 'Todas las sucursales', activa: true } : sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null;
  const canShowFirstUseBanner = agenda.barberos.length > 0 && agenda.turnos.length === 0;
  const nextAvailableFromToday = canShowFirstUseBanner
    ? findNextDateWithAvailability(agenda.barberos, todayDate, { respectCurrentTime: true })
    : null;
  const firstUseOnPastDate = canShowFirstUseBanner && agenda.selectedDate < todayDate;
  const firstUseTodayWithoutFutureSlots = canShowFirstUseBanner
    && agenda.selectedDate === todayDate
    && nextAvailableFromToday !== null
    && nextAvailableFromToday !== todayDate;
  const onboardingTargetDate = firstUseOnPastDate
    ? nextAvailableFromToday ?? todayDate
    : null;
  const compactDateLabel = useMemo(
    () => new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit' }).format(new Date(`${agenda.selectedDate}T00:00:00`)),
    [agenda.selectedDate],
  );
  const mobileFiltersActiveCount = agenda.selectedDate !== todayDate ? 1 : 0;
  const mobileEditMode = isMobileLayout && Boolean(dialogState);
  const handleTodayNavigation = useMemo(
    () => () => agenda.setSelectedDate(getLocalDateString(new Date(), DEFAULT_BUSINESS_TIME_ZONE)),
    [agenda.setSelectedDate],
  );

  useEffect(() => {
    if (!filtersOpen) {
      setDraftFilterDate(agenda.selectedDate);
    }
  }, [agenda.selectedDate, filtersOpen]);

  useEffect(() => {
    if (mobileEditMode && filtersOpen) {
      setFiltersOpen(false);
    }
  }, [filtersOpen, mobileEditMode]);

  const mobileFiltersContent = useMemo(() => (
    <div className="space-y-4">
      <label className="block rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-3">
        <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Fecha</span>
        <input
          type="date"
          value={draftFilterDate}
          onChange={(event) => setDraftFilterDate(event.target.value)}
          className="mt-2 w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-ink outline-none"
        />
      </label>

      <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Navegación de agenda</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => setDraftFilterDate(onboardingTargetDate ?? todayDate)}>
            Ir a hoy
          </button>
          <button type="button" className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => scrollHalfDay(-1)}>
            Media jornada arriba
          </button>
          <button type="button" className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => scrollHalfDay(1)}>
            Media jornada abajo
          </button>
          <button type="button" className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700" onClick={() => setLegendOpen(true)}>
            Ver referencias
          </button>
        </div>
      </div>

      <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 px-4 py-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">Estados</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {appointmentLegendItems.map((item) => (
            <span key={item.key} className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700">
              <span className={`h-2.5 w-2.5 rounded-full ${item.dotClassName}`} />
              {item.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  ), [draftFilterDate, onboardingTargetDate, todayDate]);

  const mobileChromeConfig = useMemo(() => {
    if (!isMobileLayout || !agenda.activeBarberiaId) {
      return null;
    }

    return {
      title: isProfessionalPortal ? 'Mis turnos' : 'Turnos',
      actions: mobileEditMode ? undefined : (
        <>
          <button type="button" className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700" onClick={() => agenda.setSelectedDate(shiftDate(agenda.selectedDate, -1))}>
            ‹
          </button>
          <button type="button" className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700" onClick={handleTodayNavigation}>
            Hoy
          </button>
          <button type="button" className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700" onClick={() => agenda.setSelectedDate(shiftDate(agenda.selectedDate, 1))}>
            ›
          </button>
          <button type="button" className="rounded-2xl border border-stone-300 bg-stone-50 px-3 py-2 text-sm font-semibold text-stone-700" onClick={() => {
            setDraftFilterDate(agenda.selectedDate);
            setFiltersOpen(true);
          }}>
            {compactDateLabel}
          </button>
          <button type="button" className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white" onClick={() => {
            setDraftFilterDate(agenda.selectedDate);
            setFiltersOpen(true);
          }}>
            Filtros{mobileFiltersActiveCount ? ` (${mobileFiltersActiveCount})` : ''}
          </button>
        </>
      ),
      filtersSheet: {
        open: mobileEditMode ? false : filtersOpen,
        title: 'Filtros de agenda',
        description: 'Cambios de fecha, navegación rápida y referencias visuales sin volver al top.',
        content: mobileFiltersContent,
        activeCount: mobileFiltersActiveCount,
        onApply: () => {
          agenda.setSelectedDate(draftFilterDate);
          setFiltersOpen(false);
        },
        onClear: () => {
          setDraftFilterDate(todayDate);
        },
        onClose: () => {
          setFiltersOpen(false);
          setDraftFilterDate(agenda.selectedDate);
        },
        clearDisabled: draftFilterDate === todayDate,
      },
    };
  }, [agenda.activeBarberiaId, agenda.selectedDate, agenda.setSelectedDate, compactDateLabel, draftFilterDate, filtersOpen, handleTodayNavigation, isMobileLayout, isProfessionalPortal, mobileEditMode, mobileFiltersActiveCount, mobileFiltersContent, todayDate]);

  useMobileOperationalChrome(mobileChromeConfig);

  useEffect(() => {
    if (pendingScrollTop !== null && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: pendingScrollTop });
      setPendingScrollTop(null);
    }
  }, [agenda.selectedDate, pendingScrollTop]);

  useEffect(() => {
    if (onboardingTargetDate && onboardingTargetDate !== agenda.selectedDate) {
      agenda.setSelectedDate(onboardingTargetDate);
    }
  }, [agenda, onboardingTargetDate]);

  useEffect(() => {
    const turnoId = searchParams.get('turnoId');
    if (!turnoId) {
      return;
    }

    let cancelled = false;
    void api.get<AppointmentRecord>(`/turnos/${turnoId}`)
      .then((response) => {
        if (cancelled) {
          return;
        }

        const turno = response.data;
        agenda.setSelectedDate(formatLocalDateInputValue(turno.fecha));
        setDialogState({ turno });
      })
      .catch(() => undefined)
      .finally(() => {
        if (cancelled) {
          return;
        }

        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('turnoId');
        setSearchParams(nextParams, { replace: true });
      });

    return () => {
      cancelled = true;
    };
  }, [agenda.setSelectedDate, searchParams, setSearchParams]);

  useEffect(() => {
    const openNewAppointment = searchParams.get('openNewAppointment') === '1';
    const createdClientId = searchParams.get('createdClientId');
    const createdServiceId = searchParams.get('createdServiceId');
    const appointmentDate = searchParams.get('appointmentDate');
    const appointmentStart = searchParams.get('appointmentStart');
    const appointmentEnd = searchParams.get('appointmentEnd');
    const appointmentBarberId = searchParams.get('appointmentBarberId');
    const selectedClientId = searchParams.get('selectedClientId');
    const selectedServiceId = searchParams.get('selectedServiceId');

    if (!openNewAppointment && !createdClientId && !createdServiceId && !appointmentDate && !appointmentStart && !appointmentEnd && !appointmentBarberId && !selectedClientId && !selectedServiceId) {
      return;
    }

    const fallbackBarber = agenda.barberos[0]?.id ?? '';
    const targetDate = appointmentDate ?? agenda.selectedDate;
    if (appointmentDate && appointmentDate !== agenda.selectedDate) {
      agenda.setSelectedDate(appointmentDate);
    }

    if (openNewAppointment) {
      setDialogState({
        preset: {
          fecha: targetDate,
          horaInicio: appointmentStart ?? '09:00',
          horaFin: appointmentEnd ?? '09:30',
          barberoId: appointmentBarberId ?? fallbackBarber,
        },
        initialClienteId: createdClientId ?? selectedClientId,
        initialServicioId: createdServiceId ?? selectedServiceId,
      });
    }

    const nextParams = new URLSearchParams(searchParams);
    ['openNewAppointment', 'createdClientId', 'createdServiceId', 'appointmentDate', 'appointmentStart', 'appointmentEnd', 'appointmentBarberId', 'selectedClientId', 'selectedServiceId'].forEach((key) => nextParams.delete(key));
    setSearchParams(nextParams, { replace: true });
  }, [agenda, searchParams, setSearchParams]);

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

  function openFirstTurno() {
    const firstBarber = agenda.barberos[0];
    if (!firstBarber) {
      return;
    }

    const targetDate = onboardingTargetDate ?? agenda.selectedDate;

    setDialogState({
      preset: {
        fecha: targetDate,
        horaInicio: '09:00',
        horaFin: '09:30',
        barberoId: firstBarber.id,
      },
    });
  }

  return (
    <div className="space-y-6">
      <div className="hidden rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm lg:block">
        <p className="text-sm uppercase tracking-[0.18em] text-copper">{isProfessionalPortal ? 'Agenda profesional' : 'Agenda operativa'}</p>
        <h1 className="mt-2 font-display text-4xl text-ink">{isProfessionalPortal ? 'Mis turnos' : 'Turnos y agenda'}</h1>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-stone-600">
          {isProfessionalPortal
            ? `La agenda muestra sólo tus turnos y tu disponibilidad dentro del ${terminology.businessSingular} activo.`
            : 'La agenda diaria consolida turnos, disponibilidad y estados operativos de la sucursal activa.'}
        </p>
      </div>

      <div className="hidden rounded-[1.75rem] border border-stone-200 bg-white px-5 py-4 shadow-sm lg:block">
        <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Sucursal activa</p>
        <p className="mt-2 text-lg font-semibold text-ink">{activeBranch?.nombre ?? 'Sucursal no disponible'}</p>
        <p className="mt-1 text-sm text-stone-600">{isProfessionalPortal ? 'Tu agenda diaria se recarga con el contexto activo de esta sucursal.' : 'La agenda diaria y la disponibilidad se recargan con el contexto de esta sucursal.'}</p>
      </div>

      <div className="hidden lg:block">
        <DayNavigator
          date={agenda.selectedDate}
          loading={agenda.loading}
          onDateChange={agenda.setSelectedDate}
          onToday={handleTodayNavigation}
          onPrevDay={() => agenda.setSelectedDate(shiftDate(agenda.selectedDate, -1))}
          onNextDay={() => agenda.setSelectedDate(shiftDate(agenda.selectedDate, 1))}
          onScrollShortUp={() => scrollByMinutes(-SHORT_SCROLL_MINUTES)}
          onScrollShortDown={() => scrollByMinutes(SHORT_SCROLL_MINUTES)}
          onScrollHalfUp={() => scrollHalfDay(-1)}
          onScrollHalfDown={() => scrollHalfDay(1)}
          onOpenLegend={() => setLegendOpen(true)}
          professionalSingular={terminology.professionalSingular}
        />
      </div>

      {agenda.error ? <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{agenda.error}</div> : null}

      <div className="hidden rounded-[1.75rem] border border-stone-200 bg-white px-5 py-3 shadow-sm lg:block">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <p className="text-xs uppercase tracking-[0.18em] text-copper">Referencia visual</p>
          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => setLegendOpen(true)}>
            Ver leyenda completa
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Disponible
          </span>
          <span className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
            Ocupado
          </span>
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Pendiente
          </span>
          <span className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-stone-100 px-3 py-2 text-xs font-semibold text-stone-700">
            <span className="h-2.5 w-2.5 rounded-full bg-stone-500" />
            No disponible
          </span>
          {appointmentLegendItems.filter((item) => item.key !== 'pendiente' && item.key !== 'bloqueado').slice(0, 2).map((item) => (
            <span key={item.key} className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700">
              <span className={`h-2.5 w-2.5 rounded-full ${item.dotClassName}`} />
              {item.label}
            </span>
          ))}
        </div>
      </div>

      {!isMobileLayout && canShowFirstUseBanner ? (
        <div className="rounded-[1.75rem] border border-emerald-200 bg-emerald-50 px-5 py-4 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-emerald-700">Primer uso</p>
              <h2 className="mt-2 font-display text-2xl text-emerald-950">
                {firstUseOnPastDate
                  ? 'Estás viendo un día pasado. Te llevamos al próximo día disponible para crear tu primer turno.'
                  : firstUseTodayWithoutFutureSlots
                    ? 'Hoy no quedan horarios futuros disponibles, pero el día actual sigue visible para revisión.'
                    : 'Hacé click en un horario libre para crear tu primer turno.'}
              </h2>
              <p className="mt-2 text-sm text-emerald-900/80">
                {firstUseOnPastDate
                  ? 'Los horarios de días anteriores quedan bloqueados. Te mostramos el próximo día con espacios utilizables para que puedas usar click o arrastre sobre la grilla.'
                  : firstUseTodayWithoutFutureSlots
                    ? 'Podés revisar la agenda de hoy y, si querés crear un turno nuevo, saltar manualmente al próximo día con disponibilidad.'
                    : 'La agenda ya te muestra qué espacios están disponibles, ocupados o bloqueados.'}
              </p>
            </div>
            <button
              type="button"
              className="rounded-2xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white"
              onClick={onboardingTargetDate
                ? () => agenda.setSelectedDate(onboardingTargetDate)
                : firstUseTodayWithoutFutureSlots && nextAvailableFromToday
                  ? () => agenda.setSelectedDate(nextAvailableFromToday)
                  : openFirstTurno}
            >
              {onboardingTargetDate || (firstUseTodayWithoutFutureSlots && nextAvailableFromToday) ? 'Ir al próximo disponible' : 'Crear turno'}
            </button>
          </div>
        </div>
      ) : null}

      <AppointmentsBoard
        barberos={agenda.barberos}
        turnos={agenda.turnos}
        date={agenda.selectedDate}
        loading={agenda.loading}
        containerRef={scrollContainerRef}
        onOpenCreate={(preset) => setDialogState({ preset })}
        onOpenEdit={(turno) => setDialogState({ turno })}
        professionalSingular={terminology.professionalSingular}
      />

      {isMobileLayout && canShowFirstUseBanner ? (
        <div className="rounded-[1.5rem] border border-emerald-200 bg-emerald-50 px-4 py-4 shadow-sm lg:hidden">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">Primer uso</p>
          <p className="mt-2 text-sm font-medium text-emerald-950">
            {firstUseOnPastDate
              ? 'Estás viendo un día pasado. Saltá al próximo día disponible para crear tu primer turno.'
              : firstUseTodayWithoutFutureSlots
                ? 'Hoy no quedan horarios futuros. Podés saltar al próximo día disponible.'
                : 'Tocá un horario libre de la agenda para crear tu primer turno.'}
          </p>
          <button
            type="button"
            className="mt-3 rounded-2xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white"
            onClick={onboardingTargetDate
              ? () => agenda.setSelectedDate(onboardingTargetDate)
              : firstUseTodayWithoutFutureSlots && nextAvailableFromToday
                ? () => agenda.setSelectedDate(nextAvailableFromToday)
                : openFirstTurno}
          >
            {onboardingTargetDate || (firstUseTodayWithoutFutureSlots && nextAvailableFromToday) ? 'Ir al próximo disponible' : 'Crear turno'}
          </button>
        </div>
      ) : null}

      <AppointmentDialog
        open={Boolean(dialogState)}
        turno={dialogState?.turno || null}
        preset={dialogState?.preset || null}
        initialClienteId={dialogState?.initialClienteId || null}
        initialServicioId={dialogState?.initialServicioId || null}
        clientes={agenda.clientes}
        servicios={agenda.servicios}
        barberos={agenda.barberos}
        onClose={() => setDialogState(null)}
        onSave={agenda.saveTurno}
        onMarkAtendido={agenda.markAtendido}
        onOpenFacturador={(turnoId) => navigate(`/app/ventas?turnoId=${turnoId}`)}
        onChangeEstado={agenda.changeTurnoEstado}
        professionalSingular={terminology.professionalSingular}
        onCreateCliente={canCreateClientes ? (context) => navigate(buildTurnosCreateResourceUrl('/app/clientes', {
          fecha: context.fecha || agenda.selectedDate,
          horaInicio: context.horaInicio,
          horaFin: context.horaFin,
          barberoId: context.barberoId,
          selectedServiceId: context.servicioId || dialogState?.initialServicioId || null,
        })) : undefined}
        onCreateServicio={canCreateServicios ? (context) => navigate(buildTurnosCreateResourceUrl('/app/servicios', {
          fecha: context.fecha || agenda.selectedDate,
          horaInicio: context.horaInicio,
          horaFin: context.horaFin,
          barberoId: context.barberoId,
          selectedClientId: context.clienteId || dialogState?.initialClienteId || null,
        })) : undefined}
      />

      <AppointmentColorLegendDialog open={legendOpen} onClose={() => setLegendOpen(false)} />
    </div>
  );
}
