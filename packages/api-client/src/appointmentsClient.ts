import type { AppointmentListParams, AppointmentRecord, AppointmentStateUpdateInput } from './types';
import type { BarberosHttpClient } from './httpClient';

export function createAppointmentsClient(httpClient: BarberosHttpClient) {
  return {
    list(params: AppointmentListParams) {
      return httpClient.get<AppointmentRecord[]>('/turnos', { params });
    },
    getById(id: string) {
      return httpClient.get<AppointmentRecord>(`/turnos/${id}`);
    },
    updateStatus(id: string, input: AppointmentStateUpdateInput) {
      return httpClient.patch<AppointmentRecord, AppointmentStateUpdateInput>(`/turnos/${id}/estado`, input);
    },
    markAsAttended(id: string) {
      return httpClient.post<AppointmentRecord>(`/turnos/${id}/marcar-atendido`);
    },
  };
}