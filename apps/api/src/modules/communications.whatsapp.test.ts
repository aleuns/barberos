import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { env } from '../lib/env';
import { sendConversationTextMessage } from '../services/conversation-engine.service';
import { approvePublicBookingRequestToTurno } from '../services/public-booking';
import { secretService } from '../services/secret.service';
import { sendWhatsAppTestMessage, whatsappSecretKeys, whatsappSettingKeys } from '../services/whatsapp-config.service';

const previousEncryptionKey = env.SYSTEM_SECRET_ENCRYPTION_KEY;
env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey ?? 'test-communications-whatsapp-encryption-key-123456';

type AssistedBookingFixture = {
  ownerId: string;
  accountId: string;
  barberiaId: string;
  sucursalId: string;
  barberoId: string;
  serviceId: string;
  requestId: string;
  publicRef: string;
};

const originalFetch = globalThis.fetch;

const originalWhatsAppEnv = {
  provider: env.WHATSAPP_PROVIDER,
  enabled: env.WHATSAPP_ENABLED,
  phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
  businessAccountId: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
  accessToken: env.WHATSAPP_ACCESS_TOKEN,
  verifyToken: env.WHATSAPP_VERIFY_TOKEN,
  appSecret: env.WHATSAPP_APP_SECRET,
  webhookUrl: env.WHATSAPP_WEBHOOK_URL,
  outboundRecipientAliases: env.WHATSAPP_OUTBOUND_RECIPIENT_ALIASES,
};

function signRawBody(rawBody: string, appSecret: string) {
  return `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
}

async function cleanupWhatsAppConfig() {
  await prisma.systemSetting.deleteMany({
    where: {
      environment: 'global',
      key: {
        in: Object.values(whatsappSettingKeys),
      },
    },
  });
  await prisma.systemSecret.deleteMany({
    where: {
      environment: 'global',
      key: {
        in: Object.values(whatsappSecretKeys),
      },
    },
  });
  await prisma.systemSetting.deleteMany({
    where: {
      environment: 'global',
      key: {
        startsWith: 'communications.whatsapp.webhook.delivery.',
      },
    },
  });
  await prisma.technicalAuditLog.deleteMany({
    where: {
      entityType: {
        in: ['WhatsAppWebhook', 'ConversationWebhook', 'SystemSecret'],
      },
    },
  });
  await prisma.communicationWebhookEvent.deleteMany();
  await prisma.conversationMessage.deleteMany();
  await prisma.conversationThread.deleteMany();
  await prisma.devOpsApproval.deleteMany();
  await prisma.devOpsJobEvent.deleteMany();
  await prisma.devOpsJob.deleteMany();
  await prisma.devOpsWorker.deleteMany();
  await prisma.devOpsAuthorizedSender.deleteMany();
  await prisma.whatsAppChannel.deleteMany();
}

function setWhatsAppEnv(appSecret: string) {
  env.WHATSAPP_PROVIDER = 'META_CLOUD';
  env.WHATSAPP_ENABLED = true;
  env.WHATSAPP_PHONE_NUMBER_ID = 'phone-number-test';
  env.WHATSAPP_BUSINESS_ACCOUNT_ID = 'waba-test';
  env.WHATSAPP_ACCESS_TOKEN = 'whatsapp-access-token-test';
  env.WHATSAPP_VERIFY_TOKEN = 'verify-token-test';
  env.WHATSAPP_APP_SECRET = appSecret;
  env.WHATSAPP_WEBHOOK_URL = 'https://example.com/api/communications/whatsapp/webhook';
  env.WHATSAPP_OUTBOUND_RECIPIENT_ALIASES = undefined;
}

function restoreWhatsAppEnv() {
  env.WHATSAPP_PROVIDER = originalWhatsAppEnv.provider;
  env.WHATSAPP_ENABLED = originalWhatsAppEnv.enabled;
  env.WHATSAPP_PHONE_NUMBER_ID = originalWhatsAppEnv.phoneNumberId;
  env.WHATSAPP_BUSINESS_ACCOUNT_ID = originalWhatsAppEnv.businessAccountId;
  env.WHATSAPP_ACCESS_TOKEN = originalWhatsAppEnv.accessToken;
  env.WHATSAPP_VERIFY_TOKEN = originalWhatsAppEnv.verifyToken;
  env.WHATSAPP_APP_SECRET = originalWhatsAppEnv.appSecret;
  env.WHATSAPP_WEBHOOK_URL = originalWhatsAppEnv.webhookUrl;
  env.WHATSAPP_OUTBOUND_RECIPIENT_ALIASES = originalWhatsAppEnv.outboundRecipientAliases;
}

async function latestAudit(action: string) {
  return prisma.technicalAuditLog.findFirst({
    where: { action },
    orderBy: { createdAt: 'desc' },
  });
}

async function createAssistedBookingFixture(): Promise<AssistedBookingFixture> {
  const suffix = `wa-assisted-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('secret123', 10);
  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: suffix,
      email: `owner-${suffix}@example.com`,
      passwordHash,
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta ${suffix}`,
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `subscription-${suffix}`,
        },
      },
      branding: {
        create: {
          businessName: `Marca ${suffix}`,
        },
      },
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      ciudad: 'Buenos Aires',
      direccion: 'Calle Falsa 123',
      telefono: '5491111111111',
      activa: true,
      sucursales: {
        create: [{
          nombre: 'Sucursal Principal',
          activa: true,
          direccion: 'Calle Falsa 123',
        }],
      },
      landingConfig: {
        create: {
          enabled: true,
          bookingEnabled: true,
          bookingMode: 'WHATSAPP',
          bookingConfirmationMode: 'CALENDAR_REQUEST',
          bookingWhatsappDestination: 'ASSISTED',
          bookingWhatsapp: '+54 9 11 5555-4444',
          bookingWhatsappText: 'Quiero reservar desde la landing.',
          slug: `landing-${suffix}`,
          title: `Landing ${suffix}`,
          publicEmail: `turnos-${suffix}@example.com`,
        },
      },
    },
    include: { sucursales: true },
  });

  const professional = await prisma.barbero.create({
    data: {
      barberiaId: barberia.id,
      sucursalId: barberia.sucursales[0].id,
      nombre: 'Lucia',
      apellido: suffix,
      telefono: '5491111111112',
      email: `barbero-${suffix}@example.com`,
      activeForPublicBooking: true,
    },
  });

  const service = await prisma.servicio.create({
    data: {
      barberiaId: barberia.id,
      nombre: `Corte ${suffix}`,
      categoria: 'Corte',
      duracionMinutos: 30,
      precio: 12000,
    },
  });

  const request = await prisma.publicBookingRequest.create({
    data: {
      barberiaId: barberia.id,
      sucursalId: barberia.sucursales[0].id,
      barberId: professional.id,
      serviceId: service.id,
      customerName: 'Camila Torres',
      customerPhone: '5491166667777',
      contactPhoneNormalized: '5491166667777',
      customerEmail: 'camila@example.com',
      requestedStartsAt: new Date('2026-12-20T15:00:00.000Z'),
      requestedEndsAt: new Date('2026-12-20T15:30:00.000Z'),
      message: 'Solicitud desde la landing',
      status: 'WAITING_WHATSAPP_CONFIRMATION',
      source: 'PUBLIC_LANDING',
      publicRef: 'BF-ABC123',
      publicRefExpiresAt: new Date('2026-12-31T23:59:59.000Z'),
      whatsappHandoffStatus: 'WAITING',
    },
  });

  return {
    ownerId: owner.id,
    accountId: account.id,
    barberiaId: barberia.id,
    sucursalId: barberia.sucursales[0].id,
    barberoId: professional.id,
    serviceId: service.id,
    requestId: request.id,
    publicRef: request.publicRef!,
  };
}

async function cleanupAssistedBookingFixture(fixture: AssistedBookingFixture) {
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

type ChannelRoutingFixture = {
  ownerId: string;
  accountId: string;
  barberiaId: string;
  ownerMembershipId: string;
  platformChannelId: string;
  platformPhoneNumberId: string;
  accountChannelId: string;
  accountPhoneNumberId: string;
};

type AssistantSelectionFixture = ChannelRoutingFixture & {
  landingConfigId: string;
  branchIds: {
    centro: string;
    norte?: string;
  };
  serviceIds: {
    corte: string;
    barba: string;
    hidden: string;
    nonBookable: string;
  };
  professionalIds: {
    juan: string;
    martina?: string;
    inactive: string;
    incompatible: string;
    norte?: string;
  };
  externalServiceName: string;
  externalProfessionalName: string;
  externalAccountId: string;
  externalOwnerId: string;
};

async function createChannelRoutingFixture(): Promise<ChannelRoutingFixture> {
  const suffix = `wa-routing-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('secret123', 10);
  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: suffix,
      email: `owner-${suffix}@example.com`,
      passwordHash,
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta ${suffix}`,
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `cuenta-routing-${suffix}`,
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      ciudad: 'Buenos Aires',
      activa: true,
    },
  });

  const ownerMembership = await prisma.usuarioBarberia.create({
    data: {
      usuarioId: owner.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
    },
  });

  const platformPhoneNumberId = `platform-phone-${suffix}`;
  const accountPhoneNumberId = `account-phone-${suffix}`;

  const platformChannel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      wabaId: `waba-platform-${suffix}`,
      phoneNumberId: platformPhoneNumberId,
      displayPhoneNumber: '+5492914444509',
      verifiedName: 'BarberOS Fashion',
      connectedAt: new Date(),
    },
  });

  const accountChannel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: account.id,
      barberiaId: barberia.id,
      wabaId: `waba-account-${suffix}`,
      phoneNumberId: accountPhoneNumberId,
      displayPhoneNumber: '+5491155554444',
      verifiedName: `Salon ${suffix}`,
      connectedAt: new Date(),
    },
  });

  await secretService.setSecret({
    environment: `whatsapp-channel:${accountChannel.id}`,
    key: whatsappSecretKeys.accessToken,
    value: `test-account-token-${suffix}`,
    category: 'communications',
  });

  return {
    ownerId: owner.id,
    accountId: account.id,
    barberiaId: barberia.id,
    ownerMembershipId: ownerMembership.id,
    platformChannelId: platformChannel.id,
    platformPhoneNumberId,
    accountChannelId: accountChannel.id,
    accountPhoneNumberId,
  };
}

async function cleanupChannelRoutingFixture(fixture: ChannelRoutingFixture) {
  await prisma.systemSecret.deleteMany({
    where: {
      environment: `whatsapp-channel:${fixture.accountChannelId}`,
      key: whatsappSecretKeys.accessToken,
    },
  });
  await prisma.usuarioBarberia.deleteMany({ where: { id: fixture.ownerMembershipId } });
  await prisma.whatsAppChannel.deleteMany({
    where: { id: { in: [fixture.platformChannelId, fixture.accountChannelId] } },
  });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

async function createAssistantSelectionFixture(options?: {
  multiBranch?: boolean;
  allowAnyProfessional?: boolean;
  bookingConfirmationMode?: 'CALENDAR_REQUEST' | 'CALENDAR_AUTO';
}) : Promise<AssistantSelectionFixture> {
  const fixture = await createChannelRoutingFixture();
  const suffix = `assistant-selection-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const centro = await prisma.sucursal.create({
    data: {
      barberiaId: fixture.barberiaId,
      nombre: 'Centro',
      activa: true,
      isPublicVisible: true,
      acceptsPublicBookings: true,
    },
  });

  const norte = options?.multiBranch
    ? await prisma.sucursal.create({
      data: {
        barberiaId: fixture.barberiaId,
        nombre: 'Norte',
        activa: true,
        isPublicVisible: true,
        acceptsPublicBookings: true,
      },
    })
    : null;

  await prisma.barberiaSettings.create({
    data: {
      barberiaId: fixture.barberiaId,
      publicBookingAllowChooseBranch: true,
      publicBookingBranchMode: 'CHOOSE_BRANCH',
      publicBookingAllowChooseBarber: true,
      publicBookingAllowAnyBarber: options?.allowAnyProfessional ?? true,
    },
  });

  const landingConfig = await prisma.landingConfig.create({
    data: {
      barberiaId: fixture.barberiaId,
      slug: `landing-${suffix}`,
      enabled: true,
      bookingEnabled: true,
      bookingMode: 'CALENDAR_REQUEST',
      bookingConfirmationMode: options?.bookingConfirmationMode ?? 'CALENDAR_REQUEST',
      bookingWhatsappDestination: 'ASSISTED',
      whatsappAssistantEnabled: true,
      title: `Landing ${suffix}`,
    },
  });

  const corte = await prisma.servicio.create({
    data: {
      barberiaId: fixture.barberiaId,
      nombre: 'Corte',
      categoria: 'Corte',
      duracionMinutos: 30,
      precio: 10000,
      isPublicVisible: true,
      isPublicBookable: true,
    },
  });

  const barba = await prisma.servicio.create({
    data: {
      barberiaId: fixture.barberiaId,
      nombre: 'Barba',
      categoria: 'Barba',
      duracionMinutos: 20,
      precio: 7000,
      isPublicVisible: true,
      isPublicBookable: true,
    },
  });

  const hidden = await prisma.servicio.create({
    data: {
      barberiaId: fixture.barberiaId,
      nombre: 'Color Privado',
      categoria: 'Color',
      duracionMinutos: 50,
      precio: 15000,
      isPublicVisible: false,
      isPublicBookable: true,
    },
  });

  const nonBookable = await prisma.servicio.create({
    data: {
      barberiaId: fixture.barberiaId,
      nombre: 'Diagnóstico Interno',
      categoria: 'Consulta',
      duracionMinutos: 15,
      precio: 0,
      isPublicVisible: true,
      isPublicBookable: false,
    },
  });

  const juan = await prisma.barbero.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: centro.id,
      nombre: 'Juan',
      apellido: 'Centro',
      telefono: '5491111112001',
      activo: true,
      activeForPublicBooking: true,
      acceptsPublicBookings: true,
      publicCanChoose: true,
    },
  });

  const martina = await prisma.barbero.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: centro.id,
      nombre: 'Martina',
      apellido: 'Centro',
      telefono: '5491111112002',
      activo: true,
      activeForPublicBooking: true,
      acceptsPublicBookings: true,
      publicCanChoose: true,
    },
  });

  const inactive = await prisma.barbero.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: centro.id,
      nombre: 'Pedro',
      apellido: 'Inactivo',
      telefono: '5491111112003',
      activo: false,
      activeForPublicBooking: false,
      acceptsPublicBookings: false,
      publicCanChoose: false,
    },
  });

  const incompatible = await prisma.barbero.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: centro.id,
      nombre: 'Diego',
      apellido: 'Barba',
      telefono: '5491111112004',
      activo: true,
      activeForPublicBooking: true,
      acceptsPublicBookings: true,
      publicCanChoose: true,
    },
  });

  const norteProfessional = norte
    ? await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: norte.id,
        nombre: 'Nora',
        apellido: 'Norte',
        telefono: '5491111112005',
        activo: true,
        activeForPublicBooking: true,
        acceptsPublicBookings: true,
        publicCanChoose: true,
      },
    })
    : null;

  await prisma.professionalService.createMany({
    data: [
      { barberiaId: fixture.barberiaId, professionalId: juan.id, serviceId: corte.id },
      { barberiaId: fixture.barberiaId, professionalId: martina.id, serviceId: corte.id },
      { barberiaId: fixture.barberiaId, professionalId: incompatible.id, serviceId: barba.id },
      ...(norteProfessional ? [{ barberiaId: fixture.barberiaId, professionalId: norteProfessional.id, serviceId: corte.id }] : []),
    ],
  });

  const externalPasswordHash = await bcrypt.hash('secret123', 10);
  const externalOwner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: suffix,
      email: `external-${suffix}@example.com`,
      passwordHash: externalPasswordHash,
    },
  });
  const externalAccount = await prisma.cuenta.create({
    data: {
      ownerId: externalOwner.id,
      plan: 'PROFESSIONAL',
      businessName: `Externa ${suffix}`,
      phone: '5491199999999',
      countryCode: 'AR',
      slug: `externa-${suffix}`,
    },
  });
  const externalBarberia = await prisma.barberia.create({
    data: {
      cuentaId: externalAccount.id,
      nombre: `Barberia Externa ${suffix}`,
      pais: 'Argentina',
      ciudad: 'Buenos Aires',
      activa: true,
    },
  });
  const externalBranch = await prisma.sucursal.create({
    data: {
      barberiaId: externalBarberia.id,
      nombre: 'Sucursal Externa',
      activa: true,
    },
  });
  const externalService = await prisma.servicio.create({
    data: {
      barberiaId: externalBarberia.id,
      nombre: 'Servicio Externo',
      categoria: 'Otro',
      duracionMinutos: 45,
      precio: 9000,
    },
  });
  const externalProfessional = await prisma.barbero.create({
    data: {
      barberiaId: externalBarberia.id,
      sucursalId: externalBranch.id,
      nombre: 'Profesional',
      apellido: 'Externo',
      telefono: '5491111112999',
      activo: true,
      activeForPublicBooking: true,
      acceptsPublicBookings: true,
    },
  });
  await prisma.professionalService.create({
    data: {
      barberiaId: externalBarberia.id,
      professionalId: externalProfessional.id,
      serviceId: externalService.id,
    },
  });

  return {
    ...fixture,
    landingConfigId: landingConfig.id,
    branchIds: {
      centro: centro.id,
      norte: norte?.id,
    },
    serviceIds: {
      corte: corte.id,
      barba: barba.id,
      hidden: hidden.id,
      nonBookable: nonBookable.id,
    },
    professionalIds: {
      juan: juan.id,
      martina: martina.id,
      inactive: inactive.id,
      incompatible: incompatible.id,
      norte: norteProfessional?.id,
    },
    externalServiceName: externalService.nombre,
    externalProfessionalName: `${externalProfessional.nombre} ${externalProfessional.apellido}`,
    externalAccountId: externalAccount.id,
    externalOwnerId: externalOwner.id,
  };
}

