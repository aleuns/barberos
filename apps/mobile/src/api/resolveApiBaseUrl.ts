export function resolveApiBaseUrl() {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();

  if (configured) {
    return configured;
  }

  return 'http://127.0.0.1:4000/api';
}