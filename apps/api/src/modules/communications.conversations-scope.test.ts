import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import { ingestWahaWebhook, ingestWhatsAppWebhook } from '../services/conversation-engine.service';
import { handleAccountWhatsAppBookingAssistantInbound } from '../services/whatsapp-booking-assistant.service';

type Fixture = {
  owner: { id: string; email: string };
  stockUser: { id: string; email: string };
  externalOwner: { id: string; email: string };
  accountId: string;
  barberiaId: string;
  primarySucursalId: string;
  otherSucursalId: string;
  siblingBarberiaId: string;
  externalAccountId: string;
  externalBarberiaId: string;
};

const actions = [
  { path: 'take', expectedMode: 'HUMAN_ACTIVE' },
  { path: 'resolve', expectedMode: 'RESOLVED' },
  { path: 'return-to-bot', expectedMode: 'BOT_ACTIVE' },
] as const;

let app: Awaited<ReturnType<typeof buildServer>>;
let fixture: Fixture;
const originalWahaApiUrl = env.WAHA_API_URL;

function authHeader(input: { id: string; email: string; barberiaId: string }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: 'USER',
    barberiaId: input.barberiaId,
    sucursalId: fixture.primarySucursalId,
  });

  return { authorization: `Bearer ${token}` };
}

async function createFixture(): Promise<Fixture> {
  const suffix = `conversation-scope-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);
  const [owner, stockUser, externalOwner] = await Promise.all([
    prisma.usuario.create({ data: { nombre: 'Owner', apellido: 'Scope', email: `owner-${suffix}@example.com`, passwordHash } }),
    prisma.usuario.create({ data: { nombre: 'Stock', apellido: 'Scope', email: `stock-${suffix}@example.com`, passwordHash } }),
    prisma.usuario.create({ data: { nombre: 'Owner', apellido: 'External', email: `external-${suffix}@example.com`, passwordHash } }),
  ]);

  const [account, externalAccount] = await Promise.all([
    prisma.cuenta.create({
      data: {
        ownerId: owner.id,
        plan: 'PROFESSIONAL',
        businessName: `Cuenta ${suffix}`,
        slug: `scope-${suffix}`,
        countryCode: 'AR',
        branding: { create: { businessName: `Cuenta ${suffix}` } },
      },
    }),
    prisma.cuenta.create({
      data: {
        ownerId: externalOwner.id,
        plan: 'PROFESSIONAL',
        businessName: `Cuenta externa ${suffix}`,
        slug: `scope-external-${suffix}`,
        countryCode: 'AR',
        branding: { create: { businessName: `Cuenta externa ${suffix}` } },
      },
    }),
  ]);

  const [barberia, siblingBarberia, externalBarberia] = await Promise.all([
    prisma.barberia.create({
      data: {
        cuentaId: account.id,
        nombre: `Barbería ${suffix}`,
        pais: 'Argentina',
        sucursales: { create: [{ nombre: 'Principal', activa: true }, { nombre: 'Otra Sucursal', activa: true }] },
      },
    }),
    prisma.barberia.create({
      data: {
        cuentaId: account.id,
        nombre: `Barbería hermana ${suffix}`,
        pais: 'Argentina',
        sucursales: { create: { nombre: 'Sucursal hermana', activa: true } },
      },
    }),
    prisma.barberia.create({
      data: {
        cuentaId: externalAccount.id,
        nombre: `Barbería externa ${suffix}`,
        pais: 'Argentina',
        sucursales: { create: { nombre: 'Sucursal externa', activa: true } },
      },
    }),
  ]);

  const sucursales = await prisma.sucursal.findMany({
    where: { barberiaId: barberia.id },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });

  await prisma.usuarioBarberia.createMany({
    data: [
      { usuarioId: owner.id, barberiaId: barberia.id, rol: 'OWNER' },
      { usuarioId: stockUser.id, barberiaId: barberia.id, rol: 'STOCK' },
      { usuarioId: externalOwner.id, barberiaId: externalBarberia.id, rol: 'OWNER' },
    ],
  });

  return {
    owner: { id: owner.id, email: owner.email },
    stockUser: { id: stockUser.id, email: stockUser.email },
    externalOwner: { id: externalOwner.id, email: externalOwner.email },
    accountId: account.id,
    barberiaId: barberia.id,
    primarySucursalId: sucursales[0]!.id,
    otherSucursalId: sucursales[1]!.id,
    siblingBarberiaId: siblingBarberia.id,
    externalAccountId: externalAccount.id,
    externalBarberiaId: externalBarberia.id,
  };
}

async function cleanupFixture(input: Fixture) {
  const barberiaIds = [input.barberiaId, input.siblingBarberiaId, input.externalBarberiaId];
  const accountIds = [input.accountId, input.externalAccountId];
  const userIds = [input.owner.id, input.stockUser.id, input.externalOwner.id];

  await prisma.appNotification.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  await prisma.whatsAppBookingSession.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  await prisma.conversationMessage.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  await prisma.conversationThread.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  await prisma.whatsAppChannel.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  await prisma.technicalAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  await prisma.barberia.deleteMany({ where: { id: { in: barberiaIds } } });
  await prisma.cuenta.deleteMany({ where: { id: { in: accountIds } } });
  await prisma.usuario.deleteMany({ where: { id: { in: userIds } } });
}

async function createThread(input: { accountId: string; barberiaId: string; sucursalId: string | null; label: string }) {
  return prisma.conversationThread.create({
    data: {
      channel: 'LANDING_ASSISTANT',
      provider: 'INTERNAL',
      externalContactKey: `${input.label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      externalContactId: `contact-${input.label}`,
      displayName: 'Cliente Scope',
      cuentaId: input.accountId,
      barberiaId: input.barberiaId,
      sucursalId: input.sucursalId,
      mode: 'WAITING_USER',
    },
  });
}

