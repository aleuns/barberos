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

async function createPublicBookingFixture(plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' = 'PROFESSIONAL', enabled = true, multiBranch = false): Promise<BookingFixture> {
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
          slug: `landing-${suffix}`,
          title: `Landing ${suffix}`,
        },
      },
    },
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
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/availability?professionalId=${fixture.barberoId}&date=2026-05-21&serviceIds=${fixture.serviceAId}`,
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

test('POST /api/public/landing/by-slug/:slug/bookings crea turno y nota de venta pendiente asociada', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/bookings`,
      payload: {
        professionalId: fixture.barberoId,
        serviceIds: [fixture.serviceAId, fixture.serviceBId],
        date: '2026-05-21',
        horaInicio: '10:00',
        customer: {
          fullName: 'Valentina Rojas',
          phone: '5491166667777',
          email: 'valentina@example.com',
          note: 'Prefiere atención puntual.',
        },
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    assert.equal(body.summary.totalDurationMinutes, 50);
    assert.equal(body.summary.totalEstimatedPrice, 20000);

    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: body.turno.id } });
    const venta = await prisma.venta.findUniqueOrThrow({ where: { id: body.sale.id }, include: { items: true } });

    assert.equal(turno.barberoId, fixture.barberoId);
    assert.equal(turno.horaInicio, '10:00');
    assert.equal(turno.horaFin, '10:50');
    assert.equal(venta.turnoId, turno.id);
    assert.equal(venta.estado, 'BORRADOR');
    assert.equal(venta.items.length, 2);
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
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/bookings`,
      payload: {
        professionalId: fixture.barberoId,
        serviceIds: [fixture.serviceAId],
        date: '2026-05-21',
        horaInicio: '10:00',
        customer: {
          fullName: 'Valentina Rojas',
          phone: '5491166667777',
        },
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
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/bookings`,
      payload: {
        professionalId: fixture.barberoId,
        serviceIds: [fixture.serviceAId],
        date: '2026-05-21',
        horaInicio: '10:00',
        customer: {
          fullName: 'Valentina Rojas',
          phone: '5491166667777',
        },
      },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/bookings limita intentos repetidos desde la misma IP', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('INITIAL', true);

  try {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/public/landing/by-slug/${fixture.landingSlug}/bookings`,
        headers: {
          'x-forwarded-for': '203.0.113.25',
        },
        payload: {
          professionalId: fixture.barberoId,
          serviceIds: [fixture.serviceAId],
          date: '2026-05-21',
          horaInicio: '10:00',
          customer: {
            fullName: 'Valentina Rojas',
            phone: '5491166667777',
          },
        },
      });

      assert.equal(response.statusCode, 403);
    }

    const blocked = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/bookings`,
      headers: {
        'x-forwarded-for': '203.0.113.25',
      },
      payload: {
        professionalId: fixture.barberoId,
        serviceIds: [fixture.serviceAId],
        date: '2026-05-21',
        horaInicio: '10:00',
        customer: {
          fullName: 'Valentina Rojas',
          phone: '5491166667777',
        },
      },
    });

    assert.equal(blocked.statusCode, 429);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/bookings exige y respeta la Sucursal elegida en Multi Sucursal', async () => {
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
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/bookings`,
      payload: {
        professionalId: fixture.secondBarberoId,
        serviceIds: [fixture.serviceAId],
        date: '2026-05-21',
        horaInicio: '14:00',
        customer: {
          fullName: 'Valentina Rojas',
          phone: '5491166667777',
        },
      },
    });

    assert.equal(missingBranch.statusCode, 400);

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/bookings`,
      payload: {
        sucursalId: fixture.secondSucursalId,
        professionalId: fixture.secondBarberoId,
        serviceIds: [fixture.serviceAId],
        date: '2026-05-21',
        horaInicio: '14:00',
        customer: {
          fullName: 'Valentina Rojas',
          phone: '5491166667777',
        },
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: body.turno.id } });

    assert.equal(turno.sucursalId, fixture.secondSucursalId);
    assert.equal(turno.barberoId, fixture.secondBarberoId);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});