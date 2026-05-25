import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { resetPublicRateLimiterForTests } from '../lib/public-rate-limit';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type BookingFixture = {
  accountId: string;
  barberiaId: string;
  sucursalId: string;
  secondSucursalId?: string;
  ownerId: string;
  barberoId: string;
  secondBarberoId?: string;
  serviceAId: string;
  serviceBId: string;
  landingSlug: string;
};

async function createPublicBookingFixture(
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' = 'PROFESSIONAL',
  enabled = true,
  multiBranch = false,
  bookingMode: 'CALENDAR_AUTO' | 'CALENDAR_REQUEST' | 'WHATSAPP' = 'CALENDAR_AUTO',
): Promise<BookingFixture> {
  const suffix = `public-booking-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
      plan,
      businessName: `Cuenta ${suffix}`,
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
      subscription: {
        create: {
          plan,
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

  const createdBarberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      ciudad: 'Buenos Aires',
      direccion: 'Calle Falsa 123',
      telefono: '5491111111111',
      activa: true,
      sucursales: {
        create: [
          {
            nombre: 'Sucursal Principal',
            activa: true,
            direccion: 'Calle Falsa 123',
          },
          ...(multiBranch ? [{
            nombre: 'Sucursal Centro',
            activa: true,
            direccion: 'Avenida Siempreviva 742',
          }] : []),
        ],
      },
      landingConfig: {
        create: {
          enabled,
          bookingEnabled: enabled,
          bookingMode,
          bookingWhatsapp: '+54 9 11 5555-4444',
          bookingWhatsappText: 'Quiero reservar desde la landing.',
          slug: `landing-${suffix}`,
          title: `Landing ${suffix}`,
        },
      },
    },
  });

  const barberia = await prisma.barberia.findUniqueOrThrow({
    where: { id: createdBarberia.id },
    include: { sucursales: true, landingConfig: true },
  });

  await prisma.usuarioBarberia.create({
    data: {
      usuarioId: owner.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
    },
  });

  const [barbero, secondBarbero, serviceA, serviceB] = await Promise.all([
    prisma.barbero.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: barberia.sucursales[0].id,
        nombre: 'Lucia',
        apellido: suffix,
        telefono: '5491111111112',
        email: `barbero-${suffix}@example.com`,
        activeForPublicBooking: true,
      },
    }),
    multiBranch ? prisma.barbero.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: barberia.sucursales[1].id,
        nombre: 'Mateo',
        apellido: suffix,
        telefono: '5491111111113',
        email: `barbero-centro-${suffix}@example.com`,
        activeForPublicBooking: true,
      },
    }) : Promise.resolve(null),
    prisma.servicio.create({
      data: {
        barberiaId: barberia.id,
        nombre: `Corte ${suffix}`,
        categoria: 'Corte',
        duracionMinutos: 30,
        precio: 12000,
      },
    }),
    prisma.servicio.create({
      data: {
        barberiaId: barberia.id,
        nombre: `Barba ${suffix}`,
        categoria: 'Barba',
        duracionMinutos: 20,
        precio: 8000,
      },
    }),
  ]);

  return {
    accountId: account.id,
    barberiaId: barberia.id,
    sucursalId: barberia.sucursales[0].id,
    secondSucursalId: barberia.sucursales[1]?.id,
    ownerId: owner.id,
    barberoId: barbero.id,
    secondBarberoId: secondBarbero?.id ?? undefined,
    serviceAId: serviceA.id,
    serviceBId: serviceB.id,
    landingSlug: barberia.landingConfig!.slug,
  };
}

async function createAutoBooking(app: Awaited<ReturnType<typeof buildServer>>, fixture: BookingFixture, overrides?: {
  sucursalId?: string;
  barberId?: string;
  serviceId?: string;
  startsAt?: string;
}) {
  const startsAt = overrides?.startsAt ?? '2026-05-21T10:00:00.000Z';
  const holdResponse = await app.inject({
    method: 'POST',
    url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-holds`,
    payload: {
      sucursalId: overrides?.sucursalId ?? fixture.sucursalId,
      barberId: overrides?.barberId ?? fixture.barberoId,
      serviceId: overrides?.serviceId ?? fixture.serviceAId,
      startsAt,
      anyBarber: false,
    },
  });

  assert.equal(holdResponse.statusCode, 201);
  const holdBody = holdResponse.json();

  const bookingResponse = await app.inject({
    method: 'POST',
    url: `/api/public/landing/by-slug/${fixture.landingSlug}/bookings`,
    payload: {
      holdId: holdBody.hold.id,
      customerName: 'Valentina Rojas',
      customerPhone: '5491166667777',
      customerEmail: 'valentina@example.com',
      acceptsTransactionalNotifications: true,
      acceptsMarketingNotifications: false,
      preferredChannel: 'WHATSAPP',
    },
  });

  return { holdResponse, holdBody, bookingResponse, bookingBody: bookingResponse.json() };
}

