import type { BarberosHttpClient } from './httpClient';
import type { CustomerCreateInput, CustomerSearchParams, CustomerSummary } from './types';

export function createCustomersClient(httpClient: BarberosHttpClient) {
  return {
    search(params: CustomerSearchParams) {
      return httpClient.get<CustomerSummary[]>('/clientes', { params });
    },
    create(input: CustomerCreateInput) {
      return httpClient.post<CustomerSummary, CustomerCreateInput>('/clientes', input);
    },
  };
}