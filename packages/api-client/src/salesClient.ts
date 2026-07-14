import type { BarberosHttpClient } from './httpClient';
import type { SaleCreateInput, SalePaymentInput, SaleRecord } from './types';

export function createSalesClient(httpClient: BarberosHttpClient) {
  return {
    create(input: SaleCreateInput) {
      return httpClient.post<SaleRecord, SaleCreateInput>('/ventas', input);
    },
    createOrGetFromAppointment(turnoId: string) {
      return httpClient.post<SaleRecord>(`/ventas/desde-turno/${turnoId}`);
    },
    getById(id: string) {
      return httpClient.get<SaleRecord>(`/ventas/${id}`);
    },
    confirm(id: string) {
      return httpClient.post<SaleRecord>(`/ventas/${id}/confirmar`);
    },
    collect(id: string, input: SalePaymentInput) {
      return httpClient.post<SaleRecord, SalePaymentInput>(`/ventas/${id}/cobros`, input);
    },
  };
}