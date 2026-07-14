import { useQuery } from '@tanstack/react-query';
import { fetchAppointmentDetail } from '../api/appointmentsApi';
import { useAuth } from '../auth/AuthProvider';

export function useAppointmentDetail(appointmentId: string) {
  const { status, contextSelectionRequired } = useAuth();

  return useQuery({
    queryKey: ['appointments.detail', appointmentId],
    queryFn: () => fetchAppointmentDetail(appointmentId),
    enabled: status === 'signed-in' && !contextSelectionRequired && Boolean(appointmentId),
    staleTime: 15_000,
  });
}