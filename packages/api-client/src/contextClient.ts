import type { BarberosHttpClient } from './httpClient';
import type { SelectBarberiaResponse, SelectSucursalResponse } from './types';

export function createContextClient(httpClient: BarberosHttpClient) {
  return {
    selectBarberia(input: { barberiaId: string }) {
      return httpClient.post<SelectBarberiaResponse, typeof input>('/barberias/seleccionar', input);
    },
    selectSucursal(input: { sucursalId: string | null }) {
      return httpClient.post<SelectSucursalResponse, typeof input>('/sucursales/seleccionar', input);
    },
  };
}