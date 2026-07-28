import { useQueries } from '@tanstack/react-query';
import { fetchAppointmentsForDate, getTodayAppointmentsDate } from '../api/appointmentsApi';
import { useAuth } from '../auth/AuthProvider';
import { getMobileTerminology } from '../lib/mobileTerminology';

const RANGE_DAYS = 7;

function addDays(date: string, amount: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function formatAgendaDate(date: string) {
  const value = new Date(`${date}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat('es-AR', { weekday: 'short', timeZone: 'UTC' }).format(value).replace('.', '');
  const month = new Intl.DateTimeFormat('es-AR', { month: 'short', timeZone: 'UTC' }).format(value).replace('.', '');
  return `${capitalize(weekday)} ${value.getUTCDate()} ${capitalize(month)}`;
}

export function useAgendaDateRange(selectedDate: string) {
  const { contextSelectionRequired, session, status } = useAuth();
  const terminology = getMobileTerminology(session?.account?.productProfile);
  const startDate = getTodayAppointmentsDate();
  const dates = Array.from({ length: RANGE_DAYS }, (_, index) => addDays(startDate, index));
  const enabled = status === 'signed-in' && !contextSelectionRequired;
  const queries = useQueries({
    queries: dates.map((date) => ({
      queryKey: ['appointments.day', date, session?.activeBarberiaId, session?.activeSucursalId],
      queryFn: () => fetchAppointmentsForDate(date),
      enabled,
      staleTime: 15_000,
    })),
  });
  const selectedIndex = Math.max(0, dates.indexOf(selectedDate));
  const selectedQuery = queries[selectedIndex]!;

  return {
    dates,
    items: dates.map((date, index) => ({
      id: date,
      dateLabel: formatAgendaDate(date),
      metricLabel: queries[index]?.isLoading ? '…' : `${queries[index]?.data?.length ?? 0} t`,
      accessibilityLabel: `${formatAgendaDate(date)}, ${queries[index]?.data?.length ?? 0} ${terminology.appointmentPlural.toLowerCase()}`,
    })),
    selectedQuery,
  };
}
