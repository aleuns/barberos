import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { handleAccountWhatsAppBookingAssistantInbound } from '../services/whatsapp-booking-assistant.service';
import { resetPublicRateLimiterForTests } from '../lib/public-rate-limit';
import { updateLandingAssistantPlatformConfig } from '../services/landing-assistant-config.service';
import { confirmPublicAutoBooking, createPublicBookingHold, createPublicPendingBooking, loadPublicLandingContext } from '../services/public-booking';
import { systemSettingsService } from '../services/system-settings.service';

type Fixture = {
  accountId: string;
  barberiaId: string;
  sucursalId: string;
  ownerId: string;
  ownerEmail: string;
  barberoId: string;
  serviceId: string;
  slug: string;
};

function futureSlot(daysAhead = 10) {
  const value = new Date();
  value.setUTCDate(value.getUTCDate() + daysAhead);
  value.setUTCHours(15, 0, 0, 0);
  return value;
}

async function createFixture(): Promise<Fixture> {
  const suffix = `public-turno-only-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: suffix,
      email: `owner-${suffix}@example.com`,
      passwordHash: await bcrypt.hash('Segura1234!Aa', 10),
    },
  });
  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'MULTI_BRANCH',
      businessName: `Cuenta ${suffix}`,
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
      subscription: {
        create: {
          plan: 'MULTI_BRANCH',
          countryCode: 'AR',
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `subscription-${suffix}`,
        },
      },
    },
  });
  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      sucursales: { create: { nombre: 'Sucursal Principal' } },
      landingConfig: {
        create: {
          enabled: true,
          bookingEnabled: true,
          bookingMode: 'CALENDAR_AUTO',
          bookingConfirmationMode: 'CALENDAR_AUTO',
          bookingWhatsappDestination: 'ASSISTED',
          whatsappAssistantEnabled: true,
          slug: `landing-${suffix}`,
          title: `Landing ${suffix}`,
          publicEmail: `turnos-${suffix}@example.com`,
          assistantConfigJson: { enabled: true },
        },
      },
    },
    include: { sucursales: true, landingConfig: true },
  });
  const sucursalId = barberia.sucursales[0]!.id;
  await prisma.usuarioBarberia.create({ data: { usuarioId: owner.id, barberiaId: barberia.id, rol: 'OWNER' } });
  const [barbero, service] = await Promise.all([
    prisma.barbero.create({
      data: {
        barberiaId: barberia.id,
        sucursalId,
        nombre: 'Lucia',
        apellido: 'Publica',
        telefono: '5491111111112',
        activeForPublicBooking: true,
      },
    }),
    prisma.servicio.create({
      data: {
        barberiaId: barberia.id,
        nombre: 'Corte público',
        categoria: 'Cabello',
        duracionMinutos: 30,
        precio: 12000,
      },
    }),
  ]);
  await prisma.professionalService.create({ data: { barberiaId: barberia.id, professionalId: barbero.id, serviceId: service.id } });
  await prisma.professionalAvailability.createMany({
    data: Array.from({ length: 7 }, (_, dayOfWeek) => ({
      barberiaId: barberia.id,
      professionalId: barbero.id,
      dayOfWeek,
      startTime: '09:00',
      endTime: '18:00',
    })),
  });

  return {
    accountId: account.id,
    barberiaId: barberia.id,
    sucursalId,
    ownerId: owner.id,
    ownerEmail: owner.email,
    barberoId: barbero.id,
    serviceId: service.id,
    slug: barberia.landingConfig!.slug,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.appNotification.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.publicBookingAccessToken.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.publicBookingHold.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.whatsAppBookingSession.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.conversationMessage.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.conversationThread.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.whatsAppChannel.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.venta.deleteMany({ where: { turno: { barberiaId: fixture.barberiaId } } });
  await prisma.turno.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.cliente.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.professionalAvailability.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.professionalService.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.servicio.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barbero.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.landingConfig.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

function ownerAuthHeader(app: Awaited<ReturnType<typeof buildServer>>, fixture: Fixture) {
  return {
    authorization: `Bearer ${app.jwt.sign({
      sub: fixture.ownerId,
      email: fixture.ownerEmail,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      platformRole: 'USER',
    })}`,
  };
}

function bookingPayload(fixture: Fixture, requestedStartsAt: Date) {
  return {
    serviceId: fixture.serviceId,
    sucursalId: fixture.sucursalId,
    barberId: fixture.barberoId,
    requestedStartsAt: requestedStartsAt.toISOString(),
    customerName: 'Camila Turno',
    customerPhone: '2915044843',
    customerEmail: 'camila@example.com',
    acceptsTransactionalNotifications: true,
    acceptsMarketingNotifications: false,
  };
}

type AssistantResponse = {
  conversation: {
    id: string;
    sessionToken: string;
    metadata: { state?: string; visitorPhone?: string | null; visitorEmail?: string | null; booking?: { step?: string } | null; publicTurnoId?: string | null };
  };
  messages: Array<{ direction: string; quickActions: Array<{ id: string; label: string }> }>;
};

function firstBookingAction(response: AssistantResponse) {
  const message = [...response.messages].reverse().find((item) => item.direction === 'OUTBOUND' && item.quickActions.some((action) => action.id !== 'HUMAN'));
  const action = message?.quickActions.find((item) => item.id !== 'HUMAN');
  assert.ok(action, 'Brisa debe ofrecer la próxima acción de reserva.');
  return action.label;
}

test.afterEach(() => {
  resetPublicRateLimiterForTests();
});

test('landing automática confirma Turno, emite token Turno-only y el portal lo cancela', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const startsAt = futureSlot();
    const holdResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.slug}/booking-holds`,
      payload: { serviceId: fixture.serviceId, sucursalId: fixture.sucursalId, barberId: fixture.barberoId, startsAt: startsAt.toISOString() },
    });
    assert.equal(holdResponse.statusCode, 201);
    const holdId = (holdResponse.json() as { hold: { id: string } }).hold.id;

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.slug}/bookings`,
      payload: { ...bookingPayload(fixture, startsAt), holdId },
    });
    assert.equal(response.statusCode, 201);
    const body = response.json() as { turno: { id: string } };
    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: body.turno.id } });
    assert.equal(turno.estado, 'CONFIRMADO');
    assert.equal(turno.source, 'PUBLIC_LANDING');
    const confirmedNotification = await prisma.appNotification.findFirstOrThrow({ where: { entityType: 'Turno', entityId: turno.id } });
    assert.equal(confirmedNotification.status, 'UNREAD');
    assert.equal(confirmedNotification.title, 'Nuevo turno confirmado');
    const confirmedUnreadCount = await app.inject({ method: 'GET', url: '/api/notifications/unread-count', headers: ownerAuthHeader(app, fixture) });
    assert.equal(confirmedUnreadCount.statusCode, 200);
    assert.equal(confirmedUnreadCount.json().total, 1);
    assert.equal(confirmedUnreadCount.json().byArea.appointmentRequests, 1);
    assert.deepEqual(confirmedUnreadCount.json().appointmentTurnos, { pending: 0, confirmed: 1 });

    const token = await prisma.publicBookingAccessToken.findFirstOrThrow({ where: { turnoId: turno.id } });
    assert.equal(token.turnoId, turno.id);
    assert.deepEqual(Object.keys(token).filter((key) => key.endsWith('RequestId')), []);

    const rawToken = await prisma.$transaction((tx) => import('../services/public-booking-access').then(({ issuePublicBookingCustomerPortalToken }) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: fixture.barberiaId,
      turnoId: turno.id,
    })));
    const portalResponse = await app.inject({ method: 'GET', url: `/api/public/booking-access/${rawToken.rawToken}` });
    assert.equal(portalResponse.statusCode, 200);
    assert.equal(portalResponse.json().booking.turnoId, turno.id);
    assert.equal((await app.inject({ method: 'POST', url: `/api/public/booking-access/${rawToken.rawToken}/confirm` })).statusCode, 409);
    assert.equal((await app.inject({ method: 'POST', url: `/api/public/booking-access/${rawToken.rawToken}/cancel` })).statusCode, 200);
    assert.equal((await prisma.turno.findUniqueOrThrow({ where: { id: turno.id } })).estado, 'CANCELADO');
  } finally {
    await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
    await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
    await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
    await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
    // buildServer shares the Prisma singleton with this serial test file; the
    // suite-level shutdown owns that connection.
  }
});

test('landing con aprobación crea Turno pendiente y notificación que abre Agenda', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await prisma.landingConfig.update({ where: { barberiaId: fixture.barberiaId }, data: { bookingMode: 'CALENDAR_REQUEST', bookingConfirmationMode: 'CALENDAR_REQUEST' } });
    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.slug}/bookings`,
      payload: bookingPayload(fixture, futureSlot(11)),
    });
    assert.equal(response.statusCode, 201);
    const turnoId = (response.json() as { turno: { id: string; estado: string } }).turno.id;
    assert.equal((await prisma.turno.findUniqueOrThrow({ where: { id: turnoId } })).estado, 'PENDIENTE');
    const notification = await prisma.appNotification.findFirstOrThrow({ where: { entityType: 'Turno', entityId: turnoId } });
    assert.equal(notification.targetUrl, `/app/turnos?turnoId=${turnoId}`);
    assert.equal(notification.status, 'UNREAD');
    const pendingUnreadCount = await app.inject({ method: 'GET', url: '/api/notifications/unread-count', headers: ownerAuthHeader(app, fixture) });
    assert.equal(pendingUnreadCount.statusCode, 200);
    assert.equal(pendingUnreadCount.json().total, 1);
    assert.equal(pendingUnreadCount.json().byArea.appointmentRequests, 1);
    assert.deepEqual(pendingUnreadCount.json().appointmentTurnos, { pending: 1, confirmed: 0 });

    const agendaResponse = await app.inject({ method: 'GET', url: `/api/turnos?estado=PENDIENTE`, headers: ownerAuthHeader(app, fixture) });
    assert.equal(agendaResponse.statusCode, 200);
    assert.match(agendaResponse.body, new RegExp(turnoId));
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('Brisa conserva conversaciones generales sin Turno y serializa sólo publicTurnoId en reservas', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await updateLandingAssistantPlatformConfig({
      config: { assistantEnabledGlobally: true },
      actorUserId: fixture.ownerId,
    });
    const created = await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations`, payload: {} });
    assert.equal(created.statusCode, 201);
    const initial = created.json() as { conversation: { id: string; sessionToken: string } };
    const general = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations/${initial.conversation.id}/messages`,
      payload: { sessionToken: initial.conversation.sessionToken, text: 'Hola, ¿cuáles son los horarios?' },
    });
    assert.equal(general.statusCode, 200);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);

    const bookingConversation = (await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations`, payload: {} })).json() as AssistantResponse;
    const send = async (text: string) => (await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations/${bookingConversation.conversation.id}/messages`,
      payload: { sessionToken: bookingConversation.conversation.sessionToken, text },
    })).json() as AssistantResponse;

    let response = await send('Reservar turno');
    for (let attempts = 0; response.conversation.metadata.booking?.step !== 'AWAITING_DATE' && attempts < 3; attempts += 1) {
      response = await send(firstBookingAction(response));
    }
    assert.equal(response.conversation.metadata.booking?.step, 'AWAITING_DATE');
    response = await send(futureSlot(12).toISOString().slice(0, 10));
    assert.equal(response.conversation.metadata.booking?.step, 'AWAITING_SLOT');
    response = await send(firstBookingAction(response));
    assert.equal(response.conversation.metadata.booking?.step, 'AWAITING_NAME');
    response = await send('Camila Brisa');
    assert.equal(response.conversation.metadata.booking?.step, 'AWAITING_PHONE');
    response = await send('2915044844');

    const turnoId = response.conversation.metadata.publicTurnoId;
    assert.ok(turnoId);
    assert.equal((await prisma.turno.findUniqueOrThrow({ where: { id: turnoId } })).source, 'PUBLIC_LANDING');
    assert.deepEqual(Object.keys(response.conversation.metadata).filter((key) => key.endsWith('RequestId')), []);
  } finally {
    await systemSettingsService.deleteSetting('landingAssistant.config', 'global', fixture.ownerId);
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('Brisa acepta actionId estable aunque el label enviado haya cambiado', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await updateLandingAssistantPlatformConfig({ config: { assistantEnabledGlobally: true }, actorUserId: fixture.ownerId });
    const created = await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations`, payload: {} });
    assert.equal(created.statusCode, 201);
    const conversation = (created.json() as AssistantResponse).conversation;
    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations/${conversation.id}/messages`,
      payload: {
        sessionToken: conversation.sessionToken,
        text: 'Etiqueta de cliente modificada',
        actionId: 'BOOK',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.ok((response.json() as AssistantResponse).conversation.metadata.booking, 'BOOK debe gobernar la transición aunque el label no coincida');
  } finally {
    await systemSettingsService.deleteSetting('landingAssistant.config', 'global', fixture.ownerId);
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('Brisa deriva gestión de reservas sin revelar ni cancelar por teléfono declarado', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await updateLandingAssistantPlatformConfig({
      config: { assistantEnabledGlobally: true },
      actorUserId: fixture.ownerId,
    });
    const cliente = await prisma.cliente.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Reserva',
        apellido: 'Privada',
        telefono: '2915044843',
      },
    });
    const turno = await prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: cliente.id,
        barberoId: fixture.barberoId,
        servicioId: fixture.serviceId,
        fecha: futureSlot(20),
        horaInicio: '15:00',
        horaFin: '15:30',
        source: 'PUBLIC_LANDING',
        estado: 'CONFIRMADO',
      },
    });
    const created = await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations`, payload: {} });
    assert.equal(created.statusCode, 201);
    const conversation = (created.json() as AssistantResponse).conversation;
    const send = async (text: string) => app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations/${conversation.id}/messages`,
      payload: { sessionToken: conversation.sessionToken, text },
    });

    await send('Cancelar reserva');
    await send('Camila');
    const response = await send('2915044843');
    assert.equal(response.statusCode, 200);

    const thread = await prisma.conversationThread.findUniqueOrThrow({
      where: { id: conversation.id },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    assert.equal(thread.mode, 'HANDOFF_REQUESTED');
    assert.equal((await prisma.turno.findUniqueOrThrow({ where: { id: turno.id } })).estado, 'CONFIRMADO');
    const outboundText = thread.messages
      .filter((message) => message.direction === 'OUTBOUND')
      .map((message) => message.textBody ?? '')
      .join('\n');
    assert.doesNotMatch(outboundText, /Corte público|15:00|Reserva Privada/);
  } finally {
    await systemSettingsService.deleteSetting('landingAssistant.config', 'global', fixture.ownerId);
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('Brisa estabiliza reintentos de handoff y reserva otro turno sin entradas artificiales', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  try {
    await updateLandingAssistantPlatformConfig({ config: { assistantEnabledGlobally: true }, actorUserId: fixture.ownerId });
    const created = await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations`, payload: {} });
    const conversation = (created.json() as AssistantResponse).conversation;
    const send = (text: string) => app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations/${conversation.id}/messages`, payload: { sessionToken: conversation.sessionToken, text } });

    await send('Reservar turno');
    await send('Reservar otro turno');
    let thread = await prisma.conversationThread.findUniqueOrThrow({ where: { id: conversation.id }, include: { messages: true } });
    const inboundTexts = thread.messages.filter((message) => message.direction === 'INBOUND').map((message) => message.textBody);
    assert.equal(inboundTexts.filter((text) => text === 'Reservar otro turno').length, 1);
    assert.equal(inboundTexts.filter((text) => text === 'Reservar turno').length, 1);

    await send('Hablar con el salón');
    await send('__KEEPALIVE__');
    await send('Camila');
    const invalid = await send('teléfono inválido');
    assert.equal(invalid.statusCode, 200);
    thread = await prisma.conversationThread.findUniqueOrThrow({ where: { id: conversation.id }, include: { messages: true } });
    const metadata = thread.metadataJson as { state?: string; visitorPhone?: string | null };
    assert.equal(metadata.state, 'AWAITING_PHONE');
    assert.equal(metadata.visitorPhone ?? null, null);
    assert.equal(thread.mode, 'BOT_ACTIVE');
    assert.equal(await prisma.appNotification.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(thread.messages.filter((message) => message.textBody === '__KEEPALIVE__').length, 0);
    assert.ok(thread.messages.some((message) => message.direction === 'OUTBOUND' && /teléfono válido/i.test(message.textBody ?? '')));

    await send('2915044843');
    thread = await prisma.conversationThread.findUniqueOrThrow({ where: { id: conversation.id }, include: { messages: true } });
    assert.equal(thread.mode, 'HANDOFF_REQUESTED');
    assert.ok(thread.participantNormalizedPhone, 'debe persistirse un teléfono normalizado al completar el handoff');
    assert.equal(await prisma.appNotification.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    await systemSettingsService.deleteSetting('landingAssistant.config', 'global', fixture.ownerId);
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('Brisa confirma el handoff de forma atómica ante fallos de mensaje o notificación', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const confirmationText = 'Perfecto. Te derivé con el salón. En cuanto alguien esté disponible, te responderán por acá.';
  const createConversation = async () => {
    const created = await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations`, payload: {} });
    assert.equal(created.statusCode, 201);
    return (created.json() as AssistantResponse).conversation;
  };
  const handoff = (conversation: AssistantResponse['conversation']) => app.inject({
    method: 'POST',
    url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations/${conversation.id}/handoff`,
    payload: { sessionToken: conversation.sessionToken, visitorName: 'Camila Atómica', visitorPhone: '2915044843' },
  });
  const assertRolledBack = async (conversation: AssistantResponse['conversation']) => {
    const [thread, messages, notifications] = await Promise.all([
      prisma.conversationThread.findUniqueOrThrow({ where: { id: conversation.id } }),
      prisma.conversationMessage.count({ where: { threadId: conversation.id, direction: 'OUTBOUND', textBody: confirmationText } }),
      prisma.appNotification.count({ where: { barberiaId: fixture.barberiaId, entityId: conversation.id } }),
    ]);
    assert.notEqual(thread.mode, 'HANDOFF_REQUESTED');
    assert.equal(messages, 0);
    assert.equal(notifications, 0);
  };

  try {
    await updateLandingAssistantPlatformConfig({ config: { assistantEnabledGlobally: true }, actorUserId: fixture.ownerId });
    const successful = await createConversation();
    const [successResponse, concurrentResponse] = await Promise.all([handoff(successful), handoff(successful)]);
    assert.equal(successResponse.statusCode, 200, 'el contrato HTTP exitoso se conserva');
    assert.equal(concurrentResponse.statusCode, 200);
    assert.equal((await handoff(successful)).statusCode, 200, 'un replay completado conserva el contrato sin nuevos efectos');
    const successfulThread = await prisma.conversationThread.findUniqueOrThrow({ where: { id: successful.id }, include: { messages: true } });
    assert.equal(successfulThread.mode, 'HANDOFF_REQUESTED');
    assert.equal((successfulThread.metadataJson as { state?: string }).state, 'HANDED_OFF');
    assert.equal(successfulThread.messages.filter((message) => message.direction === 'OUTBOUND' && message.textBody === confirmationText).length, 1);
    assert.equal(await prisma.appNotification.count({ where: { barberiaId: fixture.barberiaId, entityId: successful.id } }), 1);

    const messageFailure = await createConversation();
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION landing_handoff_fail_message() RETURNS trigger AS $$ BEGIN IF NEW."textBody" = '${confirmationText.replace(/'/g, "''")}' THEN RAISE EXCEPTION 'forced message failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe('CREATE TRIGGER landing_handoff_fail_message BEFORE INSERT ON "ConversationMessage" FOR EACH ROW EXECUTE FUNCTION landing_handoff_fail_message()');
    try {
      assert.equal((await handoff(messageFailure)).statusCode, 500);
      await assertRolledBack(messageFailure);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS landing_handoff_fail_message ON "ConversationMessage"');
      await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS landing_handoff_fail_message()');
    }

    const notificationFailure = await createConversation();
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION landing_handoff_fail_notification() RETURNS trigger AS $$ BEGIN IF NEW."entityId" = '${notificationFailure.id}' THEN RAISE EXCEPTION 'forced notification failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe('CREATE TRIGGER landing_handoff_fail_notification BEFORE INSERT ON "AppNotification" FOR EACH ROW EXECUTE FUNCTION landing_handoff_fail_notification()');
    try {
      assert.equal((await handoff(notificationFailure)).statusCode, 500);
      await assertRolledBack(notificationFailure);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS landing_handoff_fail_notification ON "AppNotification"');
      await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS landing_handoff_fail_notification()');
    }
  } finally {
    await systemSettingsService.deleteSetting('landingAssistant.config', 'global', fixture.ownerId);
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('WhatsApp general no crea Turno y una sesión de confirmación concreta crea un Turno', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const channel = await prisma.whatsAppChannel.create({ data: { ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', provider: 'META_CLOUD', status: 'CONECTADO', accountId: fixture.accountId, barberiaId: fixture.barberiaId, phoneNumberId: `phone-${Date.now()}`, wabaId: `waba-${Date.now()}` } });
    const generalThread = await prisma.conversationThread.create({ data: { channel: 'WHATSAPP', provider: 'META_CLOUD', whatsappChannelId: channel.id, externalContactKey: `general-${Date.now()}`, externalContactId: '5492915044843', displayName: 'General', participantKind: 'CLIENTE', resolutionStatus: 'UNRESOLVED', barberiaId: fixture.barberiaId, cuentaId: fixture.accountId, sucursalId: fixture.sucursalId } });
    await handleAccountWhatsAppBookingAssistantInbound({ whatsappChannelId: channel.id, accountId: fixture.accountId, barberiaId: fixture.barberiaId, threadId: generalThread.id, inboundMessageId: `general-${Date.now()}`, phoneNumber: '2915044843', whatsappContactId: '5492915044843', waId: '5492915044843', displayName: 'General', text: 'hola', occurredAt: new Date() });
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);

    const bookingThread = await prisma.conversationThread.create({ data: { channel: 'WHATSAPP', provider: 'META_CLOUD', whatsappChannelId: channel.id, externalContactKey: `booking-${Date.now()}`, externalContactId: '5492915044844', displayName: 'Camila', participantKind: 'CLIENTE', resolutionStatus: 'UNRESOLVED', barberiaId: fixture.barberiaId, cuentaId: fixture.accountId, sucursalId: fixture.sucursalId } });
    const startsAt = futureSlot(13);
    await prisma.whatsAppBookingSession.create({ data: { threadId: bookingThread.id, accountId: fixture.accountId, barberiaId: fixture.barberiaId, whatsappChannelId: channel.id, customerWaId: '5492915044844', customerPhone: '2915044844', customerName: 'Camila WhatsApp', state: 'ASKING_CONFIRMATION', selectedSucursalId: fixture.sucursalId, selectedServiceId: fixture.serviceId, selectedProfessionalId: fixture.barberoId, selectedSlotStart: startsAt, selectedSlotEnd: new Date(startsAt.getTime() + 30 * 60_000), metadataJson: { confirmationStage: 'ASKING_CONFIRMATION' } } });
    const metaInboundId = `meta-booking-${Date.now()}`;
    await handleAccountWhatsAppBookingAssistantInbound({ whatsappChannelId: channel.id, accountId: fixture.accountId, barberiaId: fixture.barberiaId, threadId: bookingThread.id, inboundMessageId: metaInboundId, phoneNumber: '2915044844', whatsappContactId: '5492915044844', waId: '5492915044844', displayName: 'Camila WhatsApp', text: 'confirmar', occurredAt: new Date() });
    await handleAccountWhatsAppBookingAssistantInbound({ whatsappChannelId: channel.id, accountId: fixture.accountId, barberiaId: fixture.barberiaId, threadId: bookingThread.id, inboundMessageId: `booking-confirm-${Date.now()}`, phoneNumber: '2915044844', whatsappContactId: '5492915044844', waId: '5492915044844', displayName: 'Camila WhatsApp', text: 'confirmar', occurredAt: new Date() });
    const session = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: bookingThread.id } });
    assert.equal(session.state, 'BOOKING_CREATED');
    assert.ok(session.createdTurnoId);
    assert.equal((await prisma.turno.findUniqueOrThrow({ where: { id: session.createdTurnoId! } })).estado, 'CONFIRMADO');
    assert.equal((await prisma.bookingOperation.findFirstOrThrow({ where: { barberiaId: fixture.barberiaId, operationKey: metaInboundId } })).origin, `WHATSAPP_ACCOUNT:${channel.id}`);

    const wahaChannel = await prisma.whatsAppChannel.create({ data: { ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', provider: 'WAHA', status: 'CONECTADO', accountId: fixture.accountId, barberiaId: fixture.barberiaId, wahaSessionId: `waha-${Date.now()}` } });
    const wahaThread = await prisma.conversationThread.create({ data: { channel: 'WHATSAPP', provider: 'WAHA', whatsappChannelId: wahaChannel.id, externalContactKey: `waha-booking-${Date.now()}`, externalContactId: '5492915044855', displayName: 'Camila WAHA', participantKind: 'CLIENTE', resolutionStatus: 'UNRESOLVED', barberiaId: fixture.barberiaId, cuentaId: fixture.accountId, sucursalId: fixture.sucursalId } });
    const wahaStartsAt = futureSlot(14);
    await prisma.whatsAppBookingSession.create({ data: { threadId: wahaThread.id, accountId: fixture.accountId, barberiaId: fixture.barberiaId, whatsappChannelId: wahaChannel.id, customerWaId: '5492915044855', customerPhone: '2915044855', customerName: 'Camila WAHA', state: 'ASKING_CONFIRMATION', selectedSucursalId: fixture.sucursalId, selectedServiceId: fixture.serviceId, selectedProfessionalId: fixture.barberoId, selectedSlotStart: wahaStartsAt, selectedSlotEnd: new Date(wahaStartsAt.getTime() + 30 * 60_000), metadataJson: { confirmationStage: 'ASKING_CONFIRMATION' } } });
    const wahaInboundId = `waha-event-${Date.now()}`;
    await handleAccountWhatsAppBookingAssistantInbound({ whatsappChannelId: wahaChannel.id, accountId: fixture.accountId, barberiaId: fixture.barberiaId, threadId: wahaThread.id, inboundMessageId: wahaInboundId, phoneNumber: '2915044855', whatsappContactId: '5492915044855', waId: null, displayName: 'Camila WAHA', text: 'confirmar', occurredAt: new Date() });
    const wahaOperation = await prisma.bookingOperation.findFirstOrThrow({ where: { barberiaId: fixture.barberiaId, operationKey: wahaInboundId } });
    assert.equal(wahaOperation.origin, `WHATSAPP_ACCOUNT:${wahaChannel.id}`);
    assert.equal(wahaOperation.status, 'CONFIRMED');

    const managementThread = await prisma.conversationThread.create({ data: { channel: 'WHATSAPP', provider: 'META_CLOUD', whatsappChannelId: channel.id, externalContactKey: `manage-${Date.now()}`, externalContactId: '5492915044844', displayName: 'Camila', participantKind: 'CLIENTE', resolutionStatus: 'UNRESOLVED', barberiaId: fixture.barberiaId, cuentaId: fixture.accountId, sucursalId: fixture.sucursalId } });
    const managementInput = {
      whatsappChannelId: channel.id,
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      threadId: managementThread.id,
      phoneNumber: '2915044844',
      whatsappContactId: '5492915044844',
      waId: '5492915044844',
      displayName: 'Camila WhatsApp',
      occurredAt: new Date(),
    };
    await handleAccountWhatsAppBookingAssistantInbound({ ...managementInput, inboundMessageId: `manage-${Date.now()}`, text: 'reservar' });
    await handleAccountWhatsAppBookingAssistantInbound({ ...managementInput, inboundMessageId: `manage-cancel-${Date.now()}`, text: 'cancelar' });
    await handleAccountWhatsAppBookingAssistantInbound({ ...managementInput, inboundMessageId: `manage-confirm-${Date.now()}`, text: 'confirmar' });
    assert.equal((await prisma.turno.findUniqueOrThrow({ where: { id: session.createdTurnoId! } })).estado, 'CANCELADO');

    const originalStartsAt = futureSlot(16);
    const originalTurno = await prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: (await prisma.turno.findUniqueOrThrow({ where: { id: session.createdTurnoId! } })).clienteId,
        barberoId: fixture.barberoId,
        servicioId: fixture.serviceId,
        fecha: originalStartsAt,
        horaInicio: '15:00',
        horaFin: '15:30',
        source: 'PUBLIC_LANDING',
        estado: 'CONFIRMADO',
      },
    });
    const replacementStartsAt = futureSlot(17);
    const changeThread = await prisma.conversationThread.create({ data: { channel: 'WHATSAPP', provider: 'META_CLOUD', whatsappChannelId: channel.id, externalContactKey: `change-${Date.now()}`, externalContactId: '5492915044844', displayName: 'Camila', participantKind: 'CLIENTE', resolutionStatus: 'UNRESOLVED', barberiaId: fixture.barberiaId, cuentaId: fixture.accountId, sucursalId: fixture.sucursalId } });
    await prisma.whatsAppBookingSession.create({
      data: {
        threadId: changeThread.id,
        accountId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        whatsappChannelId: channel.id,
        customerWaId: '5492915044844',
        customerPhone: '2915044844',
        customerName: 'Camila WhatsApp',
        state: 'ASKING_CONFIRMATION',
        selectedSucursalId: fixture.sucursalId,
        selectedServiceId: fixture.serviceId,
        selectedProfessionalId: fixture.barberoId,
        selectedSlotStart: replacementStartsAt,
        selectedSlotEnd: new Date(replacementStartsAt.getTime() + 30 * 60_000),
        metadataJson: {
          existingBookingActionMode: 'CHANGE',
          existingBookingChangeTurnoId: originalTurno.id,
          existingBookingTurnoId: originalTurno.id,
          existingBookingStartsAt: originalStartsAt.toISOString(),
          existingBookingEndsAt: new Date(originalStartsAt.getTime() + 30 * 60_000).toISOString(),
          existingBookingBranchName: 'Sucursal principal',
          existingBookingServiceName: 'Corte',
          existingBookingProfessionalName: 'Barbero',
          existingBookingSubjectLabel: 'Tu turno:',
          selectedDate: replacementStartsAt.toISOString().slice(0, 10),
        },
      },
    });
    await handleAccountWhatsAppBookingAssistantInbound({ ...managementInput, threadId: changeThread.id, inboundMessageId: `change-confirm-${Date.now()}`, text: 'confirmar' });
    const changedSession = await prisma.whatsAppBookingSession.findUniqueOrThrow({ where: { threadId: changeThread.id } });
    assert.equal(changedSession.state, 'BOOKING_CREATED');
    assert.ok(changedSession.createdTurnoId);
    assert.equal(changedSession.createdTurnoId, originalTurno.id, 'reprogramar conserva el mismo Turno');
    const rescheduledTurno = await prisma.turno.findUniqueOrThrow({ where: { id: originalTurno.id } });
    assert.equal(rescheduledTurno.estado, 'CONFIRMADO');
    assert.equal(rescheduledTurno.fecha.toISOString().slice(0, 10), replacementStartsAt.toISOString().slice(0, 10));
    assert.equal(rescheduledTurno.horaInicio, '12:00', '15:00Z se persiste como 12:00 local en Argentina');
    assert.equal(rescheduledTurno.horaFin, '12:30');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});


test('las operaciones de reserva son idempotentes, aisladas y coordinan la disponibilidad', async () => {
  const first = await createFixture();
  const second = await createFixture();
  const startsAt = futureSlot(21);
  const landing = await loadPublicLandingContext(first.slug);
  const otherLanding = await loadPublicLandingContext(second.slug);
  assert.ok(landing);
  assert.ok(otherLanding);
  const input = {
    landing,
    sucursalId: first.sucursalId,
    serviceId: first.serviceId,
    barberId: first.barberoId,
    requestedStartsAt: startsAt,
    customerName: 'Camila Idempotente',
    customerPhone: '2915044843',
    customerEmail: 'camila-idempotente@example.com',
    message: 'Prueba de idempotencia',
    acceptsTransactionalNotifications: true,
    acceptsMarketingNotifications: false,
    preferredChannel: 'WHATSAPP' as const,
    operationKey: 'landing-replay-operation-0001',
    operationOrigin: 'LANDING_ASSISTANT',
  };
  try {
    const sequential = await createPublicPendingBooking(input);
    const replay = await createPublicPendingBooking(input);
    assert.equal(replay.replayed, true);
    assert.equal(replay.result.turno.id, sequential.result.turno.id);
    assert.equal(await prisma.turno.count({ where: { barberiaId: first.barberiaId } }), 1);
    assert.equal(await prisma.appNotification.count({ where: { barberiaId: first.barberiaId, entityId: sequential.result.turno.id } }), 1);

    await assert.rejects(
      () => createPublicPendingBooking({ ...input, customerName: 'Payload diferente' }),
      { name: 'BOOKING_OPERATION_PAYLOAD_MISMATCH' },
    );

    const concurrentStart = futureSlot(22);
    const concurrentInput = { ...input, requestedStartsAt: concurrentStart, operationKey: 'landing-concurrent-operation-0001' };
    const concurrent = await Promise.all([
      createPublicPendingBooking(concurrentInput),
      createPublicPendingBooking(concurrentInput),
    ]);
    assert.equal(concurrent[0].result.turno.id, concurrent[1].result.turno.id);
    assert.equal(await prisma.turno.count({ where: { barberiaId: first.barberiaId, fecha: concurrent[0].result.turno.fecha, horaInicio: concurrent[0].result.turno.horaInicio } }), 1);

    const sharedKey = 'same-key-different-tenant-0001';
    const [tenantOne, tenantTwo] = await Promise.all([
      createPublicPendingBooking({ ...input, operationKey: sharedKey, operationOrigin: 'PUBLIC_API', requestedStartsAt: futureSlot(23) }),
      createPublicPendingBooking({
        ...input,
        landing: otherLanding,
        sucursalId: second.sucursalId,
        serviceId: second.serviceId,
        barberId: second.barberoId,
        operationKey: sharedKey,
        operationOrigin: 'PUBLIC_API',
        requestedStartsAt: futureSlot(23),
      }),
    ]);
    assert.notEqual(tenantOne.result.turno.id, tenantTwo.result.turno.id);

    const contestedStart = futureSlot(24);
    const contenders = await Promise.allSettled([
      createPublicPendingBooking({ ...input, requestedStartsAt: contestedStart, operationKey: 'slot-contender-a-0001', customerName: 'Contendiente A' }),
      createPublicPendingBooking({ ...input, requestedStartsAt: contestedStart, operationKey: 'slot-contender-b-0001', customerName: 'Contendiente B' }),
    ]);
    assert.equal(contenders.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(contenders.filter((result) => result.status === 'rejected').length, 1);
    const unavailable = await prisma.bookingOperation.findFirstOrThrow({
      where: { barberiaId: first.barberiaId, operationKey: { in: ['slot-contender-a-0001', 'slot-contender-b-0001'] }, status: 'SLOT_UNAVAILABLE' },
    });
    assert.equal(unavailable.turnoId, null);

    const autoStart = futureSlot(25);
    const hold = await createPublicBookingHold({ landing, sucursalId: first.sucursalId, serviceId: first.serviceId, barberId: first.barberoId, startsAt: autoStart });
    const autoInput = {
      landing,
      holdId: hold.hold.id,
      serviceId: first.serviceId,
      customerName: 'Camila Automática',
      customerPhone: '2915044843',
      customerEmail: 'camila-auto@example.com',
      acceptsTransactionalNotifications: true,
      acceptsMarketingNotifications: false,
      preferredChannel: 'WHATSAPP' as const,
      operationKey: 'landing-auto-replay-0001',
      operationOrigin: 'LANDING_ASSISTANT',
    };
    const auto = await confirmPublicAutoBooking(autoInput);
    const autoReplay = await confirmPublicAutoBooking(autoInput);
    assert.equal(autoReplay.replayed, true);
    assert.equal(autoReplay.result.turno.id, auto.result.turno.id);
    assert.equal(await prisma.appNotification.count({ where: { barberiaId: first.barberiaId, entityId: auto.result.turno.id } }), 1);
  } finally {
    await cleanupFixture(second);
    await cleanupFixture(first);
  }
});

test('un fallo de efectos de reserva revierte Turno y no completa la operación', async () => {
  const fixture = await createFixture();
  const landing = await loadPublicLandingContext(fixture.slug);
  assert.ok(landing);
  const operationKey = 'rollback-operation-0001';
  try {
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION booking_operation_fail_turno() RETURNS trigger AS $$ BEGIN IF NEW."barberiaId" = '${fixture.barberiaId}' THEN RAISE EXCEPTION 'forced booking failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe('CREATE TRIGGER booking_operation_fail_turno BEFORE INSERT ON "Turno" FOR EACH ROW EXECUTE FUNCTION booking_operation_fail_turno()');
    await assert.rejects(() => createPublicPendingBooking({
      landing,
      sucursalId: fixture.sucursalId,
      serviceId: fixture.serviceId,
      barberId: fixture.barberoId,
      requestedStartsAt: futureSlot(26),
      customerName: 'Camila Rollback',
      customerPhone: '2915044843',
      acceptsTransactionalNotifications: true,
      acceptsMarketingNotifications: false,
      operationKey,
      operationOrigin: 'LANDING_ASSISTANT',
    }));
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    const operation = await prisma.bookingOperation.findUniqueOrThrow({
      where: { barberiaId_origin_operationKey: { barberiaId: fixture.barberiaId, origin: 'LANDING_ASSISTANT', operationKey } },
    });
    assert.equal(operation.status, 'PROCESSING');
    assert.equal(operation.turnoId, null);
  } finally {
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS booking_operation_fail_turno ON "Turno"');
    await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS booking_operation_fail_turno()');
    await cleanupFixture(fixture);
  }
});

test('el ciclo autoritativo cancela y reprograma el mismo Turno con replay idempotente', async () => {
  const fixture = await createFixture();
  const landing = await loadPublicLandingContext(fixture.slug);
  assert.ok(landing);
  try {
    const created = await createPublicPendingBooking({
      landing, sucursalId: fixture.sucursalId, serviceId: fixture.serviceId, barberId: fixture.barberoId,
      requestedStartsAt: futureSlot(31), customerName: 'Ciclo Autoritativo', customerPhone: '2915044843',
      acceptsTransactionalNotifications: true, acceptsMarketingNotifications: false,
      operationKey: 'lifecycle-created-0001', operationOrigin: 'TEST_LIFECYCLE',
    });
    const { cancelBookingAuthoritatively, rescheduleBookingAuthoritatively } = await import('../services/booking-lifecycle.service');
    const cancelled = await cancelBookingAuthoritatively({ cuentaId: fixture.accountId, barberiaId: fixture.barberiaId, turnoId: created.result.turno.id, operationKey: 'lifecycle-cancel-0001', origin: 'TEST_LIFECYCLE', reason: 'Cancelación de prueba.' });
    const cancelReplay = await cancelBookingAuthoritatively({ cuentaId: fixture.accountId, barberiaId: fixture.barberiaId, turnoId: created.result.turno.id, operationKey: 'lifecycle-cancel-0001', origin: 'TEST_LIFECYCLE', reason: 'Cancelación de prueba.' });
    assert.equal(cancelled.result, 'CANCELLED');
    assert.equal(cancelReplay.result, 'CANCELLED');
    assert.equal(await prisma.technicalAuditLog.count({ where: { entityId: created.result.turno.id, action: 'BOOKING_CANCELLED_AUTHORITATIVELY' } }), 1);

    const movable = await createPublicPendingBooking({
      landing, sucursalId: fixture.sucursalId, serviceId: fixture.serviceId, barberId: fixture.barberoId,
      requestedStartsAt: futureSlot(32), customerName: 'Reprogramación Autoritativa', customerPhone: '2915044843',
      acceptsTransactionalNotifications: true, acceptsMarketingNotifications: false,
      operationKey: 'lifecycle-movable-0001', operationOrigin: 'TEST_LIFECYCLE',
    });
    const input = { cuentaId: fixture.accountId, barberiaId: fixture.barberiaId, turnoId: movable.result.turno.id, operationKey: 'lifecycle-reschedule-0001', origin: 'TEST_LIFECYCLE', sucursalId: fixture.sucursalId, serviceId: fixture.serviceId, barberoId: fixture.barberoId, fecha: futureSlot(33).toISOString().slice(0, 10), horaInicio: '12:00', horaFin: '12:30', estado: 'PENDIENTE' as const, reason: 'Reprogramación de prueba.' };
    const [first, second] = await Promise.all([rescheduleBookingAuthoritatively(input), rescheduleBookingAuthoritatively(input)]);
    assert.equal(first.result, 'RESCHEDULED_PENDING_APPROVAL');
    assert.equal(second.result, 'RESCHEDULED_PENDING_APPROVAL');
    assert.equal(first.turnoId, movable.result.turno.id);
    const persisted = await prisma.turno.findUniqueOrThrow({ where: { id: movable.result.turno.id } });
    assert.equal(persisted.horaInicio, '12:00');
    assert.equal(persisted.estado, 'PENDIENTE');
    assert.equal(await prisma.technicalAuditLog.count({ where: { entityId: movable.result.turno.id, action: 'BOOKING_RESCHEDULED_AUTHORITATIVELY' } }), 1);
  } finally {
    await cleanupFixture(fixture);
  }
});

test('la intención transaccional de turno es durable e idempotente sin activar el asistente', async () => {
  const fixture = await createFixture();
  const landing = await loadPublicLandingContext(fixture.slug);
  assert.ok(landing);
  try {
    const booking = await createPublicPendingBooking({
      landing, sucursalId: fixture.sucursalId, serviceId: fixture.serviceId, barberId: fixture.barberoId,
      requestedStartsAt: futureSlot(34), customerName: 'Notificación Durable', customerPhone: '2915044843',
      acceptsTransactionalNotifications: true, acceptsMarketingNotifications: false,
      operationKey: 'notification-intent-booking-0001', operationOrigin: 'TEST_NOTIFICATION',
    });
    const { createAppointmentNotificationIntent } = await import('../services/appointment-notification-orchestrator.service');
    const input = { turnoId: booking.result.turno.id, barberiaId: fixture.barberiaId, cuentaId: fixture.accountId, event: 'BOOKING_PENDING_APPROVAL' as const, version: 'test-transition-1' };
    const [first, replay] = await Promise.all([createAppointmentNotificationIntent(input), createAppointmentNotificationIntent(input)]);
    assert.ok(first);
    assert.equal(first?.id, replay?.id);
    assert.equal(await prisma.appointmentNotificationIntent.count({ where: { turnoId: booking.result.turno.id, eventKey: { contains: 'test-transition-1' } } }), 1);
    assert.equal(first?.status, 'BLOCKED', 'sin conexión ACCOUNT el resultado queda operativo y durable');
  } finally {
    await cleanupFixture(fixture);
  }
});


test('BookingOperation no roba leases vigentes y recupera uno vencido una sola vez', async () => {
  const fixture = await createFixture();
  const landing = await loadPublicLandingContext(fixture.slug);
  assert.ok(landing);
  const input = {
    landing, sucursalId: fixture.sucursalId, serviceId: fixture.serviceId, barberId: fixture.barberoId,
    requestedStartsAt: futureSlot(35), customerName: 'Lease Recuperable', customerPhone: '2915044843',
    acceptsTransactionalNotifications: true, acceptsMarketingNotifications: false,
    operationKey: 'recovery-lease-operation', operationOrigin: 'TEST_LEASE',
  };
  try {
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION booking_lease_fault() RETURNS trigger AS $$ BEGIN IF NEW."barberiaId" = '${fixture.barberiaId}' THEN RAISE EXCEPTION 'injected lease recovery failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe('CREATE TRIGGER booking_lease_fault BEFORE INSERT ON "Turno" FOR EACH ROW EXECUTE FUNCTION booking_lease_fault()');
    await assert.rejects(() => createPublicPendingBooking(input));
    await prisma.$executeRawUnsafe('DROP TRIGGER booking_lease_fault ON "Turno"');
    const operation = await prisma.bookingOperation.findFirstOrThrow({ where: { barberiaId: fixture.barberiaId, operationKey: input.operationKey } });
    assert.equal(operation.status, 'PROCESSING');
    assert.equal(operation.turnoId, null);
    await prisma.bookingOperation.update({ where: { id: operation.id }, data: { leaseOwner: 'still-working', leaseExpiresAt: new Date(Date.now() + 60_000) } });
    await assert.rejects(() => createPublicPendingBooking(input), { name: 'BOOKING_OPERATION_IN_PROGRESS' });
    assert.equal((await prisma.bookingOperation.findUniqueOrThrow({ where: { id: operation.id } })).leaseOwner, 'still-working');
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    await prisma.bookingOperation.update({ where: { id: operation.id }, data: { leaseExpiresAt: new Date(0) } });
    await assert.rejects(() => createPublicPendingBooking({ ...input, customerName: 'Payload distinto' }), { name: 'BOOKING_OPERATION_PAYLOAD_MISMATCH' });
    const results = await Promise.all(Array.from({ length: 4 }, () => createPublicPendingBooking(input)));
    assert.equal(new Set(results.map((result) => result.result.turno.id)).size, 1);
    assert.equal(results.filter((result) => !result.replayed).length, 1);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1);
    assert.equal(await prisma.publicBookingAccessToken.count({ where: { barberiaId: fixture.barberiaId } }), 1);
    assert.equal(await prisma.appNotification.count({ where: { barberiaId: fixture.barberiaId } }), 1);
    assert.equal(await prisma.appointmentNotificationIntent.count({ where: { barberiaId: fixture.barberiaId } }), 1);
    const completed = await prisma.bookingOperation.findUniqueOrThrow({ where: { id: operation.id } });
    assert.equal(completed.status, 'PENDING_APPROVAL');
    assert.equal(completed.leaseOwner, null);
  } finally {
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS booking_lease_fault ON "Turno"');
    await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS booking_lease_fault()');
    await cleanupFixture(fixture);
  }
});

test('un dueño vencido o reemplazado revierte Turno, token y notificaciones', async () => {
  const fixture = await createFixture();
  const landing = await loadPublicLandingContext(fixture.slug);
  assert.ok(landing);
  const input = {
    landing, sucursalId: fixture.sucursalId, serviceId: fixture.serviceId, barberId: fixture.barberoId,
    requestedStartsAt: futureSlot(36), customerName: 'Lease Cercado', customerPhone: '2915044843',
    acceptsTransactionalNotifications: true, acceptsMarketingNotifications: false,
    operationKey: 'lost-owner-operation', operationOrigin: 'TEST_LEASE',
  };
  try {
    for (const mutation of [`"leaseOwner" = 'replacement-owner'`, `"leaseExpiresAt" = '2000-01-01'::timestamp`]) {
      await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION booking_lease_stolen() RETURNS trigger AS $$ BEGIN IF NEW."barberiaId" = '${fixture.barberiaId}' THEN UPDATE "BookingOperation" SET ${mutation} WHERE "barberiaId" = NEW."barberiaId" AND "status" = 'PROCESSING'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`);
      await prisma.$executeRawUnsafe('CREATE TRIGGER booking_lease_stolen BEFORE INSERT ON "Turno" FOR EACH ROW EXECUTE FUNCTION booking_lease_stolen()');
      await assert.rejects(() => createPublicPendingBooking(input), { name: 'BOOKING_OPERATION_LEASE_LOST' });
      await prisma.$executeRawUnsafe('DROP TRIGGER booking_lease_stolen ON "Turno"');
      assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);
      assert.equal(await prisma.cliente.count({ where: { barberiaId: fixture.barberiaId } }), 0);
      assert.equal(await prisma.publicBookingAccessToken.count({ where: { barberiaId: fixture.barberiaId } }), 0);
      assert.equal(await prisma.appNotification.count({ where: { barberiaId: fixture.barberiaId } }), 0);
      assert.equal(await prisma.appointmentNotificationIntent.count({ where: { barberiaId: fixture.barberiaId } }), 0);
      assert.equal((await prisma.bookingOperation.findFirstOrThrow({ where: { barberiaId: fixture.barberiaId } })).status, 'PROCESSING');
    }
    const recovered = await createPublicPendingBooking(input);
    assert.ok(recovered.result.turno.id);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS booking_lease_stolen ON "Turno"');
    await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS booking_lease_stolen()');
    await cleanupFixture(fixture);
  }
});

test('fallo al persistir la intención saliente revierte también reserva automática y hold', async () => {
  const fixture = await createFixture();
  const landing = await loadPublicLandingContext(fixture.slug);
  assert.ok(landing);
  const startsAt = futureSlot(37);
  const hold = await createPublicBookingHold({ landing, sucursalId: fixture.sucursalId, serviceId: fixture.serviceId, barberId: fixture.barberoId, startsAt });
  const input = {
    landing, holdId: hold.hold.id, serviceId: fixture.serviceId,
    customerName: 'Intención Atómica', customerPhone: '2915044843', acceptsTransactionalNotifications: true,
    acceptsMarketingNotifications: false, operationKey: 'atomic-notification-operation', operationOrigin: 'TEST_LEASE',
  };
  try {
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION booking_intent_fault() RETURNS trigger AS $$ BEGIN IF NEW."barberiaId" = '${fixture.barberiaId}' THEN RAISE EXCEPTION 'injected intent persistence failure'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe('CREATE TRIGGER booking_intent_fault BEFORE INSERT ON "AppointmentNotificationIntent" FOR EACH ROW EXECUTE FUNCTION booking_intent_fault()');
    await assert.rejects(() => confirmPublicAutoBooking(input));
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(await prisma.publicBookingAccessToken.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(await prisma.appNotification.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal((await prisma.publicBookingHold.findUniqueOrThrow({ where: { id: hold.hold.id } })).status, 'ACTIVE');
    await prisma.$executeRawUnsafe('DROP TRIGGER booking_intent_fault ON "AppointmentNotificationIntent"');
    const [created, replay] = await Promise.all([confirmPublicAutoBooking(input), confirmPublicAutoBooking(input)]);
    assert.equal(created.result.turno.id, replay.result.turno.id);
    assert.equal(await prisma.appointmentNotificationIntent.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS booking_intent_fault ON "AppointmentNotificationIntent"');
    await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS booking_intent_fault()');
    await cleanupFixture(fixture);
  }
});

test('reprogramación protege cuenta y ventas cobradas y conserva el borrador al cambiar fecha', async () => {
  const fixture = await createFixture();
  const other = await createFixture();
  const landing = await loadPublicLandingContext(fixture.slug);
  assert.ok(landing);
  try {
    const booking = await createPublicPendingBooking({
      landing, sucursalId: fixture.sucursalId, serviceId: fixture.serviceId, barberId: fixture.barberoId,
      requestedStartsAt: futureSlot(38), customerName: 'Reserva Facturada', customerPhone: '2915044843',
      acceptsTransactionalNotifications: true, acceptsMarketingNotifications: false,
    });
    const sale = await prisma.venta.create({ data: { barberiaId: fixture.barberiaId, sucursalId: fixture.sucursalId,
      clienteId: booking.result.cliente.id, turnoId: booking.result.turno.id, barberoId: fixture.barberoId,
      fecha: booking.result.turno.fecha, estado: 'COBRADA', total: 12000, saldoPendiente: 0,
    } });
    const { rescheduleBookingAuthoritatively } = await import('../services/booking-lifecycle.service');
    const input = { cuentaId: fixture.accountId, barberiaId: fixture.barberiaId, turnoId: booking.result.turno.id,
      operationKey: 'sale-protected-reschedule', origin: 'TEST_RESCHEDULE', sucursalId: fixture.sucursalId,
      serviceId: fixture.serviceId, barberoId: fixture.barberoId, fecha: futureSlot(39).toISOString().slice(0, 10),
      horaInicio: '12:00', horaFin: '12:30', estado: 'PENDIENTE' as const, reason: 'Cambio de fecha',
    };
    const crossAccount = await rescheduleBookingAuthoritatively({ ...input, cuentaId: other.accountId });
    assert.deepEqual(crossAccount, { result: 'NOT_FOUND', turnoId: null });
    assert.equal(await prisma.bookingOperation.count({ where: { barberiaId: fixture.barberiaId, origin: input.origin } }), 0);
    const rejected = await rescheduleBookingAuthoritatively(input);
    assert.equal(rejected.result, 'NOT_ALLOWED');
    assert.equal((await prisma.turno.findUniqueOrThrow({ where: { id: booking.result.turno.id } })).fecha.getTime(), booking.result.turno.fecha.getTime());
    await prisma.venta.update({ where: { id: sale.id }, data: { estado: 'BORRADOR' } });
    const accepted = await rescheduleBookingAuthoritatively({ ...input, operationKey: 'draft-reschedule' });
    assert.equal(accepted.result, 'RESCHEDULED_PENDING_APPROVAL');
    assert.equal((await prisma.venta.findUniqueOrThrow({ where: { id: sale.id } })).fecha.toISOString().slice(0, 10), input.fecha);
  } finally {
    await prisma.venta.deleteMany({ where: { barberiaId: fixture.barberiaId } });
    await cleanupFixture(other);
    await cleanupFixture(fixture);
  }
});


test('WhatsApp no anuncia cancelación si el dominio rechaza un turno que entró en atención', async () => {
  const fixture = await createFixture();
  const landing = await loadPublicLandingContext(fixture.slug);
  assert.ok(landing);
  try {
    const booking = await createPublicPendingBooking({
      landing, sucursalId: fixture.sucursalId, serviceId: fixture.serviceId, barberId: fixture.barberoId,
      requestedStartsAt: futureSlot(40), customerName: 'Estado Cambiante', customerPhone: '2915044843',
      acceptsTransactionalNotifications: true, acceptsMarketingNotifications: false,
    });
    const channel = await prisma.whatsAppChannel.create({ data: { ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', provider: 'WAHA', status: 'CONECTADO', accountId: fixture.accountId, barberiaId: fixture.barberiaId, wahaSessionId: `cancel-result-${fixture.barberiaId}` } });
    const thread = await prisma.conversationThread.create({ data: { channel: 'WHATSAPP', provider: 'WAHA', whatsappChannelId: channel.id, externalContactKey: `cancel-result-${fixture.barberiaId}`, externalContactId: '5492915044843', displayName: 'Estado Cambiante', participantKind: 'CLIENTE', resolutionStatus: 'UNRESOLVED', barberiaId: fixture.barberiaId, cuentaId: fixture.accountId, sucursalId: fixture.sucursalId } });
    await prisma.whatsAppBookingSession.create({ data: { threadId: thread.id, accountId: fixture.accountId, barberiaId: fixture.barberiaId, whatsappChannelId: channel.id,
      customerPhone: '2915044843', customerWaId: '5492915044843', state: 'STARTED',
      metadataJson: { existingBookingCancelConfirmActive: true, existingBookingTurnoId: booking.result.turno.id,
        existingBookingStartsAt: futureSlot(40).toISOString(), existingBookingEndsAt: new Date(futureSlot(40).getTime() + 30 * 60_000).toISOString(),
        existingBookingBranchName: 'Sucursal Principal', existingBookingServiceName: 'Corte público',
        existingBookingProfessionalName: 'Lucia Publica', existingBookingSubjectLabel: 'Tu turno:',
      },
    } });
    await prisma.turno.update({ where: { id: booking.result.turno.id }, data: { estado: 'EN_ATENCION', estadoAtencion: 'EN_ATENCION' } });
    const response = await handleAccountWhatsAppBookingAssistantInbound({ whatsappChannelId: channel.id, accountId: fixture.accountId, barberiaId: fixture.barberiaId, threadId: thread.id,
      inboundMessageId: 'cancel-after-state-change', phoneNumber: '2915044843', whatsappContactId: '5492915044843', waId: null, displayName: 'Estado Cambiante', text: 'confirmar', occurredAt: new Date(),
    });
    assert.equal(response.handled, true);
    if (!response.handled) throw new Error('El asistente debe responder el rechazo del dominio');
    assert.match(response.replyText ?? '', /No pude cancelar/);
    assert.equal(response.metadata?.action, 'EXISTING_BOOKING_CANCEL_NOT_ALLOWED');
    assert.equal((await prisma.turno.findUniqueOrThrow({ where: { id: booking.result.turno.id } })).estado, 'EN_ATENCION');
    assert.equal(await prisma.technicalAuditLog.count({ where: { action: 'BOOKING_CANCELLED_AUTHORITATIVELY', entityId: booking.result.turno.id } }), 0);
    assert.equal(await prisma.appointmentNotificationIntent.count({ where: { turnoId: booking.result.turno.id, eventType: 'BOOKING_CANCELLED' } }), 0);
  } finally {
    await cleanupFixture(fixture);
  }
});


test('landing conserva una sola operación al confirmar concurrentemente con capacidad dos', async () => {
  const app = await buildServer();
  try {
    for (const mode of ['CALENDAR_REQUEST', 'CALENDAR_AUTO'] as const) {
      const fixture = await createFixture();
      try {
        await updateLandingAssistantPlatformConfig({ config: { assistantEnabledGlobally: true }, actorUserId: fixture.ownerId });
        await prisma.landingConfig.update({ where: { barberiaId: fixture.barberiaId }, data: { bookingMode: mode, bookingConfirmationMode: mode } });
        await prisma.barbero.update({ where: { id: fixture.barberoId }, data: { maxSimultaneousAppointments: 2 } });
        const created = await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations`, payload: {} });
        assert.equal(created.statusCode, 201);
        const conversation = (created.json() as AssistantResponse).conversation;
        const thread = await prisma.conversationThread.findUniqueOrThrow({ where: { id: conversation.id } });
        await prisma.conversationThread.update({ where: { id: thread.id }, data: { metadataJson: {
          ...(thread.metadataJson as object), visitorName: 'Confirmación concurrente', visitorEmail: 'concurrente@example.com',
          booking: { step: 'AWAITING_PHONE', branchId: fixture.sucursalId, serviceId: fixture.serviceId,
            barberId: fixture.barberoId, selectedStartsAt: futureSlot(41).toISOString(),
            requestedDate: futureSlot(41).toISOString().slice(0, 10),
          },
        } } });
        let loaded = 0;
        let release!: () => void;
        const bothLoaded = new Promise<void>((resolve) => { release = resolve; });
        const originalFindFirst = prisma.conversationThread.findFirst.bind(prisma.conversationThread);
        prisma.conversationThread.findFirst = (async (args: any) => {
          const result = await originalFindFirst(args);
          if (args.where?.id === conversation.id && loaded < 2) {
            loaded += 1;
            if (loaded === 2) release();
            await bothLoaded;
          }
          return result;
        }) as typeof prisma.conversationThread.findFirst;
        try {
          const send = () => app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.slug}/assistant/conversations/${conversation.id}/messages`,
            payload: { sessionToken: conversation.sessionToken, text: '2915044843' },
          });
          const responses = await Promise.all([send(), send()]);
          for (const response of responses) {
            assert.equal(response.statusCode, 200, response.body);
            assert.ok((response.json() as AssistantResponse).conversation.metadata.publicTurnoId, response.body);
          }
        } finally {
          prisma.conversationThread.findFirst = originalFindFirst;
        }
        assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1, mode);
        assert.equal(await prisma.bookingOperation.count({ where: { barberiaId: fixture.barberiaId } }), 1, mode);
        assert.equal(await prisma.publicBookingAccessToken.count({ where: { barberiaId: fixture.barberiaId } }), 1, mode);
        assert.equal(await prisma.appointmentNotificationIntent.count({ where: { barberiaId: fixture.barberiaId } }), 1, mode);
        assert.equal(await prisma.conversationMessage.count({ where: { threadId: conversation.id, direction: 'OUTBOUND', textBody: { startsWith: '¡Listo! Tu turno quedó' } } }), 1, mode);
        assert.equal(await prisma.publicBookingHold.count({ where: { barberiaId: fixture.barberiaId, status: 'ACTIVE' } }), 0, mode);
      } finally {
        await systemSettingsService.deleteSetting('landingAssistant.config', 'global', fixture.ownerId);
        await cleanupFixture(fixture);
      }
    }
  } finally {
    await app.close();
  }
});
