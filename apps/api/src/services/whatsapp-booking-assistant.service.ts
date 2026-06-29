import { Prisma, WhatsAppBookingSessionSource, WhatsAppBookingSessionState } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { createWhatsAppAssistantHandoffNotifications } from './notifications';

const SESSION_EXPIRY_MINUTES = 24 * 60;
const sourceCodePattern = /\b(?:origen|source|c[oó]digo\s+de\s+origen)[:\s-]*(LANDING_WHATSAPP|CTWA_AD|ORGANIC_WHATSAPP)\b/i;

type AssistantCommand = 'MENU' | 'HANDOFF' | 'CANCEL' | 'NONE';

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

function normalizeText(value: string | null | undefined) {
  return (value ?? '').trim();
}

function normalizeCommandText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function resolveSessionSource(text: string, currentSource?: WhatsAppBookingSessionSource | null) {
  const match = text.match(sourceCodePattern);
  if (match?.[1] === 'LANDING_WHATSAPP') {
    return { source: WhatsAppBookingSessionSource.LANDING_WHATSAPP, sourceCode: 'LANDING_WHATSAPP' };
  }
  if (match?.[1] === 'CTWA_AD') {
    return { source: WhatsAppBookingSessionSource.CTWA_AD, sourceCode: 'CTWA_AD' };
  }
  if (match?.[1] === 'ORGANIC_WHATSAPP') {
    return { source: WhatsAppBookingSessionSource.ORGANIC_WHATSAPP, sourceCode: 'ORGANIC_WHATSAPP' };
  }

  if (currentSource && currentSource !== WhatsAppBookingSessionSource.UNKNOWN) {
    return { source: currentSource, sourceCode: null };
  }

  return { source: WhatsAppBookingSessionSource.ORGANIC_WHATSAPP, sourceCode: null };
}

function resolveCommand(text: string): AssistantCommand {
  const normalized = normalizeCommandText(text);

  if (!normalized) {
    return 'NONE';
  }

  if (['3', 'humano', 'persona', 'asesor', 'asesora'].some((token) => normalized === token || normalized.includes(token))) {
    return 'HANDOFF';
  }

  if (normalized === 'cancelar' || normalized === 'cancelar asistente') {
    return 'CANCEL';
  }

  if (
    ['1', '2', 'reservar', 'reserva', 'turno', 'turnos', 'ayuda'].some((token) => normalized === token || normalized.includes(token))
  ) {
    return 'MENU';
  }

  return 'NONE';
}

function buildInitialMenu(businessName: string) {
  return [
    `Hola, soy el asistente de turnos de ${businessName}.`,
    '',
    'Elegí una opción:',
    '1. Reservar turno',
    '2. Ver o gestionar mi turno',
    '3. Hablar con una persona',
    '',
    'También podés escribir: reservar, turno, humano, ayuda o cancelar.',
  ].join('\n');
}

type HandleAccountWhatsAppBookingAssistantInput = {
  whatsappChannelId: string;
  accountId: string;
  barberiaId: string;
  threadId: string;
  inboundMessageId: string;
  phoneNumber: string | null;
  waId: string | null;
  displayName: string | null;
  text: string | null;
  occurredAt: Date;
};

