import type { BarberosHttpClient } from './httpClient';
import type { BarberListParams, BarberSummary } from './types';

export function createBarbersClient(httpClient: BarberosHttpClient) {
  return {
    list(params?: BarberListParams) {
      return httpClient.get<BarberSummary[]>('/barberos', { params });
    },
  };
}