import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import {
  getWhatsAppChannelById,
  updateWhatsAppChannelSessionState,
  type ResolvedWhatsAppChannel,
} from './whatsapp-channel.service';

function buildOperationalError(message: string, name: string) {
  const error = new Error(message);
  error.name = name;
  return error;
}

function normalizeNullableString(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function extractWahaState(body: Record<string, unknown>) {
  return normalizeNullableString(body?.status)
    ?? normalizeNullableString(body?.state)
    ?? 'STARTING';
}

function extractWahaInstanceId(body: Record<string, unknown>) {
  const nested = body?.instance && typeof body.instance === 'object'
    ? body.instance as Record<string, unknown>
    : {};
  return normalizeNullableString(body?.instanceId)
    ?? normalizeNullableString(nested?.id)
    ?? normalizeNullableString(body?.id);
}

function extractWahaMe(body: Record<string, unknown>) {
  const me = body?.me && typeof body.me === 'object' && !Array.isArray(body.me)
    ? body.me as Record<string, unknown>
    : null;
  const phone = normalizeNullableString(me?.id)
    ?? normalizeNullableString(me?.phone)
    ?? normalizeNullableString(me?.phoneNumber);
  return { me, phone };
}

function buildWahaFailedError(name: string, fallbackMessage: string, rawBody: string) {
  let parsedMessage: string | null = null;
  try {
    const parsed = JSON.parse(rawBody) as { message?: unknown; error?: unknown };
    parsedMessage = typeof parsed.message === 'string'
      ? parsed.message
      : typeof parsed.error === 'string'
        ? parsed.error
        : (typeof parsed.error === 'object' && parsed.error !== null
            ? String((parsed.error as { message?: unknown }).message ?? rawBody)
            : null);
  } catch {
    parsedMessage = null;
  }

  const message = parsedMessage && parsedMessage.trim().length > 0 ? parsedMessage : rawBody;
  return buildOperationalError(message || fallbackMessage, name);
}

async function wahaFetch(url: string, init: RequestInit = {}) {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> ?? {}),
  };
  if (env.WAHA_API_KEY) {
    headers['X-Api-Key'] = env.WAHA_API_KEY;
  }

  return fetch(url, { ...init, headers });
}

async function resolveWahaChannelForSession(channelId: string): Promise<ResolvedWhatsAppChannel> {
  if (!env.WAHA_API_URL) {
    throw buildOperationalError('Falta WAHA_API_URL en el entorno para gestionar sesiones WAHA.', 'WAHA_MISSING_CONFIGURATION');
  }

  const channel = await getWhatsAppChannelById(channelId);
  if (!channel) {
    throw buildOperationalError('No encontramos el canal WhatsApp solicitado.', 'WHATSAPP_CHANNEL_NOT_FOUND');
  }

  if (channel.provider !== 'WAHA') {
    throw buildOperationalError('El canal WhatsApp no es del provider WAHA.', 'WHATSAPP_CHANNEL_WRONG_PROVIDER');
  }

  if (!channel.wahaSessionId) {
    throw buildOperationalError('El canal WAHA no tiene sesión configurada (wahaSessionId).', 'WAHA_MISSING_CONFIGURATION');
  }

  return channel;
}

function encodeWahaSession(sessionId: string) {
  return encodeURIComponent(sessionId);
}

export async function startWahaSession(input: {
  channelId: string;
  requestedByUserId: string;
}) {
  const channel = await resolveWahaChannelForSession(input.channelId);
  const sessionId = channel.wahaSessionId!;

  const response = await wahaFetch(`${env.WAHA_API_URL}/api/sessions/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: sessionId, config: {} }),
  });

  if (!response.ok) {
    const rawBody = await response.text();
    throw buildWahaFailedError('WAHA_SESSION_START_FAILED', 'No pudimos iniciar la sesión WAHA.', rawBody);
  }

  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  const state = extractWahaState(body);
  const instanceId = extractWahaInstanceId(body);

  const updated = await updateWhatsAppChannelSessionState({
    channelId: channel.id!,
    wahaSessionState: state,
    wahaInstanceId: instanceId,
  });

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.requestedByUserId,
      action: 'WAHA_SESSION_STARTED',
      entityType: 'WhatsAppChannel',
      entityId: channel.id,
      metadataJson: {
        wahaSessionId: sessionId,
        instanceId,
        reportedState: state,
      },
    },
  });

  return {
    channel: updated,
    session: {
      name: sessionId,
      instanceId,
      state,
    },
  };
}

export async function getWahaSessionQr(input: { channelId: string }) {
  const channel = await resolveWahaChannelForSession(input.channelId);
  const sessionId = channel.wahaSessionId!;

  const response = await wahaFetch(`${env.WAHA_API_URL}/api/sessions/${encodeWahaSession(sessionId)}/qr`);

  if (!response.ok) {
    const rawBody = await response.text();
    throw buildWahaFailedError('WAHA_SESSION_STATE_FAILED', 'No pudimos obtener el QR de la sesión WAHA.', rawBody);
  }

  const contentType = response.headers.get('content-type') ?? '';

  if (contentType.includes('application/json')) {
    const body = await response.json().catch(() => ({})) as Record<string, unknown>;
    const qrDataUrl = normalizeNullableString(body?.qr) ?? normalizeNullableString(body?.data);
    if (!qrDataUrl) {
      throw buildOperationalError('WAHA no devolvió un QR en la respuesta.', 'WAHA_SESSION_STATE_FAILED');
    }
    return { qrDataUrl, session: sessionId };
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  return {
    qrDataUrl: `data:image/png;base64,${buffer.toString('base64')}`,
    session: sessionId,
  };
}

export async function getWahaSessionState(input: { channelId: string }) {
  const channel = await resolveWahaChannelForSession(input.channelId);
  const sessionId = channel.wahaSessionId!;

  const response = await wahaFetch(`${env.WAHA_API_URL}/api/sessions/${encodeWahaSession(sessionId)}`);

  if (!response.ok) {
    const rawBody = await response.text();
    throw buildWahaFailedError('WAHA_SESSION_STATE_FAILED', 'No pudimos consultar el estado de la sesión WAHA.', rawBody);
  }

  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  const status = normalizeNullableString(body?.status)
    ?? normalizeNullableString(body?.state)
    ?? 'UNKNOWN';
  const instanceId = extractWahaInstanceId(body);
  const { me, phone } = extractWahaMe(body);

  return {
    session: sessionId,
    status,
    instanceId,
    me,
    phone,
  };
}

export async function stopWahaSession(input: {
  channelId: string;
  requestedByUserId: string;
}) {
  const channel = await resolveWahaChannelForSession(input.channelId);
  const sessionId = channel.wahaSessionId!;

  const response = await wahaFetch(`${env.WAHA_API_URL}/api/sessions/${encodeWahaSession(sessionId)}/stop`, {
    method: 'POST',
  });

  if (!response.ok) {
    const rawBody = await response.text();
    throw buildWahaFailedError('WAHA_SESSION_STOP_FAILED', 'No pudimos detener la sesión WAHA.', rawBody);
  }

  const updated = await updateWhatsAppChannelSessionState({
    channelId: channel.id!,
    wahaSessionState: 'STOPPED',
  });

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.requestedByUserId,
      action: 'WAHA_SESSION_STOPPED',
      entityType: 'WhatsAppChannel',
      entityId: channel.id,
      metadataJson: {
        wahaSessionId: sessionId,
      },
    },
  });

  return {
    channel: updated,
    session: {
      name: sessionId,
      state: 'STOPPED',
    },
  };
}