async function createAccountBookingConversation(input: {
  provider: 'META_CLOUD' | 'WAHA';
  mode: 'WAITING_USER' | 'HANDOFF_REQUESTED' | 'HUMAN_ACTIVE' | 'RESOLVED';
  sessionState?: 'STARTED' | 'ASKING_SERVICE' | 'HANDED_TO_HUMAN';
}) {
  const suffix = `${input.provider.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const contactId = `549291${Math.floor(1000000 + Math.random() * 8999999)}`;
  const channel = await prisma.whatsAppChannel.create({
    data: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      provider: input.provider,
      status: 'CONECTADO',
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      ...(input.provider === 'META_CLOUD'
        ? { phoneNumberId: `phone-${suffix}`, wabaId: `waba-${suffix}` }
        : { phoneNumberId: `phone-${suffix}`, wahaSessionId: `session-${suffix}` }),
    },
  });
  const externalContactId = input.provider === 'WAHA' ? `${contactId}@c.us` : contactId;
  const thread = await prisma.conversationThread.create({
    data: {
      channel: 'WHATSAPP',
      provider: input.provider,
      whatsappChannelId: channel.id,
      externalContactKey: `whatsapp:${input.provider}:channel:${channel.id}:contact:${externalContactId}`,
      externalContactId,
      participantPhone: contactId,
      displayName: 'Cliente WhatsApp',
      participantKind: 'CLIENTE',
      resolutionStatus: 'UNRESOLVED',
      cuentaId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.primarySucursalId,
      mode: input.mode,
    },
  });
  const session = input.sessionState
    ? await prisma.whatsAppBookingSession.create({
      data: {
        threadId: thread.id,
        accountId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        whatsappChannelId: channel.id,
        customerWaId: contactId,
        customerPhone: contactId,
        customerName: 'Cliente WhatsApp',
        state: input.sessionState,
        selectedSucursalId: input.sessionState === 'ASKING_SERVICE' ? fixture.primarySucursalId : null,
      },
    })
    : null;

  return { channel, thread, session, contactId, externalContactId };
}

async function ingestPausedInbound(input: Awaited<ReturnType<typeof createAccountBookingConversation>>, text: string) {
  if (input.channel.provider === 'META_CLOUD') {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: {
        metadata: { phone_number_id: input.channel.phoneNumberId },
        contacts: [{ wa_id: input.contactId, profile: { name: 'Cliente WhatsApp' } }],
        messages: [{ id: `wamid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, from: input.contactId, timestamp: String(Math.floor(Date.now() / 1000)), text: { body: text } }],
      } }] }],
    };
    await ingestWhatsAppWebhook({ rawBody: JSON.stringify(payload), payload, signatureValidated: true });
    return;
  }

  const payload = {
    event: 'message',
    session: input.channel.wahaSessionId,
    payload: {
      id: `waha-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      from: input.externalContactId,
      body: text,
      fromMe: false,
      timestamp: Math.floor(Date.now() / 1000),
    },
  };
  await ingestWahaWebhook({ rawBody: JSON.stringify(payload), payload });
}

async function effects(threadId: string) {
  const [thread, messages, audits] = await Promise.all([
    prisma.conversationThread.findUniqueOrThrow({
      where: { id: threadId },
      select: {
        mode: true,
        assignedToUserId: true,
        handoffReason: true,
        botPausedAt: true,
        humanTakenAt: true,
        resolvedAt: true,
        lastMessageAt: true,
      },
    }),
    prisma.conversationMessage.count({ where: { threadId } }),
    prisma.technicalAuditLog.count({ where: { entityType: 'ConversationThread', entityId: threadId } }),
  ]);

  return { thread, messages, audits };
}

async function mutate(path: (typeof actions)[number]['path'], threadId: string, headers: Record<string, string>) {
  return app.inject({ method: 'POST', url: `/api/me/conversations/${threadId}/${path}`, headers });
}

before(async () => {
  env.WAHA_API_URL = 'http://waha.local:3000';
  app = await buildServer();
  await app.ready();
  fixture = await createFixture();
});

after(async () => {
  env.WAHA_API_URL = originalWahaApiUrl;
  await cleanupFixture(fixture);
  await app.close();
});

test('take, resolve y return-to-bot rechazan otra cuenta sin efectos y sin filtrar el recurso', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.externalAccountId,
      barberiaId: fixture.externalBarberiaId,
      sucursalId: null,
      label: `external-${action.path}`,
    });
    const beforeEffects = await effects(thread.id);
    const response = await mutate(action.path, thread.id, headers);

    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.json(), { message: 'No encontramos la conversación solicitada.' });
    assert.deepEqual(await effects(thread.id), beforeEffects);
  }
});

test('take, resolve y return-to-bot rechazan otra barbería de la misma cuenta sin efectos', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.accountId,
      barberiaId: fixture.siblingBarberiaId,
      sucursalId: null,
      label: `sibling-${action.path}`,
    });
    const beforeEffects = await effects(thread.id);
    const response = await mutate(action.path, thread.id, headers);

    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.json(), { message: 'No encontramos la conversación solicitada.' });
    assert.deepEqual(await effects(thread.id), beforeEffects);
  }
});

test('las tres acciones preservan el contrato de éxito para threads de la misma barbería', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.primarySucursalId,
      label: `same-${action.path}`,
    });
    const response = await mutate(action.path, thread.id, headers);
    const body = response.json() as { thread: { id: string; mode: string } };

    assert.equal(response.statusCode, 200);
    assert.deepEqual(Object.keys(body), ['thread']);
    assert.equal(body.thread.id, thread.id);
    assert.equal(body.thread.mode, action.expectedMode);
  }
});

test('las tres acciones permiten threads de la misma barbería sin Sucursal', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: null,
      label: `no-branch-${action.path}`,
    });
    const response = await mutate(action.path, thread.id, headers);

    assert.equal(response.statusCode, 200);
    assert.equal((response.json() as { thread: { mode: string } }).thread.mode, action.expectedMode);
  }
});

test('las tres acciones no crean una restricción por otra Sucursal de la misma barbería', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.otherSucursalId,
      label: `other-branch-${action.path}`,
    });
    const response = await mutate(action.path, thread.id, headers);

    assert.equal(response.statusCode, 200);
    assert.equal((response.json() as { thread: { mode: string } }).thread.mode, action.expectedMode);
  }
});

test('un usuario sin permiso no puede mutar y no provoca efectos', async () => {
  const headers = authHeader({ ...fixture.stockUser, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.primarySucursalId,
      label: `forbidden-${action.path}`,
    });
    const beforeEffects = await effects(thread.id);
    const response = await mutate(action.path, thread.id, headers);

    assert.equal(response.statusCode, 403);
    assert.deepEqual(response.json(), {
      error: 'REQUEST_ERROR',
      message: 'No tienes permisos para acceder a este recurso.',
    });
    assert.deepEqual(await effects(thread.id), beforeEffects);
  }
});

test('la respuesta de thread ajeno y la de un ID inexistente son indistinguibles', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });
  const externalThread = await createThread({
    accountId: fixture.externalAccountId,
    barberiaId: fixture.externalBarberiaId,
    sucursalId: null,
    label: 'leak-check',
  });

  const [externalResponse, missingResponse] = await Promise.all([
    mutate('take', externalThread.id, headers),
    mutate('take', 'clxxxxxxxxxxxxxxxxxxxxxxxxx', headers),
  ]);

  assert.equal(externalResponse.statusCode, 404);
  assert.equal(missingResponse.statusCode, 404);
  assert.deepEqual(externalResponse.json(), missingResponse.json());
});

test('el modo del inbox silencia el asistente ACCOUNT y conserva cada inbound para Meta y WAHA', async () => {
  const originalFetch = globalThis.fetch;
  let providerFetchCalls = 0;
  globalThis.fetch = (async () => {
    providerFetchCalls += 1;
    throw new Error('El bot pausado no debe invocar un proveedor.');
  }) as typeof globalThis.fetch;

  try {
    for (const provider of ['META_CLOUD', 'WAHA'] as const) {
      for (const mode of ['HANDOFF_REQUESTED', 'HUMAN_ACTIVE'] as const) {
        const conversation = await createAccountBookingConversation({ provider, mode, sessionState: 'ASKING_SERVICE' });
        const beforeOutbound = await prisma.conversationMessage.count({ where: { threadId: conversation.thread.id, direction: 'OUTBOUND' } });
        await ingestPausedInbound(conversation, `mensaje-${provider}-${mode}`);

        const [inbound, outbound, session] = await Promise.all([
          prisma.conversationMessage.count({ where: { threadId: conversation.thread.id, direction: 'INBOUND', textBody: `mensaje-${provider}-${mode}` } }),
          prisma.conversationMessage.count({ where: { threadId: conversation.thread.id, direction: 'OUTBOUND' } }),
          prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: conversation.thread.id } }),
        ]);
        assert.equal(inbound, 1, `${provider} debe persistir el inbound mientras el bot está pausado`);
        assert.equal(outbound, beforeOutbound, `${provider} no debe persistir una respuesta automática`);
        assert.equal(session.state, 'ASKING_SERVICE', `${provider} conserva el paso reanudable de reserva`);
      }
    }
    assert.equal(providerFetchCalls, 0, 'Meta y WAHA no deben recibir un envío mientras el modo del thread pausa el bot');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('take, respuesta humana y resolve mantienen silenciado el bot; return-to-bot restaura un paso seguro una sola vez', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });
  const conversation = await createAccountBookingConversation({ provider: 'META_CLOUD', mode: 'WAITING_USER', sessionState: 'ASKING_SERVICE' });

  const take = await mutate('take', conversation.thread.id, headers);
  assert.equal(take.statusCode, 200);
  await ingestPausedInbound(conversation, 'después de take');
  assert.equal(await prisma.conversationMessage.count({ where: { threadId: conversation.thread.id, direction: 'OUTBOUND' } }), 0);

  await prisma.conversationThread.update({ where: { id: conversation.thread.id }, data: { mode: 'HUMAN_ACTIVE' } });
  await ingestPausedInbound(conversation, 'después de respuesta humana');
  assert.equal(await prisma.conversationMessage.count({ where: { threadId: conversation.thread.id, direction: 'OUTBOUND' } }), 0);

  const resolved = await mutate('resolve', conversation.thread.id, headers);
  assert.equal(resolved.statusCode, 200);
  await ingestPausedInbound(conversation, 'después de resolve');
  assert.equal(await prisma.conversationMessage.count({ where: { threadId: conversation.thread.id, direction: 'OUTBOUND' } }), 0);

  const returned = await mutate('return-to-bot', conversation.thread.id, headers);
  assert.equal(returned.statusCode, 200);
  const resumed = await handleAccountWhatsAppBookingAssistantInbound({
    whatsappChannelId: conversation.channel.id,
    accountId: fixture.accountId,
    barberiaId: fixture.barberiaId,
    threadId: conversation.thread.id,
    inboundMessageId: `resume-${Date.now()}`,
    phoneNumber: conversation.contactId,
    whatsappContactId: conversation.contactId,
    waId: conversation.contactId,
    displayName: 'Cliente WhatsApp',
    text: '1',
    occurredAt: new Date(),
  });
  assert.ok(resumed.handled && resumed.replyText, 'el siguiente inbound obtiene una sola respuesta del asistente reanudado');
  assert.equal((await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: conversation.thread.id } })).state, 'ASKING_SERVICE');
});

test('handoff del asistente sincroniza thread y sesión, notifica una vez y la sesión legacy sigue silenciando', async () => {
  const conversation = await createAccountBookingConversation({ provider: 'WAHA', mode: 'WAITING_USER', sessionState: 'ASKING_SERVICE' });
  const input = {
    whatsappChannelId: conversation.channel.id,
    accountId: fixture.accountId,
    barberiaId: fixture.barberiaId,
    threadId: conversation.thread.id,
    phoneNumber: conversation.contactId,
    whatsappContactId: conversation.externalContactId,
    waId: null,
    displayName: 'Cliente WhatsApp',
    occurredAt: new Date(),
  };
  const first = await handleAccountWhatsAppBookingAssistantInbound({ ...input, inboundMessageId: `handoff-${Date.now()}`, text: 'hablar con una persona' });
  const second = await handleAccountWhatsAppBookingAssistantInbound({ ...input, inboundMessageId: `handoff-repeat-${Date.now()}`, text: 'hablar con una persona' });
  assert.ok(first.handled);
  assert.ok(second.handled);
  assert.equal(first.replyText, null);
  assert.equal(second.replyText, null);

  const [thread, session, notifications] = await Promise.all([
    prisma.conversationThread.findUniqueOrThrow({ where: { id: conversation.thread.id } }),
    prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: conversation.thread.id } }),
    prisma.appNotification.count({ where: { barberiaId: fixture.barberiaId, entityId: conversation.session!.id } }),
  ]);
  assert.equal(thread.mode, 'HANDOFF_REQUESTED');
  assert.equal(thread.handoffReason, 'CUSTOMER_REQUESTED_HUMAN');
  assert.equal(session.state, 'HANDED_TO_HUMAN');
  assert.equal(notifications, 1);

  await prisma.conversationThread.update({ where: { id: conversation.thread.id }, data: { mode: 'WAITING_USER' } });
  const legacy = await handleAccountWhatsAppBookingAssistantInbound({ ...input, inboundMessageId: `legacy-${Date.now()}`, text: 'hola' });
  assert.ok(legacy.handled);
  assert.equal(legacy.replyText, null, 'HANDED_TO_HUMAN legacy conserva la pausa aun sin depender del modo antiguo');
});
