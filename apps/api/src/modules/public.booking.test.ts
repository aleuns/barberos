import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import type { PublicBookingWhatsappHandoffStatus } from '@prisma/client';
import { resetPublicRateLimiterForTests } from '../lib/public-rate-limit';
import { env } from '../lib/env';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { formatNaiveDateInputValue } from '@barberos/shared';
import { cleanupExpiredOperationalPublicBookingRequests, cleanupExpiredWaitingPublicBookingRequests } from '../services/public-booking';
import { secretService } from '../services/secret.service';
import { systemSettingsService } from '../services/system-settings.service';
import { issuePublicBookingCustomerPortalToken, resolvePublicBookingReplyTo } from '../services/public-booking-access';

type BookingFixture = {
  accountId: string;
  accountBusinessName: string;
  barberiaId: string;
  sucursalId: string;
  secondSucursalId?: string;
  ownerId: string;
  ownerEmail: string;
  publicReplyToEmail: string;
  barberoId: string;
  secondBarberoId?: string;
  serviceAId: string;
  serviceBId: string;
  landingSlug: string;
};

function addUtcMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

function setUtcTime(date: Date, hour: number, minute = 0) {
  const copy = new Date(date);
  copy.setUTCHours(hour, minute, 0, 0);
  return copy;
}

function getNextWeekdayStart(dayOfWeek: number, hour: number, minute = 0, minDaysAhead = 1) {
  const candidate = new Date();
  candidate.setUTCDate(candidate.getUTCDate() + minDaysAhead);
  candidate.setUTCHours(hour, minute, 0, 0);

  while (candidate.getUTCDay() !== dayOfWeek) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }

  return candidate;
}

function getNextOperationalStart(hour: number, minute = 0, minDaysAhead = 1) {
  const candidate = new Date();
  candidate.setUTCDate(candidate.getUTCDate() + minDaysAhead);
  candidate.setUTCHours(hour, minute, 0, 0);

  while (candidate.getUTCDay() === 0 || candidate.getUTCDay() === 6) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }

  return candidate;
}

function getPreviousOperationalStart(hour: number, minute = 0, minDaysBack = 1) {
  const candidate = new Date();
  candidate.setUTCDate(candidate.getUTCDate() - minDaysBack);
  candidate.setUTCHours(hour, minute, 0, 0);

  while (candidate.getUTCDay() === 0 || candidate.getUTCDay() === 6) {
    candidate.setUTCDate(candidate.getUTCDate() - 1);
  }

  return candidate;
}

async function moveRequestToRequestedSlot(
  requestId: string,
  startsAt: Date,
  durationMinutes = 30,
  overrides?: {
    status?: 'PENDING' | 'WAITING_WHATSAPP_CONFIRMATION' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';
    customerName?: string;
    publicRef?: string | null;
    publicRefExpiresAt?: Date | null;
    whatsappHandoffStatus?: PublicBookingWhatsappHandoffStatus;
  },
) {
  await prisma.publicBookingRequest.update({
    where: { id: requestId },
    data: {
      requestedStartsAt: startsAt,
      requestedEndsAt: addUtcMinutes(startsAt, durationMinutes),
      status: overrides?.status,
      customerName: overrides?.customerName,
      publicRef: overrides?.publicRef,
      publicRefExpiresAt: overrides?.publicRefExpiresAt,
      whatsappHandoffStatus: overrides?.whatsappHandoffStatus,
    },
  });
}

async function createPublicBookingFixture(
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' = 'MULTI_BRANCH',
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
          publicEmail: `turnos-${suffix}@example.com`,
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
    accountBusinessName: account.businessName,
    barberiaId: barberia.id,
    sucursalId: barberia.sucursales[0].id,
    secondSucursalId: barberia.sucursales[1]?.id,
    ownerId: owner.id,
    ownerEmail: owner.email,
    publicReplyToEmail: barberia.landingConfig!.publicEmail!,
    barberoId: barbero.id,
    secondBarberoId: secondBarbero?.id ?? undefined,
    serviceAId: serviceA.id,
    serviceBId: serviceB.id,
    landingSlug: barberia.landingConfig!.slug,
  };
}

function ownerAuthHeader(
  app: Awaited<ReturnType<typeof buildServer>>,
  fixture: BookingFixture,
  options?: { sucursalId?: string | null },
) {
  const token = app.jwt.sign({
    sub: fixture.ownerId,
    email: fixture.ownerEmail,
    barberiaId: fixture.barberiaId,
    role: 'OWNER',
    sucursalId: options?.sucursalId ?? undefined,
    allSucursales: options?.sucursalId === null,
  });

  return {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  };
}

async function setOverlapPolicy(barberiaId: string, policy: 'BLOCK' | 'WARN' | 'ALLOW') {
  await prisma.barberiaSettings.upsert({
    where: { barberiaId },
    update: { appointmentOverlapPolicy: policy },
    create: {
      barberiaId,
      appointmentOverlapPolicy: policy,
    },
  });
}

