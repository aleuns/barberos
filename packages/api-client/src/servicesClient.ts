import type { BarberosHttpClient } from './httpClient';
import type { ServiceSummary } from './types';

export function createServicesClient(httpClient: BarberosHttpClient) {
  return {
    list() {
      return httpClient.get<ServiceSummary[]>('/servicios');
    },
  };
}