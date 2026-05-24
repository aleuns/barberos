import axios from 'axios';
import { trustedDeviceHeaderName } from '@barberos/shared';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api',
});

const TRUSTED_DEVICE_STORAGE_KEY = 'barberos-trusted-device-token';

export function resolveAssetUrl(assetPath?: string | null) {
  if (!assetPath) {
    return null;
  }

  if (/^https?:\/\//.test(assetPath)) {
    return assetPath;
  }

  const baseURL = api.defaults.baseURL ?? window.location.origin;
  const origin = /^https?:\/\//.test(baseURL) ? new URL(baseURL).origin : window.location.origin;
  return new URL(assetPath, origin).toString();
}

export function setApiToken(token: string | null) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

export function getTrustedDeviceToken() {
  if (typeof window === 'undefined') {
    return null;
  }

  return window.localStorage.getItem(TRUSTED_DEVICE_STORAGE_KEY);
}

export function setTrustedDeviceToken(token: string | null) {
  if (typeof window === 'undefined') {
    return;
  }

  if (token) {
    window.localStorage.setItem(TRUSTED_DEVICE_STORAGE_KEY, token);
    api.defaults.headers.common[trustedDeviceHeaderName] = token;
    return;
  }

  window.localStorage.removeItem(TRUSTED_DEVICE_STORAGE_KEY);
  delete api.defaults.headers.common[trustedDeviceHeaderName];
}

const initialTrustedDeviceToken = getTrustedDeviceToken();
if (initialTrustedDeviceToken) {
  api.defaults.headers.common[trustedDeviceHeaderName] = initialTrustedDeviceToken;
}
