import * as SecureStore from 'expo-secure-store';

const SESSION_TOKEN_KEY = 'barberos.mobile.session-token';

function getWebStorage() {
  if (typeof globalThis === 'undefined') {
    return null;
  }

  const maybeStorage = (globalThis as { localStorage?: Storage }).localStorage;
  return maybeStorage ?? null;
}

export async function loadSessionToken() {
  const webStorage = getWebStorage();
  if (webStorage) {
    return webStorage.getItem(SESSION_TOKEN_KEY);
  }

  return SecureStore.getItemAsync(SESSION_TOKEN_KEY);
}

export async function saveSessionToken(token: string) {
  const webStorage = getWebStorage();
  if (webStorage) {
    webStorage.setItem(SESSION_TOKEN_KEY, token);
    return;
  }

  await SecureStore.setItemAsync(SESSION_TOKEN_KEY, token);
}

export async function clearSessionToken() {
  const webStorage = getWebStorage();
  if (webStorage) {
    webStorage.removeItem(SESSION_TOKEN_KEY);
    return;
  }

  await SecureStore.deleteItemAsync(SESSION_TOKEN_KEY);
}