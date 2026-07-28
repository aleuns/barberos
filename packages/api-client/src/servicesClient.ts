import {
  applyServicePresetResultSchema,
  type ApplyServicePresetInput,
} from '@barberos/shared';
import type { BarberosHttpClient } from './httpClient';
import type { ServiceSummary } from './types';

export function createServicesClient(httpClient: BarberosHttpClient) {
  return {
    list() {
      return httpClient.get<ServiceSummary[]>('/servicios');
    },
    async applyPreset(input: ApplyServicePresetInput) {
      const response = await httpClient.post<unknown, ApplyServicePresetInput>('/servicios/presets/aplicar', input);
      return applyServicePresetResultSchema.parse(response);
    },
  };
}