async function cleanupAssistantSelectionFixture(fixture: AssistantSelectionFixture) {
  await prisma.cuenta.deleteMany({ where: { id: fixture.externalAccountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.externalOwnerId } });
  await cleanupChannelRoutingFixture(fixture);
}

async function seedAssistantAvailability(params: {
  barberiaId: string;
  sucursalId: string;
  professionalId: string;
  date: string;
  horaInicio: string;
  horaFin: string;
}) {
  await prisma.turno.create({
    data: {
      barberiaId: params.barberiaId,
      sucursalId: params.sucursalId,
      barberoId: params.professionalId,
      clienteId: (await prisma.cliente.create({
        data: {
          barberiaId: params.barberiaId,
          sucursalId: params.sucursalId,
          nombre: 'Cliente',
          apellido: 'Bloqueo',
          telefono: `54911${Math.floor(Math.random() * 1_000_000).toString().padStart(6, '0')}`,
        },
      })).id,
      servicioId: (await prisma.servicio.findFirstOrThrow({ where: { barberiaId: params.barberiaId } })).id,
      fecha: new Date(`${params.date}T12:00:00.000Z`),
      horaInicio: params.horaInicio,
      horaFin: params.horaFin,
      estado: 'CONFIRMADO',
    },
  });
}

async function createOutboundThreadFixture(input: {
  channelId?: string | null;
  waId: string;
  cuentaId?: string | null;
  barberiaId?: string | null;
}) {
  return prisma.conversationThread.create({
    data: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      whatsappChannelId: input.channelId ?? null,
      externalContactKey: input.channelId
        ? `whatsapp:META_CLOUD:channel:${input.channelId}:contact:${input.waId}`
        : `WHATSAPP:META_CLOUD:${input.waId}`,
      externalContactId: input.waId,
      participantPhone: input.waId,
      participantNormalizedPhone: input.waId,
      participantKind: 'CLIENTE',
      resolutionStatus: 'RESOLVED',
      resolutionSource: 'TEST_FIXTURE',
      cuentaId: input.cuentaId ?? null,
      barberiaId: input.barberiaId ?? null,
      lastMessageAt: new Date(),
    },
  });
}

function buildInboundWhatsAppMessageRawBody(input: {
  phoneNumberId: string;
  waId: string;
  messageId: string;
  text: string;
  from?: string;
  profileName?: string;
  timestamp?: string;
}) {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: {
                phone_number_id: input.phoneNumberId,
              },
              contacts: [
                {
                  wa_id: input.waId,
                  profile: {
                    name: input.profileName ?? 'Cliente Test',
                  },
                },
              ],
              messages: [
                {
                  id: input.messageId,
                  from: input.from ?? input.waId,
                  timestamp: input.timestamp ?? '1717601000',
                  text: {
                    body: input.text,
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  });
}

function buildAccountUpdateRawBody(input: {
  phoneNumberId?: string;
  eventId: string;
  event: string;
  wabaId?: string;
  businessId?: string;
  timestamp?: string;
}) {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'account_update',
            value: {
              metadata: input.phoneNumberId
                ? {
                    phone_number_id: input.phoneNumberId,
                  }
                : undefined,
              event: input.event,
              event_id: input.eventId,
              waba_id: input.wabaId,
              business_id: input.businessId,
              timestamp: input.timestamp ?? '1717601200',
            },
          },
        ],
      },
    ],
  });
}

test.beforeEach(async () => {
  restoreWhatsAppEnv();
  await cleanupWhatsAppConfig();
  globalThis.fetch = async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.test' }], contacts: [{ wa_id: '5492915044843' }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
});

test.after(async () => {
  restoreWhatsAppEnv();
  env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey;
  await cleanupWhatsAppConfig();
  globalThis.fetch = originalFetch;
  await prisma.$disconnect();
});

test.afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('sendWhatsAppTestMessage aplica alias outbound configurado', async () => {
  setWhatsAppEnv('1234567890abcdef1234567890abcdef');
  env.WHATSAPP_OUTBOUND_RECIPIENT_ALIASES = '{"5492915044843":"54291155044843"}';

  let sentBody: Record<string, unknown> | null = null;
  globalThis.fetch = async (_input, init) => {
    sentBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.alias' }], contacts: [{ wa_id: '54291155044843' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const result = await sendWhatsAppTestMessage({
    to: '5492915044843',
    message: 'hola',
  });

  assert.equal(sentBody?.['to'], '54291155044843');
  assert.equal(result.waId, '54291155044843');
});

test('sendWhatsAppTestMessage sin alias no modifica destinatario', async () => {
  setWhatsAppEnv('abcdef1234567890abcdef1234567890');

  let sentBody: Record<string, unknown> | null = null;
  globalThis.fetch = async (_input, init) => {
    sentBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.no-alias' }], contacts: [{ wa_id: '5492915044843' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  await sendWhatsAppTestMessage({
    to: '5492915044843',
    message: 'hola',
  });

  assert.equal(sentBody?.['to'], '5492915044843');
});

test('sendWhatsAppTestMessage propaga error Meta 131030 con detalle útil y sin token', async () => {
  setWhatsAppEnv('fedcba0987654321fedcba0987654321');

  const originalConsoleError = console.error;
  const logged: unknown[] = [];
  console.error = (...args: unknown[]) => {
    logged.push(args);
  };

  globalThis.fetch = async () => new Response(JSON.stringify({
    error: {
      message: 'Recipient phone number not in allowed list.',
      code: 131030,
      error_data: {
        details: 'The recipient phone number is not in the allowed list for this Meta test number.',
      },
    },
  }), {
    status: 400,
    headers: { 'content-type': 'application/json' },
  });

  try {
    await assert.rejects(
      () => sendWhatsAppTestMessage({ to: '5492915044843', message: 'hola' }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /131030/);
        assert.match(error.message, /Recipient phone number not in allowed list/);
        assert.match(error.message, /allowed list for this Meta test number/);
        assert.doesNotMatch(error.message, /whatsapp-access-token-test/);
        return true;
      },
    );

    assert.equal(logged.length > 0, true);
    const serialized = JSON.stringify(logged);
    assert.match(serialized, /131030/);
    assert.match(serialized, /Recipient phone number not in allowed list/);
    assert.doesNotMatch(serialized, /whatsapp-access-token-test/);
  } finally {
    console.error = originalConsoleError;
  }
});

test('GET handshake devuelve hub.challenge cuando verify token coincide', async () => {
  setWhatsAppEnv('1234567890abcdef1234567890abcdef');
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/communications/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify-token-test&hub.challenge=challenge-123',
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.body, 'challenge-123');
  } finally {
    await app.close();
  }
});

test('POST firmado con X-Hub-Signature-256 y raw body minificado responde 200', async () => {
  setWhatsAppEnv('1234567890abcdef1234567890abcdef');
  const app = await buildServer();
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      received: true,
      signatureValidated: true,
      deduplicated: false,
      eventCount: 1,
    });

    const rawEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: {
        eventType: 'RAW_WEBHOOK',
      },
    });
    const audit = await latestAudit('WHATSAPP_WEBHOOK_RECEIVED');
    assert.ok(audit);
    assert.equal(rawEvent.processingStatus, 'PROCESSED');
    assert.equal((audit.metadataJson as Record<string, unknown>).configSource, 'ENV');
    assert.equal((audit.metadataJson as Record<string, unknown>).appSecret, 'set');
    assert.equal((audit.metadataJson as Record<string, unknown>).verifyToken, 'set');
    assert.equal((audit.metadataJson as Record<string, unknown>).webhookUrl, 'https://example.com/api/communications/whatsapp/webhook');
    assert.equal((audit.metadataJson as Record<string, unknown>).signatureHeader, 'present');
    assert.equal((audit.metadataJson as Record<string, unknown>).signature, 'valid');
    assert.equal((audit.metadataJson as Record<string, unknown>).rawBodyLength, Buffer.byteLength(rawBody, 'utf8'));
  } finally {
    await app.close();
  }
});

test('POST firmado con pretty JSON responde 200 si se firma exactamente ese raw body', async () => {
  setWhatsAppEnv('abcdef1234567890abcdef1234567890');
  const app = await buildServer();
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [] }] }, null, 2);

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().signatureValidated, true);
  } finally {
    await app.close();
  }
});

test('POST sin firma responde 401 si app secret está configurado', async () => {
  setWhatsAppEnv('fedcba0987654321fedcba0987654321');
  const app = await buildServer();
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.json(), { received: false, error: 'INVALID_SIGNATURE' });

    const audit = await latestAudit('WHATSAPP_WEBHOOK_REJECTED');
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).signatureHeader, 'missing');
    assert.equal((audit.metadataJson as Record<string, unknown>).appSecret, 'set');
    assert.equal((audit.metadataJson as Record<string, unknown>).signature, 'invalid');
  } finally {
    await app.close();
  }
});

test('POST con firma inválida responde 401', async () => {
  setWhatsAppEnv('00112233445566778899aabbccddeeff');
  const app = await buildServer();
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': 'sha256=0000000000000000000000000000000000000000000000000000000000000000',
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 401);
    const audit = await latestAudit('WHATSAPP_WEBHOOK_REJECTED');
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).signatureHeader, 'present');
    assert.equal((audit.metadataJson as Record<string, unknown>).signature, 'invalid');
  } finally {
    await app.close();
  }
});

test('header x-hub-signature-256 se lee en minúsculas', async () => {
  setWhatsAppEnv('ffeeddccbbaa99887766554433221100');
  const app = await buildServer();
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    const audit = await latestAudit('WHATSAPP_WEBHOOK_RECEIVED');
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).signatureHeader, 'present');
    assert.equal((audit.metadataJson as Record<string, unknown>).signature, 'valid');
  } finally {
    await app.close();
  }
});

test('POST /api/communications/whatsapp/webhook usa App Secret de DB por encima de ENV para validar HMAC', async () => {
  setWhatsAppEnv('env-app-secret-1234567890abcdef');
  const app = await buildServer();
  const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  await prisma.systemSetting.createMany({
    data: [
      {
        environment: 'global',
        key: whatsappSettingKeys.provider,
        value: 'META_CLOUD',
        category: 'communications',
      },
      {
        environment: 'global',
        key: whatsappSettingKeys.enabled,
        value: 'true',
        category: 'communications',
      },
      {
        environment: 'global',
        key: whatsappSettingKeys.phoneNumberId,
        value: 'db-phone-number-id',
        category: 'communications',
      },
      {
        environment: 'global',
        key: whatsappSettingKeys.businessAccountId,
        value: 'db-waba-id',
        category: 'communications',
      },
      {
        environment: 'global',
        key: whatsappSettingKeys.webhookUrl,
        value: 'https://api.barberos.fashion/api/communications/whatsapp/webhook',
        category: 'communications',
      },
    ],
  });

  await secretService.setSecret({
    key: whatsappSecretKeys.accessToken,
    value: 'db-access-token-test',
    category: 'communications',
    environment: 'global',
  });
  await secretService.setSecret({
    key: whatsappSecretKeys.verifyToken,
    value: 'db-verify-token-test',
    category: 'communications',
    environment: 'global',
  });
  await secretService.setSecret({
    key: whatsappSecretKeys.appSecret,
    value: 'db-app-secret-abcdef1234567890',
    category: 'communications',
    environment: 'global',
  });

  try {
    const invalidResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(invalidResponse.statusCode, 401);

    const rejectedAudit = await latestAudit('WHATSAPP_WEBHOOK_REJECTED');
    assert.ok(rejectedAudit);
    assert.equal((rejectedAudit.metadataJson as Record<string, unknown>).configSource, 'DB');
    assert.equal((rejectedAudit.metadataJson as Record<string, unknown>).signature, 'invalid');

    const validResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, 'db-app-secret-abcdef1234567890'),
      },
      payload: rawBody,
    });

    assert.equal(validResponse.statusCode, 200);
    assert.deepEqual(validResponse.json(), {
      received: true,
      signatureValidated: true,
      deduplicated: false,
      eventCount: 1,
    });

    const receivedAudit = await latestAudit('WHATSAPP_WEBHOOK_RECEIVED');
    assert.ok(receivedAudit);
    assert.equal((receivedAudit.metadataJson as Record<string, unknown>).configSource, 'DB');
    assert.equal((receivedAudit.metadataJson as Record<string, unknown>).appSecret, 'set');
    assert.equal((receivedAudit.metadataJson as Record<string, unknown>).verifyToken, 'set');
    assert.equal((receivedAudit.metadataJson as Record<string, unknown>).webhookUrl, 'https://api.barberos.fashion/api/communications/whatsapp/webhook');
    assert.equal((receivedAudit.metadataJson as Record<string, unknown>).signatureHeader, 'present');
    assert.equal((receivedAudit.metadataJson as Record<string, unknown>).signature, 'valid');
  } finally {
    await app.close();
  }
});

test('POST firmado con mensaje inbound persiste CommunicationWebhookEvent y ConversationMessage', async () => {
  setWhatsAppEnv('aabbccddeeff00112233445566778899');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: {
                phone_number_id: '123456789',
              },
              contacts: [
                {
                  wa_id: '5491122334455',
                  profile: {
                    name: 'Cliente Test',
                  },
                },
              ],
              messages: [
                {
                  id: 'wamid.test-message-1',
                  from: '5491122334455',
                  timestamp: '1717600000',
                  text: {
                    body: 'Hola desde WhatsApp',
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      received: true,
      signatureValidated: true,
      deduplicated: false,
      eventCount: 1,
    });

    const storedEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: {
        providerEventId: 'wamid.test-message-1',
      },
    });
    const storedMessage = await prisma.conversationMessage.findFirstOrThrow({
      where: {
        externalMessageId: 'wamid.test-message-1',
      },
    });

    assert.equal(storedEvent.eventType, 'MESSAGE_TEXT');
    assert.equal(storedEvent.phoneNumberId, '123456789');
    assert.equal(storedEvent.externalContactId, '5491122334455');
    assert.equal(storedEvent.processingStatus, 'PROCESSED');
    assert.equal(storedMessage.textBody, 'Hola desde WhatsApp');
  } finally {
    await app.close();
  }
});

test('POST firmado con /dev autorizado crea DevOpsJob y responde por WhatsApp', async () => {
  setWhatsAppEnv('aabbccddeeff00112233445566778899');
  await prisma.devOpsAuthorizedSender.create({
    data: {
      phoneE164: '+5492915044843',
      displayName: 'Alejandro DevOps',
      role: 'OWNER',
      active: true,
    },
  });
  await prisma.devOpsWorker.create({
    data: {
      slug: 'barberos',
      displayName: 'Barberos Local Worker',
      machineName: 'local-barberos',
      repoPath: '/home/alejandro/dev/barberos',
      canDeploy: false,
      active: true,
    },
  });

  let outboundCalls = 0;
  globalThis.fetch = async (_input, init) => {
    outboundCalls += 1;
    assert.equal(init?.method, 'POST');
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.devops' }], contacts: [{ wa_id: '5492915044843' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const app = await buildServer();
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: '123456789' },
              contacts: [{ wa_id: '5492915044843', profile: { name: 'Alejandro' } }],
              messages: [{ id: 'wamid-inbound-dev-1', from: '5492915044843', timestamp: '1719180000', text: { body: '/dev @barberos revisar página pública y correr build focal' } }],
            },
          },
        ],
      },
    ],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    const job = await prisma.devOpsJob.findFirstOrThrow({
      where: { requestedByPhoneNormalized: '5492915044843' },
      include: { events: true },
    });
    assert.equal(job.code, 'DEV-001');
    assert.equal(job.targetWorkerSlug, 'barberos');
    assert.equal(job.status, 'PENDING');
    assert.equal(job.sourceMessageId !== null, true);
    assert.equal(job.events[0]?.type, 'CREATED');
    assert.equal(outboundCalls > 0, true);
  } finally {
    await app.close();
  }
});

test('POST firmado con /dev no autorizado no crea job y registra intento técnico', async () => {
  setWhatsAppEnv('aabbccddeeff00112233445566778899');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: '123456789' },
              contacts: [{ wa_id: '5491110001111', profile: { name: 'Intruso' } }],
              messages: [{ id: 'wamid-inbound-dev-2', from: '5491110001111', timestamp: '1719180001', text: { body: '/dev tocar producción' } }],
            },
          },
        ],
      },
    ],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    const jobs = await prisma.devOpsJob.count();
    assert.equal(jobs, 0);
    const audit = await latestAudit('DEVOPS_WHATSAPP_UNAUTHORIZED_ATTEMPT');
    assert.ok(audit);
  } finally {
    await app.close();
  }
});

test('POST firmado con código público asocia la conversación a una solicitud pendiente de WhatsApp asistido', async () => {
  setWhatsAppEnv('ffeeddccbbaa00998877665544332211');
  const app = await buildServer();
  const fixture = await createAssistedBookingFixture();
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: {
                phone_number_id: '123456789',
              },
              contacts: [
                {
                  wa_id: '5491166667777',
                  profile: {
                    name: 'Camila Torres',
                  },
                },
              ],
              messages: [
                {
                  id: 'wamid.assisted-booking-1',
                  from: '5491166667777',
                  timestamp: '1780000000',
                  text: {
                    body: `Hola, quiero confirmar mi turno. Código: ${fixture.publicRef}`,
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: fixture.requestId } });
    const thread = await prisma.conversationThread.findFirstOrThrow({
      where: { externalContactId: '5491166667777' },
      orderBy: { createdAt: 'desc' },
    });
    const message = await prisma.conversationMessage.findFirstOrThrow({
      where: { externalMessageId: 'wamid.assisted-booking-1' },
    });

    assert.equal(request.status, 'PENDING');
    assert.equal(request.whatsappHandoffStatus, 'RECEIVED');
    assert.equal(request.whatsappWaId, '5491166667777');
    assert.equal(request.whatsappThreadId, thread.id);
    assert.equal(thread.participantKind, 'CLIENTE');
    assert.equal(thread.resolutionStatus, 'RESOLVED');
    assert.equal(thread.resolutionSource, 'PUBLIC_BOOKING_PUBLIC_REF');
    assert.equal(thread.barberiaId, fixture.barberiaId);
    assert.equal(thread.sucursalId, fixture.sucursalId);
    assert.equal((message.payloadJson as Record<string, unknown>).publicBookingRequestId, fixture.requestId);
    assert.equal((message.payloadJson as Record<string, unknown>).resolutionSource, 'PUBLIC_BOOKING_PUBLIC_REF');
  } finally {
    await cleanupWhatsAppConfig();
    await cleanupAssistedBookingFixture(fixture);
    await app.close();
  }
});

