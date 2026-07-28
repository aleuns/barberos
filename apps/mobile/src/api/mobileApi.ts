import {
  createAppointmentsClient,
  createAuthClient,
  createBarbersClient,
  createContextClient,
  createCustomersClient,
  createHttpClient,
  createOnboardingClient,
  createSalesClient,
  createServicesClient,
} from '@barberos/api-client';
import { resolveApiBaseUrl } from './resolveApiBaseUrl';

const httpClient = createHttpClient({
  baseURL: resolveApiBaseUrl(),
});

export const mobileApi = {
  httpClient,
  onboardingClient: createOnboardingClient(httpClient),
  authClient: createAuthClient(httpClient),
  barbersClient: createBarbersClient(httpClient),
  contextClient: createContextClient(httpClient),
  customersClient: createCustomersClient(httpClient),
  appointmentsClient: createAppointmentsClient(httpClient),
  salesClient: createSalesClient(httpClient),
  servicesClient: createServicesClient(httpClient),
};