async function createPendingBookingRequest(
  app: Awaited<ReturnType<typeof buildServer>>,
  fixture: BookingFixture,
  requestedStartsAt = '2026-05-21T10:00:00.000Z',
  overrides?: {
    sucursalId?: string;
    barberId?: string;
    serviceId?: string;
  },
) {
  const response = await app.inject({
    method: 'POST',
    url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-requests`,
    payload: {
      sucursalId: overrides?.sucursalId ?? fixture.sucursalId,
      barberId: overrides?.barberId ?? fixture.barberoId,
      serviceId: overrides?.serviceId ?? fixture.serviceAId,
      requestedStartsAt,
      customerName: 'Valentina Rojas',
      customerPhone: '+54 9 291 123 4567',
      customerEmail: 'valentina@example.com',
      message: 'Solicitud desde la landing',
      acceptsTransactionalNotifications: true,
      acceptsMarketingNotifications: false,
      preferredChannel: 'WHATSAPP',
      anyBarber: false,
    },
  });

  assert.equal(response.statusCode, 201);
  const body = response.json() as { request: { id: string } };
  return body.request.id;
}

async function createConflictingTurno(fixture: BookingFixture, overrides?: { horaInicio?: string; horaFin?: string }) {
  return prisma.turno.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: (await prisma.cliente.create({
        data: {
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          nombre: 'Cliente',
          apellido: `Conflicto-${Date.now()}`,
          telefono: '5491100000000',
        },
      })).id,
      barberoId: fixture.barberoId,
      servicioId: fixture.serviceAId,
      fecha: new Date('2026-05-21T00:00:00.000Z'),
      horaInicio: overrides?.horaInicio ?? '10:00',
      horaFin: overrides?.horaFin ?? '10:30',
      precioEstimado: 12000,
      estado: 'PENDIENTE',
    },
  });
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
      customerPhone: '+54 9 291 123 4567',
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

async function cleanupSmtpConfig() {
  await prisma.systemSecret.deleteMany({ where: { key: { in: ['smtp.user', 'smtp.pass'] } } });
  await prisma.systemSetting.deleteMany({ where: { key: { in: ['smtp.host', 'smtp.port', 'smtp.secure', 'smtp.from', 'smtp.reply_to', 'smtp.last_error'] } } });
}

async function configureSmtpForTest(actorUserId: string) {
  await cleanupSmtpConfig();

  await systemSettingsService.setSetting({
    key: 'smtp.host',
    value: 'smtp.test.local',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await systemSettingsService.setSetting({
    key: 'smtp.port',
    value: '587',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await systemSettingsService.setSetting({
    key: 'smtp.secure',
    value: 'false',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await systemSettingsService.setSetting({
    key: 'smtp.from',
    value: 'Barberos Test <no-reply@example.com>',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await systemSettingsService.setSetting({
    key: 'smtp.reply_to',
    value: 'support@example.com',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await secretService.setSecret({
    key: 'smtp.user',
    value: 'tester@example.com',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
  await secretService.setSecret({
    key: 'smtp.pass',
    value: 'smtp-test-password',
    category: 'communications',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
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
    assert.equal(body.slots[0].status, 'AVAILABLE');
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/landing/by-slug/:slug/availability incluye horarios no disponibles marcados en gris logico', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await prisma.professionalAvailability.create({
      data: {
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
        dayOfWeek: 4,
        startTime: '10:00',
        endTime: '11:00',
      },
    });

    await prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        barberoId: fixture.barberoId,
        clienteId: (await prisma.cliente.create({
          data: {
            barberiaId: fixture.barberiaId,
            sucursalId: fixture.sucursalId,
            nombre: 'Cliente',
            apellido: `Disponibilidad-${Date.now()}`,
            telefono: '5491100000001',
          },
        })).id,
        servicioId: fixture.serviceAId,
        fecha: new Date('2026-05-21T00:00:00.000Z'),
        horaInicio: '10:00',
        horaFin: '10:30',
        estado: 'PENDIENTE',
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/availability?barberId=${fixture.barberoId}&sucursalId=${fixture.sucursalId}&date=2026-05-21&serviceId=${fixture.serviceAId}`,
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      slots: Array<{ horaInicio: string; horaFin: string; professionalId: string; status: 'AVAILABLE' | 'UNAVAILABLE' }>;
    };

    assert.deepEqual(
      body.slots.map((slot) => ({ horaInicio: slot.horaInicio, status: slot.status })),
      [
        { horaInicio: '10:00', status: 'UNAVAILABLE' },
        { horaInicio: '10:15', status: 'UNAVAILABLE' },
        { horaInicio: '10:30', status: 'AVAILABLE' },
      ],
    );
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/landing/by-slug/:slug/availability mantiene el día consultado y omite horarios ya pasados de hoy en Argentina', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();
  const RealDate = Date;

  class MockDate extends RealDate {
    constructor(value?: string | number | Date) {
      super(value ?? '2026-06-08T15:57:00.000Z');
    }

    static now() {
      return new RealDate('2026-06-08T15:57:00.000Z').getTime();
    }

    static parse(value: string) {
      return RealDate.parse(value);
    }

    static UTC(...args: Parameters<typeof Date.UTC>) {
      return RealDate.UTC(...args);
    }
  }

  try {
    globalThis.Date = MockDate as DateConstructor;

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
        dayOfWeek: 1,
        startTime: '12:00',
        endTime: '15:00',
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/availability?barberId=${fixture.barberoId}&sucursalId=${fixture.sucursalId}&date=2026-06-08&serviceId=${fixture.serviceAId}`,
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      slots: Array<{ horaInicio: string; horaFin: string; status: 'AVAILABLE' | 'UNAVAILABLE' }>;
    };

    assert.equal(body.slots.length > 0, true);
    assert.equal(body.slots[0]?.horaInicio, '13:15');
    assert.equal(body.slots.some((slot) => slot.horaInicio < '13:15'), false);
  } finally {
    globalThis.Date = RealDate;
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/landing/by-slug/:slug/availability bloquea siempre solicitudes públicas pendientes', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    const futureBase = new Date();
    futureBase.setUTCDate(futureBase.getUTCDate() + 2);
    futureBase.setUTCHours(10, 0, 0, 0);
    const futureDate = futureBase.toISOString().slice(0, 10);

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
        dayOfWeek: futureBase.getUTCDay(),
        startTime: '10:00',
        endTime: '11:00',
      },
    });

    await createPendingBookingRequest(app, fixture, futureBase.toISOString());

    const response = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/availability?barberId=${fixture.barberoId}&sucursalId=${fixture.sucursalId}&date=${futureDate}&serviceId=${fixture.serviceAId}`,
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      slots: Array<{ horaInicio: string; status: 'AVAILABLE' | 'UNAVAILABLE' }>;
    };

    assert.deepEqual(
      body.slots.map((slot) => ({ horaInicio: slot.horaInicio, status: slot.status })),
      [
        { horaInicio: '10:00', status: 'UNAVAILABLE' },
        { horaInicio: '10:15', status: 'UNAVAILABLE' },
        { horaInicio: '10:30', status: 'AVAILABLE' },
      ],
    );
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public-booking-requests con status ACTIVE incluye pendientes y esperando WhatsApp', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    const futureBase = getNextOperationalStart(14, 0, 2);
    const pendingRequestId = await createPendingBookingRequest(app, fixture, new Date(futureBase).toISOString());

    const waitingDate = new Date(futureBase);
    waitingDate.setUTCHours(15, 0, 0, 0);
    const waitingRequestId = await createPendingBookingRequest(app, fixture, waitingDate.toISOString());

    const approvedDate = new Date(futureBase);
    approvedDate.setUTCHours(16, 0, 0, 0);
    const approvedRequestId = await createPendingBookingRequest(app, fixture, approvedDate.toISOString());

    const expiredDate = new Date();
    expiredDate.setUTCDate(expiredDate.getUTCDate() - 2);
    expiredDate.setUTCHours(11, 0, 0, 0);
    const overdueRequestId = await createPendingBookingRequest(app, fixture, expiredDate.toISOString());

    await prisma.publicBookingRequest.update({
      where: { id: waitingRequestId },
      data: { status: 'WAITING_WHATSAPP_CONFIRMATION' },
    });

    await prisma.publicBookingRequest.update({
      where: { id: approvedRequestId },
      data: { status: 'APPROVED' },
    });

    await prisma.publicBookingRequest.update({
      where: { id: overdueRequestId },
      data: { status: 'WAITING_WHATSAPP_CONFIRMATION' },
    });

    const activeResponse = await app.inject({
      method: 'GET',
      url: '/api/public-booking-requests?status=ACTIVE',
      headers: ownerAuthHeader(app, fixture),
    });

    assert.equal(activeResponse.statusCode, 200);
    assert.deepEqual(
      (activeResponse.json() as Array<{ id: string; status: string }>).map((item) => ({ id: item.id, status: item.status })),
      [
        { id: pendingRequestId, status: 'PENDING' },
        { id: waitingRequestId, status: 'WAITING_WHATSAPP_CONFIRMATION' },
      ],
    );
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('cleanupExpiredWaitingPublicBookingRequests vence solo el handoff y no expira la solicitud futura', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'WHATSAPP');

  try {
    const futureStart = getNextOperationalStart(14, 0, 2);

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-requests`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        requestedStartsAt: futureStart.toISOString(),
        customerName: 'Lorelita',
        customerPhone: '+54 9 291 123 4567',
        customerEmail: 'lorelita@example.com',
        message: 'Quiero confirmar por WhatsApp.',
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        preferredChannel: 'WHATSAPP',
        anyBarber: false,
      },
    });

    assert.equal(response.statusCode, 201);
    const requestId = response.json().request.id as string;

    const expiryMoment = new Date();
    expiryMoment.setUTCDate(expiryMoment.getUTCDate() + 1);

    await prisma.publicBookingRequest.update({
      where: { id: requestId },
      data: {
        status: 'WAITING_WHATSAPP_CONFIRMATION',
        publicRef: 'BF-EXPIRE',
        publicRefExpiresAt: new Date(expiryMoment.getTime() - 60_000),
        whatsappHandoffStatus: 'WAITING',
      },
    });

    await cleanupExpiredWaitingPublicBookingRequests(expiryMoment);

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(request.status, 'WAITING_WHATSAPP_CONFIRMATION');
    assert.equal(request.whatsappHandoffStatus, 'EXPIRED');
    assert.ok(request.requestedEndsAt >= expiryMoment);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public-booking-requests respeta la sucursal activa del Owner', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, true, 'CALENDAR_REQUEST');

  try {
    const futureBase = getNextOperationalStart(14, 0, 2);

    await prisma.barbero.updateMany({
      where: { id: { in: [fixture.barberoId, fixture.secondBarberoId!] } },
      data: { activeForPublicBooking: true },
    });

    const principalRequestId = await createPendingBookingRequest(app, fixture, new Date(futureBase).toISOString());

    const secondaryDate = new Date(futureBase);
    secondaryDate.setUTCHours(15, 0, 0, 0);
    const secondaryRequestId = await createPendingBookingRequest(
      app,
      fixture,
      secondaryDate.toISOString(),
      { sucursalId: fixture.secondSucursalId!, barberId: fixture.secondBarberoId! },
    );

    const principalResponse = await app.inject({
      method: 'GET',
      url: '/api/public-booking-requests?status=ACTIVE',
      headers: ownerAuthHeader(app, fixture, { sucursalId: fixture.sucursalId }),
    });

    assert.equal(principalResponse.statusCode, 200);
    assert.deepEqual(
      (principalResponse.json() as Array<{ id: string }>).map((item) => item.id),
      [principalRequestId],
    );

    const secondaryResponse = await app.inject({
      method: 'GET',
      url: '/api/public-booking-requests?status=ACTIVE',
      headers: ownerAuthHeader(app, fixture, { sucursalId: fixture.secondSucursalId! }),
    });

    assert.equal(secondaryResponse.statusCode, 200);
    assert.deepEqual(
      (secondaryResponse.json() as Array<{ id: string }>).map((item) => item.id),
      [secondaryRequestId],
    );
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/notifications para Owner devuelve nueva solicitud pública aunque tenga otra sucursal activa', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, true, 'CALENDAR_REQUEST');

  try {
    const requestId = await createPendingBookingRequest(app, fixture, '2026-05-21T10:00:00.000Z', {
      sucursalId: fixture.sucursalId,
      barberId: fixture.barberoId,
    });

    const unreadCountResponse = await app.inject({
      method: 'GET',
      url: '/api/notifications/unread-count',
      headers: ownerAuthHeader(app, fixture, { sucursalId: fixture.secondSucursalId! }),
    });

    assert.equal(unreadCountResponse.statusCode, 200);
    const unreadCountBody = unreadCountResponse.json() as { total: number; byArea: { appointmentRequests: number } };
    assert.equal(unreadCountBody.total > 0, true);
    assert.equal(unreadCountBody.byArea.appointmentRequests > 0, true);

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/notifications?limit=12&status=unread',
      headers: ownerAuthHeader(app, fixture, { sucursalId: fixture.secondSucursalId! }),
    });

    assert.equal(listResponse.statusCode, 200);
    const listBody = listResponse.json() as Array<{ type: string; entityId: string; title: string; area: string }>;
    assert.equal(listBody.some((item) => item.type === 'APPOINTMENT_REQUEST_CREATED' && item.entityId === requestId), true);
    assert.equal(listBody.some((item) => item.title === 'Nueva solicitud de turno' && item.area === 'appointmentRequests'), true);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public-booking-requests con todas las sucursales devuelve las sucursales permitidas', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, true, 'CALENDAR_REQUEST');

  try {
    const futureBase = new Date();
    futureBase.setUTCDate(futureBase.getUTCDate() + 3);
    futureBase.setUTCHours(14, 0, 0, 0);
    const principalRequestId = await createPendingBookingRequest(app, fixture, new Date(futureBase).toISOString());

    const secondaryDate = new Date(futureBase);
    secondaryDate.setUTCHours(15, 0, 0, 0);
    const secondaryRequestId = await createPendingBookingRequest(
      app,
      fixture,
      secondaryDate.toISOString(),
      { sucursalId: fixture.secondSucursalId!, barberId: fixture.secondBarberoId! },
    );

    const response = await app.inject({
      method: 'GET',
      url: '/api/public-booking-requests?status=ACTIVE',
      headers: ownerAuthHeader(app, fixture, { sucursalId: null }),
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(
      (response.json() as Array<{ id: string }>).map((item) => item.id),
      [principalRequestId, secondaryRequestId],
    );
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public-booking-requests con status EXPIRED incluye expiradas y activas vencidas', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    const creationBase = getNextOperationalStart(14, 0, 2);
    const expiredRequestId = await createPendingBookingRequest(app, fixture, creationBase.toISOString());

    const secondaryCreationDate = setUtcTime(creationBase, 15, 0);
    const overdueActiveRequestId = await createPendingBookingRequest(app, fixture, secondaryCreationDate.toISOString());

    const futureDate = getNextOperationalStart(16, 0, 2);
    const futurePendingRequestId = await createPendingBookingRequest(app, fixture, futureDate.toISOString());

    const pastBase = getPreviousOperationalStart(14, 0, 3);
    await moveRequestToRequestedSlot(expiredRequestId, pastBase, 30, { status: 'EXPIRED' });

    const overdueDate = setUtcTime(pastBase, 15, 0);
    await moveRequestToRequestedSlot(overdueActiveRequestId, overdueDate, 30, { status: 'WAITING_WHATSAPP_CONFIRMATION' });

    const response = await app.inject({
      method: 'GET',
      url: '/api/public-booking-requests?status=EXPIRED',
      headers: ownerAuthHeader(app, fixture),
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(
      (response.json() as Array<{ id: string }>).map((item) => item.id),
      [expiredRequestId, overdueActiveRequestId],
    );
    assert.ok(!(response.json() as Array<{ id: string }>).some((item) => item.id === futurePendingRequestId));
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public-booking-requests con status ACTIVE devuelve solicitud futura aunque el handoff esté expirado', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'WHATSAPP');

  try {
    const futureStart = getNextOperationalStart(14, 0, 2);

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-requests`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        requestedStartsAt: futureStart.toISOString(),
        customerName: 'Loreley Maria Bolo',
        customerPhone: '+54 9 291 555 4444',
        customerEmail: 'loreley@example.com',
        message: 'Necesito reprogramar por WhatsApp.',
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        preferredChannel: 'WHATSAPP',
        anyBarber: false,
      },
    });

    assert.equal(response.statusCode, 201);
    const requestId = response.json().request.id as string;

    const expiryMoment = new Date();
    expiryMoment.setUTCDate(expiryMoment.getUTCDate() + 1);

    await prisma.publicBookingRequest.update({
      where: { id: requestId },
      data: {
        status: 'WAITING_WHATSAPP_CONFIRMATION',
        publicRef: 'BF-LORELY',
        publicRefExpiresAt: new Date(expiryMoment.getTime() - 60_000),
        whatsappHandoffStatus: 'WAITING',
      },
    });

    await cleanupExpiredWaitingPublicBookingRequests(expiryMoment);

    const activeResponse = await app.inject({
      method: 'GET',
      url: '/api/public-booking-requests?status=ACTIVE',
      headers: ownerAuthHeader(app, fixture),
    });

    assert.equal(activeResponse.statusCode, 200);
    const rows = activeResponse.json() as Array<{ id: string; status: string }>;
    assert.ok(rows.some((item) => item.id === requestId && item.status === 'WAITING_WHATSAPP_CONFIRMATION'));

    const expiredResponse = await app.inject({
      method: 'GET',
      url: '/api/public-booking-requests?status=EXPIRED',
      headers: ownerAuthHeader(app, fixture),
    });

    assert.equal(expiredResponse.statusCode, 200);
    assert.ok(!(expiredResponse.json() as Array<{ id: string }>).some((item) => item.id === requestId));
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('cleanupExpiredOperationalPublicBookingRequests expira solicitudes operativas sólo cuando requestedEndsAt ya pasó', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    const creationBase = getNextOperationalStart(14, 0, 2);
    const overdueRequestId = await createPendingBookingRequest(app, fixture, creationBase.toISOString());

    const futureStart = setUtcTime(getNextOperationalStart(14, 0, 3), 15, 0);
    const futureRequestId = await createPendingBookingRequest(app, fixture, futureStart.toISOString());

    const pastStart = getPreviousOperationalStart(14, 0, 2);
    await moveRequestToRequestedSlot(overdueRequestId, pastStart);

    await prisma.publicBookingRequest.update({
      where: { id: futureRequestId },
      data: { status: 'WAITING_WHATSAPP_CONFIRMATION' },
    });

    await cleanupExpiredOperationalPublicBookingRequests(new Date());

    const [overdueRequest, futureRequest] = await Promise.all([
      prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: overdueRequestId } }),
      prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: futureRequestId } }),
    ]);

    assert.equal(overdueRequest.status, 'EXPIRED');
    assert.equal(futureRequest.status, 'WAITING_WHATSAPP_CONFIRMATION');
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public-booking-requests con status ACTIVE usa hora local operativa para WAITING_WHATSAPP_CONFIRMATION', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');
  const RealDate = Date;

  class MockDate extends RealDate {
    constructor(value?: string | number | Date) {
      super(value ?? '2026-06-08T16:30:00.000Z');
    }

    static now() {
      return new RealDate('2026-06-08T16:30:00.000Z').getTime();
    }

    static parse(value: string) {
      return RealDate.parse(value);
    }

    static UTC(...args: Parameters<typeof Date.UTC>) {
      return RealDate.UTC(...args);
    }
  }

  try {
    const creationBase = getNextWeekdayStart(1, 13, 45, 2);
    const futureWaitingId = await createPendingBookingRequest(app, fixture, creationBase.toISOString());
    const overdueWaitingId = await createPendingBookingRequest(app, fixture, setUtcTime(creationBase, 15, 0).toISOString());

    globalThis.Date = MockDate as DateConstructor;

    await moveRequestToRequestedSlot(futureWaitingId, new Date('2026-06-08T13:45:00.000Z'), 30, {
      customerName: 'Ruben',
      status: 'WAITING_WHATSAPP_CONFIRMATION',
    });

    await moveRequestToRequestedSlot(overdueWaitingId, new Date('2026-06-08T12:30:00.000Z'), 30, {
      customerName: 'Marta',
      status: 'WAITING_WHATSAPP_CONFIRMATION',
    });

    const [activeResponse, expiredResponse] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/public-booking-requests?status=ACTIVE',
        headers: ownerAuthHeader(app, fixture),
      }),
      app.inject({
        method: 'GET',
        url: '/api/public-booking-requests?status=EXPIRED',
        headers: ownerAuthHeader(app, fixture),
      }),
    ]);

    assert.equal(activeResponse.statusCode, 200);
    assert.equal(expiredResponse.statusCode, 200);

    const activeRows = activeResponse.json() as Array<{ id: string; customerName: string; status: string }>;
    const expiredRows = expiredResponse.json() as Array<{ id: string; customerName: string; status: string }>;

    assert.equal(activeRows.some((item) => item.id === futureWaitingId && item.customerName === 'Ruben' && item.status === 'WAITING_WHATSAPP_CONFIRMATION'), true);
    assert.equal(activeRows.some((item) => item.id === overdueWaitingId), false);
    assert.equal(expiredRows.some((item) => item.id === futureWaitingId), false);
    assert.equal(expiredRows.some((item) => item.id === overdueWaitingId && item.customerName === 'Marta'), true);
  } finally {
    globalThis.Date = RealDate;
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('cleanupExpiredOperationalPublicBookingRequests usa hora local operativa para expirar solicitudes', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    const creationBase = getNextWeekdayStart(1, 13, 45, 2);
    const stillActiveId = await createPendingBookingRequest(app, fixture, creationBase.toISOString());
    const expiredId = await createPendingBookingRequest(app, fixture, setUtcTime(creationBase, 15, 0).toISOString());

    await moveRequestToRequestedSlot(stillActiveId, new Date('2026-06-08T13:45:00.000Z'), 30, {
      customerName: 'Ruben',
      status: 'WAITING_WHATSAPP_CONFIRMATION',
    });

    await moveRequestToRequestedSlot(expiredId, new Date('2026-06-08T12:30:00.000Z'), 30, {
      customerName: 'Marta',
      status: 'WAITING_WHATSAPP_CONFIRMATION',
    });

    await cleanupExpiredOperationalPublicBookingRequests(new Date('2026-06-08T16:30:00.000Z'));

    const [stillActiveRequest, expiredRequest] = await Promise.all([
      prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: stillActiveId } }),
      prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: expiredId } }),
    ]);

    assert.equal(stillActiveRequest.status, 'WAITING_WHATSAPP_CONFIRMATION');
    assert.equal(expiredRequest.status, 'EXPIRED');
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public-booking-requests con status ALL respeta la sucursal activa', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, true, 'CALENDAR_REQUEST');

  try {
    const futureBase = getNextOperationalStart(14, 0, 2);
    const principalRequestId = await createPendingBookingRequest(app, fixture, new Date(futureBase).toISOString());

    const secondaryDate = new Date(futureBase);
    secondaryDate.setUTCHours(15, 0, 0, 0);
    const secondaryRequestId = await createPendingBookingRequest(
      app,
      fixture,
      secondaryDate.toISOString(),
      { sucursalId: fixture.secondSucursalId!, barberId: fixture.secondBarberoId! },
    );

    await prisma.publicBookingRequest.update({
      where: { id: secondaryRequestId },
      data: { status: 'APPROVED' },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/public-booking-requests',
      headers: ownerAuthHeader(app, fixture, { sucursalId: fixture.secondSucursalId! }),
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(
      (response.json() as Array<{ id: string }>).map((item) => item.id),
      [secondaryRequestId],
    );
    assert.ok(!(response.json() as Array<{ id: string }>).some((item) => item.id === principalRequestId));
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('PATCH /api/public-booking-requests/:id permite editar una solicitud esperando WhatsApp', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });

    const requestId = await createPendingBookingRequest(app, fixture);
    await prisma.publicBookingRequest.update({
      where: { id: requestId },
      data: { status: 'WAITING_WHATSAPP_CONFIRMATION' },
    });

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/public-booking-requests/${requestId}`,
      headers: ownerAuthHeader(app, fixture),
      payload: {
        customerName: 'Valentina Ajustada',
        customerPhone: '+54 9 291 123 4567',
        customerEmail: 'valentina@example.com',
        requestedDate: '2026-05-21',
        horaInicio: '10:30',
        horaFin: '11:00',
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        message: 'Reagendada desde el panel',
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { customerName: string; status: string; requestedStartsAt: string };
    assert.equal(body.customerName, 'Valentina Ajustada');
    assert.equal(body.status, 'WAITING_WHATSAPP_CONFIRMATION');
    assert.equal(body.requestedStartsAt, '2026-05-21T10:30:00.000Z');
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('PATCH /api/public-booking-requests/:id informa claramente cuando el profesional no atiende en la sucursal de la solicitud', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, true, 'CALENDAR_REQUEST');

  try {
    const requestId = await createPendingBookingRequest(app, fixture);

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/public-booking-requests/${requestId}`,
      headers: ownerAuthHeader(app, fixture),
      payload: {
        customerName: 'Valentina Rojas',
        customerPhone: '+54 9 291 123 4567',
        customerEmail: 'valentina@example.com',
        requestedDate: '2026-05-21',
        horaInicio: '10:00',
        horaFin: '10:30',
        barberId: fixture.secondBarberoId,
        serviceId: fixture.serviceAId,
        message: 'Solicitud desde la landing',
      },
    });

    assert.equal(response.statusCode, 400);
    assert.equal(response.json().message, 'El profesional seleccionado no atiende en la sucursal de esta solicitud.');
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

