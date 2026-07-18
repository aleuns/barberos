import { buildMarketingLandingPath } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { getPublicMarketingUrl } from '../lib/public-urls';
import { resolveWhatsAppRuntimeConfig } from './whatsapp-config.service';

const MENU_MESSAGE = [
  'Hola. Soy el asistente institucional de TurnoGestor.',
  '',
  'Puedo ayudarte con estas opciones:',
  '1. Conocer BarberOS',
  '2. Pedir demo',
  '3. Probar gratis',
  '4. Ayuda onboarding',
  '5. LANDING30 / beneficios',
  '6. Hablar con humano',
].join('\n');

const BOOKING_GUARDRAIL_MESSAGE = 'Este es el WhatsApp de TurnoGestor. Para modificar o consultar un turno tenés que comunicarte con el salón donde reservaste.';

function normalizeText(value?: string | null) {
  return value?.trim().toLowerCase() ?? '';
}

function stripAccents(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function isGreetingOrMenuIntent(normalizedText: string) {
  const plain = stripAccents(normalizedText);
  return ['hola', 'buenas', 'menu', 'menú', 'buen dia', 'buen día', 'buenas tardes', 'buenas noches'].some((token) => plain === stripAccents(token));
}

function isBookingIntent(normalizedText: string) {
  return /(turno|reserva|reservar|cancelar|cancelacion|cancelación|reprogram|reagendar|confirmar turno|recordatorio)/i.test(normalizedText);
}

function buildTrialLink() {
  const marketingSiteOrigin = getPublicMarketingUrl();
  const path = buildMarketingLandingPath({
    landingPath: null,
    benefitCode: 'LANDING30',
    utmSource: 'whatsapp',
    utmMedium: 'institutional_bot',
    utmCampaign: 'landing30',
  });

  return `${marketingSiteOrigin}${path.startsWith('/') ? path : `/${path}`}`;
}

function resolveBotReply(normalizedText: string) {
  const plain = stripAccents(normalizedText);

  if (isBookingIntent(plain)) {
    return {
      kind: 'GUARDRAIL' as const,
      text: BOOKING_GUARDRAIL_MESSAGE,
      metadata: { guardrail: 'BOOKING_REDIRECT' },
    };
  }

  if (plain === '1' || plain.includes('conocer')) {
    return {
      kind: 'INFO' as const,
      text: 'TurnoGestor ayuda a peluquerías, barberías y centros de estética a ordenar agenda, reservas online, clientes, caja, ventas, productos, stock, profesionales, sucursales y reportes.',
      metadata: { intent: 'KNOW_BARBEROS' },
    };
  }

  if (plain === '2' || plain.includes('demo')) {
    return {
      kind: 'DEMO' as const,
      text: 'Perfecto. Para coordinar una demo, pasanos tu nombre, el nombre del negocio, la ciudad y una franja horaria que te sirva.',
      metadata: { intent: 'REQUEST_DEMO' },
    };
  }

  if (plain === '3' || plain.includes('probar gratis') || plain.includes('prueba gratis') || plain.includes('trial')) {
    return {
      kind: 'TRIAL' as const,
      text: `Podés iniciar tu prueba desde acá: ${buildTrialLink()}\n\nSi el beneficio vigente LANDING30 sigue disponible, el link ya te lleva con ese código aplicado.`,
      metadata: { intent: 'FREE_TRIAL', benefitCode: 'LANDING30' },
    };
  }

  if (plain === '4' || plain.includes('onboarding') || plain.includes('ayuda onboarding')) {
    return {
      kind: 'ONBOARDING' as const,
      text: 'Contanos el correo de tu cuenta o en qué paso del onboarding quedaste trabado y te damos una mano.',
      metadata: { intent: 'ONBOARDING_HELP' },
    };
  }

  if (plain === '5' || plain.includes('landing30') || plain.includes('beneficio') || plain.includes('beneficios')) {
    return {
      kind: 'BENEFIT' as const,
      text: `Hoy podés revisar el acceso comercial vigente desde este link: ${buildTrialLink()}\n\nSi LANDING30 está activo, el ingreso ya queda preparado con ese beneficio.`,
      metadata: { intent: 'LANDING30_INFO', benefitCode: 'LANDING30' },
    };
  }

  if (plain === '6' || plain.includes('humano') || plain.includes('persona')) {
    return {
      kind: 'HUMAN' as const,
      text: 'Perfecto. Una persona del equipo de BarberOS Fashion va a continuar esta conversación a la brevedad.',
      metadata: { intent: 'HUMAN_HANDOFF', handoffRequested: true },
    };
  }

  if (isGreetingOrMenuIntent(plain) || plain.length === 0) {
    return {
      kind: 'MENU' as const,
      text: MENU_MESSAGE,
      metadata: { intent: 'MENU' },
    };
  }

  return {
    kind: 'MENU' as const,
    text: MENU_MESSAGE,
    metadata: { intent: 'MENU_FALLBACK' },
  };
}

export async function handleInstitutionalWhatsAppBotInbound(input: {
  threadId: string;
  messageId: string;
  text: string;
  phoneNumber: string | null;
  displayName: string | null;
}) {
  const runtime = await resolveWhatsAppRuntimeConfig();
  const reply = resolveBotReply(normalizeText(input.text));

  if (!runtime.enabled) {
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: null,
        action: 'INSTITUTIONAL_WHATSAPP_BOT_SKIPPED',
        entityType: 'ConversationMessage',
        entityId: input.messageId,
        metadataJson: {
          reason: 'WHATSAPP_DISABLED',
          threadId: input.threadId,
          replyKind: reply.kind,
        },
      },
    });

    return {
      handled: false,
      skipped: true,
      reason: 'WHATSAPP_DISABLED' as const,
      reply: null,
    };
  }

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: null,
      action: reply.kind === 'GUARDRAIL'
        ? 'INSTITUTIONAL_WHATSAPP_BOT_GUARDRAIL'
        : 'INSTITUTIONAL_WHATSAPP_BOT_RESPONDED',
      entityType: 'ConversationMessage',
      entityId: input.messageId,
      metadataJson: {
        threadId: input.threadId,
        replyKind: reply.kind,
        metadata: reply.metadata,
      },
    },
  });

  return {
    handled: true,
    skipped: false,
    reason: null,
    reply,
  };
}