test('POST firmado con payload parcial { field, value } inserta MESSAGE_TEXT', async () => {
  setWhatsAppEnv('11223344556677889900aabbccddeeff');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    field: 'messages',
    value: {
      metadata: {
        phone_number_id: '123123123',
      },
      contacts: [
        {
          wa_id: '5491112345678',
          profile: {
            name: 'Meta Tester',
          },
        },
      ],
      messages: [
        {
          id: 'wamid.partial-message-1',
          from: '5491112345678',
          timestamp: '1717600200',
          text: {
            body: 'Mensaje desde payload parcial',
          },
        },
      ],
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().eventCount, 1);

    const storedEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: {
        providerEventId: 'wamid.partial-message-1',
      },
    });

    assert.equal(storedEvent.eventType, 'MESSAGE_TEXT');
    assert.equal(storedEvent.phoneNumberId, '123123123');
  } finally {
    await app.close();
  }
});

test('POST firmado con status partial inserta status', async () => {
  setWhatsAppEnv('223344556677889900aabbccddeeff11');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    field: 'messages',
    value: {
      metadata: {
        phone_number_id: '456456456',
      },
      statuses: [
        {
          id: 'wamid.partial-status-1',
          recipient_id: '5491100000001',
          status: 'read',
          timestamp: '1717600300',
        },
      ],
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const storedEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: {
        providerEventId: 'wamid.partial-status-1',
      },
    });

    assert.equal(storedEvent.eventType, 'STATUS_READ');
    assert.equal(storedEvent.externalContactId, '5491100000001');
  } finally {
    await app.close();
  }
});

test('payload firmado válido sin messages ni statuses inserta RAW_WEBHOOK para observabilidad', async () => {
  setWhatsAppEnv('3344556677889900aabbccddeeff1122');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    field: 'messages',
    value: {
      metadata: {
        phone_number_id: '999888777',
      },
      contacts: [
        {
          wa_id: '5491199998888',
        },
      ],
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      received: true,
      signatureValidated: true,
      deduplicated: false,
      eventCount: 1,
    });

    const storedEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: {
        eventType: 'RAW_WEBHOOK',
      },
    });

    assert.equal(storedEvent.processingStatus, 'PROCESSED');
    assert.deepEqual(storedEvent.payloadJson, {
      object: null,
      field: 'messages',
      entryCount: 0,
      changeCount: 1,
      messagesCount: 0,
      statusesCount: 0,
    });
  } finally {
    await app.close();
  }
});

test('POST firmado con status inbound deduplica por combinación estable y guarda un único evento', async () => {
  setWhatsAppEnv('99887766554433221100ffeeddccbbaa');
  const app = await buildServer();
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              metadata: {
                phone_number_id: '987654321',
              },
              contacts: [
                {
                  wa_id: '5491199988877',
                },
              ],
              statuses: [
                {
                  id: 'wamid.status-1',
                  recipient_id: '5491199988877',
                  status: 'delivered',
                  timestamp: '1717600100',
                },
              ],
            },
          },
        ],
      },
    ],
  });

  try {
    const headers = {
      'content-type': 'application/json',
      'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
    };

    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers,
      payload: rawBody,
    });
    const secondResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers,
      payload: rawBody,
    });

    assert.equal(firstResponse.statusCode, 200);
    assert.equal(secondResponse.statusCode, 202);

    const storedEvents = await prisma.communicationWebhookEvent.findMany({
      where: {
        providerEventId: 'wamid.status-1',
      },
    });

    assert.equal(storedEvents.length, 1);
    assert.equal(storedEvents[0].eventType, 'STATUS_DELIVERED');
  } finally {
    await app.close();
  }
});