test('POST /api/public-booking-requests/:id/approve bloquea solicitud conflictiva cuando la policy es BLOCK', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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

    await setOverlapPolicy(fixture.barberiaId, 'BLOCK');
    const requestId = await createPendingBookingRequest(app, fixture);
    await createConflictingTurno(fixture);

    const response = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(response.statusCode, 409);
    const body = response.json() as { message: string; overlapPolicy: string; canForce: boolean };
    assert.equal(body.message, 'No se puede aprobar esta solicitud porque el horario ya está ocupado y la política actual no permite sobreturnos.');
    assert.equal(body.overlapPolicy, 'BLOCK');
    assert.equal(body.canForce, false);

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(request.status, 'PENDING');
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public-booking-requests/:id/approve permite aprobar una solicitud esperando WhatsApp', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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

    const requestId = await createPendingBookingRequest(app, fixture);
    await prisma.publicBookingRequest.update({
      where: { id: requestId },
      data: { status: 'WAITING_WHATSAPP_CONFIRMATION' },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().request.status, 'APPROVED');
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public-booking-requests/:id/approve permite forzar una solicitud conflictiva cuando la policy es WARN', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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

    await setOverlapPolicy(fixture.barberiaId, 'WARN');
    const requestId = await createPendingBookingRequest(app, fixture);
    await createConflictingTurno(fixture);

    const warningResponse = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(warningResponse.statusCode, 409);
    const warningBody = warningResponse.json() as { overlapPolicy: string; canForce: boolean; message: string };
    assert.equal(warningBody.overlapPolicy, 'WARN');
    assert.equal(warningBody.canForce, true);
    assert.equal(warningBody.message, 'La solicitud pública entra en conflicto con otro turno y requiere confirmación adicional para aprobarla.');

    const forcedResponse = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: { forceOverlap: true },
    });

    assert.equal(forcedResponse.statusCode, 200);
    const forcedBody = forcedResponse.json() as { turnoId: string };
    assert.ok(forcedBody.turnoId);

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(request.status, 'APPROVED');
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 2);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public-booking-requests/:id/approve aprueba solicitud conflictiva cuando la policy es ALLOW', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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

    await setOverlapPolicy(fixture.barberiaId, 'ALLOW');
    const requestId = await createPendingBookingRequest(app, fixture);
    await createConflictingTurno(fixture);

    const response = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { turnoId: string };
    assert.ok(body.turnoId);

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(request.status, 'APPROVED');
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 2);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public-booking-requests/:id/approve aprueba solicitud pública sin conflicto y crea turno', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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
        dayOfWeek: 1,
        startTime: '13:00',
        endTime: '15:00',
      },
    });

    await setOverlapPolicy(fixture.barberiaId, 'ALLOW');
    const requestId = await createPendingBookingRequest(app, fixture, '2026-06-08T13:45:00.000Z');

    const response = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: { forceOverlap: true },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { turnoId: string };
    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: body.turnoId } });
    assert.equal(formatNaiveDateInputValue(turno.fecha), '2026-06-08');
    assert.equal(turno.horaInicio, '13:45');
    assert.equal(turno.horaFin, '14:15');
    assert.equal(turno.estado, 'CONFIRMADO');
    assert.equal(turno.source, 'PUBLIC_LANDING');

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(request.status, 'APPROVED');
    assert.equal(request.approvedTurnoId, turno.id);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public-booking-requests/:id/approve conserva la hora local operativa sin restar el offset de Argentina', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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
        dayOfWeek: 1,
        startTime: '13:00',
        endTime: '15:00',
      },
    });

    const requestId = await createPendingBookingRequest(app, fixture, '2026-06-08T13:45:00.000Z');

    const response = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { turnoId: string };

    const turnosResponse = await app.inject({
      method: 'GET',
      url: '/api/turnos?fecha=2026-06-08',
      headers: ownerAuthHeader(app, fixture),
    });

    assert.equal(turnosResponse.statusCode, 200);
    const turnos = turnosResponse.json() as Array<{ id: string; horaInicio: string; horaFin: string; estado: string; source?: string }>;
    const approvedTurno = turnos.find((item) => item.id === body.turnoId);

    assert.ok(approvedTurno);
    assert.equal(approvedTurno?.horaInicio, '13:45');
    assert.equal(approvedTurno?.horaFin, '14:15');
    assert.equal(approvedTurno?.estado, 'CONFIRMADO');
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/bookings rechaza si la landing no está habilitada', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', false);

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

