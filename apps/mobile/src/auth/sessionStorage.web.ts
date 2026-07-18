const SESSION_TOKEN_KEY = 'barberos.mobile.session-token';

export async function loadSessionToken() {
  return window.localStorage.getItem(SESSION_TOKEN_KEY);
}

export async function saveSessionToken(token: string) {
  window.localStorage.setItem(SESSION_TOKEN_KEY, token);
}

export async function clearSessionToken() {
  window.localStorage.removeItem(SESSION_TOKEN_KEY);
}