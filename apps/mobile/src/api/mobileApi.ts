import {
  createAppointmentsClient,
  createAuthClient,
  createBarbersClient,
  createContextClient,
  createCustomersClient,
  createHttpClient,
  createSalesClient,
  createServicesClient,
} from '@barberos/api-client';
import { resolveApiBaseUrl } from './resolveApiBaseUrl';

const httpClient = createHttpClient({
  baseURL: resolveApiBaseUrl(),
});

export const mobileApi = {
  httpClient,
  authClient: createAuthClient(httpClient),
  barbersClient: createBarbersClient(httpClient),
  contextClient: createContextClient(httpClient),
  customersClient: createCustomersClient(httpClient),
  appointmentsClient: createAppointmentsClient(httpClient),
  salesClient: createSalesClient(httpClient),
  servicesClient: createServicesClient(httpClient),
};