export async function handleAccountWhatsAppBookingAssistantInbound(input: HandleAccountWhatsAppBookingAssistantInput) {
  const landingConfig = await prisma.landingConfig.findUnique({
    where: { barberiaId: input.barberiaId },
    select: {
      whatsappAssistantEnabled: true,
      bookingEnabled: true,
      bookingWhatsappDestination: true,
      title: true,
      barberia: {
        select: {
          nombre: true,
          cuenta: {
            select: {
              businessName: true,
            },
          },
        },
      },
    },
  });

  if (!landingConfig?.bookingEnabled || !landingConfig.whatsappAssistantEnabled || landingConfig.bookingWhatsappDestination !== 'ASSISTED') {
    return { handled: false as const };
  }

  const businessName = landingConfig.title?.trim()
    || landingConfig.barberia.cuenta?.businessName?.trim()
    || landingConfig.barberia.nombre;
  const text = normalizeText(input.text);
  const command = resolveCommand(text);
  const source = resolveSessionSource(text, null);

  const existingSession = await prisma.whatsAppBookingSession.findUnique({
    where: { threadId: input.threadId },
  });

  const session = await prisma.whatsAppBookingSession.upsert({
    where: { threadId: input.threadId },
    create: {
      threadId: input.threadId,
      accountId: input.accountId,
      barberiaId: input.barberiaId,
      whatsappChannelId: input.whatsappChannelId,
      customerWaId: input.waId,
      customerPhone: input.phoneNumber,
      customerName: input.displayName,
      source: source.source,
      sourceCode: source.sourceCode,
      state: WhatsAppBookingSessionState.STARTED,
      lastInboundMessageId: input.inboundMessageId,
      lastInboundAt: input.occurredAt,
      expiresAt: addMinutes(input.occurredAt, SESSION_EXPIRY_MINUTES),
      metadataJson: {
        lastInboundText: text || null,
      } as Prisma.InputJsonValue,
    },
    update: {
      customerWaId: input.waId,
      customerPhone: input.phoneNumber,
      customerName: input.displayName,
      source: existingSession?.source && existingSession.source !== WhatsAppBookingSessionSource.UNKNOWN
        ? existingSession.source
        : source.source,
      sourceCode: existingSession?.sourceCode ?? source.sourceCode,
      lastInboundMessageId: input.inboundMessageId,
      lastInboundAt: input.occurredAt,
      expiresAt: addMinutes(input.occurredAt, SESSION_EXPIRY_MINUTES),
      metadataJson: {
        lastInboundText: text || null,
      } as Prisma.InputJsonValue,
    },
  });

  if (session.state === WhatsAppBookingSessionState.HANDED_TO_HUMAN) {
    return {
      handled: true as const,
      sessionId: session.id,
      state: session.state,
      replyText: null,
    };
  }

  if (command === 'HANDOFF') {
    const handedSession = await prisma.whatsAppBookingSession.update({
      where: { id: session.id },
      data: {
        state: WhatsAppBookingSessionState.HANDED_TO_HUMAN,
        handedToHumanAt: input.occurredAt,
        lastInboundAt: input.occurredAt,
      },
    });

    if (session.state !== WhatsAppBookingSessionState.HANDED_TO_HUMAN) {
      await createWhatsAppAssistantHandoffNotifications(prisma, {
        barberiaId: input.barberiaId,
        cuentaId: input.accountId,
        sessionId: session.id,
        customerName: input.displayName,
        customerPhone: input.phoneNumber,
        messagePreview: text,
        occurredAt: input.occurredAt,
      });
    }

    return {
      handled: true as const,
      sessionId: handedSession.id,
      state: handedSession.state,
      replyText: 'Te derivamos con una persona del salón. Desde ahora dejamos de automatizar esta conversación en este chat.',
      metadata: {
        action: 'HANDOFF',
      },
    };
  }

  if (command === 'CANCEL') {
    const cancelledSession = await prisma.whatsAppBookingSession.update({
      where: { id: session.id },
      data: {
        state: WhatsAppBookingSessionState.CANCELLED,
        lastInboundAt: input.occurredAt,
      },
    });

    return {
      handled: true as const,
      sessionId: cancelledSession.id,
      state: cancelledSession.state,
      replyText: 'Listo. Frenamos el asistente por este chat. Si querés retomarlo más tarde, escribí reservar o ayuda.',
      metadata: {
        action: 'CANCEL',
      },
    };
  }

  const shouldShowMenu = !existingSession || command === 'MENU' || session.state === WhatsAppBookingSessionState.CANCELLED || command === 'NONE';

  if (!shouldShowMenu) {
    return {
      handled: true as const,
      sessionId: session.id,
      state: session.state,
      replyText: null,
    };
  }

  const startedSession = await prisma.whatsAppBookingSession.update({
    where: { id: session.id },
    data: {
      state: WhatsAppBookingSessionState.STARTED,
    },
  });

  return {
    handled: true as const,
    sessionId: startedSession.id,
    state: startedSession.state,
    replyText: buildInitialMenu(businessName),
    metadata: {
      action: 'SHOW_MENU',
      source: startedSession.source,
      sourceCode: startedSession.sourceCode,
    },
  };
}