import { useQuery } from '@tanstack/react-query';
import { fetchAppointmentsToday, getTodayAppointmentsDate } from '../api/appointmentsApi';
import { useAuth } from '../auth/AuthProvider';

export function useAppointmentsToday(date = getTodayAppointmentsDate()) {
  const { status, contextSelectionRequired } = useAuth();

  return useQuery({
    queryKey: ['appointments.today', date],
    queryFn: () => fetchAppointmentsToday(date),
    enabled: status === 'signed-in' && !contextSelectionRequired,
    staleTime: 15_000,
  });
}