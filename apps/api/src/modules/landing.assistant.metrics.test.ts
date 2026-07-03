import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  ownerId: string;
  ownerEmail: string;
  otherOwnerId: string;
  barberiaId: string;
  barberiaBId: string;
  otherBarberiaId: string;
  accountId: string;
  otherAccountId: string;
  sucursalAId: string;
  sucursalBId: string;
  sucursalEmptyId: string;
  otherSucursalId: string;
  customerId: string;
  barberId: string;
  serviceId: string;
};

function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

async function createFixture(): Promise<Fixture> {
  const suffix = `landing-assistant-metrics-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

  const [owner, otherOwner] = await Promise.all([
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: suffix,
        email: `owner-${suffix}@example.com`,
        passwordHash,
      },
    }),
    prisma.usuario.create({
      data: {
        nombre: 'Owner',
        apellido: `other-${suffix}`,
        email: `other-${suffix}@example.com`,
        passwordHash,
      },
    }),
  ]);

  const [account, otherAccount] = await Promise.all([
    prisma.cuenta.create({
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
            externalReference: `ext-${suffix}`,
          },
        },
      },
    }),
    prisma.cuenta.create({
      data: {
        ownerId: otherOwner.id,
        plan: 'PROFESSIONAL',
        businessName: `Cuenta other ${suffix}`,
        phone: '5491111111112',
        countryCode: 'AR',
        slug: `cuenta-other-${suffix}`,
        subscription: {
          create: {
            plan: 'PROFESSIONAL',
            countryCode: 'AR',
            status: 'ACTIVE',
            provider: 'MANUAL',
            externalReference: `ext-other-${suffix}`,
          },
        },
      },
    }),
  ]);

  const [barberia, barberiaB, otherBarberia] = await Promise.all([
    prisma.barberia.create({ data: { cuentaId: account.id, nombre: `Barberia A ${suffix}`, pais: 'Argentina' } }),
    prisma.barberia.create({ data: { cuentaId: account.id, nombre: `Barberia B ${suffix}`, pais: 'Argentina' } }),
    prisma.barberia.create({ data: { cuentaId: otherAccount.id, nombre: `Barberia Other ${suffix}`, pais: 'Argentina' } }),
  ]);

  await prisma.usuarioBarberia.createMany({
    data: [
      { usuarioId: owner.id, barberiaId: barberia.id, rol: 'OWNER' },
      { usuarioId: owner.id, barberiaId: barberiaB.id, rol: 'OWNER' },
      { usuarioId: otherOwner.id, barberiaId: otherBarberia.id, rol: 'OWNER' },
    ],
  });

  const [sucursalA, sucursalB, sucursalEmpty, otherSucursal] = await Promise.all([
    prisma.sucursal.create({ data: { barberiaId: barberia.id, nombre: `Sucursal A ${suffix}` } }),
    prisma.sucursal.create({ data: { barberiaId: barberia.id, nombre: `Sucursal B ${suffix}` } }),
    prisma.sucursal.create({ data: { barberiaId: barberiaB.id, nombre: `Sucursal Empty ${suffix}` } }),
    prisma.sucursal.create({ data: { barberiaId: otherBarberia.id, nombre: `Sucursal Other ${suffix}` } }),
  ]);

  const [customer, barber, service] = await Promise.all([
    prisma.cliente.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursalA.id,
        nombre: 'Camila',
        apellido: 'Torres',
        telefono: '5492911234567',
      },
    }),
    prisma.barbero.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursalA.id,
        nombre: 'Lucia',
        apellido: 'Gomez',
        telefono: '5492917654321',
      },
    }),
    prisma.servicio.create({
      data: {
        barberiaId: barberia.id,
        nombre: 'Corte clásico',
        categoria: 'Cabello',
        duracionMinutos: 45,
        precio: 12000,
      },
    }),
  ]);

  return {
    ownerId: owner.id,
    ownerEmail: owner.email,
    otherOwnerId: otherOwner.id,
    barberiaId: barberia.id,
    barberiaBId: barberiaB.id,
    otherBarberiaId: otherBarberia.id,
    accountId: account.id,
    otherAccountId: otherAccount.id,
    sucursalAId: sucursalA.id,
    sucursalBId: sucursalB.id,
    sucursalEmptyId: sucursalEmpty.id,
    otherSucursalId: otherSucursal.id,
    customerId: customer.id,
    barberId: barber.id,
    serviceId: service.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.conversationMessage.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.publicBookingRequest.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.turno.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.conversationThread.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.cliente.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.servicio.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.barbero.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.otherBarberiaId] } } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.barberiaBId, fixture.otherBarberiaId] } } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: { in: [fixture.barberiaId, fixture.barberiaBId, fixture.otherBarberiaId] } } });
  await prisma.barberia.deleteMany({ where: { id: { in: [fixture.barberiaId, fixture.barberiaBId, fixture.otherBarberiaId] } } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: { in: [fixture.accountId, fixture.otherAccountId] } } });
  await prisma.cuenta.deleteMany({ where: { id: { in: [fixture.accountId, fixture.otherAccountId] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.ownerId, fixture.otherOwnerId] } } });
}

function authHeader(
  app: Awaited<ReturnType<typeof buildServer>>,
  input: { ownerId: string; ownerEmail: string; barberiaId: string; sucursalId: string | null; allSucursales?: boolean },
) {
  const token = app.jwt.sign({
    sub: input.ownerId,
    email: input.ownerEmail,
    barberiaId: input.barberiaId,
    sucursalId: input.sucursalId,
    allSucursales: input.allSucursales ?? false,
    platformRole: 'USER',
  });

  return { authorization: `Bearer ${token}` };
}

async function seedMetricsData(fixture: Fixture) {
  const now = new Date();
  const tenDaysAgo = daysAgo(10);

  const threadA = await prisma.conversationThread.create({
    data: {
      channel: 'LANDING_ASSISTANT',
      provider: 'INTERNAL',
      mode: 'HANDOFF_REQUESTED',
      externalContactKey: `assistant-thread-a-${Date.now()}`,
      externalContactId: `assistant-contact-a-${Date.now()}`,
      displayName: 'Camila Torres',
      participantKind: 'CLIENTE',
      resolutionStatus: 'RESOLVED',
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      sucursalId: fixture.sucursalAId,
      handoffReason: 'CUSTOMER_REQUESTED_HUMAN',
      botPausedAt: now,
      resolvedAt: now,
      lastMessageAt: now,
      metadataJson: { booking: { branchId: fixture.sucursalAId } },
      createdAt: now,
    },
  });

  await prisma.conversationMessage.create({
    data: {
      threadId: threadA.id,
      channel: 'LANDING_ASSISTANT',
      provider: 'INTERNAL',
      direction: 'OUTBOUND',
      kind: 'TEXT',
      textBody: 'No encontré horarios disponibles para esa fecha. Podés probar otra fecha o pedir hablar con el salón.',
      actorKind: 'UNKNOWN',
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      createdAt: now,
    },
  });

  const turnoA = await prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalAId,
      clienteId: fixture.customerId,
      barberoId: fixture.barberId,
      servicioId: fixture.serviceId,
      fecha: now,
      horaInicio: '10:00',
      horaFin: '10:45',
      source: 'PUBLIC_LANDING',
      estado: 'CONFIRMADO',
      precioEstimado: 12000,
      createdAt: now,
    },
  });

  await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalAId,
      barberId: fixture.barberId,
      serviceId: fixture.serviceId,
      customerId: fixture.customerId,
      customerName: 'Camila Torres',
      customerPhone: '+5492911234567',
      requestedStartsAt: now,
      requestedEndsAt: now,
      status: 'PENDING',
      source: 'PUBLIC_LANDING',
      whatsappThreadId: threadA.id,
      approvedAt: now,
      approvedTurnoId: turnoA.id,
      createdAt: now,
    },
  });

  const threadB = await prisma.conversationThread.create({
    data: {
      channel: 'LANDING_ASSISTANT',
      provider: 'INTERNAL',
      mode: 'BOT_ACTIVE',
      externalContactKey: `assistant-thread-b-${Date.now()}`,
      externalContactId: `assistant-contact-b-${Date.now()}`,
      displayName: 'Luciana Perez',
      participantKind: 'CLIENTE',
      resolutionStatus: 'UNRESOLVED',
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      sucursalId: fixture.sucursalBId,
      lastMessageAt: now,
      metadataJson: { booking: { branchId: fixture.sucursalBId } },
      createdAt: now,
    },
  });

  await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalBId,
      barberId: fixture.barberId,
      serviceId: fixture.serviceId,
      customerId: fixture.customerId,
      customerName: 'Luciana Perez',
      customerPhone: '+5492911234568',
      requestedStartsAt: now,
      requestedEndsAt: now,
      status: 'PENDING',
      source: 'PUBLIC_LANDING',
      whatsappThreadId: threadB.id,
      createdAt: now,
    },
  });

  const threadOld = await prisma.conversationThread.create({
    data: {
      channel: 'LANDING_ASSISTANT',
      provider: 'INTERNAL',
      mode: 'BOT_ACTIVE',
      externalContactKey: `assistant-thread-old-${Date.now()}`,
      externalContactId: `assistant-contact-old-${Date.now()}`,
      displayName: 'Rocio Diaz',
      participantKind: 'CLIENTE',
      resolutionStatus: 'UNRESOLVED',
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      sucursalId: fixture.sucursalAId,
      lastMessageAt: tenDaysAgo,
      metadataJson: { booking: { branchId: fixture.sucursalAId } },
      createdAt: tenDaysAgo,
    },
  });

  await prisma.publicBookingRequest.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalAId,
      barberId: fixture.barberId,
      serviceId: fixture.serviceId,
      customerId: fixture.customerId,
      customerName: 'Rocio Diaz',
      customerPhone: '+5492911234569',
      requestedStartsAt: tenDaysAgo,
      requestedEndsAt: tenDaysAgo,
      status: 'PENDING',
      source: 'PUBLIC_LANDING',
      whatsappThreadId: threadOld.id,
      createdAt: tenDaysAgo,
    },
  });

  await prisma.conversationThread.create({
    data: {
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      mode: 'BOT_ACTIVE',
      externalContactKey: `whatsapp-thread-${Date.now()}`,
      displayName: 'WhatsApp Customer',
      participantKind: 'CLIENTE',
      resolutionStatus: 'UNRESOLVED',
      barberiaId: fixture.barberiaId,
      cuentaId: fixture.accountId,
      sucursalId: fixture.sucursalAId,
      lastMessageAt: now,
      createdAt: now,
    },
  });

  await prisma.conversationThread.create({
    data: {
      channel: 'LANDING_ASSISTANT',
      provider: 'INTERNAL',
      mode: 'BOT_ACTIVE',
      externalContactKey: `assistant-thread-other-${Date.now()}`,
      displayName: 'Otro tenant',
      participantKind: 'CLIENTE',
      resolutionStatus: 'UNRESOLVED',
      barberiaId: fixture.otherBarberiaId,
      cuentaId: fixture.otherAccountId,
      sucursalId: fixture.otherSucursalId,
      lastMessageAt: now,
      createdAt: now,
      metadataJson: { booking: { branchId: fixture.otherSucursalId } },
    },
  });
}

test('GET /api/landing/assistant/metrics cuenta sólo LANDING_ASSISTANT del tenant y sucursal activa', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await seedMetricsData(fixture);

    const response = await app.inject({
      method: 'GET',
      url: '/api/landing/assistant/metrics?range=today',
      headers: authHeader(app, {
        ownerId: fixture.ownerId,
        ownerEmail: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalAId,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as Record<string, unknown>;
    assert.equal(body.range, 'today');
    assert.equal(body.conversationsStarted, 1);
    assert.equal(body.bookingRequestsCreated, 1);
    assert.equal(body.appointmentsConfirmed, 1);
    assert.equal(body.handoffsRequested, 1);
    assert.equal(body.noAvailabilityCount, 1);
    assert.equal(body.botResolvedCount, 1);
    assert.equal(typeof body.lastActivityAt, 'string');
    assert.ok(Array.isArray(body.dailySeries));
    assert.equal('metadataJson' in body, false);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/landing/assistant/metrics respeta allSucursales y rango 7d/30d', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await seedMetricsData(fixture);

    const weekResponse = await app.inject({
      method: 'GET',
      url: '/api/landing/assistant/metrics?range=7d',
      headers: authHeader(app, {
        ownerId: fixture.ownerId,
        ownerEmail: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: null,
        allSucursales: true,
      }),
    });

    assert.equal(weekResponse.statusCode, 200);
    const weekBody = weekResponse.json() as Record<string, unknown>;
    assert.equal(weekBody.conversationsStarted, 2);
    assert.equal(weekBody.bookingRequestsCreated, 2);
    assert.equal(weekBody.appointmentsConfirmed, 1);

    const monthResponse = await app.inject({
      method: 'GET',
      url: '/api/landing/assistant/metrics?range=30d',
      headers: authHeader(app, {
        ownerId: fixture.ownerId,
        ownerEmail: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: null,
        allSucursales: true,
      }),
    });

    assert.equal(monthResponse.statusCode, 200);
    const monthBody = monthResponse.json() as Record<string, unknown>;
    assert.equal(monthBody.conversationsStarted, 3);
    assert.equal(monthBody.bookingRequestsCreated, 3);
    assert.equal(monthBody.appointmentsConfirmed, 1);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /api/landing/assistant/metrics devuelve ceros sin actividad', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/landing/assistant/metrics?range=today',
      headers: authHeader(app, {
        ownerId: fixture.ownerId,
        ownerEmail: fixture.ownerEmail,
        barberiaId: fixture.barberiaBId,
        sucursalId: null,
        allSucursales: true,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as Record<string, unknown>;
    assert.equal(body.conversationsStarted, 0);
    assert.equal(body.bookingRequestsCreated, 0);
    assert.equal(body.appointmentsConfirmed, 0);
    assert.equal(body.handoffsRequested, 0);
    assert.equal(body.noAvailabilityCount, 0);
    assert.equal(body.botResolvedCount, 0);
    assert.equal(body.lastActivityAt, null);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});