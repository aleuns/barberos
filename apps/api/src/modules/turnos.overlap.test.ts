import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { createPublicPendingBooking, loadPublicLandingContext } from '../services/public-booking';
import { rescheduleBookingAuthoritatively } from '../services/booking-lifecycle.service';
import { handleAccountWhatsAppBookingAssistantInbound } from '../services/whatsapp-booking-assistant.service';

type OverlapFixture = {
  accountId: string;
  barberiaId: string;
  sucursalId: string;
  ownerId: string;
  ownerEmail: string;
  clienteId: string;
  barberoId: string;
  servicioId: string;
  baseTurnoId: string;
};

async function createOverlapFixture(): Promise<OverlapFixture> {
  const suffix = `turnos-overlap-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      ciudad: 'Buenos Aires',
      activa: true,
      sucursales: {
        create: {
          nombre: 'Sucursal Principal',
          activa: true,
        },
      },
    },
  });

  await prisma.usuarioBarberia.create({
    data: {
      usuarioId: owner.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
    },
  });

  const sucursal = await prisma.sucursal.findFirstOrThrow({
    where: { barberiaId: barberia.id },
  });

  const [cliente, barbero, servicio] = await Promise.all([
    prisma.cliente.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        nombre: 'Cliente',
        apellido: suffix,
        telefono: '5491166666666',
      },
    }),
    prisma.barbero.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        nombre: 'Barbero',
        apellido: suffix,
        telefono: '5491177777777',
        email: `barbero-${suffix}@example.com`,
      },
    }),
    prisma.servicio.create({
      data: {
        barberiaId: barberia.id,
        nombre: `Corte ${suffix}`,
        categoria: 'Cortes',
        duracionMinutos: 30,
        precio: 15000,
      },
    }),
  ]);

  const baseTurno = await prisma.turno.create({
    data: {
      barberiaId: barberia.id,
      sucursalId: sucursal.id,
      clienteId: cliente.id,
      barberoId: barbero.id,
      servicioId: servicio.id,
      fecha: new Date('2026-06-10T10:00:00.000Z'),
      horaInicio: '10:00',
      horaFin: '10:30',
      precioEstimado: 15000,
      estado: 'PENDIENTE',
    },
  });

  await prisma.barberiaSettings.upsert({
    where: { barberiaId: barberia.id },
    update: {},
    create: {
      barberiaId: barberia.id,
      appointmentOverlapPolicy: 'BLOCK',
    },
  });

  return {
    accountId: account.id,
    barberiaId: barberia.id,
    sucursalId: sucursal.id,
    ownerId: owner.id,
    ownerEmail: owner.email,
    clienteId: cliente.id,
    barberoId: barbero.id,
    servicioId: servicio.id,
    baseTurnoId: baseTurno.id,
  };
}

async function cleanupOverlapFixture(fixture: OverlapFixture) {
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, fixture: OverlapFixture) {
  const token = app.jwt.sign({
    sub: fixture.ownerId,
    email: fixture.ownerEmail,
    barberiaId: fixture.barberiaId,
    role: 'OWNER',
  });

  return {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  };
}

async function setOverlapPolicy(barberiaId: string, policy: 'BLOCK' | 'WARN' | 'ALLOW') {
  await prisma.barberiaSettings.update({
    where: { barberiaId },
    data: { appointmentOverlapPolicy: policy },
  });
}

function createTurnoPayload(fixture: OverlapFixture) {
  return {
    clienteId: fixture.clienteId,
    barberoId: fixture.barberoId,
    servicioId: fixture.servicioId,
    fecha: '2026-06-10',
    horaInicio: '10:15',
    horaFin: '10:45',
    estado: 'PENDIENTE',
    precioEstimado: 15000,
  };
}

async function enableR2PublicBooking(fixture: OverlapFixture) {
  const slug = `slot-${fixture.barberiaId}`;
  await prisma.barbero.update({ where: { id: fixture.barberoId }, data: { activeForPublicBooking: true } });
  await prisma.professionalAvailability.createMany({
    data: Array.from({ length: 7 }, (_, dayOfWeek) => ({
      barberiaId: fixture.barberiaId,
      professionalId: fixture.barberoId,
      dayOfWeek,
      startTime: '09:00',
      endTime: '18:00',
    })),
  });
  await prisma.landingConfig.create({
    data: {
      barberiaId: fixture.barberiaId,
      enabled: true,
      bookingEnabled: true,
      bookingMode: 'CALENDAR_AUTO',
      bookingConfirmationMode: 'CALENDAR_AUTO',
      bookingWhatsappDestination: 'ASSISTED',
      whatsappAssistantEnabled: true,
      slug,
      title: 'Autoridad de slot',
      publicEmail: 'slots@example.com',
      assistantConfigJson: { enabled: true },
    },
  });
  const landing = await loadPublicLandingContext(slug);
  assert.ok(landing);
  return landing;
}

test('POST /api/turnos bloquea solapamientos cuando la policy es BLOCK', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await setOverlapPolicy(fixture.barberiaId, 'BLOCK');

    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: createTurnoPayload(fixture),
    });

    assert.equal(response.statusCode, 409);
    const body = response.json() as {
      code: string;
      overlap: boolean;
      canForce: boolean;
      conflictingAppointments: Array<{ horaInicio: string; horaFin: string; servicio: string }>;
    };
    assert.equal(body.code, 'APPOINTMENT_OVERLAP_BLOCKED');
    assert.equal(body.overlap, true);
    assert.equal(body.canForce, false);
    assert.equal(body.conflictingAppointments.length, 1);
    assert.equal(body.conflictingAppointments[0]?.horaInicio, '10:00');
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('R2: la creación interna y la reserva pública compiten bajo la misma autoridad de slot', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();
  try {
    const landing = await enableR2PublicBooking(fixture);
    const [publicResult, internalResponse] = await Promise.allSettled([
      createPublicPendingBooking({
        landing,
        sucursalId: fixture.sucursalId,
        serviceId: fixture.servicioId,
        barberId: fixture.barberoId,
        requestedStartsAt: new Date('2030-06-10T11:00:00.000Z'),
        customerName: 'Reserva pública concurrente',
        customerPhone: '2915044843',
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        operationKey: `r2-public-${fixture.barberiaId}`,
        operationOrigin: 'R2_SLOT_AUTHORITY',
      }),
      app.inject({
        method: 'POST',
        url: '/api/turnos',
        headers: authHeader(app, fixture),
        payload: {
          clienteId: fixture.clienteId,
          barberoId: fixture.barberoId,
          servicioId: fixture.servicioId,
          fecha: '2030-06-10',
          horaInicio: '11:00',
          horaFin: '11:30',
          estado: 'PENDIENTE',
          precioEstimado: 15000,
        },
      }),
    ]);
    const internal = internalResponse.status === 'fulfilled' ? internalResponse.value : null;
    assert.equal([publicResult.status === 'fulfilled', internal?.statusCode === 201].filter(Boolean).length, 1);
    assert.ok(publicResult.status === 'rejected' || internal?.statusCode === 409);
    assert.equal(await prisma.turno.count({
      where: { barberiaId: fixture.barberiaId, horaInicio: '11:00' },
    }), 1);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('R2: la confirmación WhatsApp ACCOUNT y la agenda interna compiten por el mismo slot', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();
  try {
    await enableR2PublicBooking(fixture);
    const startsAt = new Date('2030-06-10T15:00:00.000Z');
    const channel = await prisma.whatsAppChannel.create({
      data: {
        ownerType: 'ACCOUNT',
        useCase: 'TENANT_BOOKING',
        provider: 'META_CLOUD',
        status: 'CONECTADO',
        accountId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        phoneNumberId: `r2-phone-${fixture.barberiaId}`,
        wabaId: `r2-waba-${fixture.barberiaId}`,
      },
    });
    const thread = await prisma.conversationThread.create({
      data: {
        channel: 'WHATSAPP', provider: 'META_CLOUD', whatsappChannelId: channel.id,
        externalContactKey: `r2-whatsapp-${fixture.barberiaId}`, externalContactId: '5492915044844',
        displayName: 'Camila WhatsApp', participantKind: 'CLIENTE', resolutionStatus: 'UNRESOLVED',
        barberiaId: fixture.barberiaId, cuentaId: fixture.accountId, sucursalId: fixture.sucursalId,
      },
    });
    await prisma.whatsAppBookingSession.create({
      data: {
        threadId: thread.id, accountId: fixture.accountId, barberiaId: fixture.barberiaId,
        whatsappChannelId: channel.id, customerWaId: '5492915044844', customerPhone: '2915044844',
        customerName: 'Camila WhatsApp', state: 'ASKING_CONFIRMATION', selectedSucursalId: fixture.sucursalId,
        selectedServiceId: fixture.servicioId, selectedProfessionalId: fixture.barberoId,
        selectedSlotStart: startsAt, selectedSlotEnd: new Date(startsAt.getTime() + 30 * 60_000),
        metadataJson: { confirmationStage: 'ASKING_CONFIRMATION' },
      },
    });
    const [whatsapp, internal] = await Promise.all([
      handleAccountWhatsAppBookingAssistantInbound({
        whatsappChannelId: channel.id, accountId: fixture.accountId, barberiaId: fixture.barberiaId,
        threadId: thread.id, inboundMessageId: `r2-inbound-${fixture.barberiaId}`,
        phoneNumber: '2915044844', whatsappContactId: '5492915044844', waId: '5492915044844',
        displayName: 'Camila WhatsApp', text: 'confirmar', occurredAt: new Date(),
      }),
      app.inject({
        method: 'POST', url: '/api/turnos', headers: authHeader(app, fixture),
        payload: {
          clienteId: fixture.clienteId, barberoId: fixture.barberoId, servicioId: fixture.servicioId,
          fecha: '2030-06-10', horaInicio: '12:00', horaFin: '12:30', estado: 'PENDIENTE', precioEstimado: 15000,
        },
      }),
    ]);
    assert.equal(whatsapp.handled, true);
    assert.ok(internal.statusCode === 201 || internal.statusCode === 409);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId, horaInicio: '12:00' } }), 1);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('R2: public booking y booking lifecycle no confirman ambos el destino ocupado', async () => {
  const fixture = await createOverlapFixture();
  try {
    const landing = await enableR2PublicBooking(fixture);
    const moving = await prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId, sucursalId: fixture.sucursalId, clienteId: fixture.clienteId,
        barberoId: fixture.barberoId, servicioId: fixture.servicioId,
        fecha: new Date('2030-06-10T16:00:00.000Z'), horaInicio: '13:00', horaFin: '13:30',
        precioEstimado: 15000, estado: 'PENDIENTE',
      },
    });
    const [publicResult, moved] = await Promise.allSettled([
      createPublicPendingBooking({
        landing, sucursalId: fixture.sucursalId, serviceId: fixture.servicioId, barberId: fixture.barberoId,
        requestedStartsAt: new Date('2030-06-10T15:00:00.000Z'), customerName: 'Pública', customerPhone: '2915044843',
        acceptsTransactionalNotifications: true, acceptsMarketingNotifications: false,
        operationKey: `r2-public-lifecycle-${fixture.barberiaId}`, operationOrigin: 'R2_SLOT_AUTHORITY',
      }),
      rescheduleBookingAuthoritatively({
        cuentaId: fixture.accountId, barberiaId: fixture.barberiaId, turnoId: moving.id,
        operationKey: 'r2-public-lifecycle-move', origin: 'R2_SLOT_AUTHORITY', sucursalId: fixture.sucursalId,
        serviceId: fixture.servicioId, barberoId: fixture.barberoId, fecha: '2030-06-10',
        horaInicio: '12:00', horaFin: '12:30', estado: 'PENDIENTE', reason: 'Competencia pública.',
      }),
    ]);
    const lifecycle = moved.status === 'fulfilled' ? moved.value : null;
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId, horaInicio: '12:00' } }), 1);
    assert.equal(Number(publicResult.status === 'fulfilled') + Number(lifecycle?.result === 'RESCHEDULED_PENDING_APPROVAL'), 1);
  } finally {
    await cleanupOverlapFixture(fixture);
  }
});

test('R2: dos creaciones internas concurrentes dejan un único turno cuando la policy es BLOCK', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();
  try {
    const payload = {
      clienteId: fixture.clienteId,
      barberoId: fixture.barberoId,
      servicioId: fixture.servicioId,
      fecha: '2026-06-10',
      horaInicio: '11:00',
      horaFin: '11:30',
      estado: 'PENDIENTE',
      precioEstimado: 15000,
    };
    const [first, second] = await Promise.all([
      app.inject({ method: 'POST', url: '/api/turnos', headers: authHeader(app, fixture), payload }),
      app.inject({ method: 'POST', url: '/api/turnos', headers: authHeader(app, fixture), payload }),
    ]);
    assert.deepEqual([first.statusCode, second.statusCode].sort(), [201, 409]);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId, horaInicio: '11:00' } }), 1);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('R2: una creación interna y una reprogramación compiten por el mismo slot', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();
  try {
    const moving = await prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: fixture.clienteId,
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        fecha: new Date('2026-06-10T12:00:00.000Z'),
        horaInicio: '12:00',
        horaFin: '12:30',
        precioEstimado: 15000,
        estado: 'PENDIENTE',
      },
    });
    const [rescheduled, internal] = await Promise.all([
      rescheduleBookingAuthoritatively({
        cuentaId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        turnoId: moving.id,
        operationKey: 'r2-internal-reschedule',
        origin: 'R2_SLOT_AUTHORITY',
        sucursalId: fixture.sucursalId,
        serviceId: fixture.servicioId,
        barberoId: fixture.barberoId,
        fecha: '2026-06-10',
        horaInicio: '11:00',
        horaFin: '11:30',
        estado: 'PENDIENTE',
        reason: 'Competencia de slot.',
      }),
      app.inject({
        method: 'POST',
        url: '/api/turnos',
        headers: authHeader(app, fixture),
        payload: {
          clienteId: fixture.clienteId,
          barberoId: fixture.barberoId,
          servicioId: fixture.servicioId,
          fecha: '2026-06-10',
          horaInicio: '11:00',
          horaFin: '11:30',
          estado: 'PENDIENTE',
          precioEstimado: 15000,
        },
      }),
    ]);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId, horaInicio: '11:00' } }), 1);
    assert.ok(rescheduled.result === 'RESCHEDULED_PENDING_APPROVAL' || rescheduled.result === 'SLOT_UNAVAILABLE');
    assert.ok(internal.statusCode === 201 || internal.statusCode === 409);
    assert.equal(Number(rescheduled.result === 'RESCHEDULED_PENDING_APPROVAL') + Number(internal.statusCode === 201), 1);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('R2: dos reprogramaciones distintas hacia un slot bloqueado confirman sólo una', async () => {
  const fixture = await createOverlapFixture();
  try {
    const second = await prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: fixture.clienteId,
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        fecha: new Date('2026-06-10T12:00:00.000Z'),
        horaInicio: '12:00',
        horaFin: '12:30',
        precioEstimado: 15000,
        estado: 'PENDIENTE',
      },
    });
    const buildInput = (turnoId: string, operationKey: string) => ({
      cuentaId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      turnoId,
      operationKey,
      origin: 'R2_SLOT_AUTHORITY',
      sucursalId: fixture.sucursalId,
      serviceId: fixture.servicioId,
      barberoId: fixture.barberoId,
      fecha: '2026-06-10',
      horaInicio: '11:00',
      horaFin: '11:30',
      estado: 'PENDIENTE' as const,
      reason: 'Competencia de reprogramación.',
    });
    const [first, secondResult] = await Promise.all([
      rescheduleBookingAuthoritatively(buildInput(fixture.baseTurnoId, 'r2-reschedule-a')),
      rescheduleBookingAuthoritatively(buildInput(second.id, 'r2-reschedule-b')),
    ]);
    assert.equal([first.result, secondResult.result].filter((result) => result === 'RESCHEDULED_PENDING_APPROVAL').length, 1);
    assert.equal([first.result, secondResult.result].filter((result) => result === 'SLOT_UNAVAILABLE').length, 1);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId, horaInicio: '11:00' } }), 1);
  } finally {
    await cleanupOverlapFixture(fixture);
  }
});

test('R2: operaciones concurrentes para profesionales distintos conservan ambos resultados', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();
  try {
    const other = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Otro',
        apellido: 'Profesional',
        telefono: '5491111111113',
        professionalServices: { create: { barberiaId: fixture.barberiaId, serviceId: fixture.servicioId } },
      },
    });
    const payload = {
      clienteId: fixture.clienteId, servicioId: fixture.servicioId, fecha: '2026-06-10',
      horaInicio: '11:00', horaFin: '11:30', estado: 'PENDIENTE', precioEstimado: 15000,
    };
    const [first, second] = await Promise.all([
      app.inject({ method: 'POST', url: '/api/turnos', headers: authHeader(app, fixture), payload: { ...payload, barberoId: fixture.barberoId } }),
      app.inject({ method: 'POST', url: '/api/turnos', headers: authHeader(app, fixture), payload: { ...payload, barberoId: other.id } }),
    ]);
    assert.equal(first.statusCode, 201);
    assert.equal(second.statusCode, 201);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId, horaInicio: '11:00' } }), 2);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('R2: reprogramaciones cruzadas toman origen y destino ordenados sin dejar estado intermedio', async () => {
  const fixture = await createOverlapFixture();
  try {
    const other = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Cruce',
        apellido: 'Profesional',
        telefono: '5491111111114',
        professionalServices: { create: { barberiaId: fixture.barberiaId, serviceId: fixture.servicioId } },
      },
    });
    const second = await prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId, sucursalId: fixture.sucursalId, clienteId: fixture.clienteId,
        barberoId: other.id, servicioId: fixture.servicioId, fecha: new Date('2026-06-10T12:00:00.000Z'),
        horaInicio: '12:00', horaFin: '12:30', precioEstimado: 15000, estado: 'PENDIENTE',
      },
    });
    const common = {
      cuentaId: fixture.accountId, barberiaId: fixture.barberiaId, origin: 'R2_SLOT_AUTHORITY',
      sucursalId: fixture.sucursalId, serviceId: fixture.servicioId, fecha: '2026-06-10',
      horaInicio: '13:00', horaFin: '13:30', estado: 'PENDIENTE' as const, reason: 'Cruce de profesionales.',
    };
    const [first, secondResult] = await Promise.all([
      rescheduleBookingAuthoritatively({ ...common, turnoId: fixture.baseTurnoId, operationKey: 'r2-cross-a', barberoId: other.id }),
      rescheduleBookingAuthoritatively({ ...common, turnoId: second.id, operationKey: 'r2-cross-b', barberoId: fixture.barberoId }),
    ]);
    assert.equal(first.result, 'RESCHEDULED_PENDING_APPROVAL');
    assert.equal(secondResult.result, 'RESCHEDULED_PENDING_APPROVAL');
    const moved = await prisma.turno.findMany({ where: { id: { in: [fixture.baseTurnoId, second.id] } }, select: { id: true, barberoId: true, horaInicio: true } });
    assert.deepEqual(new Set(moved.map((turno) => `${turno.barberoId}:${turno.horaInicio}`)), new Set([`${other.id}:13:00`, `${fixture.barberoId}:13:00`]));
  } finally {
    await cleanupOverlapFixture(fixture);
  }
});

test('POST /api/turnos advierte y permite forzar cuando la policy es WARN', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await setOverlapPolicy(fixture.barberiaId, 'WARN');

    const warningResponse = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: createTurnoPayload(fixture),
    });

    assert.equal(warningResponse.statusCode, 409);
    const warningBody = warningResponse.json() as { code: string; canForce: boolean };
    assert.equal(warningBody.code, 'APPOINTMENT_OVERLAP_WARNING');
    assert.equal(warningBody.canForce, true);

    const forcedResponse = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: {
        ...createTurnoPayload(fixture),
        forceOverlap: true,
      },
    });

    assert.equal(forcedResponse.statusCode, 201);
    const forcedBody = forcedResponse.json() as { horaInicio: string; horaFin: string };
    assert.equal(forcedBody.horaInicio, '10:15');
    assert.equal(forcedBody.horaFin, '10:45');
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('PATCH /api/turnos advierte y permite forzar edición cuando la policy es WARN', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await setOverlapPolicy(fixture.barberiaId, 'WARN');

    const turno = await prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: fixture.clienteId,
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        fecha: new Date('2026-06-10T11:00:00.000Z'),
        horaInicio: '11:00',
        horaFin: '11:30',
        precioEstimado: 15000,
        estado: 'PENDIENTE',
      },
    });

    const warningResponse = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}`,
      headers: authHeader(app, fixture),
      payload: {
        horaInicio: '10:15',
        horaFin: '10:45',
      },
    });

    assert.equal(warningResponse.statusCode, 409);
    const warningBody = warningResponse.json() as { code: string; canForce: boolean };
    assert.equal(warningBody.code, 'APPOINTMENT_OVERLAP_WARNING');
    assert.equal(warningBody.canForce, true);

    const forcedResponse = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}`,
      headers: authHeader(app, fixture),
      payload: {
        horaInicio: '10:15',
        horaFin: '10:45',
        forceOverlap: true,
      },
    });

    assert.equal(forcedResponse.statusCode, 200);
    const forcedBody = forcedResponse.json() as { horaInicio: string; horaFin: string };
    assert.equal(forcedBody.horaInicio, '10:15');
    assert.equal(forcedBody.horaFin, '10:45');
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos conserva ALLOW bajo dos creaciones concurrentes', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await setOverlapPolicy(fixture.barberiaId, 'ALLOW');

    const [first, second] = await Promise.all([
      app.inject({ method: 'POST', url: '/api/turnos', headers: authHeader(app, fixture), payload: createTurnoPayload(fixture) }),
      app.inject({ method: 'POST', url: '/api/turnos', headers: authHeader(app, fixture), payload: createTurnoPayload(fixture) }),
    ]);
    assert.equal(first.statusCode, 201);
    assert.equal(second.statusCode, 201);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId, horaInicio: '10:15' } }), 2);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos no considera solapado cuando un turno empieza al terminar el otro', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await setOverlapPolicy(fixture.barberiaId, 'BLOCK');

    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: {
        ...createTurnoPayload(fixture),
        horaInicio: '10:30',
        horaFin: '11:00',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as { horaInicio: string; horaFin: string };
    assert.equal(body.horaInicio, '10:30');
    assert.equal(body.horaFin, '11:00');
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos rechaza un servicio no habilitado para el barbero', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    const manicura = await prisma.servicio.create({
      data: {
        barberiaId: fixture.barberiaId,
        nombre: 'Manicura test',
        categoria: 'Manicuria',
        duracionMinutos: 45,
        precio: 20000,
      },
    });

    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.servicioId }],
        },
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: {
        ...createTurnoPayload(fixture),
        servicioId: manicura.id,
        horaInicio: '11:00',
        horaFin: '11:45',
        precioEstimado: 20000,
      },
    });

    assert.equal(response.statusCode, 400);
    assert.match(response.body, /servicio elegido no está habilitado/i);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos falla si no se informa barberoId', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    const payload = createTurnoPayload(fixture) as Record<string, unknown>;
    delete payload.barberoId;

    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload,
    });

    assert.equal(response.statusCode, 400);
    assert.match(response.body, /debes seleccionar un barbero/i);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos falla si el barbero pertenece a otra barbería', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();
  const foreignFixture = await createOverlapFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: {
        ...createTurnoPayload(fixture),
        barberoId: foreignFixture.barberoId,
        horaInicio: '11:00',
        horaFin: '11:30',
      },
    });

    assert.equal(response.statusCode, 400);
    assert.match(response.body, /barbero válido de esta barbería/i);
  } finally {
    await cleanupOverlapFixture(foreignFixture);
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos rechaza horarios fuera de la agenda habilitada del barbero', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await prisma.professionalAvailability.create({
      data: {
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
        dayOfWeek: 3,
        startTime: '14:00',
        endTime: '18:00',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: {
        ...createTurnoPayload(fixture),
        fecha: '2026-06-10',
        horaInicio: '11:00',
        horaFin: '11:30',
      },
    });

    assert.equal(response.statusCode, 400);
    assert.match(response.body, /fuera de la agenda habilitada/i);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});
