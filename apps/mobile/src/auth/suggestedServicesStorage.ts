import * as SecureStore from 'expo-secure-store';

const SUGGESTED_SERVICES_ACCOUNT_KEY = 'barberos.mobile.suggested-services-account';

function getWebStorage() {
  if (typeof globalThis === 'undefined') {
    return null;
  }
  return (globalThis as { localStorage?: Storage }).localStorage ?? null;
}

export async function loadSuggestedServicesAccountId() {
  const webStorage = getWebStorage();
  return webStorage
    ? webStorage.getItem(SUGGESTED_SERVICES_ACCOUNT_KEY)
    : SecureStore.getItemAsync(SUGGESTED_SERVICES_ACCOUNT_KEY);
}

export async function saveSuggestedServicesAccountId(accountId: string) {
  const webStorage = getWebStorage();
  if (webStorage) {
    webStorage.setItem(SUGGESTED_SERVICES_ACCOUNT_KEY, accountId);
    return;
  }
  await SecureStore.setItemAsync(SUGGESTED_SERVICES_ACCOUNT_KEY, accountId);
}

export async function clearSuggestedServicesAccountId() {
  const webStorage = getWebStorage();
  if (webStorage) {
    webStorage.removeItem(SUGGESTED_SERVICES_ACCOUNT_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(SUGGESTED_SERVICES_ACCOUNT_KEY);
}