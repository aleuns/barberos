import { buildWhatsAppGraphApiUrl } from '../lib/whatsapp-graph-api';
import { sendWhatsAppTestMessage } from './whatsapp-config.service';

type WhatsAppRuntimeOverride = {
  phoneNumberId: string;
  accessToken: string;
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

const wahaProvider: CommunicationChannelProvider = {
  channel: 'WHATSAPP',
  provider: 'WAHA',
  async sendTextMessage() {
    const error = new Error('El provider WAHA se implementa en WAHA-002 (envío de texto).');
    error.name = 'WAHA_NOT_IMPLEMENTED';
    throw error;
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