async function cleanupPublicBookingFixture(fixture: BookingFixture) {
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
  await prisma.accountBranding.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

test.afterEach(() => {
  resetPublicRateLimiterForTests();
});

test('GET /api/public/landing/by-slug devuelve fallback de servicios cuando el profesional no tiene asociaciones explícitas', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}`,
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    const professional = body.professionals.find((item: { professionalId: string }) => item.professionalId === fixture.barberoId);

    assert.ok(professional);
    assert.deepEqual(professional.serviceIds.sort(), [fixture.serviceAId, fixture.serviceBId].sort());
    assert.equal(body.landing.booking.mode, 'CALENDAR_AUTO');
    assert.equal(body.landing.booking.enabled, true);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/landing/by-slug/:slug/availability respeta la agenda pública semanal del profesional', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await prisma.professionalAvailability.createMany({
      data: [
        {
          barberiaId: fixture.barberiaId,
          professionalId: fixture.barberoId,
          dayOfWeek: 4,
          startTime: '14:00',
          endTime: '16:00',
        },
      ],
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/availability?barberId=${fixture.barberoId}&sucursalId=${fixture.sucursalId}&date=2026-05-21&serviceId=${fixture.serviceAId}`,
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.ok(body.slots.length > 0);
    assert.equal(body.slots[0].horaInicio, '14:00');
    assert.ok(body.slots.every((slot: { horaInicio: string; horaFin: string }) => slot.horaInicio >= '14:00' && slot.horaFin <= '16:00'));
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/landing/by-slug/:slug/availability combina varios servicios y ajusta la duración del slot', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [
            { barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId },
            { barberiaId: fixture.barberiaId, serviceId: fixture.serviceBId },
          ],
        },
      },
    });

    await prisma.professionalAvailability.create({
      data: {
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
        dayOfWeek: 4,
        startTime: '10:00',
        endTime: '11:00',
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/availability?barberId=${fixture.barberoId}&sucursalId=${fixture.sucursalId}&date=2026-05-21&serviceIds=${fixture.serviceAId}&serviceIds=${fixture.serviceBId}`,
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.deepEqual(body.services.map((service: { serviceId: string }) => service.serviceId).sort(), [fixture.serviceAId, fixture.serviceBId].sort());
    assert.equal(body.totalDurationMinutes, 50);
    assert.equal(body.totalEstimatedPrice, 20000);
    assert.equal(body.slots.length, 1);
    assert.equal(body.slots[0].horaInicio, '10:00');
    assert.equal(body.slots[0].horaFin, '10:50');
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/booking-holds usa la duración combinada de varios servicios', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [
            { barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId },
            { barberiaId: fixture.barberiaId, serviceId: fixture.serviceBId },
          ],
        },
      },
    });

    await prisma.professionalAvailability.create({
      data: {
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
        dayOfWeek: 4,
        startTime: '10:00',
        endTime: '12:00',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-holds`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        serviceIds: [fixture.serviceAId, fixture.serviceBId],
        startsAt: '2026-05-21T10:00:00.000Z',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    assert.equal(body.hold.startsAt, '2026-05-21T10:00:00.000Z');
    assert.equal(body.hold.endsAt, '2026-05-21T10:50:00.000Z');
    assert.equal(body.totalDurationMinutes, 50);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/bookings confirma un hold y crea turno asociado', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });

    await prisma.professionalAvailability.create({
      data: {
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
        dayOfWeek: 4,
        startTime: '10:00',
        endTime: '12:00',
      },
    });

    const { bookingResponse, bookingBody } = await createAutoBooking(app, fixture);

    assert.equal(bookingResponse.statusCode, 201);

    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: bookingBody.turno.id } });

    assert.equal(turno.barberoId, fixture.barberoId);
    assert.equal(turno.horaInicio, '10:00');
    assert.equal(turno.horaFin, '10:30');
    assert.equal(turno.source, 'PUBLIC_LANDING');
    assert.equal(bookingBody.sale, null);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/bookings rechaza si la landing no está habilitada', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('PROFESSIONAL', false);

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-holds`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        startsAt: '2026-05-21T10:00:00.000Z',
      },
    });

    assert.equal(response.statusCode, 404);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/bookings rechaza si la cuenta no tiene PUBLIC_BOOKING', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('INITIAL', true);

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-holds`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        startsAt: '2026-05-21T10:00:00.000Z',
      },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/landing/by-slug expone bookingMode WHATSAPP sin datos privados internos', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('PROFESSIONAL', true, false, 'WHATSAPP');

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}`,
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.landing.booking.mode, 'WHATSAPP');
    assert.equal(body.landing.booking.whatsapp, '+54 9 11 5555-4444');
    assert.equal('barberiaId' in body.landing, false);
    assert.equal('bookingWhatsappText' in body, false);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/bookings rechaza cuando la landing usa modo WHATSAPP', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('PROFESSIONAL', true, false, 'WHATSAPP');

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-holds`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        startsAt: '2026-05-21T10:00:00.000Z',
      },
    });

    assert.equal(response.statusCode, 409);
    const body = response.json() as { message?: string };
    assert.equal(body.message, 'La landing no está configurada para confirmación automática de turnos.');
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(await prisma.venta.count({ where: { barberiaId: fixture.barberiaId } }), 0);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/booking-holds limita intentos repetidos desde la misma IP', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('PROFESSIONAL', true);

  try {
    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });

    await prisma.professionalAvailability.create({
      data: {
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
        dayOfWeek: 4,
        startTime: '10:00',
        endTime: '15:00',
      },
    });

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const hour = 10 + Math.floor(attempt / 2);
      const minute = attempt % 2 === 0 ? '00' : '30';
      const response = await app.inject({
        method: 'POST',
        url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-holds`,
        headers: {
          'x-forwarded-for': '203.0.113.25',
        },
        payload: {
          sucursalId: fixture.sucursalId,
          barberId: fixture.barberoId,
          serviceId: fixture.serviceAId,
          startsAt: `2026-05-21T${String(hour).padStart(2, '0')}:${minute}:00.000Z`,
        },
      });

      assert.equal(response.statusCode, 201);
    }

    const blocked = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-holds`,
      headers: {
        'x-forwarded-for': '203.0.113.25',
      },
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        startsAt: '2026-05-21T14:00:00.000Z',
      },
    });

    assert.equal(blocked.statusCode, 429);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/booking-holds exige y respeta la Sucursal elegida en Multi Sucursal', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, true);

  try {
    await prisma.professionalAvailability.create({
      data: {
        barberiaId: fixture.barberiaId,
        professionalId: fixture.secondBarberoId!,
        dayOfWeek: 4,
        startTime: '14:00',
        endTime: '16:00',
      },
    });

    const missingBranch = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-holds`,
      payload: {
        barberId: fixture.secondBarberoId,
        serviceId: fixture.serviceAId,
        startsAt: '2026-05-21T14:00:00.000Z',
      },
    });

    assert.equal(missingBranch.statusCode, 422);
    const missingBranchBody = missingBranch.json() as { error?: string; fields?: Record<string, string> };
    assert.equal(missingBranchBody.error, 'VALIDATION_ERROR');
    assert.equal(typeof missingBranchBody.fields?.sucursalId, 'string');

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-holds`,
      payload: {
        sucursalId: fixture.secondSucursalId,
        barberId: fixture.secondBarberoId,
        serviceId: fixture.serviceAId,
        startsAt: '2026-05-21T14:00:00.000Z',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    assert.equal(body.branch.sucursalId, fixture.secondSucursalId);
    assert.equal(body.professional.professionalId, fixture.secondBarberoId);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});