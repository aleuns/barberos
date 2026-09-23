import { buildWhatsAppGraphApiUrl } from '../lib/whatsapp-graph-api';
import { sendWhatsAppTestMessage } from './whatsapp-config.service';

type WhatsAppRuntimeOverride = {
  phoneNumberId: string;
  accessToken: string;
};

type WahaRuntimeOverride = {
  sessionId: string;
  instanceId?: string | null;
  apiUrl: string;
  apiKey?: string | null;
};

export type ConversationActorKind = 'CLIENTE' | 'PROFESIONAL' | 'OWNER' | 'ADMINISTRATOR' | 'DEVOPS' | 'UNKNOWN';
export type ConversationChannel = 'WHATSAPP' | 'LANDING_ASSISTANT';
export type ConversationProvider = 'META_CLOUD' | 'INTERNAL' | 'WAHA';

export type ConversationSendTextInput = {
  channel: ConversationChannel;
  provider?: ConversationProvider | null;
  threadId?: string | null;
  to: string;
  text: string;
  actorKind?: ConversationActorKind;
  requiredOwnerType?: 'PLATFORM' | 'ACCOUNT';
  recipientScope?: 'CUSTOMER_FINAL' | 'SAAS_ACCOUNT' | 'UNKNOWN';
  useCase?: 'BOOKING' | 'GENERAL' | 'PHONE_VERIFICATION' | string;
  requestedByUserId?: string | null;
  participantUserId?: string | null;
  clienteId?: string | null;
  barberoId?: string | null;
  cuentaId?: string | null;
  barberiaId?: string | null;
  sucursalId?: string | null;
  metadata?: Record<string, unknown> | null;
  whatsappRuntimeOverride?: WhatsAppRuntimeOverride | null;
  wahaRuntimeOverride?: WahaRuntimeOverride | null;
};

export type ConversationSendTextResult = {
  channel: ConversationChannel;
  provider: ConversationProvider;
  accepted: boolean;
  externalMessageId: string | null;
  externalRecipientId: string | null;
};

type CommunicationChannelProvider = {
  channel: ConversationChannel;
  provider: ConversationProvider;
  sendTextMessage: (input: ConversationSendTextInput) => Promise<ConversationSendTextResult>;
};

const whatsAppCloudProvider: CommunicationChannelProvider = {
  channel: 'WHATSAPP',
  provider: 'META_CLOUD',
  async sendTextMessage(input) {
    if (input.whatsappRuntimeOverride) {
      const response = await fetch(buildWhatsAppGraphApiUrl(`${encodeURIComponent(input.whatsappRuntimeOverride.phoneNumberId)}/messages`), {
        method: 'POST',
        signal: AbortSignal.timeout(20_000),
        headers: {
          Authorization: `Bearer ${input.whatsappRuntimeOverride.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: input.to,
          type: 'text',
          text: {
            preview_url: false,
            body: input.text,
          },
        }),
      });

      if (!response.ok) {
        const rawBody = await response.text();
        try {
          const parsed = JSON.parse(rawBody) as { error?: { message?: string } };
          const parsedMessage = parsed.error?.message ?? rawBody;
          throw new Error(parsedMessage);
        } catch (error) {
          if (error instanceof Error && error.message !== rawBody) {
            throw error;
          }

          throw new Error(rawBody);
        }
      }

      const body = await response.json() as {
        messages?: Array<{ id?: string | null }>;
        contacts?: Array<{ wa_id?: string | null }>;
      };

      return {
        channel: 'WHATSAPP',
        provider: 'META_CLOUD',
        accepted: true,
        externalMessageId: body.messages?.[0]?.id ?? null,
        externalRecipientId: body.contacts?.[0]?.wa_id ?? null,
      };
    }

    const result = await sendWhatsAppTestMessage({
      to: input.to,
      message: input.text,
    });

    return {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      accepted: result.sent,
      externalMessageId: result.messageId,
      externalRecipientId: result.waId,
    };
  },
};

const landingAssistantInternalProvider: CommunicationChannelProvider = {
  channel: 'LANDING_ASSISTANT',
  provider: 'INTERNAL',
  async sendTextMessage(input) {
    return {
      channel: 'LANDING_ASSISTANT',
      provider: 'INTERNAL',
      accepted: true,
      externalMessageId: null,
      externalRecipientId: input.to,
    };
  },
};

export function toWahaChatId(to: string) {
  const trimmed = to.trim();
  if (trimmed.endsWith('@c.us') || trimmed.endsWith('@g.us')) {
    return trimmed;
  }

  const digits = trimmed.replace(/\D/g, '');
  return `${digits}@c.us`;
}

function buildWahaSendFailedError(rawBody: string) {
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
  const error = new Error(message);
  error.name = 'WAHA_SEND_FAILED';
  return error;
}

const wahaProvider: CommunicationChannelProvider = {
  channel: 'WHATSAPP',
  provider: 'WAHA',
  async sendTextMessage(input) {
    if (!input.wahaRuntimeOverride) {
      const error = new Error('Falta configuración WAHA para enviar el mensaje. Se requiere wahaRuntimeOverride.');
      error.name = 'WAHA_MISSING_CONFIGURATION';
      throw error;
    }

    const { apiUrl, sessionId, apiKey } = input.wahaRuntimeOverride;
    const chatId = toWahaChatId(input.to);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers['X-Api-Key'] = apiKey;
    }

    const response = await fetch(`${apiUrl}/api/sendText`, {
      method: 'POST',
      signal: AbortSignal.timeout(20_000),
      headers,
      body: JSON.stringify({
        session: sessionId,
        chatId,
        text: input.text,
      }),
    });

    if (!response.ok) {
      const rawBody = await response.text();
      throw buildWahaSendFailedError(rawBody);
    }

    const body = await response.json() as {
      id?: string | null;
      message?: { id?: string | null };
      key?: { remoteJid?: string | null };
    };

    return {
      channel: 'WHATSAPP',
      provider: 'WAHA',
      accepted: true,
      externalMessageId: body.id ?? body.message?.id ?? null,
      externalRecipientId: body.key?.remoteJid ?? chatId,
    };
  },
};

export function resolveCommunicationProvider(input: { channel: ConversationChannel; provider?: ConversationProvider | null }) {
  if (input.channel === 'WHATSAPP' && (!input.provider || input.provider === 'META_CLOUD')) {
    return whatsAppCloudProvider;
  }

  if (input.channel === 'WHATSAPP' && input.provider === 'WAHA') {
    return wahaProvider;
  }

  if (input.channel === 'LANDING_ASSISTANT' && (!input.provider || input.provider === 'INTERNAL')) {
    return landingAssistantInternalProvider;
  }

  throw new Error(`No existe provider registrado para ${input.channel}:${input.provider ?? 'default'}.`);
}

export function listCommunicationProviders() {
  return [
    {
      channel: whatsAppCloudProvider.channel,
      provider: whatsAppCloudProvider.provider,
    },
    {
      channel: wahaProvider.channel,
      provider: wahaProvider.provider,
    },
    {
      channel: landingAssistantInternalProvider.channel,
      provider: landingAssistantInternalProvider.provider,
    },
  ];
}