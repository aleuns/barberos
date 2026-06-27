import { env } from './env';

export function resolveWhatsAppGraphApiVersion() {
  return env.WHATSAPP_GRAPH_API_VERSION;
}

export function buildWhatsAppGraphApiUrl(path: string, graphApiVersion = resolveWhatsAppGraphApiVersion()) {
  return `https://graph.facebook.com/${graphApiVersion}/${path}`;
}