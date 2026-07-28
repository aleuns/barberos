import type { BarberosHttpClient } from './httpClient';
import type { CurrentUserPayload, RegisterPayload, SessionPayload } from './types';

export function createAuthClient(httpClient: BarberosHttpClient) {
  return {
    login(input: { email: string; password: string }) {
      return httpClient.post<SessionPayload, typeof input>('/auth/login', input);
    },
    register(input: RegisterPayload) {
      return httpClient.post<SessionPayload, RegisterPayload>('/auth/register', input);
    },
    me() {
      return httpClient.get<CurrentUserPayload>('/auth/me');
    },
  };
}