test('mismo wa_id entrando por canal PLATFORM y ACCOUNT crea dos threads distintos y no fusiona conversaciones', async () => {
  setWhatsAppEnv('99887766554433221100ffeeddccbbaa');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const previousFetch = globalThis.fetch;
  const waId = '5491100011112';
  const platformRawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: fixture.platformPhoneNumberId }, contacts: [{ wa_id: waId, profile: { name: 'Cliente Dual' } }], messages: [{ id: 'wamid.platform-dual-1', from: waId, timestamp: '1717600500', text: { body: 'Hola BarberOS' } }] } }] }],
  });
  const accountRawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: fixture.accountPhoneNumberId }, contacts: [{ wa_id: waId, profile: { name: 'Cliente Dual' } }], messages: [{ id: 'wamid.account-dual-1', from: waId, timestamp: '1717600600', text: { body: 'Hola Salon' } }] } }] }],
  });

  try {
    globalThis.fetch = (async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.account-dual-outbound-1' }], contacts: [{ wa_id: waId }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })) as typeof globalThis.fetch;

    const platformResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(platformRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: platformRawBody,
    });
    const accountResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(accountRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: accountRawBody,
    });

    assert.equal(platformResponse.statusCode, 200);
    assert.equal(accountResponse.statusCode, 200);

    const threads = await prisma.conversationThread.findMany({
      where: { externalContactId: waId },
      orderBy: { createdAt: 'asc' },
    });

    assert.equal(threads.length, 2);
    assert.notEqual(threads[0].externalContactKey, threads[1].externalContactKey);
    assert.deepEqual(
      threads.map((thread) => thread.whatsappChannelId).sort(),
      [fixture.accountChannelId, fixture.platformChannelId].sort(),
    );
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('inbound por canal PLATFORM persistido usa whatsappChannelId y clave scopeada por channel', async () => {
  setWhatsAppEnv('887766554433221100ffeeddccbbaa99');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const waId = '5491100011113';
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: fixture.platformPhoneNumberId }, contacts: [{ wa_id: waId, profile: { name: 'Cliente Platform' } }], messages: [{ id: 'wamid.platform-scope-1', from: waId, timestamp: '1717600700', text: { body: 'Consulta institucional' } }] } }] }],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({
      where: { externalContactId: waId },
      orderBy: { createdAt: 'desc' },
    });
    const webhookEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: { providerEventId: 'wamid.platform-scope-1' },
    });

    assert.equal(thread.whatsappChannelId, fixture.platformChannelId);
    assert.equal(thread.externalContactKey, `whatsapp:META_CLOUD:channel:${fixture.platformChannelId}:contact:${waId}`);
    assert.equal(webhookEvent.whatsappChannelId, fixture.platformChannelId);
  } finally {
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('inbound por canal ACCOUNT persistido usa whatsappChannelId y clave scopeada por channel', async () => {
  setWhatsAppEnv('7766554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const previousFetch = globalThis.fetch;
  const waId = '5491100011114';
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: fixture.accountPhoneNumberId }, contacts: [{ wa_id: waId, profile: { name: 'Cliente Salon' } }], messages: [{ id: 'wamid.account-scope-1', from: waId, timestamp: '1717600800', text: { body: 'Consulta al salon' } }] } }] }],
  });

  try {
    globalThis.fetch = (async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.account-scope-outbound-1' }], contacts: [{ wa_id: waId }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })) as typeof globalThis.fetch;

    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({
      where: { externalContactId: waId },
      orderBy: { createdAt: 'desc' },
    });
    const webhookEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: { providerEventId: 'wamid.account-scope-1' },
    });

    assert.equal(thread.whatsappChannelId, fixture.accountChannelId);
    assert.equal(thread.externalContactKey, `whatsapp:META_CLOUD:channel:${fixture.accountChannelId}:contact:${waId}`);
    assert.equal(thread.cuentaId, fixture.accountId);
    assert.equal(thread.barberiaId, fixture.barberiaId);
    assert.equal(webhookEvent.whatsappChannelId, fixture.accountChannelId);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('routing inbound ACCOUNT depende de phone_number_id y no del whatsapp publicado en landing', async () => {
  setWhatsAppEnv('66554433221100ffeeddccbbaa998877');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const previousFetch = globalThis.fetch;
  const waId = '5491100011115';
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: fixture.accountPhoneNumberId }, contacts: [{ wa_id: waId, profile: { name: 'Cliente Salon Independiente' } }], messages: [{ id: 'wamid.account-scope-landing-independent-1', from: waId, timestamp: '1717600801', text: { body: 'Consulta al salon sin landing' } }] } }] }],
  });

  try {
    await prisma.landingConfig.create({
      data: {
        barberiaId: fixture.barberiaId,
        slug: `landing-routing-${Date.now()}`,
        enabled: true,
        bookingEnabled: true,
        bookingWhatsappDestination: 'BUSINESS',
        bookingWhatsapp: '+54 9 11 0000-1111',
        title: 'Landing con whatsapp distinto',
      },
    });

    globalThis.fetch = (async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.account-scope-landing-independent-outbound-1' }], contacts: [{ wa_id: waId }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })) as typeof globalThis.fetch;

    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({
      where: { externalContactId: waId },
      orderBy: { createdAt: 'desc' },
    });
    const webhookEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: { providerEventId: 'wamid.account-scope-landing-independent-1' },
    });

    assert.equal(thread.whatsappChannelId, fixture.accountChannelId);
    assert.equal(webhookEvent.whatsappChannelId, fixture.accountChannelId);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('inbound por canal ACCOUNT con asistente activo crea sesión y responde menú inicial', async () => {
  setWhatsAppEnv('aa66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const previousFetch = globalThis.fetch;
  const rawBody = buildInboundWhatsAppMessageRawBody({
    phoneNumberId: fixture.accountPhoneNumberId,
    waId: '5491100011120',
    messageId: 'wamid.account-assistant-1',
    text: 'Ayuda. Origen: LANDING_WHATSAPP',
    profileName: 'Lucia Cliente',
    timestamp: '1717601000',
  });

  await prisma.landingConfig.create({
    data: {
      barberiaId: fixture.barberiaId,
      slug: `landing-assistant-${Date.now()}`,
      enabled: true,
      bookingEnabled: true,
      bookingMode: 'CALENDAR_REQUEST',
      bookingConfirmationMode: 'CALENDAR_REQUEST',
      bookingWhatsappDestination: 'ASSISTED',
      whatsappAssistantEnabled: true,
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { messaging_product: string; text?: { body?: string } };
    assert.equal(body.messaging_product, 'whatsapp');
    assert.match(body.text?.body ?? '', /¿En qué puedo ayudarte\?/);
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.outbound-account-assistant-1' }], contacts: [{ wa_id: '5491100011120' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({
      where: { externalContactId: '5491100011120' },
      orderBy: { createdAt: 'desc' },
    });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const outbound = await prisma.conversationMessage.findFirstOrThrow({
      where: {
        threadId: thread.id,
        direction: 'OUTBOUND',
      },
      orderBy: { createdAt: 'desc' },
    });

    assert.equal(session.accountId, fixture.accountId);
    assert.equal(session.barberiaId, fixture.barberiaId);
    assert.equal(session.source, 'LANDING_WHATSAPP');
    assert.equal(session.state, 'STARTED');
    assert.match(outbound.textBody ?? '', /1\. Sacar un turno/);
    assert.match(outbound.textBody ?? '', /4\. Hablar con el salón/);
  } finally {
    globalThis.fetch = previousFetch;
    await prisma.landingConfig.deleteMany({ where: { barberiaId: fixture.barberiaId } });
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('cliente sin reserva escribe Hola en ACCOUNT y recibe menú principal aunque no haya landing publicada', async () => {
  setWhatsAppEnv('aa66554433221100ffeeddccbbaa9977');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.outbound-account-no-landing-hello-1' }], contacts: [{ wa_id: '5491100011190' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const rawBody = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011190',
      messageId: 'wamid.account-no-landing-hello-1',
      text: 'Hola',
      profileName: 'Cliente Menu',
      timestamp: '1717601004',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(sentTexts.length, 1);
    assert.match(sentTexts[0] ?? '', /¿En qué puedo ayudarte\?/);
    assert.match(sentTexts[0] ?? '', /1\. Sacar un turno/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011190' } });
    const outbound = await prisma.conversationMessage.findFirstOrThrow({
      where: { threadId: thread.id, direction: 'OUTBOUND' },
      orderBy: { createdAt: 'desc' },
    });

    assert.match(outbound.textBody ?? '', /Hablar con el salón/);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('cliente sin reserva escribe Reservar en ACCOUNT y recibe feedback outbound aunque no haya landing publicada', async () => {
  setWhatsAppEnv('aa66554433221100ffeeddccbbaa9976');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.outbound-account-no-landing-book-1' }], contacts: [{ wa_id: '5491100011191' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const rawBody = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011191',
      messageId: 'wamid.account-no-landing-book-1',
      text: 'Reservar',
      profileName: 'Cliente Book',
      timestamp: '1717601005',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(sentTexts.length, 1);
    assert.match(sentTexts[0] ?? '', /reservas automáticas|¿En qué puedo ayudarte\?/i);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011191' } });
    const outbound = await prisma.conversationMessage.findFirstOrThrow({
      where: { threadId: thread.id, direction: 'OUTBOUND' },
      orderBy: { createdAt: 'desc' },
    });

    assert.ok(outbound.textBody);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('inbound por canal ACCOUNT con asistente activo usa credencial global si falta secreto del canal y persiste OUTBOUND', async () => {
  setWhatsAppEnv('ac9966554433221100ffeeddccbbaa99');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: true, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const rawBody = buildInboundWhatsAppMessageRawBody({
    phoneNumberId: fixture.accountPhoneNumberId,
    waId: '5491100011122',
    messageId: 'wamid.account-assistant-global-fallback-1',
    text: 'reservar',
    profileName: 'Cliente Global Token',
    timestamp: '1717601002',
  });
  let calledUrl = '';
  let calledAuthorization = '';

  await prisma.systemSecret.deleteMany({
    where: {
      environment: `whatsapp-channel:${fixture.accountChannelId}`,
      key: whatsappSecretKeys.accessToken,
    },
  });

  globalThis.fetch = (async (input, init) => {
    calledUrl = String(input);
    calledAuthorization = String((init?.headers as Record<string, string> | undefined)?.Authorization ?? '');
    const body = JSON.parse(String(init?.body ?? '{}')) as { messaging_product?: string; text?: { body?: string } };
    assert.equal(body.messaging_product, 'whatsapp');
    assert.match(body.text?.body ?? '', /sucursal/i);
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.outbound-account-global-fallback-1' }], contacts: [{ wa_id: '5491100011122' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.match(calledUrl, new RegExp(`${fixture.accountPhoneNumberId}/messages`));
    assert.match(calledAuthorization, /^Bearer whatsapp-access-token-test$/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011122' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const outbound = await prisma.conversationMessage.findFirstOrThrow({
      where: { threadId: thread.id, direction: 'OUTBOUND' },
      orderBy: { createdAt: 'desc' },
    });
    const audit = await latestAudit('WHATSAPP_BOOKING_ASSISTANT_STEP');
    const outboundAudit = await latestAudit('CONVERSATION_OUTBOUND_SENT');

    assert.equal(session.state, 'ASKING_BRANCH');
    assert.ok(session.lastOutboundAt);
    assert.ok(thread.lastOutboundAt);
    assert.match(outbound.textBody ?? '', /Centro/);
    assert.match(outbound.textBody ?? '', /Norte/);
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).assistantAction, 'ask_branch');
    assert.equal((audit.metadataJson as Record<string, unknown>).outboundAttempted, true);
    assert.equal((audit.metadataJson as Record<string, unknown>).outboundPersisted, true);
    assert.equal((audit.metadataJson as Record<string, unknown>).lastOutboundAtUpdated, true);
    assert.equal((audit.metadataJson as Record<string, unknown>).channelOwnerType, 'ACCOUNT');
    assert.ok(outboundAudit);
    assert.equal((outboundAudit.metadataJson as Record<string, unknown>).resolvedChannelOwnerType, 'ACCOUNT');
    assert.equal((outboundAudit.metadataJson as Record<string, unknown>).resolvedWhatsAppRuntimeSource, 'legacy_runtime');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('inbound por canal ACCOUNT con comando humano marca handoff y corta automatización posterior', async () => {
  setWhatsAppEnv('bb66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const previousFetch = globalThis.fetch;
  const sentBodies: string[] = [];

  await prisma.landingConfig.create({
    data: {
      barberiaId: fixture.barberiaId,
      slug: `landing-assistant-human-${Date.now()}`,
      enabled: true,
      bookingEnabled: true,
      bookingMode: 'CALENDAR_REQUEST',
      bookingConfirmationMode: 'CALENDAR_REQUEST',
      bookingWhatsappDestination: 'ASSISTED',
      whatsappAssistantEnabled: true,
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentBodies.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-${sentBodies.length}` }], contacts: [{ wa_id: '5491100011121' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const firstRawBody = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011121',
      messageId: 'wamid.account-assistant-human-1',
      text: 'humano',
      profileName: 'Cliente Humano',
      timestamp: '1717601100',
    });
    const secondRawBody = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011121',
      messageId: 'wamid.account-assistant-human-2',
      text: 'hola de nuevo',
      profileName: 'Cliente Humano',
      timestamp: '1717601200',
    });

    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(firstRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: firstRawBody,
    });
    const secondResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(secondRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: secondRawBody,
    });

    assert.equal(firstResponse.statusCode, 200);
    assert.equal(secondResponse.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011121' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const notification = await prisma.appNotification.findFirstOrThrow({
      where: {
        barberiaId: fixture.barberiaId,
        entityType: 'WHATSAPP_BOOKING_SESSION',
        entityId: session.id,
      },
    });

    assert.equal(session.state, 'HANDED_TO_HUMAN');
    assert.equal(sentBodies.length, 1);
    assert.match(sentBodies[0] ?? '', /Te van a responder por este WhatsApp/);
    assert.match(notification.title, /atención humana/i);
  } finally {
    globalThis.fetch = previousFetch;
    await prisma.landingConfig.deleteMany({ where: { barberiaId: fixture.barberiaId } });
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('inbound ACCOUNT con reservar y múltiples sucursales pide sucursal, reintenta inválido y guarda selectedSucursalId', async () => {
  setWhatsAppEnv('cc66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: true, allowAnyProfessional: true });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-account-selection-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011130' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const reserveRawBody = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011130',
      messageId: 'wamid.account-selection-1',
      text: 'reservar',
      profileName: 'Cliente Sucursales',
    });
    const invalidRawBody = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011130',
      messageId: 'wamid.account-selection-2',
      text: '99',
      profileName: 'Cliente Sucursales',
      timestamp: '1717601001',
    });
    const validRawBody = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011130',
      messageId: 'wamid.account-selection-3',
      text: '2',
      profileName: 'Cliente Sucursales',
      timestamp: '1717601002',
    });

    assert.equal((await app.inject({ method: 'POST', url: '/api/communications/whatsapp/webhook', headers: { 'content-type': 'application/json', 'x-hub-signature-256': signRawBody(reserveRawBody, env.WHATSAPP_APP_SECRET!) }, payload: reserveRawBody })).statusCode, 200);
    assert.match(sentTexts[0] ?? '', /Bienvenido\/a a/);
    assert.match(sentTexts[0] ?? '', /Te voy a ayudar a reservar en pocos pasos/);
    assert.match(sentTexts[0] ?? '', /¿En qué sucursal querés atenderte\?/);
    assert.match(sentTexts[0] ?? '', /1\. Centro/);
    assert.match(sentTexts[0] ?? '', /2\. Norte/);

    assert.equal((await app.inject({ method: 'POST', url: '/api/communications/whatsapp/webhook', headers: { 'content-type': 'application/json', 'x-hub-signature-256': signRawBody(invalidRawBody, env.WHATSAPP_APP_SECRET!) }, payload: invalidRawBody })).statusCode, 200);
    assert.match(sentTexts[1] ?? '', /Elegí una opción válida de sucursal/);

    assert.equal((await app.inject({ method: 'POST', url: '/api/communications/whatsapp/webhook', headers: { 'content-type': 'application/json', 'x-hub-signature-256': signRawBody(validRawBody, env.WHATSAPP_APP_SECRET!) }, payload: validRawBody })).statusCode, 200);
    assert.match(sentTexts[2] ?? '', /¿Qué servicio querés reservar\?/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011130' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'ASKING_SERVICE');
    assert.equal(session.selectedSucursalId, fixture.branchIds.norte);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('si hay una sola sucursal válida salta directo a servicio y lista sólo servicios públicos reservables', async () => {
  setWhatsAppEnv('dd66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: true });
  const previousFetch = globalThis.fetch;
  let sentText = '';

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentText = body.text?.body ?? '';
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.outbound-account-selection-single-1' }], contacts: [{ wa_id: '5491100011131' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const rawBody = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011131',
      messageId: 'wamid.account-selection-single-1',
      text: '1',
      profileName: 'Cliente Unica',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.match(sentText, /¿Qué servicio querés reservar\?/);
    assert.match(sentText, /1\. Barba/);
    assert.match(sentText, /2\. Corte/);
    assert.doesNotMatch(sentText, /Color Privado/);
    assert.doesNotMatch(sentText, /Diagnóstico Interno/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011131' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'ASKING_SERVICE');
    assert.equal(session.selectedSucursalId, fixture.branchIds.centro);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('selección de servicio válida lista sólo profesionales compatibles y rechaza servicio ajeno', async () => {
  setWhatsAppEnv('ee66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: true });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-account-selection-service-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011132' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const reserveRawBody = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011132', messageId: 'wamid.account-selection-service-1', text: 'reservar' });
    const invalidServiceRawBody = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011132', messageId: 'wamid.account-selection-service-2', text: fixture.externalServiceName, timestamp: '1717601001' });
    const validServiceRawBody = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011132', messageId: 'wamid.account-selection-service-3', text: '2', timestamp: '1717601002' });

    await app.inject({ method: 'POST', url: '/api/communications/whatsapp/webhook', headers: { 'content-type': 'application/json', 'x-hub-signature-256': signRawBody(reserveRawBody, env.WHATSAPP_APP_SECRET!) }, payload: reserveRawBody });
    await app.inject({ method: 'POST', url: '/api/communications/whatsapp/webhook', headers: { 'content-type': 'application/json', 'x-hub-signature-256': signRawBody(invalidServiceRawBody, env.WHATSAPP_APP_SECRET!) }, payload: invalidServiceRawBody });
    assert.match(sentTexts[1] ?? '', /Elegí un servicio válido/);

    await app.inject({ method: 'POST', url: '/api/communications/whatsapp/webhook', headers: { 'content-type': 'application/json', 'x-hub-signature-256': signRawBody(validServiceRawBody, env.WHATSAPP_APP_SECRET!) }, payload: validServiceRawBody });

    assert.match(sentTexts[2] ?? '', /¿Con qué profesional querés atenderte\?/);
    assert.match(sentTexts[2] ?? '', /Juan Centro/);
    assert.match(sentTexts[2] ?? '', /Martina Centro/);
    assert.match(sentTexts[2] ?? '', /Cualquier profesional disponible/);
    assert.doesNotMatch(sentTexts[2] ?? '', /Diego Barba/);
    assert.doesNotMatch(sentTexts[2] ?? '', /Pedro Inactivo/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011132' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'ASKING_PROFESSIONAL');
    assert.equal(session.selectedServiceId, fixture.serviceIds.corte);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('selección de profesional acepta opción ANY y pasa a selección de fecha para horarios', async () => {
  setWhatsAppEnv('ff66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const anyFixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: true });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-account-selection-prof-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011133' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: anyFixture.accountPhoneNumberId, waId: '5491100011133', messageId: 'wamid.account-selection-prof-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: anyFixture.accountPhoneNumberId, waId: '5491100011133', messageId: 'wamid.account-selection-prof-2', text: '2', timestamp: '1717601001' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: anyFixture.accountPhoneNumberId, waId: '5491100011133', messageId: 'wamid.account-selection-prof-3', text: anyFixture.externalProfessionalName, timestamp: '1717601002' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: anyFixture.accountPhoneNumberId, waId: '5491100011133', messageId: 'wamid.account-selection-prof-4', text: '3', timestamp: '1717601003' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[2] ?? '', /Elegí un profesional válido/);
    assert.match(sentTexts[3] ?? '', /¿Para qué fecha querés buscar horarios\?/);

    const anyThread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011133' } });
    const anySession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: anyThread.id } });
    assert.equal(anySession.state, 'ASKING_SLOT');
    assert.equal(anySession.selectedAnyProfessional, true);
    assert.equal(anySession.selectedProfessionalId, null);

  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(anyFixture);
    await app.close();
  }
});

test('selección de profesional compatible específico guarda selectedProfessionalId', async () => {
  setWhatsAppEnv('ab66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: true });
  const previousFetch = globalThis.fetch;

  globalThis.fetch = (async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.outbound-account-selection-prof-specific' }], contacts: [{ wa_id: '5491100011134' }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011134', messageId: 'wamid.account-selection-prof-specific-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011134', messageId: 'wamid.account-selection-prof-specific-2', text: '2', timestamp: '1717601005' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011134', messageId: 'wamid.account-selection-prof-specific-3', text: '1', timestamp: '1717601006' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const specificThread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011134' } });
    const specificSession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: specificThread.id } });
    assert.equal(specificSession.state, 'ASKING_SLOT');
    assert.equal(specificSession.selectedAnyProfessional, false);
    assert.equal(specificSession.selectedProfessionalId, fixture.professionalIds.juan);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3B pide fecha válida, reintenta si no entiende y lista horarios disponibles', async () => {
  setWhatsAppEnv('ac66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: true });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-slot-date-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011135' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011135', messageId: 'wamid.slot-date-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011135', messageId: 'wamid.slot-date-2', text: '2', timestamp: '1717601010' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011135', messageId: 'wamid.slot-date-3', text: '1', timestamp: '1717601011' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011135', messageId: 'wamid.slot-date-4', text: 'pasado', timestamp: '1717601012' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011135', messageId: 'wamid.slot-date-5', text: '2030-07-02', timestamp: '1717601013' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[2] ?? '', /¿Para qué fecha querés buscar horarios\?/);
    assert.match(sentTexts[2] ?? '', /1\. Hoy/);
    assert.match(sentTexts[2] ?? '', /2\. Mañana/);
    assert.match(sentTexts[2] ?? '', /4\. Ver más días/);
    assert.match(sentTexts[3] ?? '', /Escribí una fecha válida/);
    assert.match(sentTexts[4] ?? '', /Estos son los próximos horarios/);
    assert.match(sentTexts[4] ?? '', /Ver más horarios/);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3B si no hay disponibilidad para la fecha pide otra fecha', async () => {
  setWhatsAppEnv('ad66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  await seedAssistantAvailability({
    barberiaId: fixture.barberiaId,
    sucursalId: fixture.branchIds.centro,
    professionalId: fixture.professionalIds.juan,
    date: '2030-07-03',
    horaInicio: '09:00',
    horaFin: '20:00',
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-slot-empty-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011136' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011136', messageId: 'wamid.slot-empty-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011136', messageId: 'wamid.slot-empty-2', text: '2', timestamp: '1717601020' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011136', messageId: 'wamid.slot-empty-3', text: '1', timestamp: '1717601021' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011136', messageId: 'wamid.slot-empty-4', text: '2030-07-03', timestamp: '1717601022' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[3] ?? '', /No encontramos horarios disponibles/);
    assert.match(sentTexts[3] ?? '', /Probá con otra fecha/);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3B selección válida de slot guarda selectedSlotStart y selectedSlotEnd', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-slot-ok-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011137' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011137', messageId: 'wamid.slot-ok-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011137', messageId: 'wamid.slot-ok-2', text: '2', timestamp: '1717601030' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011137', messageId: 'wamid.slot-ok-3', text: '1', timestamp: '1717601031' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011137', messageId: 'wamid.slot-ok-4', text: '2030-07-04', timestamp: '1717601032' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011137', messageId: 'wamid.slot-ok-5', text: '1', timestamp: '1717601033' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[3] ?? '', /Estos son los próximos horarios/);
    assert.match(sentTexts[3] ?? '', /Ver más horarios/);
  assert.match(sentTexts[4] ?? '', /¿Lo agendamos a nombre de/);
  assert.match(sentTexts[4] ?? '', /1\. Sí, ese nombre/);
  assert.match(sentTexts[4] ?? '', /2\. Cambiar nombre/);
    assert.match(sentTexts[4] ?? '', /3\. Cancelar/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011137' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'ASKING_CONFIRMATION');
    assert.ok(session.selectedSlotStart);
    assert.ok(session.selectedSlotEnd);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3B permite paginar horarios con ver más horarios', async () => {
  setWhatsAppEnv('af66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-slot-more-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011147' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011147', messageId: 'wamid.slot-more-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011147', messageId: 'wamid.slot-more-2', text: '2', timestamp: '1717601050' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011147', messageId: 'wamid.slot-more-3', text: '1', timestamp: '1717601051' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011147', messageId: 'wamid.slot-more-4', text: '2030-07-04', timestamp: '1717601052' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011147', messageId: 'wamid.slot-more-5', text: '6', timestamp: '1717601053' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[3] ?? '', /6\. Ver más horarios/);
    assert.match(sentTexts[4] ?? '', /Mostrando horarios 6 a/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011147' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const metadata = session.metadataJson as Record<string, unknown> | null;
    assert.equal(session.state, 'ASKING_SLOT');
    assert.equal(metadata?.slotPage, 1);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('si ya existe una reserva futura en ese WhatsApp ofrece gestionarla antes de abrir otra', async () => {
  setWhatsAppEnv('b066554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerName: 'Cliente Gestion',
      customerPhone: '5491100011150',
      contactPhoneNormalized: '5491100011150',
      requestedStartsAt: new Date('2030-07-10T14:00:00.000Z'),
      requestedEndsAt: new Date('2030-07-10T14:30:00.000Z'),
      status: 'PENDING',
      source: 'WHATSAPP',
      whatsappWaId: '5491100011150',
      whatsappContactId: '5491100011150',
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-existing-booking-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011150' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const first = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011150', messageId: 'wamid.existing-booking-1', text: 'reservar', profileName: 'Cliente Gestion' });
    const second = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011150', messageId: 'wamid.existing-booking-2', text: '1', profileName: 'Cliente Gestion', timestamp: '1717601060' });

    assert.equal((await app.inject({ method: 'POST', url: '/api/communications/whatsapp/webhook', headers: { 'content-type': 'application/json', 'x-hub-signature-256': signRawBody(first, env.WHATSAPP_APP_SECRET!) }, payload: first })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: '/api/communications/whatsapp/webhook', headers: { 'content-type': 'application/json', 'x-hub-signature-256': signRawBody(second, env.WHATSAPP_APP_SECRET!) }, payload: second })).statusCode, 200);

    assert.match(sentTexts[0] ?? '', /Veo que ya tenés una solicitud próxima/);
    assert.match(sentTexts[0] ?? '', /1\. Ver \/ gestionar online/);
    assert.match(sentTexts[0] ?? '', /4\. Sacar otro turno/);
    assert.match(sentTexts[0] ?? '', /5\. Hablar con el salón/);
    assert.match(sentTexts[1] ?? '', /Te dejo el enlace seguro para ver o gestionar tu turno/i);
    assert.match(sentTexts[1] ?? '', /Desde ahí podés ver el detalle, pedir cambios o cancelar si está habilitado/i);
    assert.match(sentTexts[1] ?? '', /\/booking\//);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011150' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const metadata = session.metadataJson as Record<string, unknown> | null;
    assert.equal(session.state, 'STARTED');
    assert.equal(metadata?.existingBookingOfferActive, false);

    const accessToken = await prisma.publicBookingAccessToken.findFirst({ where: { barberiaId: fixture.barberiaId } });
    assert.ok(accessToken);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('opción cambiar turno inicia reprogramación real y al confirmar crea el nuevo turno y cancela el anterior', async () => {
  setWhatsAppEnv('b866554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_AUTO' });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  const cliente = await prisma.cliente.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      nombre: 'Cliente',
      apellido: 'Cambio',
      telefono: '5491100011163',
      normalizedPhone: '5491100011163',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      clienteId: cliente.id,
      barberoId: fixture.professionalIds.juan,
      servicioId: fixture.serviceIds.corte,
      fecha: new Date('2030-07-04T00:00:00.000Z'),
      horaInicio: '09:30',
      horaFin: '10:00',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 10000,
      source: 'PUBLIC_LANDING',
    },
  });

  const request = await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerId: cliente.id,
      customerName: 'Cliente Cambio',
      customerPhone: '5491100011163',
      contactPhoneNormalized: '5491100011163',
      requestedStartsAt: new Date('2030-07-04T09:30:00.000Z'),
      requestedEndsAt: new Date('2030-07-04T10:00:00.000Z'),
      status: 'APPROVED',
      source: 'WHATSAPP',
      whatsappWaId: '5491100011163',
      whatsappContactId: '5491100011163',
      approvedTurnoId: turno.id,
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-existing-change-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011163' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011163', messageId: 'wamid.existing-change-1', text: 'hola', profileName: 'Cliente Cambio' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011163', messageId: 'wamid.existing-change-2', text: '2', profileName: 'Cliente Cambio', timestamp: '1717601400' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011163', messageId: 'wamid.existing-change-3', text: '2030-07-11', profileName: 'Cliente Cambio', timestamp: '1717601401' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011163', messageId: 'wamid.existing-change-4', text: '1', profileName: 'Cliente Cambio', timestamp: '1717601402' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011163', messageId: 'wamid.existing-change-5', text: '1', profileName: 'Cliente Cambio', timestamp: '1717601403' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[1] ?? '', /Vamos a cambiar tu turno actual/i);
    assert.match(sentTexts[1] ?? '', /¿Para qué fecha querés buscar horarios\?/i);
    assert.match(sentTexts[3] ?? '', /Si confirmás, vamos a cancelar el turno anterior y crear este nuevo/i);
    assert.match(sentTexts[4] ?? '', /Reprogramamos tu turno/i);
    assert.match(sentTexts[4] ?? '', /Cancelamos el turno anterior y ya dejamos confirmado el nuevo horario/i);

    const updatedOriginalRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: request.id } });
    const updatedOriginalTurno = await prisma.turno.findUniqueOrThrow({ where: { id: turno.id } });
    const requests = await prisma.publicBookingRequest.findMany({
      where: { barberiaId: fixture.barberiaId },
      orderBy: { createdAt: 'asc' },
    });
    const replacementRequest = requests.find((entry) => entry.id !== request.id) ?? null;

    assert.equal(updatedOriginalRequest.status, 'CANCELLED');
    assert.ok(updatedOriginalRequest.customerCancelledAt);
    assert.equal(updatedOriginalTurno.estado, 'CANCELADO');
    assert.ok(replacementRequest);
    assert.equal(replacementRequest?.status, 'APPROVED');
    assert.ok(replacementRequest?.approvedTurnoId);
    assert.match(replacementRequest?.message ?? '', /reprogramar una reserva existente/i);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 2);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 2);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('opción cancelar pide confirmación y cancela directo el turno actual', async () => {
  setWhatsAppEnv('b966554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  const cliente = await prisma.cliente.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      nombre: 'Cliente',
      apellido: 'Cancela',
      telefono: '5491100011164',
      normalizedPhone: '5491100011164',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      clienteId: cliente.id,
      barberoId: fixture.professionalIds.juan,
      servicioId: fixture.serviceIds.corte,
      fecha: new Date('2030-07-10T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 10000,
      source: 'PUBLIC_LANDING',
    },
  });

  const request = await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerId: cliente.id,
      customerName: 'Cliente Cancela',
      customerPhone: '5491100011164',
      contactPhoneNormalized: '5491100011164',
      requestedStartsAt: new Date('2030-07-10T14:00:00.000Z'),
      requestedEndsAt: new Date('2030-07-10T14:30:00.000Z'),
      status: 'APPROVED',
      source: 'WHATSAPP',
      whatsappWaId: '5491100011164',
      whatsappContactId: '5491100011164',
      approvedTurnoId: turno.id,
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-existing-cancel-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011164' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011164', messageId: 'wamid.existing-cancel-1', text: 'hola', profileName: 'Cliente Cancela' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011164', messageId: 'wamid.existing-cancel-2', text: '3', profileName: 'Cliente Cancela', timestamp: '1717601410' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011164', messageId: 'wamid.existing-cancel-3', text: '1', profileName: 'Cliente Cancela', timestamp: '1717601411' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[1] ?? '', /¿Seguro querés cancelar este turno\?/i);
    assert.match(sentTexts[2] ?? '', /Cancelamos tu turno actual/i);

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: request.id } });
    const updatedTurno = await prisma.turno.findUniqueOrThrow({ where: { id: turno.id } });
    assert.equal(updatedRequest.status, 'CANCELLED');
    assert.ok(updatedRequest.customerCancelledAt);
    assert.equal(updatedTurno.estado, 'CANCELADO');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('si el nuevo slot ya no está disponible al confirmar no cancela el original y ofrece alternativas', async () => {
  setWhatsAppEnv('b966554433221100ffeeddccbbaa9988-reslot');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_AUTO' });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  const cliente = await prisma.cliente.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      nombre: 'Cliente',
      apellido: 'Reslot',
      telefono: '5491100011164',
      normalizedPhone: '5491100011164',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      clienteId: cliente.id,
      barberoId: fixture.professionalIds.juan,
      servicioId: fixture.serviceIds.corte,
      fecha: new Date('2030-07-04T00:00:00.000Z'),
      horaInicio: '09:30',
      horaFin: '10:00',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 10000,
      source: 'PUBLIC_LANDING',
    },
  });

  const request = await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerId: cliente.id,
      customerName: 'Cliente Reslot',
      customerPhone: '5491100011164',
      contactPhoneNormalized: '5491100011164',
      requestedStartsAt: new Date('2030-07-04T09:30:00.000Z'),
      requestedEndsAt: new Date('2030-07-04T10:00:00.000Z'),
      status: 'APPROVED',
      source: 'WHATSAPP',
      whatsappWaId: '5491100011164',
      whatsappContactId: '5491100011164',
      approvedTurnoId: turno.id,
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-existing-reslot-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011164' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const setupMessages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011164', messageId: 'wamid.existing-reslot-1', text: 'hola', profileName: 'Cliente Reslot' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011164', messageId: 'wamid.existing-reslot-2', text: '2', profileName: 'Cliente Reslot', timestamp: '1717601410' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011164', messageId: 'wamid.existing-reslot-3', text: '2030-07-11', profileName: 'Cliente Reslot', timestamp: '1717601411' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011164', messageId: 'wamid.existing-reslot-4', text: '1', profileName: 'Cliente Reslot', timestamp: '1717601412' }),
    ];

    for (const rawBody of setupMessages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011164' } });
    const sessionBeforeConfirm = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });

    await prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.branchIds.centro,
        clienteId: cliente.id,
        barberoId: sessionBeforeConfirm.selectedProfessionalId!,
        servicioId: fixture.serviceIds.corte,
        fecha: new Date(`${sessionBeforeConfirm.selectedSlotStart!.toISOString().slice(0, 10)}T00:00:00.000Z`),
        horaInicio: sessionBeforeConfirm.selectedSlotStart!.toISOString().slice(11, 16),
        horaFin: sessionBeforeConfirm.selectedSlotEnd!.toISOString().slice(11, 16),
        estado: 'CONFIRMADO',
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: 10000,
        source: 'ADMIN',
      },
    });

    const confirmMessage = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011164', messageId: 'wamid.existing-reslot-5', text: '1', profileName: 'Cliente Reslot', timestamp: '1717601413' });
    const confirmResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(confirmMessage, env.WHATSAPP_APP_SECRET!),
      },
      payload: confirmMessage,
    });
    assert.equal(confirmResponse.statusCode, 200);

    assert.match(sentTexts[4] ?? '', /ya no está disponible/i);
    assert.match(sentTexts[4] ?? '', /No tocamos tu turno actual/i);

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: request.id } });
    const updatedTurno = await prisma.turno.findUniqueOrThrow({ where: { id: turno.id } });
    assert.equal(updatedRequest.status, 'APPROVED');
    assert.equal(updatedRequest.customerCancelledAt, null);
    assert.equal(updatedTurno.estado, 'CONFIRMADO');
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('cancelar la operación de cambio deja intacto el turno original', async () => {
  setWhatsAppEnv('b966554433221100ffeeddccbbaa9988-keep');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_AUTO' });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  const cliente = await prisma.cliente.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      nombre: 'Cliente',
      apellido: 'Mantener',
      telefono: '5491100011166',
      normalizedPhone: '5491100011166',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      clienteId: cliente.id,
      barberoId: fixture.professionalIds.juan,
      servicioId: fixture.serviceIds.corte,
      fecha: new Date('2030-07-04T00:00:00.000Z'),
      horaInicio: '09:30',
      horaFin: '10:00',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 10000,
      source: 'PUBLIC_LANDING',
    },
  });

  const request = await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerId: cliente.id,
      customerName: 'Cliente Mantener',
      customerPhone: '5491100011166',
      contactPhoneNormalized: '5491100011166',
      requestedStartsAt: new Date('2030-07-04T09:30:00.000Z'),
      requestedEndsAt: new Date('2030-07-04T10:00:00.000Z'),
      status: 'APPROVED',
      source: 'WHATSAPP',
      whatsappWaId: '5491100011166',
      whatsappContactId: '5491100011166',
      approvedTurnoId: turno.id,
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-existing-keep-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011166' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011166', messageId: 'wamid.existing-keep-1', text: 'hola', profileName: 'Cliente Mantener' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011166', messageId: 'wamid.existing-keep-2', text: '2', profileName: 'Cliente Mantener', timestamp: '1717601420' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011166', messageId: 'wamid.existing-keep-3', text: '2030-07-11', profileName: 'Cliente Mantener', timestamp: '1717601421' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011166', messageId: 'wamid.existing-keep-4', text: '1', profileName: 'Cliente Mantener', timestamp: '1717601422' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011166', messageId: 'wamid.existing-keep-5', text: '3', profileName: 'Cliente Mantener', timestamp: '1717601423' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[4] ?? '', /Mantenemos tu turno actual sin cambios/i);

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: request.id } });
    const updatedTurno = await prisma.turno.findUniqueOrThrow({ where: { id: turno.id } });
    assert.equal(updatedRequest.status, 'APPROVED');
    assert.equal(updatedRequest.customerCancelledAt, null);
    assert.equal(updatedTurno.estado, 'CONFIRMADO');
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('opción cancelar pide confirmación y cancela directo el turno actual', async () => {
  setWhatsAppEnv('b966554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  const cliente = await prisma.cliente.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      nombre: 'Cliente',
      apellido: 'Cancela',
      telefono: '5491100011164',
      normalizedPhone: '5491100011164',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      clienteId: cliente.id,
      barberoId: fixture.professionalIds.juan,
      servicioId: fixture.serviceIds.corte,
      fecha: new Date('2030-07-10T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 10000,
      source: 'PUBLIC_LANDING',
    },
  });

  const request = await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerId: cliente.id,
      customerName: 'Cliente Cancela',
      customerPhone: '5491100011164',
      contactPhoneNormalized: '5491100011164',
      requestedStartsAt: new Date('2030-07-10T14:00:00.000Z'),
      requestedEndsAt: new Date('2030-07-10T14:30:00.000Z'),
      status: 'APPROVED',
      source: 'WHATSAPP',
      whatsappWaId: '5491100011164',
      whatsappContactId: '5491100011164',
      approvedTurnoId: turno.id,
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-existing-cancel-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011164' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011164', messageId: 'wamid.existing-cancel-1', text: 'hola', profileName: 'Cliente Cancela' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011164', messageId: 'wamid.existing-cancel-2', text: '3', profileName: 'Cliente Cancela', timestamp: '1717601410' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011164', messageId: 'wamid.existing-cancel-3', text: '1', profileName: 'Cliente Cancela', timestamp: '1717601411' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[1] ?? '', /¿Seguro querés cancelar este turno\?/i);
    assert.match(sentTexts[2] ?? '', /Cancelamos tu turno actual/i);

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: request.id } });
    const updatedTurno = await prisma.turno.findUniqueOrThrow({ where: { id: turno.id } });
    assert.equal(updatedRequest.status, 'CANCELLED');
    assert.ok(updatedRequest.customerCancelledAt);
    assert.equal(updatedTurno.estado, 'CANCELADO');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('opción sacar otro turno aclara que no modifica el actual y abre el flujo nuevo', async () => {
  setWhatsAppEnv('ba66554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerName: 'Cliente Otro',
      customerPhone: '5491100011165',
      contactPhoneNormalized: '5491100011165',
      requestedStartsAt: new Date('2030-07-10T14:00:00.000Z'),
      requestedEndsAt: new Date('2030-07-10T14:30:00.000Z'),
      status: 'PENDING',
      source: 'WHATSAPP',
      whatsappWaId: '5491100011165',
      whatsappContactId: '5491100011165',
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-existing-book-new-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011165' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011165', messageId: 'wamid.existing-book-new-1', text: 'hola', profileName: 'Cliente Otro' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011165', messageId: 'wamid.existing-book-new-2', text: '4', profileName: 'Cliente Otro', timestamp: '1717601420' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[1] ?? '', /Vamos a sacar otro turno sin modificar el que ya tenés/i);
    assert.match(sentTexts[1] ?? '', /¿Qué servicio querés reservar\?/i);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('cliente con solicitud futura activa escribe Hola y recibe menú de gestión existente', async () => {
  setWhatsAppEnv('b066554433221100ffeeddccbbaa9975');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerName: 'Cliente Hola',
      customerPhone: '5491100011192',
      contactPhoneNormalized: '5491100011192',
      requestedStartsAt: new Date('2030-07-10T14:00:00.000Z'),
      requestedEndsAt: new Date('2030-07-10T14:30:00.000Z'),
      status: 'PENDING',
      source: 'WHATSAPP',
      whatsappWaId: '5491100011192',
      whatsappContactId: '5491100011192',
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.outbound-existing-booking-hello-1' }], contacts: [{ wa_id: '5491100011192' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const rawBody = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011192', messageId: 'wamid.existing-booking-hello-1', text: 'Hola', profileName: 'Cliente Hola' });
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.match(sentTexts[0] ?? '', /Veo que ya tenés una solicitud próxima/);
    assert.doesNotMatch(sentTexts[0] ?? '', /¿En qué puedo ayudarte\?/);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('post-aprobación owner: mismo waId escribe reserva y recibe menú de gestión existente con OUTBOUND persistido', async () => {
  setWhatsAppEnv('b566554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_REQUEST' });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-post-approve-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011160' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const creationMessages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011160', messageId: 'wamid.post-approve-1', text: 'reservar', profileName: 'Cliente Post Aprobacion' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011160', messageId: 'wamid.post-approve-2', text: '2', profileName: 'Cliente Post Aprobacion', timestamp: '1717601300' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011160', messageId: 'wamid.post-approve-3', text: '1', profileName: 'Cliente Post Aprobacion', timestamp: '1717601301' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011160', messageId: 'wamid.post-approve-4', text: '2030-07-04', profileName: 'Cliente Post Aprobacion', timestamp: '1717601302' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011160', messageId: 'wamid.post-approve-5', text: '1', profileName: 'Cliente Post Aprobacion', timestamp: '1717601303' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011160', messageId: 'wamid.post-approve-6', text: '1', profileName: 'Cliente Post Aprobacion', timestamp: '1717601304' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011160', messageId: 'wamid.post-approve-7', text: 'confirmo', profileName: 'Cliente Post Aprobacion', timestamp: '1717601305' }),
    ];

    for (const rawBody of creationMessages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011160' } });
    const createdSession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(createdSession.state, 'REQUEST_CREATED');
    assert.ok(createdSession.createdPublicBookingRequestId);

    const approval = await approvePublicBookingRequestToTurno({
      requestId: createdSession.createdPublicBookingRequestId!,
      barberiaId: fixture.barberiaId,
      approvedByUserId: fixture.ownerId,
      issuePortalAccess: true,
    });
    assert.equal(approval.ok, true);

    const approvalRequest = await prisma.publicBookingRequest.update({
      where: { id: createdSession.createdPublicBookingRequestId! },
      data: {
        whatsappContactId: null,
        whatsappWaId: null,
        customerPhone: null,
        contactPhoneNormalized: null,
      },
    });
    assert.equal(approvalRequest.status, 'APPROVED');

    const postApprovalInbound = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011160',
      messageId: 'wamid.post-approve-8',
      text: 'reserva',
      profileName: 'Cliente Post Aprobacion',
      timestamp: '1717601306',
    });
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(postApprovalInbound, env.WHATSAPP_APP_SECRET!),
      },
      payload: postApprovalInbound,
    });

    assert.equal(response.statusCode, 200);
    assert.match(sentTexts[7] ?? '', /Veo que ya tenés una reserva próxima/);
    assert.match(sentTexts[7] ?? '', /1\. Ver \/ gestionar online/);
    assert.doesNotMatch(sentTexts[7] ?? '', /Tu solicitud ya fue recibida/);

    const updatedSession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const metadata = updatedSession.metadataJson as Record<string, unknown> | null;
    assert.equal(metadata?.existingBookingType, 'TURN');
    assert.equal(metadata?.existingBookingOfferActive, true);

    const outboundMessages = await prisma.conversationMessage.findMany({
      where: { threadId: thread.id, direction: 'OUTBOUND' },
      orderBy: { createdAt: 'asc' },
    });
    assert.equal(outboundMessages.length > 0, true);
    assert.match(outboundMessages.at(-1)?.textBody ?? '', /Veo que ya tenés una reserva próxima/);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('post-aprobación owner: mismo waId escribe hola y recibe menú de gestión aunque no haya landing', async () => {
  setWhatsAppEnv('b666554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_REQUEST' });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-post-approve-hello-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011161' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const creationMessages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011161', messageId: 'wamid.post-approve-hello-1', text: 'reservar', profileName: 'Cliente Hola Post' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011161', messageId: 'wamid.post-approve-hello-2', text: '2', profileName: 'Cliente Hola Post', timestamp: '1717601310' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011161', messageId: 'wamid.post-approve-hello-3', text: '1', profileName: 'Cliente Hola Post', timestamp: '1717601311' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011161', messageId: 'wamid.post-approve-hello-4', text: '2030-07-04', profileName: 'Cliente Hola Post', timestamp: '1717601312' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011161', messageId: 'wamid.post-approve-hello-5', text: '1', profileName: 'Cliente Hola Post', timestamp: '1717601313' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011161', messageId: 'wamid.post-approve-hello-6', text: '1', profileName: 'Cliente Hola Post', timestamp: '1717601314' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011161', messageId: 'wamid.post-approve-hello-7', text: 'confirmo', profileName: 'Cliente Hola Post', timestamp: '1717601315' }),
    ];

    for (const rawBody of creationMessages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011161' } });
    const createdSession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const approval = await approvePublicBookingRequestToTurno({
      requestId: createdSession.createdPublicBookingRequestId!,
      barberiaId: fixture.barberiaId,
      approvedByUserId: fixture.ownerId,
      issuePortalAccess: true,
    });
    assert.equal(approval.ok, true);

    await prisma.landingConfig.delete({ where: { id: fixture.landingConfigId } });

    const postApprovalInbound = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: '5491100011161',
      messageId: 'wamid.post-approve-hello-8',
      text: 'hola',
      profileName: 'Cliente Hola Post',
      timestamp: '1717601316',
    });
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(postApprovalInbound, env.WHATSAPP_APP_SECRET!),
      },
      payload: postApprovalInbound,
    });

    assert.equal(response.statusCode, 200);
    assert.match(sentTexts[7] ?? '', /Veo que ya tenés una reserva próxima/);
    assert.doesNotMatch(sentTexts[7] ?? '', /¿En qué puedo ayudarte\?/);
    assert.doesNotMatch(sentTexts[7] ?? '', /Tu solicitud ya fue recibida/);

    const updatedSession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const metadata = updatedSession.metadataJson as Record<string, unknown> | null;
    assert.equal(metadata?.existingBookingType, 'TURN');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('request APPROVED sin turno asociado sigue mostrando menú de gestión en ACCOUNT aunque no haya landing', async () => {
  setWhatsAppEnv('b766554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerName: 'Cliente Approved',
      customerPhone: '5491100011162',
      contactPhoneNormalized: '5491100011162',
      requestedStartsAt: new Date('2030-07-10T14:00:00.000Z'),
      requestedEndsAt: new Date('2030-07-10T14:30:00.000Z'),
      status: 'APPROVED',
      source: 'WHATSAPP',
      whatsappWaId: '5491100011162',
      whatsappContactId: '5491100011162',
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  await prisma.landingConfig.delete({ where: { id: fixture.landingConfigId } });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.outbound-approved-request-no-turn' }], contacts: [{ wa_id: '5491100011162' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const rawBody = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011162', messageId: 'wamid.approved-request-no-turn-1', text: 'hola', profileName: 'Cliente Approved' });
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.match(sentTexts[0] ?? '', /Veo que ya tenés una solicitud próxima|Veo que ya tenés una reserva próxima/);
    assert.doesNotMatch(sentTexts[0] ?? '', /¿En qué puedo ayudarte\?/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011162' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const metadata = session.metadataJson as Record<string, unknown> | null;
    assert.equal(metadata?.existingBookingType, 'PUBLIC_BOOKING_REQUEST');

    const outbound = await prisma.conversationMessage.findFirst({
      where: { threadId: thread.id, direction: 'OUTBOUND' },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(outbound);
    assert.match(outbound?.textBody ?? '', /Veo que ya tenés/);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('reserva futura aprobada matchea aunque el teléfono esté guardado con formato +E164', async () => {
  setWhatsAppEnv('b166554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerName: 'Alejandro Moreno',
      customerPhone: '+5492915044843',
      contactPhoneNormalized: '5492915044843',
      requestedStartsAt: new Date('2030-07-10T14:00:00.000Z'),
      requestedEndsAt: new Date('2030-07-10T14:30:00.000Z'),
      status: 'APPROVED',
      source: 'WHATSAPP',
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-existing-e164-${sentTexts.length}` }], contacts: [{ wa_id: '5492915044843' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const rawBody = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.existing-e164-1', text: 'reservar', profileName: 'Alejandro Moreno' });
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.match(sentTexts[0] ?? '', /Veo que ya tenés una reserva próxima|Veo que ya tenés una solicitud próxima/);
    assert.match(sentTexts[0] ?? '', /Alejandro Moreno|Corte/);
    assert.doesNotMatch(sentTexts[0] ?? '', /¿Qué servicio querés reservar\?/);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('slot ocupado por Turno no ofrece horarios solapados', async () => {
  setWhatsAppEnv('b266554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  const cliente = await prisma.cliente.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      nombre: 'Cliente',
      apellido: 'Ocupado',
      telefono: '5491100099988',
    },
  });
  await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberoId: fixture.professionalIds.juan,
      clienteId: cliente.id,
      servicioId: fixture.serviceIds.corte,
      fecha: new Date('2030-07-04T12:00:00.000Z'),
      horaInicio: '10:45',
      horaFin: '11:15',
      estado: 'CONFIRMADO',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-overlap-turno-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011153' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011153', messageId: 'wamid.overlap-turno-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011153', messageId: 'wamid.overlap-turno-2', text: 'Corte', timestamp: '1717601201' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011153', messageId: 'wamid.overlap-turno-3', text: 'Juan Centro', timestamp: '1717601202' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011153', messageId: 'wamid.overlap-turno-4', text: '2030-07-04', timestamp: '1717601203' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.doesNotMatch(sentTexts[3] ?? '', /10:30/);
    assert.doesNotMatch(sentTexts[3] ?? '', /10:45/);
    assert.doesNotMatch(sentTexts[3] ?? '', /11:00/);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('slot ocupado por PublicBookingRequest aprobada no ofrece horarios solapados', async () => {
  setWhatsAppEnv('b366554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerName: 'Cliente Request',
      customerPhone: '5491100099987',
      contactPhoneNormalized: '5491100099987',
      requestedStartsAt: new Date('2030-07-04T10:45:00.000Z'),
      requestedEndsAt: new Date('2030-07-04T11:15:00.000Z'),
      status: 'APPROVED',
      source: 'WHATSAPP',
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-overlap-request-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011154' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011154', messageId: 'wamid.overlap-request-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011154', messageId: 'wamid.overlap-request-2', text: 'Corte', timestamp: '1717601211' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011154', messageId: 'wamid.overlap-request-3', text: 'Juan Centro', timestamp: '1717601212' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011154', messageId: 'wamid.overlap-request-4', text: '2030-07-04', timestamp: '1717601213' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.doesNotMatch(sentTexts[3] ?? '', /10:30/);
    assert.doesNotMatch(sentTexts[3] ?? '', /10:45/);
    assert.doesNotMatch(sentTexts[3] ?? '', /11:00/);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('cliente puede elegir sacar otro turno pero la nueva disponibilidad sigue excluyendo horarios ocupados', async () => {
  setWhatsAppEnv('b466554433221100ffeeddccbbaa9988');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      barberId: fixture.professionalIds.juan,
      serviceId: fixture.serviceIds.corte,
      customerName: 'Cliente Gestion',
      customerPhone: '5491100011155',
      contactPhoneNormalized: '5491100011155',
      requestedStartsAt: new Date('2030-07-04T10:45:00.000Z'),
      requestedEndsAt: new Date('2030-07-04T11:15:00.000Z'),
      status: 'PENDING',
      source: 'WHATSAPP',
      whatsappWaId: '5491100011155',
      whatsappContactId: '5491100011155',
      whatsappHandoffStatus: 'RECEIVED',
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-book-another-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011155' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011155', messageId: 'wamid.book-another-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011155', messageId: 'wamid.book-another-2', text: '4', timestamp: '1717601221' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011155', messageId: 'wamid.book-another-3', text: 'Corte', timestamp: '1717601222' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011155', messageId: 'wamid.book-another-4', text: 'Juan Centro', timestamp: '1717601223' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011155', messageId: 'wamid.book-another-5', text: '2030-07-04', timestamp: '1717601224' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[0] ?? '', /Sacar otro turno/);
    assert.match(sentTexts[1] ?? '', /¿Qué servicio querés reservar\?/);
    assert.doesNotMatch(sentTexts[4] ?? '', /10:30/);
    assert.doesNotMatch(sentTexts[4] ?? '', /10:45/);
    assert.doesNotMatch(sentTexts[4] ?? '', /11:00/);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3C confirma la solicitud y crea PublicBookingRequest asociada a la conversación', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8877');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-request-ok-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011138' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011138', messageId: 'wamid.request-ok-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011138', messageId: 'wamid.request-ok-2', text: '2', timestamp: '1717601040' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011138', messageId: 'wamid.request-ok-3', text: '1', timestamp: '1717601041' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011138', messageId: 'wamid.request-ok-4', text: '2030-07-04', timestamp: '1717601042' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011138', messageId: 'wamid.request-ok-5', text: '1', timestamp: '1717601043' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011138', messageId: 'wamid.request-ok-6', text: '1', timestamp: '1717601044' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011138', messageId: 'wamid.request-ok-7', text: 'confirmo', timestamp: '1717601045' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[4] ?? '', /¿Lo agendamos a nombre de/);
    assert.match(sentTexts[5] ?? '', /Este es el resumen de tu solicitud/);
    assert.match(sentTexts[6] ?? '', /Tu solicitud quedó registrada/);
    assert.match(sentTexts[6] ?? '', /\/booking\//);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011138' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'REQUEST_CREATED');
    assert.ok(session.createdPublicBookingRequestId);

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: session.createdPublicBookingRequestId! } });
    assert.equal(request.status, 'PENDING');
    assert.equal(request.whatsappHandoffStatus, 'RECEIVED');
    assert.equal(request.whatsappThreadId, thread.id);
    assert.equal(request.whatsappWaId, '5491100011138');
    assert.equal(request.customerName, 'Cliente Test');
    assert.ok(request.customerConfirmedAt);

    const notifications = await prisma.appNotification.findMany({
      where: { entityId: request.id },
      orderBy: { createdAt: 'asc' },
    });
    assert.equal(notifications.length > 0, true);
    assert.equal(notifications[0]?.title, 'Nueva solicitud de turno');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('inbound ACCOUNT con BSUID crea thread y sesión sin tratar el identificador como teléfono', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8811');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const previousFetch = globalThis.fetch;
  const bsuid = 'bsuid_customer_001';

  await prisma.landingConfig.create({
    data: {
      barberiaId: fixture.barberiaId,
      slug: `landing-assistant-bsuid-${Date.now()}`,
      enabled: true,
      bookingEnabled: true,
      bookingMode: 'CALENDAR_REQUEST',
      bookingConfirmationMode: 'CALENDAR_REQUEST',
      bookingWhatsappDestination: 'ASSISTED',
      whatsappAssistantEnabled: true,
    },
  });

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { to?: string };
    assert.equal(body.to, bsuid);
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.outbound-account-bsuid-1' }], contacts: [{ wa_id: bsuid }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const rawBody = buildInboundWhatsAppMessageRawBody({
      phoneNumberId: fixture.accountPhoneNumberId,
      waId: bsuid,
      from: bsuid,
      messageId: 'wamid.account-bsuid-1',
      text: 'reservar',
      profileName: 'Cliente BSUID',
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: bsuid } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });

    assert.equal(thread.externalContactId, bsuid);
    assert.equal(thread.participantPhone, null);
    assert.equal(thread.participantNormalizedPhone, null);
    assert.equal(session.customerWaId, bsuid);
    assert.equal(session.customerPhone, null);
    assert.equal((session.metadataJson as Record<string, unknown>).whatsappContactId, bsuid);
    assert.equal((session.metadataJson as Record<string, unknown>).whatsappIdentityType, 'BSUID');
  } finally {
    globalThis.fetch = previousFetch;
    await prisma.landingConfig.deleteMany({ where: { barberiaId: fixture.barberiaId } });
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('fase 3C con BSUID crea PublicBookingRequest sin customerPhone y sin duplicar al reconfirmar', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8812');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentBodies: Array<{ to?: string; text?: { body?: string } }> = [];
  const bsuid = 'bsuid_customer_002';

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { to?: string; text?: { body?: string } };
    sentBodies.push(body);
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-request-bsuid-${sentBodies.length}` }], contacts: [{ wa_id: bsuid }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.request-bsuid-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.request-bsuid-2', text: '2', timestamp: '1717601050' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.request-bsuid-3', text: '1', timestamp: '1717601051' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.request-bsuid-4', text: '2030-07-04', timestamp: '1717601052' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.request-bsuid-5', text: '1', timestamp: '1717601053' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.request-bsuid-6', text: '1', timestamp: '1717601054' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.request-bsuid-7', text: 'confirmo', timestamp: '1717601055' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.request-bsuid-8', text: 'si', timestamp: '1717601056' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.equal(sentBodies.every((body) => body.to === bsuid), true);
    assert.match(sentBodies[6]?.text?.body ?? '', /Tu solicitud quedó registrada/);
    assert.match(sentBodies[7]?.text?.body ?? '', /Veo que ya tenés una solicitud próxima/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: bsuid } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: session.createdPublicBookingRequestId! } });

    assert.equal(session.state, 'REQUEST_CREATED');
    assert.equal(request.status, 'PENDING');
    assert.equal(request.customerPhone, null);
    assert.equal(request.customerId, null);
    assert.equal(request.whatsappThreadId, thread.id);
    assert.equal(request.whatsappContactId, bsuid);
    assert.equal(request.whatsappWaId, bsuid);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3D AUTO_CONFIRM con teléfono real crea Turno y deja la sesión en BOOKING_CREATED', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8813');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_AUTO' });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-autoconfirm-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011140' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.auto-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.auto-2', text: '2', timestamp: '1717601100' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.auto-3', text: '1', timestamp: '1717601101' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.auto-4', text: '2030-07-04', timestamp: '1717601102' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.auto-5', text: '1', timestamp: '1717601103' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.auto-6', text: '1', timestamp: '1717601104' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.auto-7', text: 'confirmo', timestamp: '1717601105' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011140' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });

    assert.equal(session.state, 'BOOKING_CREATED');
    assert.ok(session.createdTurnoId);
    assert.ok(session.createdPublicBookingRequestId);

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: session.createdPublicBookingRequestId! } });
    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: session.createdTurnoId! } });

    assert.equal(request.status, 'APPROVED');
    assert.equal(request.approvedTurnoId, turno.id);
    assert.equal(turno.estado, 'CONFIRMADO');
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1);
    assert.match(sentTexts[6] ?? '', /tu turno quedó confirmado/i);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3D AUTO_CONFIRM no vincula el turno al cliente equivocado cuando el contacto WhatsApp reserva para otra persona', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8813-other-person');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_AUTO' });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-autoconfirm-other-${sentTexts.length}` }], contacts: [{ wa_id: '5492915044843' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const existingCustomer = await prisma.cliente.create({
      data: {
        cuentaId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.branchIds.centro,
        nombre: 'Rodolfo',
        apellido: 'Moreno',
        telefono: '+5492915044843',
        normalizedPhone: '+5492915044843',
        source: 'ADMIN',
      },
    });

    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-other-1', text: 'reservar', profileName: 'Alejandro Moreno' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-other-2', text: '2', profileName: 'Alejandro Moreno', timestamp: '1717601100' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-other-3', text: '1', profileName: 'Alejandro Moreno', timestamp: '1717601101' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-other-4', text: '2030-07-04', profileName: 'Alejandro Moreno', timestamp: '1717601102' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-other-5', text: '1', profileName: 'Alejandro Moreno', timestamp: '1717601103' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-other-6', text: '2', profileName: 'Alejandro Moreno', timestamp: '1717601104' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-other-7', text: 'Gregorio Moreno', profileName: 'Alejandro Moreno', timestamp: '1717601105' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-other-8', text: 'confirmo', profileName: 'Alejandro Moreno', timestamp: '1717601106' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[6] ?? '', /Gregorio Moreno/);
    assert.match(sentTexts[7] ?? '', /tu turno quedó confirmado/i);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5492915044843' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: session.createdPublicBookingRequestId! } });
    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: session.createdTurnoId! } });
    const linkedCustomer = await prisma.cliente.findUniqueOrThrow({ where: { id: turno.clienteId } });

    assert.equal(request.customerName, 'Gregorio Moreno');
    assert.equal(request.customerId, turno.clienteId);
    assert.notEqual(request.customerId, existingCustomer.id);
    assert.match(request.message ?? '', /Contacto WhatsApp: Alejandro Moreno/);
    assert.match(request.message ?? '', /Cliente confirmado para la reserva: Gregorio Moreno/);
    assert.equal(linkedCustomer.nombre, 'Gregorio');
    assert.equal(linkedCustomer.apellido, 'Moreno');
    assert.equal(linkedCustomer.telefono, '+5492915044843');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3D AUTO_CONFIRM vincula al cliente correcto si ya existe con el nombre confirmado aunque comparta teléfono', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8813-existing-name');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_AUTO' });
  const previousFetch = globalThis.fetch;

  globalThis.fetch = (async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.outbound-existing-name' }], contacts: [{ wa_id: '5492915044843' }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })) as typeof globalThis.fetch;

  try {
    await prisma.cliente.create({
      data: {
        cuentaId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.branchIds.centro,
        nombre: 'Rodolfo',
        apellido: 'Moreno',
        telefono: '+5492915044843',
        normalizedPhone: '+5492915044843',
        source: 'ADMIN',
      },
    });

    const gregorio = await prisma.cliente.create({
      data: {
        cuentaId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.branchIds.centro,
        nombre: 'Gregorio',
        apellido: 'Moreno',
        telefono: '+5492915000001',
        normalizedPhone: '+5492915000001',
        source: 'ADMIN',
      },
    });

    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-existing-1', text: 'reservar', profileName: 'Alejandro Moreno' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-existing-2', text: '2', profileName: 'Alejandro Moreno', timestamp: '1717601200' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-existing-3', text: '1', profileName: 'Alejandro Moreno', timestamp: '1717601201' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-existing-4', text: '2030-07-04', profileName: 'Alejandro Moreno', timestamp: '1717601202' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-existing-5', text: '1', profileName: 'Alejandro Moreno', timestamp: '1717601203' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-existing-6', text: '2', profileName: 'Alejandro Moreno', timestamp: '1717601204' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-existing-7', text: 'Gregorio Moreno', profileName: 'Alejandro Moreno', timestamp: '1717601205' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5492915044843', messageId: 'wamid.auto-existing-8', text: 'confirmo', profileName: 'Alejandro Moreno', timestamp: '1717601206' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5492915044843' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: session.createdPublicBookingRequestId! } });
    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: session.createdTurnoId! } });

    assert.equal(request.customerName, 'Gregorio Moreno');
    assert.equal(request.customerId, gregorio.id);
    assert.equal(turno.clienteId, gregorio.id);

    const linkedCustomer = await prisma.cliente.findUniqueOrThrow({ where: { id: gregorio.id } });
    assert.equal(linkedCustomer.telefono, '+5492915044843');
    assert.equal(linkedCustomer.normalizedPhone, '+5492915044843');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3D segunda confirmación no duplica Turno y responde que ya quedó confirmado', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8814');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_AUTO' });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-autodup-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011141' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.auto-dup-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.auto-dup-2', text: '2', timestamp: '1717601110' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.auto-dup-3', text: '1', timestamp: '1717601111' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.auto-dup-4', text: '2030-07-04', timestamp: '1717601112' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.auto-dup-5', text: '1', timestamp: '1717601113' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.auto-dup-6', text: '1', timestamp: '1717601114' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.auto-dup-7', text: 'confirmo', timestamp: '1717601115' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.auto-dup-8', text: 'si', timestamp: '1717601116' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[7] ?? '', /Veo que ya tenés una reserva próxima/);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3D AUTO_CONFIRM con BSUID-only no crea Turno y hace fallback a PublicBookingRequest PENDING', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8815');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_AUTO' });
  const previousFetch = globalThis.fetch;
  const sentBodies: Array<{ to?: string; text?: { body?: string } }> = [];
  const bsuid = 'bsuid_customer_003';

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { to?: string; text?: { body?: string } };
    sentBodies.push(body);
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-autobsuid-${sentBodies.length}` }], contacts: [{ wa_id: bsuid }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.auto-bsuid-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.auto-bsuid-2', text: '2', timestamp: '1717601120' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.auto-bsuid-3', text: '1', timestamp: '1717601121' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.auto-bsuid-4', text: '2030-07-04', timestamp: '1717601122' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.auto-bsuid-5', text: '1', timestamp: '1717601123' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.auto-bsuid-6', text: '1', timestamp: '1717601124' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: bsuid, from: bsuid, messageId: 'wamid.auto-bsuid-7', text: 'confirmo', timestamp: '1717601125' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: bsuid } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: session.createdPublicBookingRequestId! } });

    assert.equal(session.state, 'REQUEST_CREATED');
    assert.equal(session.createdTurnoId, null);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(await prisma.cliente.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(request.status, 'PENDING');
    assert.equal(request.customerPhone, null);
    assert.equal(request.customerId, null);
    assert.equal(request.whatsappContactId, bsuid);
    assert.equal(request.whatsappThreadId, thread.id);
    assert.equal(sentBodies.every((body) => body.to === bsuid), true);
    assert.match(sentBodies[6]?.text?.body ?? '', /solicitud quedó registrada/i);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3D AUTO_CONFIRM con conflict policy BLOCK no crea Turno y vuelve a pedir otro horario', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8816');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_AUTO' });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-autoblock-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011142' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    await prisma.barberiaSettings.update({
      where: { barberiaId: fixture.barberiaId },
      data: { appointmentOverlapPolicy: 'BLOCK' },
    });

    const setupMessages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.auto-block-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.auto-block-2', text: '2', timestamp: '1717601130' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.auto-block-3', text: '1', timestamp: '1717601131' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.auto-block-4', text: '2030-07-04', timestamp: '1717601132' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.auto-block-5', text: '1', timestamp: '1717601133' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.auto-block-6', text: '1', timestamp: '1717601134' }),
    ];

    for (const rawBody of setupMessages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011142' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });

    assert.equal(session.state, 'ASKING_CONFIRMATION');
    assert.ok(session.selectedSlotStart);
    assert.ok(session.selectedSlotEnd);
    assert.ok(session.selectedProfessionalId);

    await prisma.barbero.update({
      where: { id: session.selectedProfessionalId },
      data: { maxSimultaneousAppointments: 2 },
    });

    await seedAssistantAvailability({
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      professionalId: session.selectedProfessionalId,
      date: session.selectedSlotStart.toISOString().slice(0, 10),
      horaInicio: session.selectedSlotStart.toISOString().slice(11, 16),
      horaFin: session.selectedSlotEnd!.toISOString().slice(11, 16),
    });

    const confirmRawBody = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.auto-block-7', text: 'confirmo', timestamp: '1717601135' });
    const confirmResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(confirmRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: confirmRawBody,
    });

    assert.equal(confirmResponse.statusCode, 200);

    const updatedSession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });

    assert.equal(updatedSession.state, 'ASKING_SLOT');
    assert.equal(updatedSession.createdTurnoId, null);
    assert.equal(updatedSession.createdPublicBookingRequestId, null);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.match(sentTexts[6] ?? '', /no est[aá] disponible|eleg[ií] otro horario/i);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3D AUTO_CONFIRM con conflict policy WARN no auto-confirma Turno y cae a PublicBookingRequest PENDING', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8817');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false, bookingConfirmationMode: 'CALENDAR_AUTO' });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-autowarn-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011143' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    await prisma.barberiaSettings.update({
      where: { barberiaId: fixture.barberiaId },
      data: { appointmentOverlapPolicy: 'WARN' },
    });

    const setupMessages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.auto-warn-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.auto-warn-2', text: '2', timestamp: '1717601140' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.auto-warn-3', text: '1', timestamp: '1717601141' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.auto-warn-4', text: '2030-07-04', timestamp: '1717601142' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.auto-warn-5', text: '1', timestamp: '1717601143' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.auto-warn-6', text: '1', timestamp: '1717601144' }),
    ];

    for (const rawBody of setupMessages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011143' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });

    assert.equal(session.state, 'ASKING_CONFIRMATION');
    assert.ok(session.selectedSlotStart);
    assert.ok(session.selectedSlotEnd);
    assert.ok(session.selectedProfessionalId);

    await prisma.barbero.update({
      where: { id: session.selectedProfessionalId },
      data: { maxSimultaneousAppointments: 2 },
    });

    await seedAssistantAvailability({
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      professionalId: session.selectedProfessionalId,
      date: session.selectedSlotStart.toISOString().slice(0, 10),
      horaInicio: session.selectedSlotStart.toISOString().slice(11, 16),
      horaFin: session.selectedSlotEnd!.toISOString().slice(11, 16),
    });

    const confirmRawBody = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.auto-warn-7', text: 'confirmo', timestamp: '1717601145' });
    const confirmResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(confirmRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: confirmRawBody,
    });

    assert.equal(confirmResponse.statusCode, 200);

    const updatedSession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: updatedSession.createdPublicBookingRequestId! } });

    assert.equal(updatedSession.state, 'REQUEST_CREATED');
    assert.equal(updatedSession.createdTurnoId, null);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1);
    assert.equal(request.status, 'PENDING');
    assert.match(sentTexts[6] ?? '', /solicitud qued[oó] registrada/i);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3C segunda confirmación no duplica la PublicBookingRequest', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8876');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-request-dup-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011139' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011139', messageId: 'wamid.request-dup-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011139', messageId: 'wamid.request-dup-2', text: '2', timestamp: '1717601050' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011139', messageId: 'wamid.request-dup-3', text: '1', timestamp: '1717601051' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011139', messageId: 'wamid.request-dup-4', text: '2030-07-04', timestamp: '1717601052' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011139', messageId: 'wamid.request-dup-5', text: '1', timestamp: '1717601053' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011139', messageId: 'wamid.request-dup-6', text: '1', timestamp: '1717601054' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011139', messageId: 'wamid.request-dup-7', text: 's', timestamp: '1717601055' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011139', messageId: 'wamid.request-dup-8', text: 'si', timestamp: '1717601056' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[7] ?? '', /Veo que ya tenés una solicitud próxima/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011139' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'REQUEST_CREATED');
    assert.ok(session.createdPublicBookingRequestId);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3C respuesta no vuelve a selección de horario sin crear request', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8875');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-request-no-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011140' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.request-no-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.request-no-2', text: '2', timestamp: '1717601060' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.request-no-3', text: '1', timestamp: '1717601061' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.request-no-4', text: '2030-07-04', timestamp: '1717601062' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.request-no-5', text: '1', timestamp: '1717601063' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.request-no-6', text: '1', timestamp: '1717601064' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011140', messageId: 'wamid.request-no-7', text: 'no', timestamp: '1717601065' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[6] ?? '', /Estos son los próximos horarios/);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011140' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'ASKING_SLOT');
    assert.equal(session.selectedSlotStart, null);
    assert.equal(session.selectedSlotEnd, null);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3C respuesta cambiar vuelve a selección de horario sin crear request', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8874');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-request-change-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011141' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.request-change-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.request-change-2', text: '2', timestamp: '1717601070' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.request-change-3', text: '1', timestamp: '1717601071' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.request-change-4', text: '2030-07-04', timestamp: '1717601072' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.request-change-5', text: '1', timestamp: '1717601073' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.request-change-6', text: '1', timestamp: '1717601074' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011141', messageId: 'wamid.request-change-7', text: 'cambiar', timestamp: '1717601075' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[6] ?? '', /Elegí otro horario disponible/);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3C respuesta cancelar marca sesión CANCELLED y no crea request', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8873');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-request-cancel-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011142' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.request-cancel-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.request-cancel-2', text: '2', timestamp: '1717601080' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.request-cancel-3', text: '1', timestamp: '1717601081' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.request-cancel-4', text: '2030-07-04', timestamp: '1717601082' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.request-cancel-5', text: '1', timestamp: '1717601083' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.request-cancel-6', text: '1', timestamp: '1717601084' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.request-cancel-7', text: '3', timestamp: '1717601085' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011142', messageId: 'wamid.request-cancel-8', text: 'hola', timestamp: '1717601086' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[6] ?? '', /Cancelamos esta operación/);
    assert.equal(sentTexts[7] ?? '', '');
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011142' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'CANCELLED');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3C texto inválido repite opciones sin crear request', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8872');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-request-invalid-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011143' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.request-invalid-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.request-invalid-2', text: '2', timestamp: '1717601090' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.request-invalid-3', text: '1', timestamp: '1717601091' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.request-invalid-4', text: '2030-07-04', timestamp: '1717601092' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.request-invalid-5', text: '1', timestamp: '1717601093' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.request-invalid-6', text: '1', timestamp: '1717601094' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011143', messageId: 'wamid.request-invalid-7', text: 'tal vez', timestamp: '1717601095' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[6] ?? '', /No entendí tu respuesta/);
    assert.match(sentTexts[6] ?? '', /1\. Confirmar/);
    assert.match(sentTexts[6] ?? '', /2\. Cambiar horario/);
    assert.match(sentTexts[6] ?? '', /3\. Cancelar/);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('fase 3C slot caído entre selección y confirmación no crea request y vuelve a pedir horario', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8871');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-request-fallen-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011144' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const setupMessages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011144', messageId: 'wamid.request-fallen-1', text: 'reservar' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011144', messageId: 'wamid.request-fallen-2', text: '2', timestamp: '1717601100' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011144', messageId: 'wamid.request-fallen-3', text: '1', timestamp: '1717601101' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011144', messageId: 'wamid.request-fallen-4', text: '2030-07-04', timestamp: '1717601102' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011144', messageId: 'wamid.request-fallen-5', text: '1', timestamp: '1717601103' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011144', messageId: 'wamid.request-fallen-6', text: '1', timestamp: '1717601104' }),
    ];

    for (const rawBody of setupMessages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    await seedAssistantAvailability({
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      professionalId: fixture.professionalIds.juan,
      date: '2030-07-04',
      horaInicio: '09:00',
      horaFin: '20:00',
    });

    const confirmResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011144', messageId: 'wamid.request-fallen-7', text: '1', timestamp: '1717601105' }), env.WHATSAPP_APP_SECRET!),
      },
      payload: buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011144', messageId: 'wamid.request-fallen-7', text: '1', timestamp: '1717601105' }),
    });

    assert.equal(confirmResponse.statusCode, 200);
    assert.match(sentTexts[6] ?? '', /Ese horario ya no está disponible/);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011144' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'ASKING_SLOT');
    assert.equal(session.selectedSlotStart, null);
    assert.equal(session.selectedSlotEnd, null);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('sesión abandonada antes de elegir horario vence a los 60 minutos sin crear turno ni solicitud', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8869');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-abandon-general-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011145' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011145', messageId: 'wamid.abandon-general-1', text: 'reservar', timestamp: '1717602000' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011145', messageId: 'wamid.abandon-general-2', text: '2', timestamp: '1717602001' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011145', messageId: 'wamid.abandon-general-3', text: '1', timestamp: '1717602002' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011145', messageId: 'wamid.abandon-general-4', text: 'reservar', timestamp: '1717605665' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[2] ?? '', /¿Para qué fecha querés buscar horarios\?/);
    assert.match(sentTexts[3] ?? '', /Te voy a ayudar a reservar en pocos pasos/);
    assert.match(sentTexts[3] ?? '', /¿Qué servicio querés reservar\?/);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011145' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const audits = await prisma.technicalAuditLog.findMany({
      where: { action: 'WHATSAPP_BOOKING_SESSION_TRANSITION', entityId: session.id },
      orderBy: { createdAt: 'asc' },
    });
    const expirationAudit = audits.find((entry) => (entry.metadataJson as Record<string, unknown> | null)?.expired === true);
    assert.ok(expirationAudit);
    assert.equal((expirationAudit?.metadataJson as Record<string, unknown>).expirationReason, 'INACTIVITY_TIMEOUT');
    assert.equal((expirationAudit?.metadataJson as Record<string, unknown>).abandonedBeforeConfirmation, true);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('elegir un horario sin confirmar no bloquea el slot para otra sesión', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8868');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-slot-tentative-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011146' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const firstSessionMessages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011146', messageId: 'wamid.tentative-1', text: 'reservar', timestamp: '1717602100' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011146', messageId: 'wamid.tentative-2', text: '2', timestamp: '1717602101' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011146', messageId: 'wamid.tentative-3', text: '1', timestamp: '1717602102' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011146', messageId: 'wamid.tentative-4', text: '2030-07-04', timestamp: '1717602103' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011146', messageId: 'wamid.tentative-5', text: '1', timestamp: '1717602104' }),
    ];
    const secondSessionMessages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011246', messageId: 'wamid.tentative-6', text: 'reservar', timestamp: '1717602160' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011246', messageId: 'wamid.tentative-7', text: '2', timestamp: '1717602161' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011246', messageId: 'wamid.tentative-8', text: '1', timestamp: '1717602162' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011246', messageId: 'wamid.tentative-9', text: '2030-07-04', timestamp: '1717602163' }),
    ];

    for (const rawBody of [...firstSessionMessages, ...secondSessionMessages]) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const firstThread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011146' } });
    const firstSession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: firstThread.id } });
    const metadata = firstSession.metadataJson as Record<string, unknown> | null;
    const selectedSlotLabel = metadata?.selectedSlotLabel;
    const firstOfferedSlotLabel = Array.isArray(metadata?.slotOptions)
      ? (() => {
        const firstOption = metadata?.slotOptions[0];
        if (!firstOption || typeof firstOption !== 'object' || !('label' in firstOption)) {
          return null;
        }

        const label = (firstOption as { label?: unknown }).label;
        return typeof label === 'string' ? label : null;
      })()
      : null;
    const comparableSlotLabel = typeof selectedSlotLabel === 'string' ? selectedSlotLabel : firstOfferedSlotLabel;

    assert.ok(firstSession.state === 'ASKING_CONFIRMATION' || firstSession.state === 'ASKING_SLOT');
    assert.equal(typeof comparableSlotLabel, 'string');
    assert.match(sentTexts[8] ?? '', new RegExp(String(comparableSlotLabel).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('reservar con sesión activa pregunta si continuar, empezar de nuevo o cancelar', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8867');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-resume-prompt-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011147' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011147', messageId: 'wamid.resume-prompt-1', text: 'reservar', timestamp: '1717602200' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011147', messageId: 'wamid.resume-prompt-2', text: '2', timestamp: '1717602201' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011147', messageId: 'wamid.resume-prompt-3', text: '1', timestamp: '1717602202' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011147', messageId: 'wamid.resume-prompt-4', text: 'reservar', timestamp: '1717602500' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[3] ?? '', /Tenés una reserva en curso/);
    assert.match(sentTexts[3] ?? '', /1\. Continuar/);
    assert.match(sentTexts[3] ?? '', /2\. Empezar de nuevo/);
    assert.match(sentTexts[3] ?? '', /3\. Cancelar/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011147' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'ASKING_SLOT');
    assert.equal((session.metadataJson as Record<string, unknown> | null)?.resumePromptActive, true);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('sesión activa puede retomarse antes de expirar', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8866');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-resume-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011148' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011148', messageId: 'wamid.resume-1', text: 'reservar', timestamp: '1717602300' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011148', messageId: 'wamid.resume-2', text: '2', timestamp: '1717602301' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011148', messageId: 'wamid.resume-3', text: '1', timestamp: '1717602302' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011148', messageId: 'wamid.resume-4', text: 'reservar', timestamp: '1717602500' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011148', messageId: 'wamid.resume-5', text: '1', timestamp: '1717602501' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[4] ?? '', /¿Para qué fecha querés buscar horarios\?/);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011148' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'ASKING_SLOT');
    assert.equal((session.metadataJson as Record<string, unknown> | null)?.resumePromptActive, false);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('sesión con horario tentativo vence a los 15 minutos y arranca un flujo nuevo', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8865');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-slot-expired-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011149' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const messages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011149', messageId: 'wamid.slot-expired-1', text: 'reservar', timestamp: '1717602400' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011149', messageId: 'wamid.slot-expired-2', text: '2', timestamp: '1717602401' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011149', messageId: 'wamid.slot-expired-3', text: '1', timestamp: '1717602402' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011149', messageId: 'wamid.slot-expired-4', text: '2030-07-04', timestamp: '1717602403' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011149', messageId: 'wamid.slot-expired-5', text: '1', timestamp: '1717602404' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011149', messageId: 'wamid.slot-expired-6', text: 'reservar', timestamp: '1717603365' }),
    ];

    for (const rawBody of messages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    assert.match(sentTexts[5] ?? '', /Te voy a ayudar a reservar en pocos pasos/);
    assert.match(sentTexts[5] ?? '', /¿Qué servicio querés reservar\?/);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011149' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    const audits = await prisma.technicalAuditLog.findMany({
      where: { action: 'WHATSAPP_BOOKING_SESSION_TRANSITION', entityId: session.id },
      orderBy: { createdAt: 'asc' },
    });
    const expirationAudit = audits.find((entry) => (entry.metadataJson as Record<string, unknown> | null)?.expirationReason === 'SELECTED_SLOT_TIMEOUT');
    assert.ok(expirationAudit);
    assert.equal((expirationAudit?.metadataJson as Record<string, unknown>).expired, true);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('confirmar tarde revalida disponibilidad y ofrece horarios cercanos cuando el slot fue tomado', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8864');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-late-confirm-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011151' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const setupMessages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011151', messageId: 'wamid.late-confirm-1', text: 'reservar', timestamp: '1717602500' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011151', messageId: 'wamid.late-confirm-2', text: '2', timestamp: '1717602501' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011151', messageId: 'wamid.late-confirm-3', text: '1', timestamp: '1717602502' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011151', messageId: 'wamid.late-confirm-4', text: '2030-07-04', timestamp: '1717602503' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011151', messageId: 'wamid.late-confirm-5', text: '1', timestamp: '1717602504' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011151', messageId: 'wamid.late-confirm-6', text: '1', timestamp: '1717602505' }),
    ];

    for (const rawBody of setupMessages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const thread = await prisma.conversationThread.findFirstOrThrow({ where: { externalContactId: '5491100011151' } });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(session.state, 'ASKING_CONFIRMATION');

    await seedAssistantAvailability({
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.branchIds.centro,
      professionalId: session.selectedProfessionalId!,
      date: session.selectedSlotStart!.toISOString().slice(0, 10),
      horaInicio: session.selectedSlotStart!.toISOString().slice(11, 16),
      horaFin: session.selectedSlotEnd!.toISOString().slice(11, 16),
    });

    const confirmRawBody = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011151', messageId: 'wamid.late-confirm-7', text: 'confirmo', timestamp: '1717603100' });
    const confirmResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(confirmRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: confirmRawBody,
    });

    assert.equal(confirmResponse.statusCode, 200);
    assert.match(sentTexts[6] ?? '', /Te muestro alternativas cercanas/);
    assert.match(sentTexts[6] ?? '', /Estos son los próximos horarios/);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);

    const updatedSession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: thread.id } });
    assert.equal(updatedSession.state, 'ASKING_SLOT');

    const audits = await prisma.technicalAuditLog.findMany({
      where: { action: 'WHATSAPP_BOOKING_SESSION_TRANSITION', entityId: session.id },
      orderBy: { createdAt: 'asc' },
    });
    const conflictAudit = audits.find((entry) => (entry.metadataJson as Record<string, unknown> | null)?.selectedSlotWasStillAvailable === false);
    assert.ok(conflictAudit);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('turno futuro real tiene prioridad sobre una sesión incompleta', async () => {
  setWhatsAppEnv('ae66554433221100ffeeddccbbaa8863');
  const app = await buildServer();
  const fixture = await createAssistantSelectionFixture({ multiBranch: false, allowAnyProfessional: false });
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(body.text?.body ?? '');
    return new Response(JSON.stringify({ messages: [{ id: `wamid.outbound-real-turn-${sentTexts.length}` }], contacts: [{ wa_id: '5491100011152' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const setupMessages = [
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011152', messageId: 'wamid.real-turn-1', text: 'reservar', timestamp: '1717602600' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011152', messageId: 'wamid.real-turn-2', text: '2', timestamp: '1717602601' }),
      buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011152', messageId: 'wamid.real-turn-3', text: '1', timestamp: '1717602602' }),
    ];

    for (const rawBody of setupMessages) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });
      assert.equal(response.statusCode, 200);
    }

    const cliente = await prisma.cliente.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.branchIds.centro,
        nombre: 'Cliente',
        apellido: 'Con Turno',
        telefono: '5491100011152',
      },
    });
    const turno = await prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.branchIds.centro,
        barberoId: fixture.professionalIds.juan,
        clienteId: cliente.id,
        servicioId: fixture.serviceIds.corte,
        fecha: new Date('2030-07-10T12:00:00.000Z'),
        horaInicio: '14:00',
        horaFin: '14:30',
        estado: 'CONFIRMADO',
      },
    });
    const request = await prisma.publicBookingRequest.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.branchIds.centro,
        barberId: fixture.professionalIds.juan,
        serviceId: fixture.serviceIds.corte,
        customerId: cliente.id,
        customerName: 'Cliente Con Turno',
        customerPhone: '5491100011152',
        contactPhoneNormalized: '5491100011152',
        requestedStartsAt: new Date('2030-07-10T14:00:00.000Z'),
        requestedEndsAt: new Date('2030-07-10T14:30:00.000Z'),
        status: 'PENDING',
        source: 'WHATSAPP',
        whatsappWaId: '5491100011152',
        whatsappContactId: '5491100011152',
        whatsappHandoffStatus: 'RECEIVED',
      },
    });
    await prisma.publicBookingRequest.update({
      where: { id: request.id },
      data: {
        status: 'APPROVED',
        approvedTurnoId: turno.id,
      },
    });

    const prioritizationRawBody = buildInboundWhatsAppMessageRawBody({ phoneNumberId: fixture.accountPhoneNumberId, waId: '5491100011152', messageId: 'wamid.real-turn-4', text: 'reservar', timestamp: '1717602603' });
    const prioritizationResponse = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(prioritizationRawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: prioritizationRawBody,
    });

    assert.equal(prioritizationResponse.statusCode, 200);
    assert.match(sentTexts[3] ?? '', /Veo que ya tenés una reserva próxima/);
    assert.match(sentTexts[3] ?? '', /1\. Ver \/ gestionar online/);
    assert.doesNotMatch(sentTexts[3] ?? '', /Tenés una reserva en curso/);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupAssistantSelectionFixture(fixture);
    await app.close();
  }
});

test('webhook legacy/global sigue funcionando y usa scope por phone_number_id sin canal persistido', async () => {
  setWhatsAppEnv('66554433221100ffeeddccbbaa998877');
  env.WHATSAPP_PHONE_NUMBER_ID = 'legacy-platform-phone';
  const app = await buildServer();
  const waId = '5491100011115';
  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { metadata: { phone_number_id: 'legacy-platform-phone' }, contacts: [{ wa_id: waId, profile: { name: 'Cliente Legacy' } }], messages: [{ id: 'wamid.legacy-scope-1', from: waId, timestamp: '1717600900', text: { body: 'Hola legacy' } }] } }] }],
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);

    const thread = await prisma.conversationThread.findFirstOrThrow({
      where: { externalContactId: waId },
      orderBy: { createdAt: 'desc' },
    });
    const webhookEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: { providerEventId: 'wamid.legacy-scope-1' },
    });

    assert.equal(thread.whatsappChannelId, null);
    assert.equal(thread.externalContactKey, `whatsapp:META_CLOUD:phone:legacy-platform-phone:contact:${waId}`);
    assert.equal(webhookEvent.whatsappChannelId, null);
  } finally {
    await app.close();
  }
});

test('account_update válido no rompe la ingesta, registra auditoría útil y no crea thread conversacional', async () => {
  setWhatsAppEnv('5566778899aabbccddeeff0011223344');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const rawBody = buildAccountUpdateRawBody({
    phoneNumberId: fixture.accountPhoneNumberId,
    eventId: 'acct-update-1',
    event: 'phone_number_name_update',
    wabaId: `waba-account-audit-${Date.now()}`,
    businessId: 'business-meta-1',
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(fetchCalled, false);
    assert.equal(response.json().received, true);

    const webhookEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: { providerEventId: 'acct-update-1' },
    });
    const audit = await latestAudit('WHATSAPP_ACCOUNT_UPDATE_RECEIVED');
    const threads = await prisma.conversationThread.findMany();
    const channel = await prisma.whatsAppChannel.findUniqueOrThrow({ where: { id: fixture.accountChannelId } });

    assert.equal(webhookEvent.eventType, 'ACCOUNT_UPDATE_PHONE_NUMBER_NAME_UPDATE');
    assert.equal(webhookEvent.processingStatus, 'PROCESSED');
    assert.equal(webhookEvent.whatsappChannelId, fixture.accountChannelId);
    assert.equal(threads.length, 0);
    assert.equal(channel.status, 'CONECTADO');
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).whatsappChannelId, fixture.accountChannelId);
    assert.equal((audit.metadataJson as Record<string, unknown>).ownerType, 'ACCOUNT');

    const botAudit = await latestAudit('INSTITUTIONAL_WHATSAPP_BOT_GUARDRAIL');
    assert.equal(botAudit, null);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('account_update sin phone_number_id confiable no asocia canal ni usa PLATFORM como fallback', async () => {
  setWhatsAppEnv('66778899aabbccddeeff001122334455');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const rawBody = buildAccountUpdateRawBody({
    eventId: 'acct-update-2',
    event: 'account_review_update',
    wabaId: `waba-only-${Date.now()}`,
    businessId: 'business-meta-2',
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(fetchCalled, false);

    const webhookEvent = await prisma.communicationWebhookEvent.findFirstOrThrow({
      where: { providerEventId: 'acct-update-2' },
    });
    const audit = await latestAudit('WHATSAPP_ACCOUNT_UPDATE_RECEIVED');
    const threads = await prisma.conversationThread.findMany();

    assert.equal(webhookEvent.whatsappChannelId, null);
    assert.equal(threads.length, 0);
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).whatsappChannelId, null);
    assert.equal((audit.metadataJson as Record<string, unknown>).ownerType, null);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('outbound desde thread PLATFORM usa PLATFORM o legacy PLATFORM controlado', async () => {
  restoreWhatsAppEnv();
  setWhatsAppEnv('554433221100ffeeddccbbaa99887766');
  const fixture = await createChannelRoutingFixture();
  env.WHATSAPP_PHONE_NUMBER_ID = fixture.platformPhoneNumberId;
  const thread = await createOutboundThreadFixture({
    channelId: fixture.platformChannelId,
    waId: '5491100012221',
  });
  const previousFetch = globalThis.fetch;
  let calledUrl: string | null = null;

  globalThis.fetch = (async (input) => {
    calledUrl = String(input);
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.outbound-platform-1' }],
      contacts: [{ wa_id: '5491100012221' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const result = await sendConversationTextMessage({
      channel: 'WHATSAPP',
      to: '5491100012221',
      text: 'Mensaje institucional',
      threadId: thread.id,
      metadata: { testCase: 'platform_outbound' },
    });

    assert.equal(result.accepted, true);
    assert.equal(typeof calledUrl, 'string');
    assert.ok((calledUrl ?? '').includes(`/${fixture.platformPhoneNumberId}/messages`));
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
  }
});

test('outbound desde thread ACCOUNT usa el canal ACCOUNT correcto', async () => {
  restoreWhatsAppEnv();
  setWhatsAppEnv('4433221100ffeeddccbbaa9988776655');
  const fixture = await createChannelRoutingFixture();
  await secretService.setSecret({
    key: whatsappSecretKeys.accessToken,
    value: 'account-access-token-test',
    category: 'communications',
    environment: `whatsapp-channel:${fixture.accountChannelId}`,
  });
  const thread = await createOutboundThreadFixture({
    channelId: fixture.accountChannelId,
    waId: '5491100012222',
    cuentaId: fixture.accountId,
    barberiaId: fixture.barberiaId,
  });
  const previousFetch = globalThis.fetch;
  let calledUrl: string | null = null;

  globalThis.fetch = (async (input) => {
    calledUrl = String(input);
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.outbound-account-1' }],
      contacts: [{ wa_id: '5491100012222' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const result = await sendConversationTextMessage({
      channel: 'WHATSAPP',
      to: '5491100012222',
      text: 'Mensaje del salon',
      threadId: thread.id,
      metadata: { testCase: 'account_outbound' },
    });

    assert.equal(result.accepted, true);
    assert.equal(typeof calledUrl, 'string');
    assert.ok((calledUrl ?? '').includes(`/${fixture.accountPhoneNumberId}/messages`));
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
  }
});

test('outbound desde thread ACCOUNT inactivo falla controladamente', async () => {
  restoreWhatsAppEnv();
  setWhatsAppEnv('33221100ffeeddccbbaa998877665544');
  const fixture = await createChannelRoutingFixture();
  await prisma.whatsAppChannel.update({
    where: { id: fixture.accountChannelId },
    data: { status: 'DESCONECTADO' },
  });
  const thread = await createOutboundThreadFixture({
    channelId: fixture.accountChannelId,
    waId: '5491100012223',
    cuentaId: fixture.accountId,
    barberiaId: fixture.barberiaId,
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    await assert.rejects(
      () => sendConversationTextMessage({
        channel: 'WHATSAPP',
        to: '5491100012223',
        text: 'Mensaje bloqueado',
        threadId: thread.id,
      }),
      /no está activo/i,
    );
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
  }
});

test('thread legacy sin whatsappChannelId mantiene comportamiento anterior', async () => {
  restoreWhatsAppEnv();
  setWhatsAppEnv('221100ffeeddccbbaa99887766554433');
  env.WHATSAPP_PHONE_NUMBER_ID = 'legacy-outbound-phone';
  const thread = await createOutboundThreadFixture({
    waId: '5491100012224',
  });
  const previousFetch = globalThis.fetch;
  let calledUrl: string | null = null;

  globalThis.fetch = (async (input) => {
    calledUrl = String(input);
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.outbound-legacy-1' }],
      contacts: [{ wa_id: '5491100012224' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const result = await sendConversationTextMessage({
      channel: 'WHATSAPP',
      to: '5491100012224',
      text: 'Mensaje legacy',
      threadId: thread.id,
    });

    assert.equal(result.accepted, true);
    assert.equal(typeof calledUrl, 'string');
    assert.ok((calledUrl ?? '').includes('/legacy-outbound-phone/messages'));

    const updatedThread = await prisma.conversationThread.findUniqueOrThrow({ where: { id: thread.id } });
    assert.equal(updatedThread.externalContactKey, `WHATSAPP:META_CLOUD:5491100012224`);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('no se usa número institucional como fallback cuando el contexto exige ACCOUNT', async () => {
  restoreWhatsAppEnv();
  setWhatsAppEnv('1100ffeeddccbbaa9988776655443322');
  const fixture = await createChannelRoutingFixture();
  const thread = await createOutboundThreadFixture({
    channelId: fixture.platformChannelId,
    waId: '5491100012225',
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    await assert.rejects(
      () => sendConversationTextMessage({
        channel: 'WHATSAPP',
        to: '5491100012225',
        text: 'No deberia salir por BarberOS',
        threadId: thread.id,
        requiredOwnerType: 'ACCOUNT',
        recipientScope: 'CUSTOMER_FINAL',
        useCase: 'BOOKING',
      }),
      /requiere un canal ACCOUNT/i,
    );
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
  }
});

test('mensaje hola en PLATFORM devuelve menú institucional y no usa DEVOPS', async () => {
  setWhatsAppEnv('0099aabbccddeeff0011223344556677');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  env.WHATSAPP_PHONE_NUMBER_ID = fixture.platformPhoneNumberId;
  const rawBody = buildInboundWhatsAppMessageRawBody({
    phoneNumberId: fixture.platformPhoneNumberId,
    waId: '5491100099991',
    messageId: 'wamid.bot-menu-1',
    text: 'hola',
  });
  const previousFetch = globalThis.fetch;
  let sentBody = '';

  globalThis.fetch = (async (_input, init) => {
    sentBody = String(init?.body ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.bot-reply-menu-1' }],
      contacts: [{ wa_id: '5491100099991' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.match(sentBody, /1\. Conocer BarberOS/);
    assert.match(sentBody, /6\. Hablar con humano/);

    const outbound = await prisma.conversationMessage.findFirstOrThrow({
      where: { externalMessageId: 'wamid.bot-reply-menu-1' },
    });
    assert.equal(outbound.actorKind, 'ADMINISTRATOR');
    assert.notEqual(outbound.actorKind, 'DEVOPS');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('opciones 1 a 6 en PLATFORM responden el árbol comercial y onboarding', async () => {
  setWhatsAppEnv('1199aabbccddeeff0011223344556677');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  env.WHATSAPP_PHONE_NUMBER_ID = fixture.platformPhoneNumberId;
  const previousFetch = globalThis.fetch;
  const sentTexts: string[] = [];

  globalThis.fetch = (async (_input, init) => {
    const parsed = JSON.parse(String(init?.body ?? '{}')) as { text?: { body?: string } };
    sentTexts.push(parsed.text?.body ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: `wamid.bot-option-${sentTexts.length}` }],
      contacts: [{ wa_id: '5491100099992' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const scenarios = [
      { text: '1', expected: /ayuda a peluquerías, barberías/i },
      { text: '2', expected: /nombre, el nombre del negocio, la ciudad y una franja horaria/i },
      { text: '3', expected: /barberos\.fashion\/\?code=LANDING30/i },
      { text: '4', expected: /correo de tu cuenta o en qué paso del onboarding/i },
      { text: '5', expected: /LANDING30/i },
      { text: '6', expected: /Una persona del equipo de BarberOS Fashion va a continuar/i },
    ];

    for (const [index, scenario] of scenarios.entries()) {
      const rawBody = buildInboundWhatsAppMessageRawBody({
        phoneNumberId: fixture.platformPhoneNumberId,
        waId: '5491100099992',
        messageId: `wamid.bot-scenario-${index + 1}`,
        text: scenario.text,
        timestamp: String(1717601100 + index),
      });

      const response = await app.inject({
        method: 'POST',
        url: '/api/communications/whatsapp/webhook',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
        },
        payload: rawBody,
      });

      assert.equal(response.statusCode, 200);
      assert.match(sentTexts[index], scenario.expected);
    }
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('mensaje de reserva en PLATFORM activa guardrail institucional', async () => {
  setWhatsAppEnv('2299aabbccddeeff0011223344556677');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  env.WHATSAPP_PHONE_NUMBER_ID = fixture.platformPhoneNumberId;
  const rawBody = buildInboundWhatsAppMessageRawBody({
    phoneNumberId: fixture.platformPhoneNumberId,
    waId: '5491100099993',
    messageId: 'wamid.bot-guardrail-1',
    text: 'Quiero cancelar mi turno',
  });
  const previousFetch = globalThis.fetch;
  let sentBody = '';

  globalThis.fetch = (async (_input, init) => {
    sentBody = String(init?.body ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.bot-guardrail-reply-1' }],
      contacts: [{ wa_id: '5491100099993' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.match(sentBody, /Para modificar o consultar un turno tenés que comunicarte con el salón/i);

    const audit = await latestAudit('INSTITUTIONAL_WHATSAPP_BOT_GUARDRAIL');
    assert.ok(audit);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('mensaje en ACCOUNT responde con el asistente del salón y no usa el bot institucional PLATFORM', async () => {
  setWhatsAppEnv('3399aabbccddeeff0011223344556677');
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const rawBody = buildInboundWhatsAppMessageRawBody({
    phoneNumberId: fixture.accountPhoneNumberId,
    waId: '5491100099994',
    messageId: 'wamid.bot-account-1',
    text: 'hola',
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.bot-account-outbound-1' }], contacts: [{ wa_id: '5491100099994' }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(fetchCalled, true);

    const outboundCount = await prisma.conversationMessage.count({
      where: {
        thread: {
          externalContactId: '5491100099994',
        },
        direction: 'OUTBOUND',
      },
    });
    assert.equal(outboundCount, 1);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});

test('bot institucional respeta WHATSAPP_ENABLED=false y no envía respuesta real', async () => {
  setWhatsAppEnv('4499aabbccddeeff0011223344556677');
  env.WHATSAPP_ENABLED = false;
  const app = await buildServer();
  const fixture = await createChannelRoutingFixture();
  const rawBody = buildInboundWhatsAppMessageRawBody({
    phoneNumberId: fixture.platformPhoneNumberId,
    waId: '5491100099995',
    messageId: 'wamid.bot-disabled-1',
    text: 'hola',
  });
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/communications/whatsapp/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signRawBody(rawBody, env.WHATSAPP_APP_SECRET!),
      },
      payload: rawBody,
    });

    assert.equal(response.statusCode, 200);
    assert.equal(fetchCalled, false);

    const audit = await latestAudit('INSTITUTIONAL_WHATSAPP_BOT_SKIPPED');
    assert.ok(audit);
    assert.equal((audit.metadataJson as Record<string, unknown>).reason, 'WHATSAPP_DISABLED');
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupChannelRoutingFixture(fixture);
    await app.close();
  }
});