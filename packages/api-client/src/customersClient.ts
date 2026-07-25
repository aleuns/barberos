import type { BarberosHttpClient } from './httpClient';
import type {
  CustomerCreateInput,
  CustomerRecord,
  CustomerSearchParams,
  CustomerSummary,
  CustomerUpdateInput,
} from './types';

export function createCustomersClient(httpClient: BarberosHttpClient) {
  return {
    search(params: CustomerSearchParams) {
      return httpClient.get<CustomerSummary[]>('/clientes', { params });
    },
    create(input: CustomerCreateInput) {
      return httpClient.post<CustomerSummary, CustomerCreateInput>('/clientes', input);
    },
    getById(id: string) {
      return httpClient.get<CustomerRecord>(`/clientes/${id}`);
    },
    async update(id: string, input: CustomerUpdateInput) {
      await httpClient.put<{ ok: true }, CustomerUpdateInput>(`/clientes/${id}`, input);
      return httpClient.get<CustomerRecord>(`/clientes/${id}`);
    },
  };
}
