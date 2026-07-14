import type { BarberosHttpClient } from './httpClient';
import type { CurrentUserPayload, SessionPayload } from './types';

export function createAuthClient(httpClient: BarberosHttpClient) {
  return {
    login(input: { email: string; password: string }) {
      return httpClient.post<SessionPayload, typeof input>('/auth/login', input);
    },
    me() {
      return httpClient.get<CurrentUserPayload>('/auth/me');
    },
  };
}