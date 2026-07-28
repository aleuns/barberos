import type { BarberosHttpClient } from './httpClient';
import type {
  CreateInitialBarberiaPayload,
  CreateInitialBarberiaResponse,
  PublicSpecialtyAreasResponse,
} from './types';

export function createOnboardingClient(httpClient: BarberosHttpClient) {
  return {
    listSpecialtyAreas() {
      return httpClient.get<PublicSpecialtyAreasResponse>('/public/specialty-areas');
    },
    createInitialBarberia(input: CreateInitialBarberiaPayload) {
      return httpClient.post<CreateInitialBarberiaResponse, CreateInitialBarberiaPayload>('/barberias', input);
    },
  };
}