test('GET /api/public/landing/by-slug expone el modo base de reserva y la derivación final por WhatsApp sin datos privados internos', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'WHATSAPP');

  try {
    const response = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}`,
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.landing.booking.mode, 'CALENDAR_REQUEST');
    assert.equal(body.landing.booking.confirmationMode, 'CALENDAR_REQUEST');
    assert.equal(body.landing.booking.opensWhatsappAtEnd, true);
    assert.equal(body.landing.booking.whatsapp, '+54 9 11 5555-4444');
    assert.equal(body.account.realPlan, 'MULTI_BRANCH');
    assert.equal(body.account.effectivePlan, 'MULTI_BRANCH');
    assert.equal(body.account.features.multiBranch, true);
    assert.equal('barberiaId' in body.landing, false);
    assert.equal('bookingWhatsappText' in body, false);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/bookings rechaza cuando la landing usa modo WHATSAPP', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'WHATSAPP');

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

test('POST /api/public/landing/by-slug/:slug/booking-requests crea solicitud en espera y handoff cuando usa WhatsApp asistido', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'WHATSAPP');

  try {
    await prisma.landingConfig.update({
      where: { barberiaId: fixture.barberiaId },
      data: {
        bookingMode: 'WHATSAPP',
        bookingConfirmationMode: 'CALENDAR_REQUEST',
        bookingWhatsappDestination: 'ASSISTED',
        bookingWhatsapp: '+54 9 11 5555-4444',
      },
    });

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
        dayOfWeek: 3,
        startTime: '15:00',
        endTime: '18:00',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-requests`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        requestedStartsAt: '2026-05-20T15:00:00.000Z',
        customerName: 'Camila Torres',
        customerPhone: '+54 9 291 123 4567',
        customerEmail: 'camila@example.com',
        message: 'Quiero confirmar por WhatsApp.',
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        preferredChannel: 'WHATSAPP',
        anyBarber: false,
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      request: { id: string; status: string; publicRef: string | null; publicRefExpiresAt: string | null; whatsappHandoffStatus: string | null };
      handoff: { destination: string; publicRef: string; whatsappUrl: string | null; whatsappMessage: string; expiresAt: string } | null;
    };

    assert.equal(body.request.status, 'WAITING_WHATSAPP_CONFIRMATION');
    assert.equal(body.request.whatsappHandoffStatus, 'WAITING');
    assert.match(body.request.publicRef ?? '', /^BF-[A-Z0-9]{6}$/);
    assert.equal(body.handoff?.destination, 'ASSISTED');
    assert.equal(body.handoff?.publicRef, body.request.publicRef);
    assert.ok(body.handoff?.whatsappUrl?.startsWith('https://wa.me/5491155554444?text='));
    assert.match(body.handoff?.whatsappMessage ?? '', /Código: BF-[A-Z0-9]{6}/);

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: body.request.id } });
    assert.equal(request.status, 'WAITING_WHATSAPP_CONFIRMATION');
    assert.equal(request.whatsappHandoffStatus, 'WAITING');
    assert.equal(request.contactPhoneNormalized, '+5492911234567');
    const notifications = await prisma.appNotification.findMany({
      where: { entityId: request.id },
      orderBy: { createdAt: 'asc' },
    });
    assert.equal(notifications.length > 0, true);
    assert.equal(notifications[0]?.type, 'APPOINTMENT_REQUEST_CREATED');
    assert.equal(notifications[0]?.title, 'Nueva solicitud de turno');
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/booking-requests en BUSINESS guarda la solicitud sin requerir handoff asistido', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'WHATSAPP');

  try {
    await prisma.landingConfig.update({
      where: { barberiaId: fixture.barberiaId },
      data: {
        bookingMode: 'WHATSAPP',
        bookingConfirmationMode: 'CALENDAR_REQUEST',
        bookingWhatsappDestination: 'BUSINESS',
        bookingWhatsapp: '+54 9 291 5044843',
      },
    });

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
        dayOfWeek: 3,
        startTime: '15:00',
        endTime: '18:00',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-requests`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        requestedStartsAt: '2026-05-20T15:00:00.000Z',
        customerName: 'Camila Torres',
        customerPhone: '+54 9 291 123 4567',
        customerEmail: 'camila@example.com',
        message: 'Quiero seguir por WhatsApp del negocio.',
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        preferredChannel: 'WHATSAPP',
        anyBarber: false,
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      request: { id: string; status: string; publicRef: string | null; whatsappHandoffStatus: string | null };
      handoff: unknown;
    };

    assert.equal(body.request.status, 'PENDING');
    assert.equal(body.request.whatsappHandoffStatus, 'NONE');
    assert.equal(body.request.publicRef, null);
    assert.equal(body.handoff, null);

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: body.request.id } });
    assert.equal(request.status, 'PENDING');
    assert.equal(request.whatsappHandoffStatus, 'NONE');
    assert.equal(request.contactPhoneNormalized, '+5492911234567');
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/booking-requests conserva customerName aunque vincule un cliente existente', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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

    const existingCustomer = await prisma.cliente.create({
      data: {
        cuentaId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Rodolfo',
        apellido: 'Moreno',
        telefono: '+54 9 291 123 4567',
        normalizedPhone: '+5492911234567',
        email: 'josefinamorenobolo@gmail.com',
      },
    });

    const requestedStart = getNextWeekdayStart(4, 10, 0, 2);

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-requests`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        requestedStartsAt: requestedStart.toISOString(),
        customerName: 'Ale',
        customerPhone: '+54 9 291 123 4567',
        customerEmail: 'josefinamorenobolo@gmail.com',
        message: 'Reserva pública para otra persona',
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        preferredChannel: 'WHATSAPP',
        anyBarber: false,
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as { request: { id: string; customerName: string } };
    assert.equal(body.request.customerName, 'Ale');

    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: body.request.id } });
    assert.equal(request.customerName, 'Ale');
    assert.equal(request.customerId, existingCustomer.id);

    const persistedCustomer = await prisma.cliente.findUniqueOrThrow({ where: { id: existingCustomer.id } });
    assert.equal(persistedCustomer.nombre, 'Rodolfo');
    assert.equal(persistedCustomer.apellido, 'Moreno');
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public-booking-requests/:id/approve expone en el turno el nombre declarado en la solicitud pública', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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

    const existingCustomer = await prisma.cliente.create({
      data: {
        cuentaId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Rodolfo',
        apellido: 'Moreno',
        telefono: '+54 9 291 123 4567',
        normalizedPhone: '+5492911234567',
        email: 'josefinamorenobolo@gmail.com',
      },
    });

    const requestedStart = getNextWeekdayStart(4, 10, 0, 2);
    const requestedDate = formatNaiveDateInputValue(requestedStart);

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-requests`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        requestedStartsAt: requestedStart.toISOString(),
        customerName: 'Ale',
        customerPhone: '+54 9 291 123 4567',
        customerEmail: 'josefinamorenobolo@gmail.com',
        message: 'Reserva pública para otra persona',
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        preferredChannel: 'WHATSAPP',
        anyBarber: false,
      },
    });

    assert.equal(createResponse.statusCode, 201);
    const createBody = createResponse.json() as { request: { id: string } };

    const approveResponse = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${createBody.request.id}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(approveResponse.statusCode, 200);

    const turnosResponse = await app.inject({
      method: 'GET',
      url: `/api/turnos?fecha=${requestedDate}`,
      headers: ownerAuthHeader(app, fixture),
    });

    assert.equal(turnosResponse.statusCode, 200);
    const turnos = turnosResponse.json() as Array<{
      cliente: { id: string; nombre: string; apellido: string };
      customerDisplayName?: string;
      linkedCustomerName?: string | null;
      publicBookingRequest?: { id: string; customerName: string } | null;
    }>;
    assert.equal(turnos.length, 1);
    assert.equal(turnos[0]?.cliente.id, existingCustomer.id);
    assert.equal(turnos[0]?.cliente.nombre, 'Rodolfo');
    assert.equal(turnos[0]?.customerDisplayName, 'Ale');
    assert.equal(turnos[0]?.linkedCustomerName, 'Rodolfo Moreno');
    assert.equal(turnos[0]?.publicBookingRequest?.customerName, 'Ale');
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/booking-requests rechaza teléfono corto inválido', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'WHATSAPP');

  try {
    await prisma.landingConfig.update({
      where: { barberiaId: fixture.barberiaId },
      data: {
        bookingMode: 'WHATSAPP',
        bookingConfirmationMode: 'CALENDAR_REQUEST',
        bookingWhatsappDestination: 'ASSISTED',
        bookingWhatsapp: '+54 9 11 5555-4444',
      },
    });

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
        dayOfWeek: 3,
        startTime: '15:00',
        endTime: '18:00',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-requests`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        requestedStartsAt: '2026-05-20T15:00:00.000Z',
        customerName: 'Camila Torres',
        customerPhone: '555',
        customerEmail: 'camila@example.com',
        message: 'Quiero confirmar por WhatsApp.',
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        preferredChannel: 'WHATSAPP',
        anyBarber: false,
      },
    });

    assert.equal(response.statusCode, 400);
    assert.equal((response.json() as { message: string }).message, 'Ingresá un número válido con código de país. Ejemplo: +54 9 291 123 4567.');
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/booking-requests rechaza teléfono con letras', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'WHATSAPP');

  try {
    await prisma.landingConfig.update({
      where: { barberiaId: fixture.barberiaId },
      data: {
        bookingMode: 'WHATSAPP',
        bookingConfirmationMode: 'CALENDAR_REQUEST',
        bookingWhatsappDestination: 'ASSISTED',
        bookingWhatsapp: '+54 9 11 5555-4444',
      },
    });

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
        dayOfWeek: 3,
        startTime: '15:00',
        endTime: '18:00',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/booking-requests`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        requestedStartsAt: '2026-05-20T15:00:00.000Z',
        customerName: 'Camila Torres',
        customerPhone: '+54 9 291 ABC 4567',
        customerEmail: 'camila@example.com',
        message: 'Quiero confirmar por WhatsApp.',
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        preferredChannel: 'WHATSAPP',
        anyBarber: false,
      },
    });

    assert.equal(response.statusCode, 400);
    assert.equal((response.json() as { message: string }).message, 'Ingresá un número válido con código de país. Ejemplo: +54 9 291 123 4567.');
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/booking-holds limita intentos repetidos desde la misma IP', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true);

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

test('POST /api/public-booking-requests/:id/notify reenvia email con Reply-To del salón y link seguro de portal', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');
  const previousAppBaseUrl = process.env.APP_BASE_URL;
  const previousNodeEnv = process.env.NODE_ENV;
  const previousEncryptionKey = env.SYSTEM_SECRET_ENCRYPTION_KEY;
  process.env.APP_BASE_URL = 'https://app.barberos.test';

  try {
    process.env.NODE_ENV = 'test';
    env.SYSTEM_SECRET_ENCRYPTION_KEY = 'test-public-booking-smtp-key-123456';
    await configureSmtpForTest(fixture.ownerId);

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

    const requestId = await createPendingBookingRequest(app, fixture);

    const response = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/notify`,
      headers: ownerAuthHeader(app, fixture),
      payload: { channel: 'email' },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      sent: boolean;
      replyTo?: string | null;
      notification: { portalUrl?: string | null; replyToConfigured?: boolean; messageText: string };
    };

    assert.equal(body.sent, true);
    assert.equal(body.replyTo, resolvePublicBookingReplyTo({
      publicEmail: fixture.publicReplyToEmail,
      businessName: fixture.accountBusinessName,
    }));
    assert.equal(body.notification.replyToConfigured, true);
    assert.ok(body.notification.portalUrl?.startsWith('https://app.barberos.test/booking/'));
    assert.match(body.notification.messageText, /Gestioná tu solicitud desde este enlace seguro:/);

    const persistedToken = await prisma.publicBookingAccessToken.findFirst({
      where: { publicBookingRequestId: requestId },
    });
    assert.ok(persistedToken);

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.ok(updatedRequest.publicLastEmailSentAt);
  } finally {
    process.env.APP_BASE_URL = previousAppBaseUrl;
    process.env.NODE_ENV = previousNodeEnv;
    env.SYSTEM_SECRET_ENCRYPTION_KEY = previousEncryptionKey;
    await cleanupSmtpConfig();
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public-booking-requests/:id/approve guarda el approvedTurnoId en la solicitud pública', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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

    const requestId = await createPendingBookingRequest(app, fixture, '2026-05-21T11:00:00.000Z');
    const response = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { turnoId: string };
    const request = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(request.approvedTurnoId, body.turnoId);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/booking-access/:token/confirm registra confirmación del cliente y crea notificación interna', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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

    const requestId = await createPendingBookingRequest(app, fixture, '2026-05-21T10:00:00.000Z');
    const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: fixture.barberiaId,
      publicBookingRequestId: requestId,
      metadata: { issuedFrom: 'TEST' },
    }));

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/public/booking-access/${issued.rawToken}`,
    });

    assert.equal(getResponse.statusCode, 200);
    const getBody = getResponse.json() as { actions: { canConfirm: boolean } };
    assert.equal(getBody.actions.canConfirm, true);

    const confirmResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/confirm`,
    });

    assert.equal(confirmResponse.statusCode, 200);
    const confirmBody = confirmResponse.json() as { booking: { customerActions: { confirmedAt?: string | null } } };
    assert.ok(confirmBody.booking.customerActions.confirmedAt);

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.ok(updatedRequest.customerConfirmedAt);

    const notificationCount = await prisma.appNotification.count({
      where: {
        barberiaId: fixture.barberiaId,
        entityId: requestId,
        type: 'APPOINTMENT_REQUEST_UPDATED',
      },
    });
    assert.ok(notificationCount > 0);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/booking-access/:token/cancel sobre turno aprobado cancela el turno real y la request queda cerrada', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    const requestedStartsAt = getNextOperationalStart(10, 0).toISOString();
    const requestedDayOfWeek = new Date(requestedStartsAt).getUTCDay();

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
        dayOfWeek: requestedDayOfWeek,
        startTime: '10:00',
        endTime: '12:00',
      },
    });

    const requestId = await createPendingBookingRequest(app, fixture, requestedStartsAt);
    const approveResponse = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(approveResponse.statusCode, 200);
    const approveBody = approveResponse.json() as { turnoId: string };

    const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: fixture.barberiaId,
      publicBookingRequestId: requestId,
      metadata: { issuedFrom: 'TEST' },
    }));

    const cancelResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/cancel`,
    });

    assert.equal(cancelResponse.statusCode, 200);
    const cancelBody = cancelResponse.json() as { actions: { canCancel: boolean }; booking: { status: string; customerActions: { cancelledAt?: string | null } } };
    assert.equal(cancelBody.booking.status, 'CANCELLED');
    assert.ok(cancelBody.booking.customerActions.cancelledAt);
    assert.equal(cancelBody.actions.canCancel, false);

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(updatedRequest.status, 'CANCELLED');
    assert.ok(updatedRequest.customerCancelledAt);

    const updatedTurno = await prisma.turno.findUniqueOrThrow({ where: { id: approveBody.turnoId } });
    assert.equal(updatedTurno.estado, 'CANCELADO');
    assert.equal(updatedTurno.estadoAtencion, 'CANCELADO');
    assert.equal(updatedTurno.estadoCobro, 'NO_APLICA');
    assert.ok(updatedTurno.observaciones?.includes('Cancelado por el cliente desde portal seguro'));

    const notificationCount = await prisma.appNotification.count({
      where: {
        barberiaId: fixture.barberiaId,
        entityId: requestId,
        type: 'APPOINTMENT_REQUEST_UPDATED',
      },
    });
    assert.ok(notificationCount > 0);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/booking-access/:token/request-change sobre turno aprobado cancela el turno real y devuelve CTA para reservar otro', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    const requestedStartsAt = getNextOperationalStart(10, 0).toISOString();
    const requestedDayOfWeek = new Date(requestedStartsAt).getUTCDay();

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
        dayOfWeek: requestedDayOfWeek,
        startTime: '10:00',
        endTime: '12:00',
      },
    });

    const requestId = await createPendingBookingRequest(app, fixture, requestedStartsAt);
    const approveResponse = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(approveResponse.statusCode, 200);
    const approveBody = approveResponse.json() as { turnoId: string };

    const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: fixture.barberiaId,
      publicBookingRequestId: requestId,
      metadata: { issuedFrom: 'TEST' },
    }));

    const requestChangeResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/request-change`,
      payload: {
        confirmCancellation: true,
      },
    });

    assert.equal(requestChangeResponse.statusCode, 200);
    const responseBody = requestChangeResponse.json() as {
      booking: {
        status: string;
        approvedTurno?: { estado?: string | null } | null;
        customerActions: {
          changeRequestedAt?: string | null;
          cancelledAt?: string | null;
        };
      };
      actions: {
        canRequestChange: boolean;
        rebookPath?: string | null;
        rebookLabel?: string | null;
      };
    };
    assert.equal(responseBody.booking.status, 'CANCELLED');
    assert.equal(responseBody.booking.approvedTurno?.estado, 'CANCELADO');
    assert.equal(responseBody.booking.customerActions.changeRequestedAt ?? null, null);
    assert.ok(responseBody.booking.customerActions.cancelledAt);
    assert.equal(responseBody.actions.canRequestChange, false);
    assert.equal(responseBody.actions.rebookLabel, 'Reservar nuevo turno');
    assert.ok(responseBody.actions.rebookPath?.startsWith('/turnos/'));

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(updatedRequest.status, 'CANCELLED');
    assert.equal(updatedRequest.customerChangeRequestedAt, null);
    assert.equal(updatedRequest.customerChangeRequestMessage, null);
    assert.equal(updatedRequest.customerChangeRequestedDatePreference, null);
    assert.equal(updatedRequest.customerChangeRequestedTimePreference, null);
    assert.ok(updatedRequest.customerCancelledAt);

    const approvedTurno = await prisma.turno.findUniqueOrThrow({ where: { id: updatedRequest.approvedTurnoId! } });
    assert.equal(approvedTurno.id, approveBody.turnoId);
    assert.equal(approvedTurno.estado, 'CANCELADO');
    assert.equal(approvedTurno.estadoAtencion, 'CANCELADO');
    assert.equal(approvedTurno.estadoCobro, 'NO_APLICA');

    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 1);
    assert.equal(await prisma.technicalAuditLog.count({
      where: {
        entityType: 'PublicBookingRequest',
        entityId: requestId,
        action: 'PUBLIC_BOOKING_REQUEST_CUSTOMER_CHANGE_REQUESTED',
      },
    }), 0);
    assert.equal(await prisma.technicalAuditLog.count({
      where: {
        entityType: 'Turno',
        entityId: approveBody.turnoId,
        action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_SENT',
      },
    }), 0);
    assert.ok(await prisma.technicalAuditLog.count({
      where: {
        entityType: 'PublicBookingRequest',
        entityId: requestId,
        action: 'PUBLIC_BOOKING_REQUEST_CUSTOMER_CANCELLED_FOR_REBOOK',
      },
    }) > 0);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/booking-access/:token/request-change sobre turno aprobado exige confirmación explícita antes de cancelar', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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

    const requestId = await createPendingBookingRequest(app, fixture, '2026-05-21T10:00:00.000Z');
    const approveResponse = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(approveResponse.statusCode, 200);

    const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: fixture.barberiaId,
      publicBookingRequestId: requestId,
      metadata: { issuedFrom: 'TEST' },
    }));

    const requestChangeResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/request-change`,
      payload: {},
    });

    assert.equal(requestChangeResponse.statusCode, 422);
    assert.match(requestChangeResponse.body, /confirmá la cancelación/i);

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(updatedRequest.status, 'APPROVED');
    assert.equal(updatedRequest.customerCancelledAt, null);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/booking-access/:token/request-change no permite repetir la acción si el turno ya fue cancelado', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    const requestedStartsAt = getNextOperationalStart(10, 0).toISOString();
    const requestedDayOfWeek = new Date(requestedStartsAt).getUTCDay();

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
        dayOfWeek: requestedDayOfWeek,
        startTime: '10:00',
        endTime: '12:00',
      },
    });

    const requestId = await createPendingBookingRequest(app, fixture, requestedStartsAt);
    const approveResponse = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(approveResponse.statusCode, 200);

    const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: fixture.barberiaId,
      publicBookingRequestId: requestId,
      metadata: { issuedFrom: 'TEST' },
    }));

    const firstResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/request-change`,
      payload: { confirmCancellation: true },
    });

    assert.equal(firstResponse.statusCode, 200);

    const secondResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/request-change`,
      payload: { confirmCancellation: true },
    });

    assert.equal(secondResponse.statusCode, 409);
    assert.match(secondResponse.body, /ya no admite acciones/i);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/booking-access/:token/request-change bloquea el flujo si el turno ya fue atendido', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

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

    const requestId = await createPendingBookingRequest(app, fixture, '2026-05-21T10:00:00.000Z');
    const approveResponse = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(approveResponse.statusCode, 200);
    const approveBody = approveResponse.json() as { turnoId: string };

    await prisma.turno.update({
      where: { id: approveBody.turnoId },
      data: {
        estado: 'ATENDIDO',
        estadoAtencion: 'ATENDIDO',
      },
    });

    const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: fixture.barberiaId,
      publicBookingRequestId: requestId,
      metadata: { issuedFrom: 'TEST' },
    }));

    const requestChangeResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/request-change`,
      payload: { confirmCancellation: true },
    });

    assert.equal(requestChangeResponse.statusCode, 409);
    assert.match(requestChangeResponse.body, /ya fue atendido/i);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/booking-access/:token/request-change bloquea el flujo si el turno ya pasó', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });

    const requestedStartsAt = getPreviousOperationalStart(10, 0).toISOString();
    const requestId = await createPendingBookingRequest(app, fixture, requestedStartsAt);
    const approveResponse = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: {},
    });

    assert.equal(approveResponse.statusCode, 200);

    const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: fixture.barberiaId,
      publicBookingRequestId: requestId,
      metadata: { issuedFrom: 'TEST' },
    }));

    const requestChangeResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/request-change`,
      payload: { confirmCancellation: true },
    });

    assert.equal(requestChangeResponse.statusCode, 409);
    assert.match(requestChangeResponse.body, /ya pasó/i);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});