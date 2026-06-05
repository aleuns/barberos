import { sendWhatsAppTestMessage } from './whatsapp-config.service';

export type ConversationActorKind = 'CLIENTE' | 'PROFESIONAL' | 'OWNER' | 'ADMINISTRATOR' | 'DEVOPS' | 'UNKNOWN';
export type ConversationChannel = 'WHATSAPP';
export type ConversationProvider = 'META_CLOUD';

export type ConversationSendTextInput = {
  channel: ConversationChannel;
  provider?: ConversationProvider | null;
  to: string;
  text: string;
  actorKind?: ConversationActorKind;
  requestedByUserId?: string | null;
  participantUserId?: string | null;
  clienteId?: string | null;
  barberoId?: string | null;
  cuentaId?: string | null;
  barberiaId?: string | null;
  sucursalId?: string | null;
  metadata?: Record<string, unknown> | null;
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

export function resolveCommunicationProvider(input: { channel: ConversationChannel; provider?: ConversationProvider | null }) {
  if (input.channel === 'WHATSAPP' && (!input.provider || input.provider === 'META_CLOUD')) {
    return whatsAppCloudProvider;
  }

  throw new Error(`No existe provider registrado para ${input.channel}:${input.provider ?? 'default'}.`);
}

export function listCommunicationProviders() {
  return [
    {
      channel: whatsAppCloudProvider.channel,
      provider: whatsAppCloudProvider.provider,
    },
  ];
}