import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { env } from '../lib/env';
import { setMailSenderForTests } from '../lib/mail';
import { prisma } from '../lib/prisma';
import { secretService } from '../services/secret.service';
import {
  runAppointmentReminder24hSweep,
  sendAppointmentCancelledEmail,
  sendAppointmentCancelledWhatsApp,
  sendAppointmentConfirmedEmail,
  sendAppointmentConfirmedWhatsApp,
  sendAppointmentReminder24hEmail,
  sendAppointmentReminder24hWhatsApp,
  sendAppointmentRescheduledEmail,
  sendAppointmentRescheduledWhatsApp,
} from '../services/appointment-whatsapp-notifications.service';
import {
  exchangeEmbeddedSignupCodeForTests,
  setWhatsAppEmbeddedSignupAdapterForTests,
  type EmbeddedSignupAdapter,
  type EmbeddedSignupExchangeResult,
} from '../services/whatsapp-embedded-signup.service';

const previousEncryptionKey = env.SYSTEM_SECRET_ENCRYPTION_KEY;
env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey ?? 'test-owner-whatsapp-encryption-key-123456';

type Fixture = {
  ownerId: string;
  ownerEmail: string;
  accountId: string;
  barberiaId: string;
  otherOwnerId: string;
  otherOwnerEmail: string;
  otherAccountId: string;
  otherBarberiaId: string;
  superadminId: string;
  superadminEmail: string;
  sucursalId: string;
  clienteId: string;
  servicioId: string;
  barberoId: string;
};

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: {
  id: string;
  email: string;
  platformRole?: 'USER' | 'SUPERADMIN';
  barberiaId?: string | null;
  impersonation?: {
    active: boolean;
    targetAccountId: string;
    targetBarberiaId: string;
    targetOwnerUserId: string;
  } | null;
}) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: input.platformRole ?? 'USER',
    barberiaId: input.barberiaId ?? undefined,
    impersonation: input.impersonation ?? undefined,
  });

  return { authorization: `Bearer ${token}` };
}

