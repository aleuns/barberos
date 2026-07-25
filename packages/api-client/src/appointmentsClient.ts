import type {
  AppointmentCreateInput,
  AppointmentListParams,
  AppointmentRecord,
  AppointmentStateUpdateInput,
  AppointmentUpdateInput,
} from './types';
import type { BarberosHttpClient } from './httpClient';

export function createAppointmentsClient(httpClient: BarberosHttpClient) {
  return {
    list(params: AppointmentListParams) {
      return httpClient.get<AppointmentRecord[]>('/turnos', { params });
    },
    getById(id: string) {
      return httpClient.get<AppointmentRecord>(`/turnos/${id}`);
    },
    create(input: AppointmentCreateInput) {
      return httpClient.post<AppointmentRecord, AppointmentCreateInput>('/turnos', input);
    },
    update(id: string, input: AppointmentUpdateInput) {
      return httpClient.patch<AppointmentRecord, AppointmentUpdateInput>(`/turnos/${id}`, input);
    },
    updateStatus(id: string, input: AppointmentStateUpdateInput) {
      return httpClient.patch<AppointmentRecord, AppointmentStateUpdateInput>(`/turnos/${id}/estado`, input);
    },
    markAsAttended(id: string) {
      return httpClient.post<AppointmentRecord>(`/turnos/${id}/marcar-atendido`);
    },
  };
}