async function createFixture(): Promise<Fixture> {
  const suffix = `owner-whatsapp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

  const [owner, otherOwner, superadmin] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: 'Principal',
        email: `owner-${suffix}@example.com`,
        passwordHash,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: 'Secundario',
        email: `owner-other-${suffix}@example.com`,
        passwordHash,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Super',
        apellido: 'Admin',
        email: `superadmin-${suffix}@example.com`,
        passwordHash,
        platformRole: 'SUPERADMIN',
        twoFactorEnabled: true,
      },
    }),
  ]);

  const [account, otherAccount] = await Promise.all([
    prisma.cuenta.create({
      data: {
        ownerId: owner.id,
        plan: 'PROFESSIONAL',
        businessName: `Cuenta ${suffix}`,
        slug: `cuenta-owner-whatsapp-${suffix}`,
        countryCode: 'AR',
        branding: { create: { businessName: `Cuenta ${suffix}` } },
      },
    }),
    prisma.cuenta.create({
      data: {
        ownerId: otherOwner.id,
        plan: 'PROFESSIONAL',
        businessName: `Cuenta other ${suffix}`,
        slug: `cuenta-owner-whatsapp-other-${suffix}`,
        countryCode: 'AR',
        branding: { create: { businessName: `Cuenta other ${suffix}` } },
      },
    }),
  ]);

  const [barberia, otherBarberia] = await Promise.all([
    prisma.barberia.create({
      data: {
        cuentaId: account.id,
        nombre: `Barberia ${suffix}`,
        pais: 'Argentina',
        sucursales: { create: { nombre: 'Sucursal Principal', activa: true } },
      },
    }),
    prisma.barberia.create({
      data: {
        cuentaId: otherAccount.id,
        nombre: `Barberia other ${suffix}`,
        pais: 'Argentina',
        sucursales: { create: { nombre: 'Sucursal Principal', activa: true } },
      },
    }),
  ]);

  const sucursal = await prisma.sucursal.findFirstOrThrow({
    where: { barberiaId: barberia.id },
    select: { id: true },
  });

  const [cliente, servicio, barbero] = await Promise.all([
    prisma.cliente.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        nombre: 'Cliente',
        apellido: 'Reserva',
        telefono: '+5491112345678',
      },
    }),
    prisma.servicio.create({
      data: {
        barberiaId: barberia.id,
        nombre: 'Corte clásico',
        categoria: 'Cabello',
        duracionMinutos: 30,
        precio: 15000,
      },
    }),
    prisma.barbero.create({
      data: {
        barberiaId: barberia.id,
        cuentaId: account.id,
        sucursalId: sucursal.id,
        nombre: 'Barbero',
        apellido: 'Principal',
        telefono: '+5491111111112',
        activo: true,
      },
    }),
  ]);

  await prisma.usuarioBarberia.createMany({
    data: [
      { usuarioId: owner.id, barberiaId: barberia.id, rol: 'OWNER' },
      { usuarioId: otherOwner.id, barberiaId: otherBarberia.id, rol: 'OWNER' },
    ],
  });

  return {
    ownerId: owner.id,
    ownerEmail: owner.email,
    accountId: account.id,
    barberiaId: barberia.id,
    otherOwnerId: otherOwner.id,
    otherOwnerEmail: otherOwner.email,
    otherAccountId: otherAccount.id,
    otherBarberiaId: otherBarberia.id,
    superadminId: superadmin.id,
    superadminEmail: superadmin.email,
    sucursalId: sucursal.id,
    clienteId: cliente.id,
    servicioId: servicio.id,
    barberoId: barbero.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.publicBookingAccessToken.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.publicBookingRequest.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.publicBookingAccessToken.deleteMany({ where: { barberiaId: fixture.otherBarberiaId } });
  await prisma.publicBookingRequest.deleteMany({ where: { barberiaId: fixture.otherBarberiaId } });
  await prisma.turno.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.turno.deleteMany({ where: { barberiaId: fixture.otherBarberiaId } });
  await prisma.communicationWebhookEvent.deleteMany();
  await prisma.conversationMessage.deleteMany();
  await prisma.conversationThread.deleteMany();
  await prisma.whatsAppChannel.deleteMany({
    where: {
      OR: [
        { accountId: fixture.accountId },
        { accountId: fixture.otherAccountId },
      ],
    },
  });
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: fixture.ownerId },
        { actorUserId: fixture.otherOwnerId },
        { actorUserId: fixture.superadminId },
        { entityType: 'SystemSecret' },
        { entityType: 'WhatsAppChannel' },
      ],
    },
  });
  await prisma.systemSecret.deleteMany({
    where: {
      environment: {
        startsWith: 'whatsapp-channel:',
      },
    },
  });
  await prisma.barbero.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.servicio.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.cliente.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.usuarioBarberia.deleteMany({
    where: {
      barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] },
    },
  });
  await prisma.sucursal.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.barberia.deleteMany({ where: { id: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.cuenta.deleteMany({ where: { id: { in: [fixture.accountId, fixture.otherAccountId] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.ownerId, fixture.otherOwnerId, fixture.superadminId] } } });
}

async function waitForDetachedWhatsAppHooks() {
  for (let index = 0; index < 5; index += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

async function countAppointmentAudit(turnoId: string, action: string, reason?: string) {
  const entries = await prisma.technicalAuditLog.findMany({
    where: {
      action,
      entityType: 'Turno',
      entityId: turnoId,
    },
    select: {
      metadataJson: true,
    },
  });

  if (!reason) {
    return entries.length;
  }

  return entries.filter((entry) => {
    const metadata = entry.metadataJson;
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
      return false;
    }

    return metadata.reason === reason;
  }).length;
}

async function waitForAppointmentAuditCount(turnoId: string, action: string, expectedCount: number, reason?: string) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const count = await countAppointmentAudit(turnoId, action, reason);
    if (count >= expectedCount) {
      return count;
    }

    await new Promise<void>((resolve) => setImmediate(resolve));
  }

  return countAppointmentAudit(turnoId, action, reason);
}

async function createAppointmentTestChannel(fixture: Fixture, input?: {
  phoneNumberId?: string;
  status?: 'CONECTADO' | 'DESCONECTADO';
}) {
  return prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: input?.status ?? 'CONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      phoneNumberId: input?.phoneNumberId ?? 'phone-appointment-confirmed',
      wabaId: `waba-${input?.phoneNumberId ?? 'appointment-confirmed'}`,
    },
  });
}

async function createInboxThread(input: {
  accountId: string;
  barberiaId: string;
  clienteId?: string | null;
  displayName: string;
  phoneNumberId: string;
  participantPhone: string;
  textBody: string;
}) {
  const sucursal = await prisma.sucursal.findFirstOrThrow({
    where: {
      barberiaId: input.barberiaId,
      activa: true,
      deleted: false,
    },
    select: { id: true },
  });

  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: input.accountId,
      barberiaId: input.barberiaId,
      wabaId: `waba-${input.phoneNumberId}`,
      phoneNumberId: input.phoneNumberId,
      displayPhoneNumber: input.participantPhone,
      verifiedName: `Salon ${input.displayName}`,
      connectedAt: new Date(),
    },
  });

  const occurredAt = new Date();
  const normalizedPhone = input.participantPhone.replace(/\D/g, '');
  const thread = await prisma.conversationThread.create({
    data: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      whatsappChannelId: channel.id,
      externalContactKey: `wa:${channel.id}:${normalizedPhone}`,
      externalContactId: normalizedPhone,
      displayName: input.displayName,
      participantPhone: input.participantPhone,
      participantNormalizedPhone: normalizedPhone,
      participantKind: 'CLIENTE',
      resolutionStatus: 'RESOLVED',
      clienteId: input.clienteId ?? null,
      cuentaId: input.accountId,
      barberiaId: input.barberiaId,
      sucursalId: sucursal.id,
      lastInboundAt: occurredAt,
      lastMessageAt: occurredAt,
    },
  });

  await prisma.conversationMessage.create({
    data: {
      threadId: thread.id,
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      direction: 'INBOUND',
      kind: 'TEXT',
      textBody: input.textBody,
      actorKind: 'CLIENTE',
      clienteId: input.clienteId ?? null,
      cuentaId: input.accountId,
      barberiaId: input.barberiaId,
      sucursalId: sucursal.id,
    },
  });

  return { channel, thread, sucursalId: sucursal.id };
}

test.after(async () => {
  setWhatsAppEmbeddedSignupAdapterForTests(null);
  env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey;
  await prisma.$disconnect();
});

test('owner inicia Embedded Signup sin exponer secretos', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/me/communications/whatsapp/embedded-signup/start',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      ok: boolean;
      embeddedSignup: {
        provider: string;
        ownerType: string;
        useCase: string;
        state: string;
        callbackPath: string;
        redirectUri: string;
        clientConfig: { appId: string | null; configId: string | null };
      };
    };

    assert.equal(body.ok, true);
    assert.equal(body.embeddedSignup.provider, 'META_CLOUD');
    assert.equal(body.embeddedSignup.ownerType, 'ACCOUNT');
    assert.equal(body.embeddedSignup.useCase, 'TENANT_BOOKING');
    assert.equal(typeof body.embeddedSignup.state, 'string');
    assert.equal(body.embeddedSignup.callbackPath, '/api/me/communications/whatsapp/embedded-signup/callback');
    assert.equal(body.embeddedSignup.redirectUri, `${env.WEB_ORIGIN}/app/configuracion/whatsapp`);
    assert.equal('accessToken' in body.embeddedSignup, false);
    assert.equal('verifyToken' in body.embeddedSignup, false);
    assert.equal('appSecret' in body.embeddedSignup, false);
    assert.equal('tokenExchangeUrl' in body.embeddedSignup, false);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('callback mockeado crea o actualiza WhatsAppChannel ACCOUNT en forma idempotente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  const adapterInputs: Array<{ code: string; redirectUri?: string | null }> = [];
  const adapter: EmbeddedSignupAdapter = {
    async exchangeCodeAndLoadAssets(input) {
      adapterInputs.push({ code: input.code, redirectUri: input.redirectUri ?? null });
      return {
        accessToken: 'owner-access-token-123456',
        wabaId: 'waba-owner-123',
        phoneNumberId: 'phone-owner-123',
        displayPhoneNumber: '+54 9 11 5555-1234',
        verifiedName: 'Barberia Owner',
        permissionState: 'GRANTED',
        billingState: 'ACTIVE',
        verificationState: 'VERIFIED',
        webhookSubscribed: true,
        errorCode: null,
        errorMessage: null,
        graphPhoneNumbers: [{
          id: 'phone-owner-123',
          display_phone_number: '+54 9 11 5555-1234',
          verified_name: 'Barberia Owner',
        }],
        metadataJson: { source: 'mock-test' },
      };
    },
  };

  setWhatsAppEmbeddedSignupAdapterForTests(adapter);

  try {
    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/me/communications/whatsapp/embedded-signup/callback',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: {
        code: 'mock-code-1',
        redirectUri: 'https://app.barberos.fashion/app/configuracion/whatsapp',
        sessionInfo: {
          wabaId: 'waba-owner-123',
          phoneNumberId: 'phone-owner-123',
          businessId: 'business-owner-123',
        },
      },
    });

    assert.equal(firstResponse.statusCode, 200);
    const firstBody = firstResponse.json() as { ok: boolean; channel: { id: string; ownerType: string; accountId: string | null; barberiaId: string | null; status: string; source: string; wabaIdMasked?: string; phoneNumberIdMasked?: string } };
    assert.equal(firstBody.ok, true);
    assert.equal(firstBody.channel.ownerType, 'ACCOUNT');
    assert.equal(firstBody.channel.accountId, fixture.accountId);
    assert.equal(firstBody.channel.barberiaId, fixture.barberiaId);
    assert.equal(firstBody.channel.status, 'CONECTADO');
    assert.equal('wabaId' in firstBody.channel, false);
    assert.equal('phoneNumberId' in firstBody.channel, false);
    assert.equal(firstBody.channel.wabaIdMasked, 'waba***-123');
    assert.equal(adapterInputs[0]?.redirectUri, 'https://app.barberos.fashion/app/configuracion/whatsapp');

    const created = await prisma.whatsAppChannel.findMany({
      where: {
        accountId: fixture.accountId,
        barberiaId: fixture.barberiaId,
      },
    });
    assert.equal(created.length, 1);
    assert.equal(created[0]!.ownerType, 'ACCOUNT');
    assert.equal(created[0]!.useCase, 'TENANT_BOOKING');

    const storedSecret = await prisma.systemSecret.findFirst({
      where: {
        environment: {
          startsWith: 'whatsapp-channel:',
        },
      },
    });
    assert.ok(storedSecret);
    assert.equal(storedSecret!.lastFour, '3456');

    const secondResponse = await app.inject({
      method: 'POST',
      url: '/api/me/communications/whatsapp/embedded-signup/callback',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: {
        code: 'mock-code-1',
        redirectUri: 'https://app.barberos.fashion/app/configuracion/whatsapp',
        sessionInfo: {
          wabaId: 'waba-owner-123',
          phoneNumberId: 'phone-owner-123',
          businessId: 'business-owner-123',
        },
      },
    });

    assert.equal(secondResponse.statusCode, 200);
    const secondBody = secondResponse.json() as { channel: { id: string } };
    assert.equal(secondBody.channel.id, firstBody.channel.id);

    const updated = await prisma.whatsAppChannel.findMany({
      where: {
        accountId: fixture.accountId,
        barberiaId: fixture.barberiaId,
      },
    });
    assert.equal(updated.length, 1);
    assert.equal(updated[0]!.ownerType, 'ACCOUNT');
    assert.notEqual(updated[0]!.ownerType, 'PLATFORM');
    assert.equal(adapterInputs[1]?.redirectUri, 'https://app.barberos.fashion/app/configuracion/whatsapp');
  } finally {
    setWhatsAppEmbeddedSignupAdapterForTests(null);
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('exchange envía redirect_uri cuando el popup OAuth real lo informó', async () => {
  const previousFetch = globalThis.fetch;
  let requestedUrl = '';

  globalThis.fetch = (async (input) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({ access_token: 'business-token-123' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const redirectUri = 'https://staticxx.facebook.com/x/connect/xd_arbiter/?version=46#cb=test';
    const accessToken = await exchangeEmbeddedSignupCodeForTests({
      code: 'mock-code',
      redirectUri,
      config: {
        appId: 'app-id-123',
        configId: 'config-id-123',
        graphApiVersion: 'v25.0',
        appSecret: 'app-secret-123',
      },
    });

    assert.equal(accessToken.accessToken, 'business-token-123');
    const parsed = new URL(requestedUrl);
    assert.equal(parsed.searchParams.get('redirect_uri'), redirectUri);
    assert.equal(parsed.searchParams.get('client_secret'), 'app-secret-123');
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('exchange omite redirect_uri cuando el flujo JS SDK no informó uno real', async () => {
  const previousFetch = globalThis.fetch;
  let requestedUrl = '';

  globalThis.fetch = (async (input) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({ access_token: 'business-token-456' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  try {
    const accessToken = await exchangeEmbeddedSignupCodeForTests({
      code: 'mock-code-no-redirect',
      redirectUri: null,
      config: {
        appId: 'app-id-456',
        configId: 'config-id-456',
        graphApiVersion: 'v25.0',
        appSecret: 'app-secret-456',
      },
    });

    assert.equal(accessToken.accessToken, 'business-token-456');
    const parsed = new URL(requestedUrl);
    assert.equal(parsed.searchParams.has('redirect_uri'), false);
    assert.equal(parsed.searchParams.get('client_secret'), 'app-secret-456');
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('exchange propaga error Graph controlado ante mismatch de redirect_uri', async () => {
  const previousFetch = globalThis.fetch;

  globalThis.fetch = (async () => new Response(JSON.stringify({
    error: {
      message: 'Error validating verification code. Please make sure your redirect_uri is identical to the one you used in the OAuth dialog request',
      code: 100,
    },
  }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  })) as typeof globalThis.fetch;

  try {
    await assert.rejects(() => exchangeEmbeddedSignupCodeForTests({
      code: 'mock-code-mismatch',
      redirectUri: 'https://app.barberos.fashion/app/configuracion/whatsapp',
      config: {
        appId: 'app-id-789',
        configId: 'config-id-789',
        graphApiVersion: 'v25.0',
        appSecret: 'app-secret-789',
      },
    }), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.name, 'WHATSAPP_EMBEDDED_SIGNUP_GRAPH_ERROR');
      assert.match(error.message, /Error validating verification code/);
      return true;
    });
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('owner solo consulta su canal y la respuesta de estado no expone secretos', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      wabaId: 'waba-visible-owner',
      phoneNumberId: 'phone-visible-owner',
      displayPhoneNumber: '+54 9 11 5555-9876',
      verifiedName: 'Mi salon',
      connectedAt: new Date(),
    },
  });

  try {
    const ownerResponse = await app.inject({
      method: 'GET',
      url: '/api/me/communications/whatsapp/channel',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
    });

    assert.equal(ownerResponse.statusCode, 200);
    const ownerBody = ownerResponse.json() as {
      channel: Record<string, unknown> | null;
      activeChannelFound: boolean;
      activeChannel: Record<string, unknown> | null;
      latestDisconnectedChannel: Record<string, unknown> | null;
      diagnostic: Record<string, unknown>;
    };
    assert.ok(ownerBody.channel);
    assert.equal(ownerBody.activeChannelFound, true);
    assert.ok(ownerBody.activeChannel);
    assert.equal(ownerBody.latestDisconnectedChannel, null);
    assert.equal(ownerBody.channel?.ownerType, 'ACCOUNT');
    assert.equal(ownerBody.channel?.accountId, fixture.accountId);
    assert.equal(ownerBody.channel?.barberiaId, fixture.barberiaId);
    assert.equal('wabaId' in (ownerBody.channel ?? {}), false);
    assert.equal('phoneNumberId' in (ownerBody.channel ?? {}), false);
    assert.equal('accessToken' in (ownerBody.channel ?? {}), false);
    assert.equal('verifyToken' in (ownerBody.channel ?? {}), false);
    assert.equal(ownerBody.diagnostic.activeChannelFound, true);
    assert.equal(ownerBody.diagnostic.accountId, fixture.accountId);
    assert.equal(ownerBody.diagnostic.barberiaId, fixture.barberiaId);
    assert.equal(ownerBody.diagnostic.hasChannelSecret, false);

    const otherResponse = await app.inject({
      method: 'GET',
      url: '/api/me/communications/whatsapp/channel',
      headers: authHeader(app, {
        id: fixture.otherOwnerId,
        email: fixture.otherOwnerEmail,
        barberiaId: fixture.otherBarberiaId,
      }),
    });

    assert.equal(otherResponse.statusCode, 200);
    const otherBody = otherResponse.json() as { channel: unknown; activeChannelFound: boolean; latestDisconnectedChannel: unknown };
    assert.equal(otherBody.channel, null);
    assert.equal(otherBody.activeChannelFound, false);
    assert.equal(otherBody.latestDisconnectedChannel, null);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('status owner separa canal activo nulo de historial desconectado', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'DESCONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      wabaId: 'waba-disconnected-owner',
      phoneNumberId: 'phone-disconnected-owner',
      displayPhoneNumber: '+1 555-650-5939',
      verifiedName: 'Test Number',
      disconnectedAt: new Date('2026-06-27T14:30:00.000Z'),
      lastError: 'Desconectado desde Configuración del Owner.',
    },
  });

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/me/communications/whatsapp/channel',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      channel: null;
      activeChannelFound: boolean;
      activeChannel: null;
      latestDisconnectedChannel: { displayPhoneNumber: string | null; verifiedName: string | null; lastError: string | null; status: string } | null;
      diagnostic: { activeChannelFound: boolean; displayPhoneNumber: string | null; status: string; lastError: string | null };
    };

    assert.equal(body.channel, null);
    assert.equal(body.activeChannelFound, false);
    assert.equal(body.activeChannel, null);
    assert.equal(body.latestDisconnectedChannel?.status, 'DESCONECTADO');
    assert.equal(body.latestDisconnectedChannel?.displayPhoneNumber, '+1 555-650-5939');
    assert.equal(body.latestDisconnectedChannel?.verifiedName, 'Test Number');
    assert.equal(body.latestDisconnectedChannel?.lastError, 'Desconectado desde Configuración del Owner.');
    assert.equal(body.diagnostic.activeChannelFound, false);
    assert.equal(body.diagnostic.displayPhoneNumber, '+1 555-650-5939');
    assert.equal(body.diagnostic.status, 'NO_CONECTADO');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cambiar número conserva historial y deja un único canal ACCOUNT activo', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  const results: EmbeddedSignupExchangeResult[] = [
    {
      accessToken: 'owner-access-token-old',
      wabaId: '291674968201735',
      phoneNumberId: '1133737526493689',
      displayPhoneNumber: '+1 555-650-5939',
      verifiedName: 'Test Number',
      permissionState: 'GRANTED',
      billingState: 'ACTIVE',
      verificationState: 'VERIFIED',
      webhookSubscribed: true,
      errorCode: null,
      errorMessage: null,
      graphPhoneNumbers: [{
        id: '1133737526493689',
        display_phone_number: '+1 555-650-5939',
        verified_name: 'Test Number',
      }],
      metadataJson: { source: 'test-old' },
    },
    {
      accessToken: 'owner-access-token-new',
      wabaId: '291674968201735',
      phoneNumberId: 'real-phone-number-id-4509',
      displayPhoneNumber: '+54 9 291 444 4509',
      verifiedName: 'Barberos Fashion',
      permissionState: 'GRANTED',
      billingState: 'ACTIVE',
      verificationState: 'VERIFIED',
      webhookSubscribed: true,
      errorCode: null,
      errorMessage: null,
      graphPhoneNumbers: [{
        id: 'real-phone-number-id-4509',
        display_phone_number: '+54 9 291 444 4509',
        verified_name: 'Barberos Fashion',
      }],
      metadataJson: { source: 'test-new' },
    },
  ];

  setWhatsAppEmbeddedSignupAdapterForTests({
    async exchangeCodeAndLoadAssets() {
      const next = results.shift();
      assert.ok(next);
      return next;
    },
  });

  try {
    for (const code of ['old-channel', 'new-channel']) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/me/communications/whatsapp/embedded-signup/callback',
        headers: authHeader(app, {
          id: fixture.ownerId,
          email: fixture.ownerEmail,
          barberiaId: fixture.barberiaId,
        }),
        payload: {
          code,
          sessionInfo: code === 'old-channel'
            ? {
                wabaId: '291674968201735',
                phoneNumberId: '1133737526493689',
                businessId: 'business-old-1',
              }
            : {
                wabaId: '291674968201735',
                phoneNumberId: 'real-phone-number-id-4509',
                businessId: 'business-new-1',
              },
        },
      });

      assert.equal(response.statusCode, 200);
    }

    const channels = await prisma.whatsAppChannel.findMany({
      where: {
        ownerType: 'ACCOUNT',
        useCase: 'TENANT_BOOKING',
        accountId: fixture.accountId,
        barberiaId: fixture.barberiaId,
      },
      orderBy: { createdAt: 'asc' },
    });

    assert.equal(channels.length, 2);
    assert.equal(channels[0]?.status, 'DESCONECTADO');
    assert.equal(channels[0]?.displayPhoneNumber, '+1 555-650-5939');
    assert.equal(channels[1]?.status, 'CONECTADO');
    assert.equal(channels[1]?.displayPhoneNumber, '+54 9 291 444 4509');

    const response = await app.inject({
      method: 'GET',
      url: '/api/me/communications/whatsapp/channel',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      activeChannelFound: boolean;
      activeChannel: { displayPhoneNumber: string | null; verifiedName: string | null; status: string } | null;
      latestDisconnectedChannel: { displayPhoneNumber: string | null; status: string } | null;
    };
    assert.equal(body.activeChannelFound, true);
    assert.equal(body.activeChannel?.status, 'CONECTADO');
    assert.equal(body.activeChannel?.displayPhoneNumber, '+54 9 291 444 4509');
    assert.equal(body.activeChannel?.verifiedName, 'Barberos Fashion');
    assert.equal(body.latestDisconnectedChannel?.status, 'DESCONECTADO');
    assert.equal(body.latestDisconnectedChannel?.displayPhoneNumber, '+1 555-650-5939');
  } finally {
    setWhatsAppEmbeddedSignupAdapterForTests(null);
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('bloquea la conexión si Meta no devuelve Phone Number ID real y audita el fallback bloqueado', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  setWhatsAppEmbeddedSignupAdapterForTests({
    async exchangeCodeAndLoadAssets() {
      return {
        accessToken: 'owner-access-token-without-phone',
        wabaId: '291674968201735',
        phoneNumberId: null,
        displayPhoneNumber: null,
        verifiedName: null,
        permissionState: 'GRANTED',
        billingState: 'ACTIVE',
        verificationState: 'UNKNOWN',
        webhookSubscribed: true,
        errorCode: null,
        errorMessage: null,
        tokenType: 'bearer',
        expiresIn: 3600,
        graphPhoneNumbers: [{
          id: '1133737526493689',
          display_phone_number: '+1 555-650-5939',
          verified_name: 'Test Number',
        }],
        sessionInfoEcho: {
          wabaId: '291674968201735',
          phoneNumberId: null,
          businessId: 'business-meta-1',
        },
        fallbackAttempted: {
          source: 'graph_first_phone_number',
          reason: 'missing_phone_number_id_from_embedded_signup',
          selectedPhoneNumberId: '1133737526493689',
        },
        metadataJson: { source: 'mock-missing-phone-id' },
      };
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/me/communications/whatsapp/embedded-signup/callback',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: {
        code: 'missing-phone-id',
        sessionInfo: {
          wabaId: '291674968201735',
          businessId: 'business-meta-1',
        },
      },
    });

    assert.equal(response.statusCode, 409);
    assert.equal(response.json().code, 'WHATSAPP_ACCOUNT_CONNECT_MISSING_PHONE_NUMBER_ID');
    assert.match(response.json().message, /Meta no devolvió un Phone Number ID/i);

    const channels = await prisma.whatsAppChannel.findMany({
      where: {
        accountId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        ownerType: 'ACCOUNT',
        useCase: 'TENANT_BOOKING',
      },
    });
    assert.equal(channels.length, 0);

    const fallbackAudit = await prisma.technicalAuditLog.findFirst({
      where: {
        action: 'OWNER_WHATSAPP_CONNECT_FALLBACK_BLOCKED',
        actorUserId: fixture.ownerId,
      },
      orderBy: { createdAt: 'desc' },
    });

    assert.ok(fallbackAudit);
    const metadata = fallbackAudit.metadataJson as Record<string, unknown>;
    assert.equal(metadata.attemptedFallbackSource, 'graph_first_phone_number');
    assert.equal(metadata.result, 'blocked');
  } finally {
    setWhatsAppEmbeddedSignupAdapterForTests(null);
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('callback con errores de permisos, billing o verificación persiste estado y lastError legibles', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  const scenarios: Array<{
    code: string;
    expectedStatus: string;
    expectedLastError: string;
    result: Awaited<ReturnType<EmbeddedSignupAdapter['exchangeCodeAndLoadAssets']>>;
  }> = [
    {
      code: 'permissions',
      expectedStatus: 'ERROR_PERMISOS',
      expectedLastError: 'Meta indicó que faltan permisos para administrar el número.',
      result: {
        accessToken: null,
        wabaId: 'waba-permissions',
        phoneNumberId: 'phone-permissions',
        displayPhoneNumber: '+54 9 11 1111-1111',
        verifiedName: 'Salon permisos',
        permissionState: 'DENIED',
        billingState: 'UNKNOWN',
        verificationState: 'UNKNOWN',
        webhookSubscribed: false,
        errorCode: 'PERMISSION_DENIED',
        errorMessage: 'Meta indicó que faltan permisos para administrar el número.',
        graphPhoneNumbers: [{
          id: 'phone-permissions',
          display_phone_number: '+54 9 11 1111-1111',
          verified_name: 'Salon permisos',
        }],
        metadataJson: { errorSource: 'mock' },
      },
    },
    {
      code: 'billing',
      expectedStatus: 'FALTA_METODO_PAGO',
      expectedLastError: 'Meta requiere método de pago activo antes de completar la conexión.',
      result: {
        accessToken: null,
        wabaId: 'waba-billing',
        phoneNumberId: 'phone-billing',
        displayPhoneNumber: '+54 9 11 2222-2222',
        verifiedName: 'Salon billing',
        permissionState: 'GRANTED',
        billingState: 'MISSING',
        verificationState: 'UNKNOWN',
        webhookSubscribed: false,
        errorCode: 'BILLING_REQUIRED',
        errorMessage: 'Meta requiere método de pago activo antes de completar la conexión.',
        graphPhoneNumbers: [{
          id: 'phone-billing',
          display_phone_number: '+54 9 11 2222-2222',
          verified_name: 'Salon billing',
        }],
        metadataJson: { errorSource: 'mock' },
      },
    },
    {
      code: 'verification',
      expectedStatus: 'PENDIENTE_VERIFICACION',
      expectedLastError: 'La verificación del número sigue pendiente en Meta.',
      result: {
        accessToken: null,
        wabaId: 'waba-verification',
        phoneNumberId: 'phone-verification',
        displayPhoneNumber: '+54 9 11 3333-3333',
        verifiedName: 'Salon verification',
        permissionState: 'GRANTED',
        billingState: 'ACTIVE',
        verificationState: 'PENDING',
        webhookSubscribed: false,
        errorCode: 'VERIFICATION_PENDING',
        errorMessage: 'La verificación del número sigue pendiente en Meta.',
        graphPhoneNumbers: [{
          id: 'phone-verification',
          display_phone_number: '+54 9 11 3333-3333',
          verified_name: 'Salon verification',
        }],
        metadataJson: { errorSource: 'mock' },
      },
    },
  ];

  try {
    for (const scenario of scenarios) {
      setWhatsAppEmbeddedSignupAdapterForTests({
        async exchangeCodeAndLoadAssets() {
          return scenario.result;
        },
      });

      const response = await app.inject({
        method: 'POST',
        url: '/api/me/communications/whatsapp/embedded-signup/callback',
        headers: authHeader(app, {
          id: fixture.ownerId,
          email: fixture.ownerEmail,
          barberiaId: fixture.barberiaId,
        }),
        payload: {
          code: scenario.code,
          sessionInfo: {
            wabaId: scenario.result.wabaId,
            phoneNumberId: scenario.result.phoneNumberId,
            businessId: 'business-scenario-1',
          },
        },
      });

      assert.equal(response.statusCode, 200);
      const body = response.json() as { channel: { status: string; lastError: string | null } };
      assert.equal(body.channel.status, scenario.expectedStatus);
      assert.equal(body.channel.lastError, scenario.expectedLastError);
    }
  } finally {
    setWhatsAppEmbeddedSignupAdapterForTests(null);
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('superadmin impersonando owner puede consultar y desconectar el canal ACCOUNT del tenant correcto', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  const created = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      wabaId: 'waba-superadmin',
      phoneNumberId: 'phone-superadmin',
      displayPhoneNumber: '+54 9 11 4444-4444',
      verifiedName: 'Salon superadmin',
      connectedAt: new Date(),
    },
  });

  try {
    const statusResponse = await app.inject({
      method: 'GET',
      url: '/api/me/communications/whatsapp/channel',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
        impersonation: {
          active: true,
          targetAccountId: fixture.accountId,
          targetBarberiaId: fixture.barberiaId,
          targetOwnerUserId: fixture.ownerId,
        },
      }),
    });

    assert.equal(statusResponse.statusCode, 200);
    const statusBody = statusResponse.json() as { channel: { id: string } | null };
    assert.equal(statusBody.channel?.id, created.id);

    const disconnectResponse = await app.inject({
      method: 'POST',
      url: '/api/me/communications/whatsapp/channel/disconnect',
      headers: authHeader(app, {
        id: fixture.superadminId,
        email: fixture.superadminEmail,
        platformRole: 'SUPERADMIN',
        impersonation: {
          active: true,
          targetAccountId: fixture.accountId,
          targetBarberiaId: fixture.barberiaId,
          targetOwnerUserId: fixture.ownerId,
        },
      }),
      payload: { reason: 'Revocación de prueba' },
    });

    assert.equal(disconnectResponse.statusCode, 200);
    const refreshed = await prisma.whatsAppChannel.findUniqueOrThrow({ where: { id: created.id } });
    assert.equal(refreshed.status, 'DESCONECTADO');
    assert.equal(refreshed.lastError, 'Revocación de prueba');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('ACCOUNT activo envía mensaje de prueba usando su phoneNumberId sin fallback a PLATFORM', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  let calledUrl = '';
  let calledBody = '';
  let calledAuthorization = '';

  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      wabaId: 'waba-test-send',
      phoneNumberId: 'phone-test-send-123',
      displayPhoneNumber: '+54 9 11 5000-0001',
      verifiedName: 'Salon test send',
      connectedAt: new Date(),
    },
  });

  await prisma.systemSecret.create({
    data: {
      key: 'whatsapp.access_token',
      environment: `whatsapp-channel:${channel.id}`,
      category: 'communications',
      encryptedValue: 'ZW5jcnlwdGVk',
      iv: 'aXY=',
      authTag: 'dGFn',
      algorithm: 'aes-256-gcm',
      lastFour: '9999',
    },
  });

  const realGetSecret = secretService.getSecret;
  secretService.getSecret = async () => 'account-token-9999';

  globalThis.fetch = (async (input, init) => {
    calledUrl = String(input);
    calledBody = String(init?.body ?? '');
    calledAuthorization = String((init?.headers as Record<string, string> | undefined)?.Authorization ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.account-test-1' }],
      contacts: [{ wa_id: '5491111111111' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/me/communications/whatsapp/test',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: {
        to: '+5491111111111',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.match(calledUrl, /phone-test-send-123\/messages/);
    assert.match(calledAuthorization, /^Bearer account-token-9999$/);
    assert.match(calledBody, /Mensaje de prueba de BarberOS\.Fashion enviado desde el WhatsApp conectado de tu salón\./);

    const body = response.json() as {
      ok: boolean;
      result: { providerMessageId: string | null; usedPlatformFallback: boolean };
      defaults: { defaultMessageUsed: boolean; allowlistEnforced: boolean };
      channel: Record<string, unknown>;
    };
    assert.equal(body.ok, true);
    assert.equal(body.result.providerMessageId, 'wamid.account-test-1');
    assert.equal(body.result.usedPlatformFallback, false);
    assert.equal(body.defaults.defaultMessageUsed, true);
    assert.equal(body.defaults.allowlistEnforced, false);
    assert.equal('accessToken' in body.channel, false);
    assert.equal('phoneNumberId' in body.channel, false);

    const institutionalAuditCount = await prisma.technicalAuditLog.count({
      where: {
        action: {
          startsWith: 'INSTITUTIONAL_WHATSAPP_BOT_',
        },
      },
    });
    assert.equal(institutionalAuditCount, 0);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('ACCOUNT inactivo falla controladamente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'DESCONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      phoneNumberId: 'phone-inactive',
    },
  });

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/me/communications/whatsapp/test',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: { to: '+5491111111111' },
    });

    assert.equal(response.statusCode, 409);
    assert.equal(response.json().code, 'WHATSAPP_ACCOUNT_CHANNEL_INACTIVE');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('ACCOUNT sin token/config falla controladamente y no usa PLATFORM como fallback', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      phoneNumberId: 'phone-missing-token',
    },
  });

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      phoneNumberId: 'phone-platform-available',
      wabaId: 'waba-platform-available',
    },
  });

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/me/communications/whatsapp/test',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: { to: '+5491111111111' },
    });

    assert.equal(response.statusCode, 409);
    assert.equal(response.json().code, 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS');
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner no puede usar el canal ACCOUNT de otro tenant', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      phoneNumberId: 'phone-owner-1-only',
    },
  });

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/me/communications/whatsapp/test',
      headers: authHeader(app, {
        id: fixture.otherOwnerId,
        email: fixture.otherOwnerEmail,
        barberiaId: fixture.otherBarberiaId,
      }),
      payload: { to: '+5491111111111' },
    });

    assert.equal(response.statusCode, 409);
    assert.equal(response.json().code, 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED');
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner sólo ve threads inbox de su tenant y de canales ACCOUNT/TENANT_BOOKING', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  const ownInbox = await createInboxThread({
    accountId: fixture.accountId,
    barberiaId: fixture.barberiaId,
    clienteId: fixture.clienteId,
    displayName: 'Cliente Propio Inbox',
    phoneNumberId: 'phone-inbox-own-1',
    participantPhone: '+5491110000001',
    textBody: 'Hola desde mi salón',
  });

  await createInboxThread({
    accountId: fixture.otherAccountId,
    barberiaId: fixture.otherBarberiaId,
    displayName: 'Cliente Otro Tenant',
    phoneNumberId: 'phone-inbox-other-1',
    participantPhone: '+5491110000002',
    textBody: 'Hola desde otro salón',
  });

  const platformChannel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      phoneNumberId: 'phone-platform-filter-1',
      wabaId: 'waba-platform-filter-1',
      connectedAt: new Date(),
    },
  });

  await prisma.conversationThread.create({
    data: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      whatsappChannelId: platformChannel.id,
      externalContactKey: `wa:${platformChannel.id}:5491110000003`,
      externalContactId: '5491110000003',
      displayName: 'Thread Plataforma',
      participantPhone: '+5491110000003',
      participantNormalizedPhone: '5491110000003',
      participantKind: 'CLIENTE',
      resolutionStatus: 'RESOLVED',
      cuentaId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: ownInbox.sucursalId,
      lastInboundAt: new Date(),
      lastMessageAt: new Date(),
    },
  });

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/me/communications/whatsapp/inbox/threads',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      items: Array<{ id: string; displayName: string | null }>;
      pagination: { total: number };
    };

    assert.equal(body.pagination.total, 1);
    assert.deepEqual(body.items.map((item) => item.id), [ownInbox.thread.id]);
    assert.equal(body.items[0]?.displayName, 'Cliente Propio Inbox');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('owner responde desde inbox usando el canal ACCOUNT del thread y persiste outbound', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let calledUrl = '';
  let calledBody = '';
  let calledAuthorization = '';

  const inbox = await createInboxThread({
    accountId: fixture.accountId,
    barberiaId: fixture.barberiaId,
    clienteId: fixture.clienteId,
    displayName: 'Cliente Manual Inbox',
    phoneNumberId: 'phone-inbox-send-1',
    participantPhone: '+5491110000004',
    textBody: 'Necesito hablar con el salón',
  });

  await prisma.systemSecret.create({
    data: {
      key: 'whatsapp.access_token',
      environment: `whatsapp-channel:${inbox.channel.id}`,
      category: 'communications',
      encryptedValue: 'ZW5jcnlwdGVk',
      iv: 'aXY=',
      authTag: 'dGFn',
      algorithm: 'aes-256-gcm',
      lastFour: '1234',
    },
  });

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      phoneNumberId: 'phone-platform-should-not-send',
      wabaId: 'waba-platform-should-not-send',
      connectedAt: new Date(),
    },
  });

  secretService.getSecret = async () => 'account-token-inbox-1234';
  globalThis.fetch = (async (input, init) => {
    calledUrl = String(input);
    calledBody = String(init?.body ?? '');
    calledAuthorization = String((init?.headers as Record<string, string> | undefined)?.Authorization ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.inbox-outbound-1' }],
      contacts: [{ wa_id: '5491110000004' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/me/communications/whatsapp/inbox/threads/${inbox.thread.id}/messages`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: {
        text: 'Te respondemos por acá. ¿Preferís reprogramar o cancelar?',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.match(calledUrl, /phone-inbox-send-1\/messages/);
    assert.doesNotMatch(calledUrl, /phone-platform-should-not-send/);
    assert.match(calledAuthorization, /^Bearer account-token-inbox-1234$/);
    assert.match(calledBody, /Te respondemos por acá\. ¿Preferís reprogramar o cancelar\?/);

    const outboundMessages = await prisma.conversationMessage.findMany({
      where: {
        threadId: inbox.thread.id,
        direction: 'OUTBOUND',
      },
      orderBy: { createdAt: 'asc' },
      select: {
        textBody: true,
        actorKind: true,
        externalMessageId: true,
      },
    });

    assert.equal(outboundMessages.length, 1);
    assert.equal(outboundMessages[0]?.textBody, 'Te respondemos por acá. ¿Preferís reprogramar o cancelar?');
    assert.equal(outboundMessages[0]?.actorKind, 'OWNER');
    assert.equal(outboundMessages[0]?.externalMessageId, 'wamid.inbox-outbound-1');
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('thread con sucursal nula sigue visible en inbox si la solicitud WhatsApp asociada pertenece a la sucursal activa', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      phoneNumberId: 'phone-null-branch-thread',
      wabaId: 'waba-null-branch-thread',
      connectedAt: new Date(),
    },
  });

  const thread = await prisma.conversationThread.create({
    data: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      whatsappChannelId: channel.id,
      externalContactKey: `wa:${channel.id}:5491199990001`,
      externalContactId: '5491199990001',
      displayName: 'Gregorio Moreno',
      participantPhone: '+5491199990001',
      participantNormalizedPhone: '5491199990001',
      participantKind: 'CLIENTE',
      resolutionStatus: 'RESOLVED',
      clienteId: fixture.clienteId,
      cuentaId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: null,
      lastInboundAt: new Date('2026-07-03T11:00:00.000Z'),
      lastMessageAt: new Date('2026-07-03T11:00:00.000Z'),
    },
  });

  await prisma.conversationMessage.create({
    data: {
      threadId: thread.id,
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      direction: 'INBOUND',
      kind: 'TEXT',
      textBody: 'Hola, quiero confirmar mi turno',
      actorKind: 'CLIENTE',
      clienteId: fixture.clienteId,
      cuentaId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: null,
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-07-03T09:30:00.000Z'),
      horaInicio: '09:30',
      horaFin: '10:00',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  const request = await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      barberId: fixture.barberoId,
      serviceId: fixture.servicioId,
      customerId: fixture.clienteId,
      customerName: 'Gregorio Moreno',
      customerPhone: '+5491199990001',
      requestedStartsAt: new Date('2026-07-03T09:30:00.000Z'),
      requestedEndsAt: new Date('2026-07-03T10:00:00.000Z'),
      status: 'APPROVED',
      source: 'WHATSAPP',
      whatsappThreadId: thread.id,
      whatsappHandoffStatus: 'RECEIVED',
      approvedTurnoId: turno.id,
    },
  });

  await prisma.whatsAppBookingSession.create({
    data: {
      threadId: thread.id,
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      whatsappChannelId: channel.id,
      customerName: 'Gregorio Moreno',
      customerPhone: '+5491199990001',
      state: 'BOOKING_CREATED',
      selectedSucursalId: fixture.sucursalId,
      createdPublicBookingRequestId: request.id,
      createdTurnoId: turno.id,
    },
  });

  try {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/me/communications/whatsapp/inbox/threads',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
    });

    assert.equal(listResponse.statusCode, 200);
    const listBody = listResponse.json() as {
      items: Array<{ id: string }>;
    };
    assert.ok(listBody.items.some((item) => item.id === thread.id));

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/me/communications/whatsapp/inbox/threads/${thread.id}`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
    });

    assert.equal(detailResponse.statusCode, 200);
    const detailBody = detailResponse.json() as {
      context: {
        request: { id: string; status: string; sucursal: { id: string } } | null;
        turno: { id: string } | null;
        sucursal: { id: string; nombre: string } | null;
      };
    };
    assert.equal(detailBody.context.request?.id, request.id);
    assert.equal(detailBody.context.request?.status, 'APPROVED');
    assert.equal(detailBody.context.request?.sucursal.id, fixture.sucursalId);
    assert.equal(detailBody.context.turno?.id, turno.id);
    assert.equal(detailBody.context.sucursal?.id, fixture.sucursalId);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('error del provider actualiza lastError del canal ACCOUNT', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;

  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      phoneNumberId: 'phone-provider-fail',
    },
  });

  const realGetSecret = secretService.getSecret;
  secretService.getSecret = async () => 'account-token-provider-fail';

  globalThis.fetch = (async () => {
    return new Response(JSON.stringify({
      error: { message: 'Meta provider failure' },
    }), { status: 400, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/me/communications/whatsapp/test',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: { to: '+5491111111111', message: 'Hola prueba' },
    });

    assert.equal(response.statusCode, 502);
    assert.equal(response.json().code, 'WHATSAPP_ACCOUNT_TEST_SEND_FAILED');

    const refreshed = await prisma.whatsAppChannel.findUniqueOrThrow({ where: { id: channel.id } });
    assert.equal(refreshed.lastError, 'Meta provider failure');
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('appointment_confirmed envía una sola vez desde ACCOUNT activo y luego deduplica', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let calledUrl = '';
  let calledBody = '';
  let fetchCalls = 0;

  const channel = await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-appointment-confirmed',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-appointment';
  globalThis.fetch = (async (input, init) => {
    fetchCalls += 1;
    calledUrl = String(input);
    calledBody = String(init?.body ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.appointment-1' }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const result = await sendAppointmentConfirmedWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });
    const duplicateResult = await sendAppointmentConfirmedWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });

    assert.equal(result.sent, true);
    assert.equal(result.usedPlatformFallback, false);
    assert.equal(result.channelId, channel.id);
    assert.equal(result.providerMessageId, 'wamid.appointment-1');
    assert.equal(duplicateResult.sent, false);
    assert.equal(duplicateResult.skipped, true);
    assert.equal(duplicateResult.reason, 'APPOINTMENT_CONFIRMATION_ALREADY_SENT');
    assert.equal(duplicateResult.providerMessageId, 'wamid.appointment-1');
    assert.match(calledUrl, /phone-appointment-confirmed\/messages/);
    assert.match(calledBody, /confirmamos tu turno/i);
    assert.equal(fetchCalls, 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_CONFIRMATION_SENT'), 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED', 'APPOINTMENT_CONFIRMATION_ALREADY_SENT'), 1);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('appointment_confirmed sin canal ACCOUNT activo no usa PLATFORM', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      phoneNumberId: 'phone-platform-only',
      wabaId: 'waba-platform-only',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const result = await sendAppointmentConfirmedWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });

    assert.equal(result.sent, false);
    assert.equal(result.skipped, true);
    assert.equal(result.reason, 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED');
    assert.equal(result.usedPlatformFallback, false);
    assert.equal(fetchCalled, false);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_CONFIRMATION_SENT'), 0);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('appointment_confirmed con ACCOUNT inactivo o sin credenciales no altera el turno', async () => {
  const fixture = await createFixture();
  const realGetSecret = secretService.getSecret;

  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'DESCONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      phoneNumberId: 'phone-inactive-appointment',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  try {
    const inactiveResult = await sendAppointmentConfirmedWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });
    assert.equal(inactiveResult.sent, false);
    assert.equal(inactiveResult.reason, 'WHATSAPP_ACCOUNT_CHANNEL_INACTIVE');

    await prisma.whatsAppChannel.update({
      where: { id: channel.id },
      data: { status: 'CONECTADO' },
    });
    secretService.getSecret = async () => null;

    const missingCredentialsResult = await sendAppointmentConfirmedWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });
    assert.equal(missingCredentialsResult.sent, false);
    assert.equal(missingCredentialsResult.reason, 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS');

    const persistedTurno = await prisma.turno.findUniqueOrThrow({ where: { id: turno.id } });
    assert.equal(persistedTurno.estado, 'CONFIRMADO');
  } finally {
    secretService.getSecret = realGetSecret;
    await cleanupFixture(fixture);
  }
});

test('appointment_confirmed no duplica ni reemite portal seguro para turnos aprobados desde solicitud pública', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let calledBody = '';
  let fetchCalls = 0;

  await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-portal-appointment',
  });

  const bookingRequest = await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      barberId: fixture.barberoId,
      serviceId: fixture.servicioId,
      customerId: fixture.clienteId,
      customerName: 'Cliente Reserva',
      customerPhone: '+5491112345678',
      contactPhoneNormalized: '+5491112345678',
      requestedStartsAt: new Date('2026-08-20T14:00:00.000Z'),
      requestedEndsAt: new Date('2026-08-20T14:30:00.000Z'),
      status: 'APPROVED',
      source: 'PUBLIC_LANDING',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
      source: 'PUBLIC_LANDING',
    },
  });

  await prisma.publicBookingRequest.update({
    where: { id: bookingRequest.id },
    data: { approvedTurnoId: turno.id },
  });

  secretService.getSecret = async () => 'account-token-portal';
  globalThis.fetch = (async (_input, init) => {
    fetchCalls += 1;
    calledBody = String(init?.body ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.portal-appointment' }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const result = await sendAppointmentConfirmedWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });
    const duplicateResult = await sendAppointmentConfirmedWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });

    assert.equal(result.sent, true);
    assert.equal(result.portalUrlIncluded, true);
    assert.equal(duplicateResult.sent, false);
    assert.equal(duplicateResult.reason, 'APPOINTMENT_CONFIRMATION_ALREADY_SENT');
    assert.match(calledBody, /booking\//i);
    assert.equal(fetchCalls, 1);

    const tokenCount = await prisma.publicBookingAccessToken.count({
      where: { publicBookingRequestId: bookingRequest.id },
    });
    assert.equal(tokenCount, 1);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('appointment_confirmed por email envía branding y evita duplicados', async () => {
  const fixture = await createFixture();

  await prisma.cliente.update({
    where: { id: fixture.clienteId },
    data: { email: 'cliente-confirmado@example.com' },
  });

  const bookingRequest = await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      serviceId: fixture.servicioId,
      customerName: 'Lucia Cliente',
      customerPhone: '5491112345678',
      customerEmail: 'cliente-confirmado@example.com',
      requestedStartsAt: new Date('2026-08-20T14:00:00.000Z'),
      requestedEndsAt: new Date('2026-08-20T14:30:00.000Z'),
      status: 'APPROVED',
      source: 'PUBLIC_LANDING',
      approvedAt: new Date('2026-08-19T18:00:00.000Z'),
    },
  });

  await prisma.landingConfig.create({
    data: {
      barberiaId: fixture.barberiaId,
      enabled: true,
      bookingEnabled: true,
      slug: `landing-email-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      publicEmail: 'turnos-salon@example.com',
      publicPhone: '11 5555-4444',
      address: 'Calle Falsa 123',
      city: 'Buenos Aires',
      province: 'Buenos Aires',
      primaryColor: '#7a4b2a',
    },
  });

  await prisma.accountBranding.update({
    where: { accountId: fixture.accountId },
    data: {
      businessName: 'Salon Norte',
      logoUrl: '/uploads/barberos/logo.png',
      primaryColor: '#7a4b2a',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
      source: 'PUBLIC_LANDING',
    },
  });

  await prisma.publicBookingRequest.update({
    where: { id: bookingRequest.id },
    data: { approvedTurnoId: turno.id },
  });

  const sentEmails: Array<{ to: string; subject: string; html?: string; text?: string; replyTo?: string }> = [];
  setMailSenderForTests(async (input) => {
    sentEmails.push(input);
    return {
      accepted: [input.to],
      rejected: [],
      pending: [],
      response: 'queued',
      envelope: { from: input.from ?? 'turnos@barberos.fashion', to: [input.to] },
      messageId: 'email-confirmed-1',
    } as any;
  });

  try {
    const result = await sendAppointmentConfirmedEmail({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });
    const duplicateResult = await sendAppointmentConfirmedEmail({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });

    assert.equal(result.sent, true);
    assert.equal(result.portalUrlIncluded, true);
    assert.equal(duplicateResult.sent, false);
    assert.equal(duplicateResult.reason, 'APPOINTMENT_CONFIRMATION_ALREADY_SENT');
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0]?.to, 'cliente-confirmado@example.com');
    assert.match(sentEmails[0]?.subject ?? '', /confirmado/i);
    assert.match(sentEmails[0]?.html ?? '', /Gestión de reserva/i);
    assert.match(sentEmails[0]?.html ?? '', /Salon Norte/);
    assert.match(sentEmails[0]?.html ?? '', /20\/08\/2026/);
    assert.match(sentEmails[0]?.html ?? '', /14:00/);
    assert.match(sentEmails[0]?.html ?? '', /Corte clásico/);
    assert.match(sentEmails[0]?.html ?? '', /Barbero Principal/);
    assert.match(sentEmails[0]?.html ?? '', /Ver mi reserva/);
    assert.doesNotMatch(sentEmails[0]?.html ?? '', /app\.barberos\.fashion/);
    assert.doesNotMatch(sentEmails[0]?.html ?? '', /undefined|null/);
    assert.match(sentEmails[0]?.html ?? '', /booking\//i);
    assert.match(sentEmails[0]?.replyTo ?? '', /turnos-salon@example.com/i);
    assert.match(sentEmails[0]?.text ?? '', /Gestión online facilitada por Barberos\.Fashion/i);
    assert.equal(await countAppointmentAudit(turno.id, 'EMAIL_APPOINTMENT_CONFIRMATION_SENT'), 1);
    assert.equal(await countAppointmentAudit(turno.id, 'EMAIL_APPOINTMENT_CONFIRMATION_SKIPPED', 'APPOINTMENT_CONFIRMATION_ALREADY_SENT'), 1);
  } finally {
    setMailSenderForTests(null);
    await cleanupFixture(fixture);
  }
});

test('appointment_cancelled por email envía una sola vez', async () => {
  const fixture = await createFixture();

  await prisma.cliente.update({
    where: { id: fixture.clienteId },
    data: { email: 'cliente-cancelado@example.com' },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CANCELADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  const sentEmails: Array<{ subject: string; text: string }> = [];
  setMailSenderForTests(async (input) => {
    sentEmails.push({ subject: input.subject, text: input.text });
    return {
      accepted: [input.to],
      rejected: [],
      pending: [],
      response: 'queued',
      envelope: { from: input.from ?? 'turnos@barberos.fashion', to: [input.to] },
      messageId: 'email-cancelled-1',
    } as any;
  });

  try {
    const result = await sendAppointmentCancelledEmail({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });
    const duplicateResult = await sendAppointmentCancelledEmail({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });

    assert.equal(result.sent, true);
    assert.equal(duplicateResult.sent, false);
    assert.equal(duplicateResult.reason, 'APPOINTMENT_CANCELLED_ALREADY_SENT');
    assert.equal(sentEmails.length, 1);
    assert.match(sentEmails[0]?.subject ?? '', /cancelado/i);
    assert.match(sentEmails[0]?.text ?? '', /Estado: Cancelado/i);
    assert.equal(await countAppointmentAudit(turno.id, 'EMAIL_APPOINTMENT_CANCELLED_SENT'), 1);
    assert.equal(await countAppointmentAudit(turno.id, 'EMAIL_APPOINTMENT_CANCELLED_SKIPPED', 'APPOINTMENT_CANCELLED_ALREADY_SENT'), 1);
  } finally {
    setMailSenderForTests(null);
    await cleanupFixture(fixture);
  }
});

test('appointment_rescheduled por email usa eventKey para duplicados', async () => {
  const fixture = await createFixture();

  await prisma.cliente.update({
    where: { id: fixture.clienteId },
    data: { email: 'cliente-reprogramado@example.com' },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '16:00',
      horaFin: '16:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  const sentEmails: Array<{ subject: string; text: string }> = [];
  setMailSenderForTests(async (input) => {
    sentEmails.push({ subject: input.subject, text: input.text });
    return {
      accepted: [input.to],
      rejected: [],
      pending: [],
      response: 'queued',
      envelope: { from: input.from ?? 'turnos@barberos.fashion', to: [input.to] },
      messageId: `email-rescheduled-${sentEmails.length + 1}`,
    } as any;
  });

  try {
    const previousState = {
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      sucursalId: fixture.sucursalId,
    };

    const result = await sendAppointmentRescheduledEmail({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      previousState,
    });
    const duplicateResult = await sendAppointmentRescheduledEmail({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      previousState,
    });

    assert.equal(result.sent, true);
    assert.equal(duplicateResult.sent, false);
    assert.equal(duplicateResult.reason, 'APPOINTMENT_RESCHEDULED_ALREADY_SENT');
    assert.equal(sentEmails.length, 1);
    assert.match(sentEmails[0]?.subject ?? '', /reprogramado/i);
    assert.match(sentEmails[0]?.text ?? '', /16:00/i);
    assert.equal(await countAppointmentAudit(turno.id, 'EMAIL_APPOINTMENT_RESCHEDULED_SENT'), 1);
    assert.equal(await countAppointmentAudit(turno.id, 'EMAIL_APPOINTMENT_RESCHEDULED_SKIPPED', 'APPOINTMENT_RESCHEDULED_ALREADY_SENT'), 1);
  } finally {
    setMailSenderForTests(null);
    await cleanupFixture(fixture);
  }
});

test('appointment_confirmed ante error del provider actualiza lastError del canal ACCOUNT', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;

  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      phoneNumberId: 'phone-provider-error-appointment',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-provider-error';
  globalThis.fetch = (async () => new Response(JSON.stringify({
    error: { message: 'Meta provider failure on appointment' },
  }), { status: 400, headers: { 'Content-Type': 'application/json' } })) as typeof globalThis.fetch;

  try {
    await assert.rejects(
      () => sendAppointmentConfirmedWhatsApp({
        turnoId: turno.id,
        barberiaId: fixture.barberiaId,
        cuentaId: fixture.accountId,
        requestedByUserId: fixture.ownerId,
      }),
      /Meta provider failure on appointment/,
    );

    const refreshed = await prisma.whatsAppChannel.findUniqueOrThrow({ where: { id: channel.id } });
    assert.equal(refreshed.lastError, 'Meta provider failure on appointment');
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_CONFIRMATION_SENT'), 0);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('editar un turno ya confirmado no reenvía appointment_confirmed', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let fetchCalls = 0;

  await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-edit-confirmed',
  });

  secretService.getSecret = async () => 'account-token-edit-confirmed';
  globalThis.fetch = (async () => {
    fetchCalls += 1;
    return new Response(JSON.stringify({
      messages: [{ id: `wamid.edit-${fetchCalls}` }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: {
        clienteId: fixture.clienteId,
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        fecha: '2026-08-20',
        horaInicio: '14:00',
        horaFin: '14:30',
        estado: 'CONFIRMADO',
        precioEstimado: 15000,
      },
    });

    assert.equal(createResponse.statusCode, 201);
    const createdTurno = createResponse.json() as { id: string };
    await waitForDetachedWhatsAppHooks();

    const patchResponse = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${createdTurno.id}`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: {
        observaciones: 'Cambio administrativo sin reenviar confirmación',
      },
    });

    assert.equal(patchResponse.statusCode, 200);
    await waitForDetachedWhatsAppHooks();

    assert.equal(fetchCalls, 1);
    assert.equal(await countAppointmentAudit(createdTurno.id, 'WHATSAPP_APPOINTMENT_CONFIRMATION_SENT'), 1);
    assert.equal(await countAppointmentAudit(createdTurno.id, 'WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED', 'APPOINTMENT_CONFIRMATION_ALREADY_SENT'), 0);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cambiar estado a CONFIRMADO una segunda vez no duplica appointment_confirmed', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let confirmationFetchCalls = 0;

  await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-state-confirmed',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'PENDIENTE',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-state-confirmed';
  globalThis.fetch = (async (_input, init) => {
    const body = String(init?.body ?? '');
    if (/confirmamos tu turno/i.test(body)) {
      confirmationFetchCalls += 1;
    }

    return new Response(JSON.stringify({
      messages: [{ id: `wamid.state-${confirmationFetchCalls || 1}` }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const firstConfirm = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}/estado`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: { estado: 'CONFIRMADO' },
    });
    assert.equal(firstConfirm.statusCode, 200);
    await waitForDetachedWhatsAppHooks();

    const cancelResponse = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}/estado`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: { estado: 'CANCELADO' },
    });
    assert.equal(cancelResponse.statusCode, 200);

    const secondConfirm = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}/estado`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: { estado: 'CONFIRMADO' },
    });
    assert.equal(secondConfirm.statusCode, 200);
    await waitForDetachedWhatsAppHooks();

    assert.equal(confirmationFetchCalls, 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_CONFIRMATION_SENT'), 1);
    assert.equal(
      await waitForAppointmentAuditCount(turno.id, 'WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED', 1, 'APPOINTMENT_CONFIRMATION_ALREADY_SENT'),
      1,
    );
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('appointment_cancelled envía una sola vez desde ACCOUNT activo y luego deduplica', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let calledUrl = '';
  let calledBody = '';
  let fetchCalls = 0;

  const channel = await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-appointment-cancelled',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CANCELADO',
      estadoAtencion: 'CANCELADO',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-appointment-cancelled';
  globalThis.fetch = (async (input, init) => {
    fetchCalls += 1;
    calledUrl = String(input);
    calledBody = String(init?.body ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.appointment-cancelled-1' }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const result = await sendAppointmentCancelledWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });
    const duplicateResult = await sendAppointmentCancelledWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });

    assert.equal(result.sent, true);
    assert.equal(result.usedPlatformFallback, false);
    assert.equal(result.channelId, channel.id);
    assert.equal(result.providerMessageId, 'wamid.appointment-cancelled-1');
    assert.equal(duplicateResult.sent, false);
    assert.equal(duplicateResult.skipped, true);
    assert.equal(duplicateResult.reason, 'APPOINTMENT_CANCELLED_ALREADY_SENT');
    assert.equal(duplicateResult.providerMessageId, 'wamid.appointment-cancelled-1');
    assert.match(calledUrl, /phone-appointment-cancelled\/messages/);
    assert.match(calledBody, /fue cancelado/i);
    assert.equal(fetchCalls, 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_CANCELLED_SENT'), 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_CANCELLED_SKIPPED', 'APPOINTMENT_CANCELLED_ALREADY_SENT'), 1);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('appointment_cancelled sin canal ACCOUNT activo no usa PLATFORM', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      phoneNumberId: 'phone-platform-cancelled-only',
      wabaId: 'waba-platform-cancelled-only',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CANCELADO',
      estadoAtencion: 'CANCELADO',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const result = await sendAppointmentCancelledWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
    });

    assert.equal(result.sent, false);
    assert.equal(result.skipped, true);
    assert.equal(result.reason, 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED');
    assert.equal(result.usedPlatformFallback, false);
    assert.equal(fetchCalled, false);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_CANCELLED_SENT'), 0);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('PATCH /api/turnos/:id/estado a CANCELADO dispara appointment_cancelled una sola vez', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let fetchCalls = 0;

  await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-state-cancelled',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-state-cancelled';
  globalThis.fetch = (async () => {
    fetchCalls += 1;
    return new Response(JSON.stringify({
      messages: [{ id: `wamid.state-cancelled-${fetchCalls}` }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const firstCancel = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}/estado`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: { estado: 'CANCELADO' },
    });
    assert.equal(firstCancel.statusCode, 200);
    await waitForDetachedWhatsAppHooks();

    const secondCancel = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}/estado`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: { estado: 'CANCELADO' },
    });
    assert.equal(secondCancel.statusCode, 200);
    await waitForDetachedWhatsAppHooks();

    assert.equal(fetchCalls, 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_CANCELLED_SENT'), 1);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('PATCH /api/turnos/:id a CANCELADO envía appointment_cancelled y un error del provider no rompe la cancelación', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;

  const channel = await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-edit-cancelled',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'PENDIENTE',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-edit-cancelled';
  globalThis.fetch = (async () => new Response(JSON.stringify({
    error: { message: 'Meta cancellation failure' },
  }), { status: 400, headers: { 'Content-Type': 'application/json' } })) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: {
        estado: 'CANCELADO',
        observaciones: 'Cancelado administrativamente',
      },
    });

    assert.equal(response.statusCode, 200);
    await waitForDetachedWhatsAppHooks();
    await waitForAppointmentAuditCount(turno.id, 'WHATSAPP_APPOINTMENT_CANCELLED_FAILED', 1);

    const persistedTurno = await prisma.turno.findUniqueOrThrow({ where: { id: turno.id } });
    const refreshedChannel = await prisma.whatsAppChannel.findUniqueOrThrow({ where: { id: channel.id } });
    assert.equal(persistedTurno.estado, 'CANCELADO');
    assert.equal(refreshedChannel.lastError, 'Meta cancellation failure');
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_CANCELLED_FAILED'), 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_CANCELLED_SENT'), 0);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('appointment_rescheduled envía desde ACCOUNT activo y deduplica por firma del nuevo estado', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let calledBody = '';
  let fetchCalls = 0;

  const channel = await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-appointment-rescheduled',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-22T00:00:00.000Z'),
      horaInicio: '16:00',
      horaFin: '16:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-appointment-rescheduled';
  globalThis.fetch = (async (_input, init) => {
    fetchCalls += 1;
    calledBody = String(init?.body ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.appointment-rescheduled-1' }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const previousState = {
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      sucursalId: fixture.sucursalId,
    };

    const result = await sendAppointmentRescheduledWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      previousState,
    });
    const duplicateResult = await sendAppointmentRescheduledWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      previousState,
    });

    assert.equal(result.sent, true);
    assert.equal(result.usedPlatformFallback, false);
    assert.equal(result.channelId, channel.id);
    assert.equal(result.providerMessageId, 'wamid.appointment-rescheduled-1');
    assert.equal(duplicateResult.sent, false);
    assert.equal(duplicateResult.skipped, true);
    assert.equal(duplicateResult.reason, 'APPOINTMENT_RESCHEDULED_ALREADY_SENT');
    assert.match(calledBody, /fue reprogramado/i);
    assert.match(calledBody, /16:00/);
    assert.equal(fetchCalls, 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_RESCHEDULED_SENT'), 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_RESCHEDULED_SKIPPED', 'APPOINTMENT_RESCHEDULED_ALREADY_SENT'), 1);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('appointment_rescheduled sin cambio operativo real no envía', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-rescheduled-unchanged',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const result = await sendAppointmentRescheduledWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      previousState: {
        fecha: new Date('2026-08-20T00:00:00.000Z'),
        horaInicio: '14:00',
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        sucursalId: fixture.sucursalId,
      },
    });

    assert.equal(result.sent, false);
    assert.equal(result.skipped, true);
    assert.equal(result.reason, 'APPOINTMENT_RESCHEDULED_OPERATIONAL_DATA_UNCHANGED');
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('appointment_rescheduled sin canal ACCOUNT activo no usa PLATFORM', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      phoneNumberId: 'phone-platform-rescheduled-only',
      wabaId: 'waba-platform-rescheduled-only',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-21T00:00:00.000Z'),
      horaInicio: '15:00',
      horaFin: '15:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const result = await sendAppointmentRescheduledWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      previousState: {
        fecha: new Date('2026-08-20T00:00:00.000Z'),
        horaInicio: '14:00',
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        sucursalId: fixture.sucursalId,
      },
    });

    assert.equal(result.sent, false);
    assert.equal(result.reason, 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED');
    assert.equal(result.usedPlatformFallback, false);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('PATCH /api/turnos/:id con cambio operativo confirmado dispara appointment_rescheduled', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let rescheduleFetchCalls = 0;

  await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-edit-rescheduled',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-edit-rescheduled';
  globalThis.fetch = (async (_input, init) => {
    const body = String(init?.body ?? '');
    if (/fue reprogramado/i.test(body)) {
      rescheduleFetchCalls += 1;
    }

    return new Response(JSON.stringify({
      messages: [{ id: `wamid.rescheduled-${rescheduleFetchCalls || 1}` }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: {
        fecha: '2026-08-21',
        horaInicio: '15:00',
        horaFin: '15:30',
      },
    });

    assert.equal(response.statusCode, 200);
    await waitForDetachedWhatsAppHooks();
    assert.equal(await waitForAppointmentAuditCount(turno.id, 'WHATSAPP_APPOINTMENT_RESCHEDULED_SENT', 1), 1);
    assert.equal(rescheduleFetchCalls, 1);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('PATCH /api/turnos/:id con cambio no operativo no dispara appointment_rescheduled', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-edit-non-operational',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-20T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
      }),
      payload: {
        observaciones: 'Cambio interno solamente',
      },
    });

    assert.equal(response.statusCode, 200);
    await waitForDetachedWhatsAppHooks();
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_RESCHEDULED_SENT'), 0);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('appointment_rescheduled permite nuevo envío cuando cambia otra vez la firma y reintenta si sólo hubo FAILED', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let fetchCalls = 0;

  await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-rescheduled-retry',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-22T00:00:00.000Z'),
      horaInicio: '16:00',
      horaFin: '16:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-rescheduled-retry';
  globalThis.fetch = (async () => {
    fetchCalls += 1;
    if (fetchCalls === 1) {
      return new Response(JSON.stringify({ error: { message: 'Meta reschedule failure' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({
      messages: [{ id: `wamid.rescheduled-ok-${fetchCalls}` }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    await assert.rejects(
      () => sendAppointmentRescheduledWhatsApp({
        turnoId: turno.id,
        barberiaId: fixture.barberiaId,
        cuentaId: fixture.accountId,
        requestedByUserId: fixture.ownerId,
        previousState: {
          fecha: new Date('2026-08-20T00:00:00.000Z'),
          horaInicio: '14:00',
          barberoId: fixture.barberoId,
          servicioId: fixture.servicioId,
          sucursalId: fixture.sucursalId,
        },
      }),
      /Meta reschedule failure/,
    );

    const retrySameSignature = await sendAppointmentRescheduledWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      previousState: {
        fecha: new Date('2026-08-20T00:00:00.000Z'),
        horaInicio: '14:00',
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        sucursalId: fixture.sucursalId,
      },
    });

    await prisma.turno.update({
      where: { id: turno.id },
      data: {
        fecha: new Date('2026-08-23T00:00:00.000Z'),
        horaInicio: '17:00',
        horaFin: '17:30',
      },
    });

    const secondSignature = await sendAppointmentRescheduledWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      previousState: {
        fecha: new Date('2026-08-22T00:00:00.000Z'),
        horaInicio: '16:00',
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        sucursalId: fixture.sucursalId,
      },
    });

    assert.equal(retrySameSignature.sent, true);
    assert.equal(secondSignature.sent, true);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_RESCHEDULED_FAILED'), 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_RESCHEDULED_SENT'), 2);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('appointment_reminder_24h envía desde ACCOUNT activo y registra SENT sin fallback a PLATFORM', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let calledUrl = '';
  let calledBody = '';

  const channel = await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-reminder-24h',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-21T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-reminder';
  globalThis.fetch = (async (input, init) => {
    calledUrl = String(input);
    calledBody = String(init?.body ?? '');
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.reminder-24h-1' }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const result = await sendAppointmentReminder24hWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });

    assert.equal(result.sent, true);
    assert.equal(result.channelId, channel.id);
    assert.equal(result.providerMessageId, 'wamid.reminder-24h-1');
    assert.equal(result.usedPlatformFallback, false);
    assert.match(calledUrl, /phone-reminder-24h\/messages/);
    assert.match(calledBody, /te recordamos tu turno/i);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_REMINDER_24H_SENT'), 1);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('appointment_reminder_24h por email envía una sola vez si la reserva fue creada con más de 24h de anticipación', async () => {
  const fixture = await createFixture();

  await prisma.cliente.update({
    where: { id: fixture.clienteId },
    data: { email: 'cliente-reminder@example.com' },
  });

  await prisma.landingConfig.create({
    data: {
      barberiaId: fixture.barberiaId,
      enabled: true,
      bookingEnabled: true,
      slug: `landing-reminder-email-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      publicEmail: 'turnos-reminder@example.com',
    },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-21T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
      createdAt: new Date('2026-08-18T12:00:00.000Z'),
    },
  });

  const sentEmails: Array<{ to: string; subject: string; text: string }> = [];
  setMailSenderForTests(async (input) => {
    sentEmails.push({ to: input.to, subject: input.subject, text: input.text });
    return {
      accepted: [input.to],
      rejected: [],
      pending: [],
      response: 'queued',
      envelope: { from: input.from ?? 'turnos@barberos.fashion', to: [input.to] },
      messageId: 'email-reminder-1',
    } as any;
  });

  try {
    const first = await sendAppointmentReminder24hEmail({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });
    const duplicate = await sendAppointmentReminder24hEmail({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });

    assert.equal(first.sent, true);
    assert.equal(duplicate.sent, false);
    assert.equal(duplicate.reason, 'APPOINTMENT_REMINDER_24H_ALREADY_SENT');
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0]?.to, 'cliente-reminder@example.com');
    assert.match(sentEmails[0]?.subject ?? '', /recordatorio/i);
    assert.match(sentEmails[0]?.text ?? '', /21\/08\/2026 · 14:00/i);
    assert.equal(await countAppointmentAudit(turno.id, 'EMAIL_APPOINTMENT_REMINDER_24H_SENT'), 1);
    assert.equal(await countAppointmentAudit(turno.id, 'EMAIL_APPOINTMENT_REMINDER_24H_SKIPPED', 'APPOINTMENT_REMINDER_24H_ALREADY_SENT'), 1);
  } finally {
    setMailSenderForTests(null);
    await cleanupFixture(fixture);
  }
});

test('appointment_reminder_24h por email no envía si la reserva fue creada con menos de 24h de anticipación', async () => {
  const fixture = await createFixture();

  await prisma.cliente.update({
    where: { id: fixture.clienteId },
    data: { email: 'cliente-reminder-short@example.com' },
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-21T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
      createdAt: new Date('2026-08-20T15:00:00.000Z'),
    },
  });

  let emailCalls = 0;
  setMailSenderForTests(async (input) => {
    emailCalls += 1;
    return {
      accepted: [input.to],
      rejected: [],
      pending: [],
      response: 'queued',
      envelope: { from: input.from ?? 'turnos@barberos.fashion', to: [input.to] },
      messageId: 'email-reminder-should-not-send',
    } as any;
  });

  try {
    const result = await sendAppointmentReminder24hEmail({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });

    assert.equal(result.sent, false);
    assert.equal(result.reason, 'APPOINTMENT_REMINDER_24H_BOOKED_WITHIN_24H');
    assert.equal(emailCalls, 0);
    assert.equal(await countAppointmentAudit(turno.id, 'EMAIL_APPOINTMENT_REMINDER_24H_SKIPPED', 'APPOINTMENT_REMINDER_24H_BOOKED_WITHIN_24H'), 1);
  } finally {
    setMailSenderForTests(null);
    await cleanupFixture(fixture);
  }
});

test('appointment_reminder_24h fuera de ventana o no confirmado no envía', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let fetchCalls = 0;

  await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-reminder-window',
  });

  const [outsideWindowTurno, pendingTurno] = await Promise.all([
    prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: fixture.clienteId,
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        fecha: new Date('2026-08-22T00:00:00.000Z'),
        horaInicio: '18:00',
        horaFin: '18:30',
        estado: 'CONFIRMADO',
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: 15000,
      },
    }),
    prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: fixture.clienteId,
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        fecha: new Date('2026-08-21T00:00:00.000Z'),
        horaInicio: '14:00',
        horaFin: '14:30',
        estado: 'PENDIENTE',
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: 15000,
      },
    }),
  ]);

  secretService.getSecret = async () => 'account-token-reminder-window';
  globalThis.fetch = (async () => {
    fetchCalls += 1;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const outsideResult = await sendAppointmentReminder24hWhatsApp({
      turnoId: outsideWindowTurno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });
    const pendingResult = await sendAppointmentReminder24hWhatsApp({
      turnoId: pendingTurno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });

    assert.equal(outsideResult.sent, false);
    assert.equal(outsideResult.reason, 'APPOINTMENT_REMINDER_24H_OUTSIDE_WINDOW');
    assert.equal(pendingResult.sent, false);
    assert.equal(pendingResult.reason, 'TURNO_NOT_CONFIRMED');
    assert.equal(fetchCalls, 0);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('appointment_reminder_24h sin teléfono o sin ACCOUNT activo no usa PLATFORM', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  let fetchCalls = 0;

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'PLATFORM',
      useCase: 'PLATFORM_COMMERCIAL',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      phoneNumberId: 'phone-platform-reminder',
      wabaId: 'waba-platform-reminder',
    },
  });

  const noPhoneCustomer = await prisma.cliente.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      nombre: 'Sin',
      apellido: 'Telefono',
      telefono: 'telefono-invalido',
    },
  });

  const [noPhoneTurno, noChannelTurno] = await Promise.all([
    prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: noPhoneCustomer.id,
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        fecha: new Date('2026-08-21T00:00:00.000Z'),
        horaInicio: '14:00',
        horaFin: '14:30',
        estado: 'CONFIRMADO',
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: 15000,
      },
    }),
    prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: fixture.clienteId,
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        fecha: new Date('2026-08-21T00:00:00.000Z'),
        horaInicio: '14:00',
        horaFin: '14:30',
        estado: 'CONFIRMADO',
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: 15000,
      },
    }),
  ]);

  globalThis.fetch = (async () => {
    fetchCalls += 1;
    throw new Error('fetch should not be called');
  }) as typeof globalThis.fetch;

  try {
    const noPhoneResult = await sendAppointmentReminder24hWhatsApp({
      turnoId: noPhoneTurno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });
    const noChannelResult = await sendAppointmentReminder24hWhatsApp({
      turnoId: noChannelTurno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });

    assert.equal(noPhoneResult.reason, 'CUSTOMER_PHONE_MISSING');
    assert.equal(noChannelResult.reason, 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED');
    assert.equal(noPhoneResult.usedPlatformFallback, false);
    assert.equal(noChannelResult.usedPlatformFallback, false);
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('appointment_reminder_24h con ACCOUNT inactivo no envía', async () => {
  const fixture = await createFixture();

  const channel = await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-reminder-inactive',
    status: 'DESCONECTADO',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-21T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  try {
    const result = await sendAppointmentReminder24hWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });

    assert.equal(result.sent, false);
    assert.equal(result.reason, 'WHATSAPP_ACCOUNT_CHANNEL_INACTIVE');
    assert.equal(result.channelId, channel.id);
  } finally {
    await cleanupFixture(fixture);
  }
});

test('appointment_reminder_24h registra FAILED, no marca éxito y reintenta si sólo hubo failed', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let fetchCalls = 0;

  const channel = await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-reminder-retry',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-21T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-reminder-retry';
  globalThis.fetch = (async () => {
    fetchCalls += 1;
    if (fetchCalls === 1) {
      return new Response(JSON.stringify({ error: { message: 'Meta reminder failure' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.reminder-retry-ok' }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    await assert.rejects(
      () => sendAppointmentReminder24hWhatsApp({
        turnoId: turno.id,
        barberiaId: fixture.barberiaId,
        cuentaId: fixture.accountId,
        requestedByUserId: fixture.ownerId,
        now: new Date('2026-08-20T14:30:00.000Z'),
      }),
      /Meta reminder failure/,
    );

    const retryResult = await sendAppointmentReminder24hWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });

    const refreshed = await prisma.whatsAppChannel.findUniqueOrThrow({ where: { id: channel.id } });
    assert.equal(retryResult.sent, true);
    assert.equal(retryResult.providerMessageId, 'wamid.reminder-retry-ok');
    assert.equal(refreshed.lastError, null);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_REMINDER_24H_FAILED'), 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_REMINDER_24H_SENT'), 1);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('appointment_reminder_24h con SENT previo no reenvía', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let fetchCalls = 0;

  await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-reminder-dedupe',
  });

  const turno = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: new Date('2026-08-21T00:00:00.000Z'),
      horaInicio: '14:00',
      horaFin: '14:30',
      estado: 'CONFIRMADO',
      estadoAtencion: 'PENDIENTE',
      estadoCobro: 'PENDIENTE',
      precioEstimado: 15000,
    },
  });

  secretService.getSecret = async () => 'account-token-reminder-dedupe';
  globalThis.fetch = (async () => {
    fetchCalls += 1;
    return new Response(JSON.stringify({
      messages: [{ id: 'wamid.reminder-dedupe-1' }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const first = await sendAppointmentReminder24hWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });
    const duplicate = await sendAppointmentReminder24hWhatsApp({
      turnoId: turno.id,
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      requestedByUserId: fixture.ownerId,
      now: new Date('2026-08-20T14:30:00.000Z'),
    });

    assert.equal(first.sent, true);
    assert.equal(duplicate.sent, false);
    assert.equal(duplicate.reason, 'APPOINTMENT_REMINDER_24H_ALREADY_SENT');
    assert.equal(fetchCalls, 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_REMINDER_24H_SENT'), 1);
    assert.equal(await countAppointmentAudit(turno.id, 'WHATSAPP_APPOINTMENT_REMINDER_24H_SKIPPED', 'APPOINTMENT_REMINDER_24H_ALREADY_SENT'), 1);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});

test('runAppointmentReminder24hSweep respeta tenant y ventana 24h', async () => {
  const fixture = await createFixture();
  const previousFetch = globalThis.fetch;
  const realGetSecret = secretService.getSecret;
  let fetchCalls = 0;

  await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: 'META_CLOUD',
      status: 'CONECTADO',
      accountId: fixture.otherAccountId,
      barberiaId: fixture.otherBarberiaId,
      phoneNumberId: 'phone-other-tenant-reminder',
      wabaId: 'waba-other-tenant-reminder',
    },
  });

  const [eligibleTurno, otherTenantTurno, outsideTurno] = await Promise.all([
    prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: fixture.clienteId,
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        fecha: new Date('2026-08-21T00:00:00.000Z'),
        horaInicio: '14:00',
        horaFin: '14:30',
        estado: 'CONFIRMADO',
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: 15000,
      },
    }),
    (async () => {
      const otherSucursal = await prisma.sucursal.findFirstOrThrow({
        where: { barberiaId: fixture.otherBarberiaId },
        select: { id: true },
      });
      const otherCliente = await prisma.cliente.create({
        data: {
          barberiaId: fixture.otherBarberiaId,
          sucursalId: otherSucursal.id,
          nombre: 'Otro',
          apellido: 'Cliente',
          telefono: '+5491110000001',
        },
      });
      const otherServicio = await prisma.servicio.create({
        data: {
          barberiaId: fixture.otherBarberiaId,
          nombre: 'Corte otro tenant',
          categoria: 'Cabello',
          duracionMinutos: 30,
          precio: 12000,
        },
      });
      const otherBarbero = await prisma.barbero.create({
        data: {
          barberiaId: fixture.otherBarberiaId,
          cuentaId: fixture.otherAccountId,
          sucursalId: otherSucursal.id,
          nombre: 'Barbero',
          apellido: 'Otro',
          telefono: '+5491110000002',
          activo: true,
        },
      });

      return prisma.turno.create({
        data: {
          barberiaId: fixture.otherBarberiaId,
          sucursalId: otherSucursal.id,
          clienteId: otherCliente.id,
          barberoId: otherBarbero.id,
          servicioId: otherServicio.id,
          fecha: new Date('2026-08-21T00:00:00.000Z'),
          horaInicio: '14:00',
          horaFin: '14:30',
          estado: 'CONFIRMADO',
          estadoAtencion: 'PENDIENTE',
          estadoCobro: 'PENDIENTE',
          precioEstimado: 12000,
        },
      });
    })(),
    prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: fixture.clienteId,
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        fecha: new Date('2026-08-22T00:00:00.000Z'),
        horaInicio: '18:00',
        horaFin: '18:30',
        estado: 'CONFIRMADO',
        estadoAtencion: 'PENDIENTE',
        estadoCobro: 'PENDIENTE',
        precioEstimado: 15000,
      },
    }),
  ]);

  await createAppointmentTestChannel(fixture, {
    phoneNumberId: 'phone-reminder-sweep-tenant',
  });
  secretService.getSecret = async (_key, environment) => {
    if (environment === 'whatsapp-channel:') {
      return null;
    }

    return 'account-token-reminder-sweep';
  };

  globalThis.fetch = (async () => {
    fetchCalls += 1;
    return new Response(JSON.stringify({
      messages: [{ id: `wamid.reminder-sweep-${fetchCalls}` }],
      contacts: [{ wa_id: '5491112345678' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof globalThis.fetch;

  try {
    const summary = await runAppointmentReminder24hSweep({
      now: new Date('2026-08-20T14:30:00.000Z'),
      requestedByUserId: fixture.ownerId,
    });

    assert.equal(summary.sent, 2);
    assert.equal(summary.candidates, 2);
    assert.equal(summary.failed, 0);
    assert.equal(summary.skipped, 0);
    assert.equal(summary.emailSent, 0);
    assert.equal(summary.emailSkipped, 2);
    assert.equal(fetchCalls, 2);
    assert.equal(summary.results.some((item) => item.turnoId === eligibleTurno.id && item.sent), true);
    assert.equal(summary.results.some((item) => item.turnoId === otherTenantTurno.id && item.sent), true);
    assert.equal(summary.results.every((item) => item.emailReason === 'CUSTOMER_EMAIL_MISSING'), true);
    assert.equal(summary.results.some((item) => item.turnoId === outsideTurno.id), false);
  } finally {
    secretService.getSecret = realGetSecret;
    globalThis.fetch = previousFetch;
    await cleanupFixture(fixture);
  }
});