import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import type { Prisma, PublicBookingWhatsappHandoffStatus } from '@prisma/client';
import { resetPublicRateLimiterForTests } from '../lib/public-rate-limit';
import { env } from '../lib/env';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { buildUtcDateTimeValue, DEFAULT_BUSINESS_TIME_ZONE, formatNaiveDateInputValue } from '@barberos/shared';
import { cleanupExpiredOperationalPublicBookingRequests, cleanupExpiredWaitingPublicBookingRequests } from '../services/public-booking';
import { takeConversationThread } from '../services/conversation-engine.service';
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

function getNextCalendarDay(dayPredicate: (candidate: Date) => boolean, deltaDays: number, startOffsetDays: number) {
  const candidate = new Date();
  candidate.setUTCDate(candidate.getUTCDate() + startOffsetDays);
  candidate.setUTCHours(12, 0, 0, 0);

  while (!dayPredicate(candidate)) {
    candidate.setUTCDate(candidate.getUTCDate() + deltaDays);
  }

  return candidate;
}

function setUtcTime(date: Date, hour: number, minute = 0) {
  const copy = new Date(date);
  copy.setUTCHours(hour, minute, 0, 0);
  return copy;
}

function getNextWeekdayStart(dayOfWeek: number, hour: number, minute = 0, minDaysAhead = 1) {
  const candidate = getNextCalendarDay((value) => value.getUTCDay() === dayOfWeek, 1, minDaysAhead);
  return new Date(
    buildUtcDateTimeValue(
      formatNaiveDateInputValue(candidate),
      buildTimeLabel(hour, minute),
      DEFAULT_BUSINESS_TIME_ZONE,
    ),
  );
}

function buildTimeLabel(hour: number, minute = 0) {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function getNextWeekdayDateInput(dayOfWeek: number, minDaysAhead = 1) {
  return formatNaiveDateInputValue(getNextCalendarDay((value) => value.getUTCDay() === dayOfWeek, 1, minDaysAhead));
}

function getNextWeekdayLocalStartIso(dayOfWeek: number, hour: number, minute = 0, minDaysAhead = 1) {
  return buildUtcDateTimeValue(
    getNextWeekdayDateInput(dayOfWeek, minDaysAhead),
    buildTimeLabel(hour, minute),
    DEFAULT_BUSINESS_TIME_ZONE,
  );
}

function getNextWeekdayDateValue(dayOfWeek: number, minDaysAhead = 1) {
  return new Date(`${getNextWeekdayDateInput(dayOfWeek, minDaysAhead)}T00:00:00.000Z`);
}

function getNextOperationalStart(hour: number, minute = 0, minDaysAhead = 1) {
  const candidate = getNextCalendarDay((value) => value.getUTCDay() !== 0 && value.getUTCDay() !== 6, 1, minDaysAhead);
  return new Date(
    buildUtcDateTimeValue(
      formatNaiveDateInputValue(candidate),
      buildTimeLabel(hour, minute),
      DEFAULT_BUSINESS_TIME_ZONE,
    ),
  );
}

function getPreviousOperationalStart(hour: number, minute = 0, minDaysBack = 1) {
  const candidate = getNextCalendarDay((value) => value.getUTCDay() !== 0 && value.getUTCDay() !== 6, -1, -minDaysBack);
  return new Date(
    buildUtcDateTimeValue(
      formatNaiveDateInputValue(candidate),
      buildTimeLabel(hour, minute),
      DEFAULT_BUSINESS_TIME_ZONE,
    ),
  );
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

async function updatePublicBookingSettings(
  barberiaId: string,
  updates: Partial<{
    publicBookingAllowChooseBranch: boolean;
    publicBookingAllowChooseBarber: boolean;
    publicBookingAllowAnyBarber: boolean;
    publicBookingBranchMode: 'CHOOSE_BRANCH' | 'DEFAULT_BRANCH';
    defaultSucursalId: string | null;
  }>,
) {
  await prisma.barberiaSettings.upsert({
    where: { barberiaId },
    update: updates,
    create: {
      barberiaId,
      ...updates,
    },
  });
}

async function createPendingBookingRequest(
  app: Awaited<ReturnType<typeof buildServer>>,
  fixture: BookingFixture,
  requestedStartsAt = getNextWeekdayLocalStartIso(4, 10, 0, 2),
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

async function createConflictingTurno(fixture: BookingFixture, overrides?: { horaInicio?: string; horaFin?: string; fecha?: Date }) {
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
      fecha: overrides?.fecha ?? getNextWeekdayDateValue(4, 2),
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
  const startsAt = overrides?.startsAt ?? getNextWeekdayLocalStartIso(4, 10, 0, 2);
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

async function configureLandingAssistantForTest(actorUserId: string, overrides?: Partial<{
  assistantEnabledGlobally: boolean;
  assistantName: string;
  welcomeMessage: string;
  collapsedTooltip: string;
  defaultPrimaryOptions: string[];
  handoffEnabledByDefault: boolean;
  askPhoneBeforeHandoff: boolean;
  accentColor: string | null;
}>) {
  await systemSettingsService.setSetting({
    key: 'landingAssistant.config',
    value: JSON.stringify({
      assistantEnabledGlobally: true,
      assistantName: 'Brisa',
      welcomeMessage: 'Hola, soy Brisa. ¿En qué te puedo ayudar?',
      collapsedTooltip: '¿Necesitás ayuda?',
      defaultPrimaryOptions: [
        'Reservar turno',
        'Modificar reserva',
        'Cancelar reserva',
        'Hablar con el salón',
      ],
      handoffEnabledByDefault: true,
      askPhoneBeforeHandoff: true,
      accentColor: '#9a5a2b',
      assets: {
        GREETING: null,
        RESTING: null,
        WAITING: null,
        ALERT: null,
        RESPONDING: null,
        SCARED: null,
        PROBLEM: null,
        SUCCESS: null,
      },
      ...overrides,
    }),
    category: 'LANDING_ASSISTANT',
    environment: 'global',
    updatedByUserId: actorUserId,
  });
}

async function cleanupLandingAssistantConfig(actorUserId: string) {
  await systemSettingsService.deleteSetting('landingAssistant.config', 'global', actorUserId);
}

async function enableLandingAssistantOnLanding(fixture: BookingFixture, enabled = true) {
  await prisma.landingConfig.update({
    where: { barberiaId: fixture.barberiaId },
    data: {
      assistantConfigJson: enabled ? { enabled: true } : { enabled: false },
    },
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

test('GET /api/public/landing/by-slug expone sólo la identidad vertical mínima para el fallback visual', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();
  const suffix = `public-theme-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let areaId: string | null = null;
  let specialtyId: string | null = null;

  try {
    const area = await prisma.specialtyArea.create({
      data: {
        slug: `${suffix}-area`,
        name: 'Área pública de prueba',
      },
    });
    areaId = area.id;
    const specialty = await prisma.specialty.create({
      data: {
        areaId: area.id,
        slug: `${suffix}-specialty`,
        name: 'Especialidad pública de prueba',
      },
    });
    specialtyId = specialty.id;
    await prisma.cuenta.update({
      where: { id: fixture.accountId },
      data: { primarySpecialtyId: specialty.id },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}`,
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      account: {
        productProfile?: {
          specialty: {
            slug: string;
            area: { slug: string };
          };
        } | null;
      };
    };
    assert.deepEqual(body.account.productProfile, {
      specialty: {
        slug: specialty.slug,
        area: { slug: area.slug },
      },
    });
  } finally {
    await cleanupPublicBookingFixture(fixture);
    if (specialtyId) {
      await prisma.specialty.delete({ where: { id: specialtyId } });
    }
    if (areaId) {
      await prisma.specialtyArea.delete({ where: { id: areaId } });
    }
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
    const futureBase = getNextOperationalStart(10, 0, 2);
    const futureDate = formatNaiveDateInputValue(futureBase);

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
    const pendingStart = getNextOperationalStart(14, 0, 2);
    const waitingStart = getNextOperationalStart(15, 0, 2);
    const approvedStart = getNextOperationalStart(16, 0, 2);
    const overdueStart = getNextOperationalStart(16, 30, 2);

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
        dayOfWeek: pendingStart.getUTCDay(),
        startTime: '14:00',
        endTime: '17:00',
      },
    });

    const pendingRequestId = await createPendingBookingRequest(app, fixture, pendingStart.toISOString());
    const waitingRequestId = await createPendingBookingRequest(app, fixture, waitingStart.toISOString());
    const approvedRequestId = await createPendingBookingRequest(app, fixture, approvedStart.toISOString());
    const overdueRequestId = await createPendingBookingRequest(app, fixture, overdueStart.toISOString());

    await moveRequestToRequestedSlot(overdueRequestId, getPreviousOperationalStart(11, 0, 2), 30);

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
    const requestId = await createPendingBookingRequest(app, fixture, getNextWeekdayLocalStartIso(4, 10, 0, 2), {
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
    const listedIds = (response.json() as Array<{ id: string }>).map((item) => item.id);
    assert.deepEqual([...listedIds].sort(), [expiredRequestId, overdueActiveRequestId].sort());
    assert.equal(listedIds.includes(futurePendingRequestId), false);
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
    const requestedDate = getNextWeekdayDateInput(4, 2);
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
        requestedDate,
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
    assert.equal(body.requestedStartsAt, buildUtcDateTimeValue(requestedDate, '10:30', DEFAULT_BUSINESS_TIME_ZONE));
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
    const requestedDate = getNextWeekdayDateInput(4, 2);

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/public-booking-requests/${requestId}`,
      headers: ownerAuthHeader(app, fixture),
      payload: {
        customerName: 'Valentina Rojas',
        customerPhone: '+54 9 291 123 4567',
        customerEmail: 'valentina@example.com',
        requestedDate,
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

test('PATCH /api/public-booking-requests/:id rechaza horarios que no respetan la grilla operativa', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    const requestId = await createPendingBookingRequest(app, fixture);
    const requestedDate = getNextWeekdayDateInput(4, 2);

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/public-booking-requests/${requestId}`,
      headers: ownerAuthHeader(app, fixture),
      payload: {
        customerName: 'Valentina Rojas',
        customerPhone: '+54 9 291 123 4567',
        customerEmail: 'valentina@example.com',
        requestedDate,
        horaInicio: '10:16',
        horaFin: '10:46',
        barberId: null,
        serviceId: fixture.serviceAId,
        message: 'Solicitud desde la landing',
      },
    });

    assert.equal(response.statusCode, 400);
    assert.equal(response.json().message, 'El horario debe estar alineado a intervalos de 15 minutos.');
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
        startsAt: getNextWeekdayLocalStartIso(4, 10, 0, 2),
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    assert.equal(body.hold.startsAt, getNextWeekdayLocalStartIso(4, 10, 0, 2));
    assert.equal(body.hold.endsAt, getNextWeekdayLocalStartIso(4, 10, 50, 2));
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

    const accessToken = await prisma.publicBookingAccessToken.findFirstOrThrow({
      where: { turnoId: turno.id },
      select: { turnoId: true },
    });
    assert.equal(accessToken.turnoId, turno.id);
  } finally {
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/bookings crea un turno pendiente cuando requiere aprobación', async () => {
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

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/bookings`,
      payload: {
        sucursalId: fixture.sucursalId,
        barberId: fixture.barberoId,
        serviceId: fixture.serviceAId,
        requestedStartsAt: getNextWeekdayLocalStartIso(4, 10, 0, 2),
        customerName: 'Valentina Rojas',
        customerPhone: '+54 9 291 123 4567',
        customerEmail: 'valentina@example.com',
        message: 'Reserva pendiente desde la landing',
        acceptsTransactionalNotifications: true,
        acceptsMarketingNotifications: false,
        anyBarber: false,
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as { turno: { id: string; estado: string } };
    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: body.turno.id } });

    assert.equal(body.turno.estado, 'PENDIENTE');
    assert.equal(turno.estado, 'PENDIENTE');
    assert.equal(turno.source, 'PUBLIC_LANDING');
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);

    const notifications = await prisma.appNotification.findMany({
      where: { entityType: 'Turno', entityId: turno.id },
    });
    assert.equal(notifications.length > 0, true);
    assert.equal(notifications[0]?.title, 'Turno pendiente de aprobación');
    assert.equal(notifications[0]?.targetUrl, `/app/turnos?turnoId=${turno.id}`);

    const accessToken = await prisma.publicBookingAccessToken.findFirstOrThrow({
      where: { turnoId: turno.id },
      select: { tokenHash: true, turnoId: true },
    });
    assert.equal(accessToken.turnoId, turno.id);

    const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: fixture.barberiaId,
      turnoId: turno.id,
      metadata: { issuedFrom: 'TEST_DIRECT_TURNO' },
    }));
    const portalResponse = await app.inject({
      method: 'GET',
      url: `/api/public/booking-access/${issued.rawToken}`,
    });
    assert.equal(portalResponse.statusCode, 200);
    const portalBody = portalResponse.json() as {
      booking: { turnoId?: string; requestId?: string | null; status: string };
      actions: { canConfirm: boolean; canCancel: boolean };
    };
    assert.equal(portalBody.booking.turnoId, turno.id);
    assert.equal(portalBody.booking.requestId ?? null, null);
    assert.equal(portalBody.booking.status, 'PENDIENTE');
    assert.equal(portalBody.actions.canConfirm, false);
    assert.equal(portalBody.actions.canCancel, true);

    const confirmResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/confirm`,
    });
    assert.equal(confirmResponse.statusCode, 409);

    const cancelResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/cancel`,
    });
    assert.equal(cancelResponse.statusCode, 200);
    assert.equal((cancelResponse.json() as { booking: { status: string } }).booking.status, 'CANCELADO');

    const cancelledTurno = await prisma.turno.findUniqueOrThrow({ where: { id: turno.id } });
    assert.equal(cancelledTurno.estado, 'CANCELADO');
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
    const requestedStartsAt = getNextWeekdayLocalStartIso(1, 13, 45, 2);
    const requestedDate = getNextWeekdayDateInput(1, 2);
    const requestId = await createPendingBookingRequest(app, fixture, requestedStartsAt);

    const response = await app.inject({
      method: 'POST',
      url: `/api/public-booking-requests/${requestId}/approve`,
      headers: ownerAuthHeader(app, fixture),
      payload: { forceOverlap: true },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { turnoId: string };
    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: body.turnoId } });
    assert.equal(formatNaiveDateInputValue(turno.fecha), requestedDate);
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

    const requestedStartsAt = getNextWeekdayLocalStartIso(1, 13, 45, 2);
    const requestedDate = getNextWeekdayDateInput(1, 2);
    const requestId = await createPendingBookingRequest(app, fixture, requestedStartsAt);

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
      url: `/api/turnos?fecha=${requestedDate}`,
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

test('POST /api/public/landing/by-slug/:slug/assistant/conversations crea conversación pública cuando el asistente está habilitado', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-1',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      conversation: { id: string; channel: string; mode: string; sessionToken: string; assistantName: string };
      messages: Array<{ textBody: string | null; quickActions?: Array<{ label: string }> }>;
    };
    assert.equal(body.conversation.channel, 'LANDING_ASSISTANT');
    assert.equal(body.conversation.mode, 'BOT_ACTIVE');
    assert.equal(body.conversation.assistantName, 'Brisa');
    assert.ok(body.conversation.sessionToken.length > 20);
    assert.equal(body.messages[0]?.textBody, 'Hola, soy Brisa. ¿En qué te puedo ayudar?');
    assert.deepEqual(body.messages[0]?.quickActions?.map((item) => item.label), ['Reservar turno', 'Modificar reserva', 'Cancelar reserva', 'Hablar con el salón']);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/assistant/conversations evita findFirst sobre ConversationThread al abrir una sesión nueva', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();
  const originalFindFirst = prisma.conversationThread.findFirst.bind(prisma.conversationThread);

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    prisma.conversationThread.findFirst = (async (args) => {
      const where = args && typeof args === 'object' && 'where' in args ? args.where : null;
      if (where && typeof where === 'object' && 'externalContactKey' in where) {
        const error = new Error('WITHIN GROUP is required for ordered-set aggregate mode');
        (error as Error & { code?: string }).code = '42809';
        throw error;
      }

      return originalFindFirst(args as Parameters<typeof originalFindFirst>[0]);
    }) as typeof prisma.conversationThread.findFirst;

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-without-find-first',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      conversation: { id: string; channel: string; mode: string };
      messages: Array<{ textBody: string | null; quickActions?: Array<{ label: string }> }>;
    };
    assert.equal(body.conversation.channel, 'LANDING_ASSISTANT');
    assert.equal(body.conversation.mode, 'BOT_ACTIVE');
    assert.equal(body.messages[0]?.textBody, 'Hola, soy Brisa. ¿En qué te puedo ayudar?');
    assert.deepEqual(body.messages[0]?.quickActions?.map((item) => item.label), ['Reservar turno', 'Modificar reserva', 'Cancelar reserva', 'Hablar con el salón']);
  } finally {
    prisma.conversationThread.findFirst = originalFindFirst as typeof prisma.conversationThread.findFirst;
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT pide WhatsApp al elegir Modificar reserva sin cliente identificado', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-modify' },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    const modifyResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Modificar reserva' },
    });

    assert.equal(modifyResponse.statusCode, 200);
    const body = modifyResponse.json() as {
      messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }>;
    };
    const lastMessage = body.messages.at(-1);
    assert.equal(lastMessage?.textBody, 'Decime tu WhatsApp para buscar tus reservas.');
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Hablar con el salón'), true);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT pide WhatsApp al elegir Cancelar reserva sin cliente identificado', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-cancel' },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    const cancelResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Cancelar reserva' },
    });

    assert.equal(cancelResponse.statusCode, 200);
    const body = cancelResponse.json() as {
      messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }>;
    };
    const lastMessage = body.messages.at(-1);
    assert.equal(lastMessage?.textBody, 'Decime tu WhatsApp para buscar tus reservas.');
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Hablar con el salón'), true);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT no lista turnos pasados, en curso, atendidos o cancelados al cancelar reserva', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const cliente = await prisma.cliente.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Valentina',
        apellido: 'Rojas',
        telefono: '5492911234567',
      },
    });

    const inProgressStart = new Date(Date.now() - (15 * 60 * 1000));
    const inProgressDate = new Date(Date.UTC(inProgressStart.getUTCFullYear(), inProgressStart.getUTCMonth(), inProgressStart.getUTCDate(), 0, 0, 0, 0));

    await prisma.turno.createMany({
      data: [
        {
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          clienteId: cliente.id,
          barberoId: fixture.barberoId,
          servicioId: fixture.serviceAId,
          fecha: getPreviousOperationalStart(10, 0),
          horaInicio: '10:00',
          horaFin: '10:30',
          estado: 'CONFIRMADO',
          estadoAtencion: 'PENDIENTE',
          estadoCobro: 'PENDIENTE',
          precioEstimado: 12000,
        },
        {
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          clienteId: cliente.id,
          barberoId: fixture.barberoId,
          servicioId: fixture.serviceAId,
          fecha: inProgressDate,
          horaInicio: `${String(inProgressStart.getUTCHours()).padStart(2, '0')}:${String(inProgressStart.getUTCMinutes()).padStart(2, '0')}`,
          horaFin: `${String((inProgressStart.getUTCHours() + 1) % 24).padStart(2, '0')}:${String(inProgressStart.getUTCMinutes()).padStart(2, '0')}`,
          estado: 'EN_ATENCION',
          estadoAtencion: 'EN_ATENCION',
          estadoCobro: 'PENDIENTE',
          precioEstimado: 12000,
        },
        {
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          clienteId: cliente.id,
          barberoId: fixture.barberoId,
          servicioId: fixture.serviceAId,
          fecha: getNextOperationalStart(10, 0),
          horaInicio: '10:00',
          horaFin: '10:30',
          estado: 'ATENDIDO',
          estadoAtencion: 'ATENDIDO',
          estadoCobro: 'COBRADO',
          precioEstimado: 12000,
        },
        {
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          clienteId: cliente.id,
          barberoId: fixture.barberoId,
          servicioId: fixture.serviceAId,
          fecha: getNextOperationalStart(11, 0),
          horaInicio: '11:00',
          horaFin: '11:30',
          estado: 'CANCELADO',
          estadoAtencion: 'CANCELADO',
          estadoCobro: 'NO_APLICA',
          precioEstimado: 12000,
        },
      ],
    });

    const created = (await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-cancel-filter' },
    })).json() as { conversation: { id: string; sessionToken: string } };

    await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Cancelar reserva' },
    });

    const lookupResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: '+54 9 291 123 4567' },
    });

    assert.equal(lookupResponse.statusCode, 200);
    const body = lookupResponse.json() as { messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }> };
    const lastMessage = body.messages.at(-1);
    assert.equal(lastMessage?.textBody, 'No encontré reservas activas para cancelar con ese WhatsApp.');
    assert.deepEqual(lastMessage?.quickActions.map((item) => item.label), ['Reservar nuevo turno', 'Hablar con el salón']);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT cancela una PublicBookingRequest pendiente sin handoff automático', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: { create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }] },
      },
    });
    const startsAt = getNextOperationalStart(10, 0).toISOString();
    const requestId = await createPendingBookingRequest(app, fixture, startsAt);

    const created = (await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-cancel-request' },
    })).json() as { conversation: { id: string; sessionToken: string } };

    await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`, payload: { sessionToken: created.conversation.sessionToken, text: 'Cancelar reserva' } });
    const lookupResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: '+54 9 291 123 4567' },
    });
    const lookupBody = lookupResponse.json() as { conversation: { mode: string }; messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }> };
    const confirmMessage = lookupBody.messages.at(-1);
    assert.equal(confirmMessage?.textBody?.includes('¿Querés cancelarla?'), true);
    assert.deepEqual(confirmMessage?.quickActions.map((item) => item.label), ['Sí, cancelar reserva', 'No, mantener reserva', 'Hablar con el salón']);

    const cancelResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Sí, cancelar reserva' },
    });
    assert.equal(cancelResponse.statusCode, 200);
    const cancelBody = cancelResponse.json() as { conversation: { mode: string }; messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }> };
    assert.equal(cancelBody.conversation.mode, 'BOT_ACTIVE');
    assert.equal(cancelBody.messages.at(-1)?.textBody, 'Listo, cancelé tu solicitud de turno.');
    assert.deepEqual(cancelBody.messages.at(-1)?.quickActions.map((item) => item.label), ['Reservar nuevo turno', 'Hablar con el salón']);

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(updatedRequest.status, 'CANCELLED');
    assert.ok(updatedRequest.customerCancelledAt);
    assert.equal(await prisma.appNotification.count({ where: { barberiaId: fixture.barberiaId, entityId: requestId, type: 'APPOINTMENT_REQUEST_UPDATED' } }) > 0, true);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT cancela un turno futuro cancelable sin handoff automático', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: { professionalServices: { create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }] } },
    });
    await prisma.professionalAvailability.create({
      data: {
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
        dayOfWeek: getNextOperationalStart(10, 0).getUTCDay(),
        startTime: '10:00',
        endTime: '12:00',
      },
    });

    const requestId = await createPendingBookingRequest(app, fixture, getNextOperationalStart(10, 0).toISOString());
    const approveResponse = await app.inject({ method: 'POST', url: `/api/public-booking-requests/${requestId}/approve`, headers: ownerAuthHeader(app, fixture), payload: {} });
    assert.equal(approveResponse.statusCode, 200);
    const approveBody = approveResponse.json() as { turnoId: string };

    const created = (await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`, payload: { sessionId: 'landing-session-cancel-turno' } })).json() as { conversation: { id: string; sessionToken: string } };

    await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`, payload: { sessionToken: created.conversation.sessionToken, text: 'Cancelar reserva' } });
    const lookupResponse = await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`, payload: { sessionToken: created.conversation.sessionToken, text: '+54 9 291 123 4567' } });
    const lookupBody = lookupResponse.json() as { messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }> };
    const lookupLastMessage = lookupBody.messages.at(-1);

    if (!lookupLastMessage?.quickActions.some((item) => item.label === 'Sí, cancelar reserva')) {
      const selectableReservation = lookupLastMessage?.quickActions.find((item) => item.label !== 'Hablar con el salón');
      assert.ok(selectableReservation);
      const selectResponse = await app.inject({
        method: 'POST',
        url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
        payload: { sessionToken: created.conversation.sessionToken, text: selectableReservation.label },
      });
      assert.equal(selectResponse.statusCode, 200);
    }

    const cancelResponse = await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`, payload: { sessionToken: created.conversation.sessionToken, text: 'Sí, cancelar reserva' } });

    assert.equal(cancelResponse.statusCode, 200);
    const body = cancelResponse.json() as { conversation: { mode: string }; messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }> };
    assert.equal(body.conversation.mode, 'BOT_ACTIVE');

    const updatedTurno = await prisma.turno.findUniqueOrThrow({ where: { id: approveBody.turnoId } });
    assert.equal(updatedTurno.estado, 'CANCELADO');
    assert.equal(updatedTurno.estadoAtencion, 'CANCELADO');
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT si hay varias reservas cancelables pide elegir cuál cancelar', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    await prisma.barbero.update({ where: { id: fixture.barberoId }, data: { professionalServices: { create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }] } } });
    const requestA = await createPendingBookingRequest(app, fixture, getNextOperationalStart(10, 0).toISOString());
    const requestB = await createPendingBookingRequest(app, fixture, getNextOperationalStart(11, 0).toISOString());
    await moveRequestToRequestedSlot(requestB, getNextOperationalStart(11, 0));

    const created = (await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`, payload: { sessionId: 'landing-session-cancel-many' } })).json() as { conversation: { id: string; sessionToken: string } };

    await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`, payload: { sessionToken: created.conversation.sessionToken, text: 'Cancelar reserva' } });
    const lookupResponse = await app.inject({ method: 'POST', url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`, payload: { sessionToken: created.conversation.sessionToken, text: '+54 9 291 123 4567' } });

    assert.equal(lookupResponse.statusCode, 200);
    const body = lookupResponse.json() as { messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }> };
    const lastMessage = body.messages.at(-1);
    assert.equal(lastMessage?.textBody, 'Encontré estas reservas. Elegí cuál querés cancelar:');
    assert.equal((lastMessage?.quickActions.filter((item) => item.label !== 'Hablar con el salón').length ?? 0) >= 2, true);

    await prisma.publicBookingRequest.deleteMany({ where: { id: { in: [requestA, requestB] } } });
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT crea metadata temporal de sesión y la extiende con actividad', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-lifecycle' },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    const createdThread = await prisma.conversationThread.findUniqueOrThrow({ where: { id: created.conversation.id } });
    const createdMetadata = createdThread.metadataJson as { session?: { startedAt?: string; lastActivityAt?: string; expiresAt?: string; status?: string } } | null;
    assert.equal(createdMetadata?.session?.status, 'ACTIVE');
    assert.ok(createdMetadata?.session?.startedAt);
    assert.ok(createdMetadata?.session?.lastActivityAt);
    assert.ok(createdMetadata?.session?.expiresAt);

    const firstExpiresAt = createdMetadata?.session?.expiresAt ?? null;

    const modifyResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Modificar reserva' },
    });
    assert.equal(modifyResponse.statusCode, 200);

    const updatedThread = await prisma.conversationThread.findUniqueOrThrow({ where: { id: created.conversation.id } });
    const updatedMetadata = updatedThread.metadataJson as { session?: { lastActivityAt?: string; expiresAt?: string; status?: string } } | null;
    assert.equal(updatedMetadata?.session?.status, 'ACTIVE');
    assert.ok(updatedMetadata?.session?.lastActivityAt);
    assert.ok(updatedMetadata?.session?.expiresAt);
    assert.notEqual(updatedMetadata?.session?.expiresAt ?? null, firstExpiresAt);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT crea un thread nuevo si la sesión previa expiró y oculta el thread bot-only vencido de Atención', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-expired-reopen' },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    const thread = await prisma.conversationThread.findUniqueOrThrow({ where: { id: created.conversation.id } });
    const metadata = thread.metadataJson as Record<string, unknown> | null;
    await prisma.conversationThread.update({
      where: { id: thread.id },
      data: {
        mode: 'RESOLVED',
        metadataJson: {
          ...(metadata ?? {}),
          session: {
            status: 'EXPIRED',
            startedAt: '2026-07-03T10:00:00.000Z',
            lastActivityAt: '2026-07-03T10:00:00.000Z',
            warningAt: '2026-07-03T10:04:00.000Z',
            expiresAt: '2026-07-03T10:04:30.000Z',
            closedAt: '2026-07-03T10:04:30.000Z',
            closeReason: 'INACTIVITY',
          },
        } as Prisma.InputJsonValue,
      },
    });

    const reopenResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-expired-reopen' },
    });
    assert.equal(reopenResponse.statusCode, 201);
    const reopened = reopenResponse.json() as { conversation: { id: string }; messages: Array<{ textBody: string | null }> };
    assert.notEqual(reopened.conversation.id, created.conversation.id);
    assert.equal(reopened.messages[0]?.textBody, 'Hola, soy Brisa. ¿En qué te puedo ayudar?');

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/me/conversations?channel=LANDING_ASSISTANT',
      headers: ownerAuthHeader(app, fixture, { sucursalId: null }),
    });
    assert.equal(listResponse.statusCode, 200);
    const listBody = listResponse.json() as { items: Array<{ id: string }> };
    assert.equal(listBody.items.some((item) => item.id === created.conversation.id), false);
    assert.equal(listBody.items.some((item) => item.id === reopened.conversation.id), true);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT pregunta profesional con acciones separadas antes de fecha si publicBookingAllowChooseBarber = true', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, true, 'CALENDAR_REQUEST');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);
    await updatePublicBookingSettings(fixture.barberiaId, {
      publicBookingAllowChooseBarber: true,
      publicBookingAllowAnyBarber: true,
    });

    const secondBarbero = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Mateo',
        apellido: 'Caballito',
        telefono: '5491111111199',
        email: `mateo-${Date.now()}@example.com`,
        activeForPublicBooking: true,
        acceptsPublicBookings: true,
        publicCanChoose: true,
      },
    });

    const service = await prisma.servicio.findUniqueOrThrow({
      where: { id: fixture.serviceAId },
      select: { nombre: true },
    });
    const primaryBarbero = await prisma.barbero.findUniqueOrThrow({
      where: { id: fixture.barberoId },
      select: { nombre: true, apellido: true },
    });
    const primaryBarberoName = `${primaryBarbero.nombre} ${primaryBarbero.apellido}`.trim();
    const secondBarberoName = `${secondBarbero.nombre} ${secondBarbero.apellido}`.trim();

    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });
    await prisma.barbero.update({
      where: { id: secondBarbero.id },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });

    await prisma.professionalAvailability.createMany({
      data: [
        {
          barberiaId: fixture.barberiaId,
          professionalId: fixture.barberoId,
          dayOfWeek: 4,
          startTime: '15:00',
          endTime: '18:00',
        },
        {
          barberiaId: fixture.barberiaId,
          professionalId: secondBarbero.id,
          dayOfWeek: 4,
          startTime: '15:00',
          endTime: '18:00',
        },
      ],
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-professional-choice' },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Reservar turno' },
    });

    await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Sucursal Principal' },
    });

    const serviceResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: service.nombre },
    });

    assert.equal(serviceResponse.statusCode, 200);
    const body = serviceResponse.json() as {
      messages: Array<{ textBody: string | null; quickActions: Array<{ label: string; actionGroup?: string; actionKind?: string }> }>;
    };
    const lastMessage = body.messages.at(-1);
    assert.equal(lastMessage?.textBody, 'Perfecto. ¿Con quién te querés atender?');
    assert.deepEqual(
      lastMessage?.quickActions.filter((item) => item.actionGroup === 'primary').map((item) => item.label),
      [primaryBarberoName, secondBarberoName, 'Cualquier profesional'],
    );
    assert.deepEqual(
      lastMessage?.quickActions.filter((item) => item.actionGroup === 'secondary').map((item) => item.label),
      ['Cambiar sucursal', 'Cambiar servicio', 'Hablar con el salón'],
    );
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Cancelar reserva'), false);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT no pregunta profesional y explica primero disponible cuando no corresponde elegirlo', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);
    await updatePublicBookingSettings(fixture.barberiaId, {
      publicBookingAllowChooseBarber: false,
      publicBookingAllowAnyBarber: true,
    });

    const secondBarbero = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Mateo',
        apellido: 'Caballito',
        telefono: '5491111111188',
        email: `mateo-any-${Date.now()}@example.com`,
        activeForPublicBooking: true,
        acceptsPublicBookings: true,
        publicCanChoose: true,
      },
    });

    const service = await prisma.servicio.findUniqueOrThrow({
      where: { id: fixture.serviceAId },
      select: { nombre: true },
    });

    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });
    await prisma.barbero.update({
      where: { id: secondBarbero.id },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });

    await prisma.professionalAvailability.createMany({
      data: [
        {
          barberiaId: fixture.barberiaId,
          professionalId: fixture.barberoId,
          dayOfWeek: 4,
          startTime: '15:00',
          endTime: '18:00',
        },
        {
          barberiaId: fixture.barberiaId,
          professionalId: secondBarbero.id,
          dayOfWeek: 4,
          startTime: '15:00',
          endTime: '18:00',
        },
      ],
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-any-barber' },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Reservar turno' },
    });

    const serviceResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: service.nombre },
    });

    assert.equal(serviceResponse.statusCode, 200);
    const body = serviceResponse.json() as {
      messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }>;
    };
    const lastMessage = body.messages.at(-1);
    assert.equal(lastMessage?.textBody?.includes('Elegí una fecha:'), true);
    assert.equal(lastMessage?.textBody?.includes(`Servicio: ${service.nombre}`), true);
    assert.ok((lastMessage?.quickActions.filter((item) => item.label !== 'Otra fecha' && item.label !== 'Cambiar servicio' && item.label !== 'Cancelar reserva' && item.label !== 'Hablar con el salón').length ?? 0) > 0);
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Otra fecha'), true);
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Cambiar servicio'), true);
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Cancelar reserva'), true);
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Hablar con el salón'), true);
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Reservar turno'), false);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT explicita el profesional autoseleccionado cuando sólo hay uno válido', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);
    await updatePublicBookingSettings(fixture.barberiaId, {
      publicBookingAllowChooseBarber: true,
      publicBookingAllowAnyBarber: false,
    });

    const service = await prisma.servicio.findUniqueOrThrow({
      where: { id: fixture.serviceAId },
      select: { nombre: true },
    });
    const primaryBarbero = await prisma.barbero.findUniqueOrThrow({
      where: { id: fixture.barberoId },
      select: { nombre: true, apellido: true },
    });
    const primaryBarberoName = `${primaryBarbero.nombre} ${primaryBarbero.apellido}`.trim();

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
        startTime: '15:00',
        endTime: '18:00',
      },
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-single-professional' },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Reservar turno' },
    });

    const serviceResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: service.nombre },
    });

    assert.equal(serviceResponse.statusCode, 200);
    const body = serviceResponse.json() as {
      messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }>;
    };
    const lastMessage = body.messages.at(-1);
    assert.equal(lastMessage?.textBody, `Perfecto, ese servicio lo atiende ${primaryBarberoName}.\n\nElegí una fecha:\n\nServicio: ${service.nombre}\nSucursal: Sucursal Principal\nProfesional: ${primaryBarberoName}.`);
    assert.ok((lastMessage?.quickActions.filter((item) => item.label !== 'Otra fecha' && item.label !== 'Cambiar servicio' && item.label !== 'Cancelar reserva' && item.label !== 'Hablar con el salón').length ?? 0) > 0);
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Otra fecha'), true);
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Cambiar servicio'), true);
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Cancelar reserva'), true);
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Hablar con el salón'), true);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/assistant/conversations rechaza si el asistente global está deshabilitado', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await configureLandingAssistantForTest(fixture.ownerId, { assistantEnabledGlobally: false });
    await enableLandingAssistantOnLanding(fixture, true);

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-2',
      },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/assistant/conversations rechaza si el Owner no habilitó el asistente en la landing', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, false);

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-3',
      },
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('POST /api/public/landing/by-slug/:slug/assistant/conversations/:conversationId/handoff pide datos mínimos y luego crea handoff con notificación interna', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-4',
      },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    const promptResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/handoff`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        reason: 'Hablar con el salón',
      },
    });
    assert.equal(promptResponse.statusCode, 200);
    const promptBody = promptResponse.json() as {
      conversation: { metadata?: { state?: string } };
      messages: Array<{ textBody: string | null }>;
    };
    assert.equal(promptBody.conversation.metadata?.state, 'AWAITING_NAME');
    assert.equal(promptBody.messages.at(-1)?.textBody, 'Perfecto, te derivo con el salón. Antes decime tu nombre para que puedan responderte por acá.');

    const handoffResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/handoff`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        visitorName: 'Josefina Cliente',
        visitorPhone: '+54 9 11 5555 1111',
        reason: 'Hablar con el salón',
      },
    });
    assert.equal(handoffResponse.statusCode, 200);
    const handoffBody = handoffResponse.json() as {
      conversation: { mode: string; visitorDisplayName: string; visitorPhone: string | null; metadata?: { state?: string } };
      messages: Array<{ textBody: string | null }>;
    };
    assert.equal(handoffBody.conversation.mode, 'HANDOFF_REQUESTED');
    assert.equal(handoffBody.conversation.visitorDisplayName, 'Josefina Cliente');
    assert.equal(handoffBody.conversation.visitorPhone, '+5491155551111');
    assert.equal(handoffBody.conversation.metadata?.state, 'HANDED_OFF');
    assert.equal(handoffBody.messages.at(-1)?.textBody, 'Perfecto. Te derivé con el salón. En cuanto alguien esté disponible, te responderán por acá.');

    const notifications = await prisma.appNotification.findMany({
      where: {
        barberiaId: fixture.barberiaId,
        entityId: created.conversation.id,
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(notifications.length > 0);
    assert.equal(notifications[0]?.targetUrl, `/app/conversaciones?thread=${encodeURIComponent(created.conversation.id)}`);
    assert.deepEqual(notifications[0]?.metadata, {
      source: 'LANDING_ASSISTANT',
      sessionId: created.conversation.id,
      occurredAt: notifications[0]?.metadata && typeof notifications[0].metadata === 'object' ? (notifications[0].metadata as { occurredAt?: string }).occurredAt : undefined,
      conversationId: created.conversation.id,
      landingSlug: fixture.landingSlug,
      handoffReason: 'CUSTOMER_REQUESTED_HUMAN',
    });
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('GET /api/public/landing/by-slug/:slug/assistant/conversations/:conversationId exige session token válido', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-5',
      },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    const okResponse = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}?sessionToken=${encodeURIComponent(created.conversation.sessionToken)}`,
    });
    assert.equal(okResponse.statusCode, 200);

    const forbiddenResponse = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}?sessionToken=token-invalido-0001`,
    });
    assert.equal(forbiddenResponse.statusCode, 403);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('respuesta staff en LANDING_ASSISTANT queda interna, visible para la landing y no deriva a WhatsApp Cloud API', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();
  const previousFetch = globalThis.fetch;
  let fetchCalled = false;

  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error('WhatsApp provider should not be called for LANDING_ASSISTANT');
  }) as typeof globalThis.fetch;

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-staff-reply',
      },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as {
      conversation: { id: string; sessionToken: string; channel: string; mode: string };
    };

    const handoffResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/handoff`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        visitorName: 'Josefina Cliente',
        visitorPhone: '+54 9 11 5555 1111',
        reason: 'Hablar con el salón',
      },
    });
    assert.equal(handoffResponse.statusCode, 200);

    const taken = await takeConversationThread({
      threadId: created.conversation.id,
      requestedByUserId: fixture.ownerId,
    });
    assert.equal(taken.thread.id, created.conversation.id);
    assert.equal(taken.thread.channel, 'LANDING_ASSISTANT');
    assert.equal(taken.thread.mode, 'HUMAN_ACTIVE');

    const staffReplyResponse = await app.inject({
      method: 'POST',
      url: `/api/me/conversations/${created.conversation.id}/messages`,
      headers: ownerAuthHeader(app, fixture, { sucursalId: null }),
      payload: {
        text: 'Hola, te responde el salón por acá.',
      },
    });
    assert.equal(staffReplyResponse.statusCode, 201);
    assert.equal(fetchCalled, false);

    const thread = await prisma.conversationThread.findUniqueOrThrow({
      where: { id: created.conversation.id },
    });
    assert.equal(thread.channel, 'LANDING_ASSISTANT');
    assert.equal(thread.mode, 'HUMAN_ACTIVE');

    const messages = await prisma.conversationMessage.findMany({
      where: { threadId: created.conversation.id },
      orderBy: { createdAt: 'asc' },
    });
    const systemMessage = messages.find((message) => message.textBody === 'Ahora te responde el salón.');
    const staffMessage = messages.find((message) => message.textBody === 'Hola, te responde el salón por acá.');

    assert.ok(systemMessage);
    assert.equal(systemMessage?.channel, 'LANDING_ASSISTANT');
    assert.equal(systemMessage?.direction, 'OUTBOUND');
    assert.equal(systemMessage?.externalMessageId, null);

    assert.ok(staffMessage);
    assert.equal(staffMessage?.channel, 'LANDING_ASSISTANT');
    assert.equal(staffMessage?.direction, 'OUTBOUND');
    assert.equal(staffMessage?.actorKind, 'OWNER');
    assert.equal(staffMessage?.externalMessageId, null);

    const staffPayload = (staffMessage?.payloadJson ?? null) as Record<string, unknown> | null;
    const staffMetadata = staffPayload && typeof staffPayload === 'object'
      ? staffPayload.metadata as Record<string, unknown> | undefined
      : undefined;
    assert.equal(staffMetadata?.source, 'conversations_inbox');
    assert.equal('wamid' in (staffMetadata ?? {}), false);
    assert.equal('phoneNumberId' in (staffMetadata ?? {}), false);

    const publicRefreshResponse = await app.inject({
      method: 'GET',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}?sessionToken=${encodeURIComponent(created.conversation.sessionToken)}`,
    });
    assert.equal(publicRefreshResponse.statusCode, 200);
    const publicBody = publicRefreshResponse.json() as {
      conversation: { id: string; channel: string; mode: string };
      messages: Array<{
        textBody: string | null;
        senderType: 'CUSTOMER' | 'BOT' | 'STAFF' | 'SYSTEM';
        direction: 'INBOUND' | 'OUTBOUND';
      }>;
    };

    assert.equal(publicBody.conversation.id, created.conversation.id);
    assert.equal(publicBody.conversation.channel, 'LANDING_ASSISTANT');
    assert.equal(publicBody.conversation.mode, 'HUMAN_ACTIVE');
    assert.equal(publicBody.messages.some((message) => message.senderType === 'SYSTEM' && message.textBody === 'Ahora te responde el salón.'), true);
    assert.equal(publicBody.messages.some((message) => message.senderType === 'STAFF' && message.textBody === 'Hola, te responde el salón por acá.'), true);

    const outboundAudit = await prisma.technicalAuditLog.findFirst({
      where: {
        action: 'CONVERSATION_OUTBOUND_SENT',
        entityType: 'ConversationMessage',
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(outboundAudit);
    const auditMetadata = outboundAudit?.metadataJson as Record<string, unknown> | null;
    assert.equal(auditMetadata?.channel, 'LANDING_ASSISTANT');
    assert.equal(auditMetadata?.provider, 'INTERNAL');
    assert.equal(auditMetadata?.threadId, created.conversation.id);
    assert.equal(auditMetadata?.externalRecipientId, 'landing-session-staff-reply');
    assert.equal('phoneNumberId' in (auditMetadata ?? {}), false);
    assert.equal('wamid' in (auditMetadata ?? {}), false);
  } finally {
    globalThis.fetch = previousFetch;
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('mensaje del cliente después del handoff en LANDING_ASSISTANT queda en el mismo thread y actualiza timestamps del inbox', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture();

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-customer-after-handoff',
      },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    const handoffResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/handoff`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        visitorName: 'Josefina Cliente',
        visitorPhone: '+54 9 11 5555 1111',
        reason: 'Hablar con el salón',
      },
    });
    assert.equal(handoffResponse.statusCode, 200);

    const taken = await takeConversationThread({
      threadId: created.conversation.id,
      requestedByUserId: fixture.ownerId,
    });
    assert.equal(taken.thread.mode, 'HUMAN_ACTIVE');

    const customerReplyResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: 'Hola, sigo esperando respuesta.',
      },
    });
    assert.equal(customerReplyResponse.statusCode, 200);

    const thread = await prisma.conversationThread.findUniqueOrThrow({
      where: { id: created.conversation.id },
    });
    assert.equal(thread.mode, 'HUMAN_ACTIVE');
    assert.ok(thread.lastMessageAt);
    assert.ok(thread.lastInboundAt);

    const customerMessage = await prisma.conversationMessage.findFirst({
      where: {
        threadId: created.conversation.id,
        textBody: 'Hola, sigo esperando respuesta.',
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(customerMessage);
    assert.equal(customerMessage?.actorKind, 'CLIENTE');
    assert.equal(customerMessage?.direction, 'INBOUND');
    assert.equal(customerMessage?.channel, 'LANDING_ASSISTANT');
    assert.equal(thread.lastMessageAt?.toISOString(), customerMessage?.createdAt.toISOString());
    assert.equal(thread.lastInboundAt?.toISOString(), customerMessage?.createdAt.toISOString());

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/me/conversations',
      headers: ownerAuthHeader(app, fixture, { sucursalId: null }),
    });
    assert.equal(listResponse.statusCode, 200);
    const listBody = listResponse.json() as {
      items: Array<{
        id: string;
        lastMessage: { textBody: string | null; direction: 'INBOUND' | 'OUTBOUND' } | null;
      }>;
    };
    const listedThread = listBody.items.find((item) => item.id === created.conversation.id);
    assert.equal(listedThread?.lastMessage?.textBody, 'Hola, sigo esperando respuesta.');
    assert.equal(listedThread?.lastMessage?.direction, 'INBOUND');
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT acepta fechas relativas desde Otra fecha y muestra horarios disponibles', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);
    await updatePublicBookingSettings(fixture.barberiaId, {
      publicBookingAllowChooseBarber: false,
      publicBookingAllowAnyBarber: true,
    });

    const service = await prisma.servicio.findUniqueOrThrow({
      where: { id: fixture.serviceAId },
      select: { nombre: true },
    });

    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });

    await prisma.professionalAvailability.createMany({
      data: Array.from({ length: 7 }, (_, dayOfWeek) => ({
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
        dayOfWeek,
        startTime: '09:00',
        endTime: '18:00',
      })),
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-relative-date' },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Reservar turno' },
    });

    const datePromptResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: service.nombre },
    });
    assert.equal(datePromptResponse.statusCode, 200);

    const manualDatePromptResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Otra fecha' },
    });
    assert.equal(manualDatePromptResponse.statusCode, 200);

    const dateResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'pasado mañana' },
    });
    assert.equal(dateResponse.statusCode, 200);
    const dateBody = dateResponse.json() as {
      messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }>;
    };
    const lastMessage = dateBody.messages.at(-1);
    assert.equal(lastMessage?.textBody?.includes('Estos son algunos horarios disponibles para'), true);
    assert.equal(lastMessage?.quickActions.some((item) => item.label.includes('09:00')), true);
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Cambiar fecha'), true);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT usa fecha rápida sugerida y devuelve horarios', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const service = await prisma.servicio.findUniqueOrThrow({
      where: { id: fixture.serviceAId },
      select: { nombre: true },
    });

    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });

    await prisma.professionalAvailability.createMany({
      data: Array.from({ length: 7 }, (_, dayOfWeek) => ({
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
        dayOfWeek,
        startTime: '10:00',
        endTime: '12:00',
      })),
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-guided-date' },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Reservar turno' },
    });

    const serviceResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: service.nombre },
    });
    assert.equal(serviceResponse.statusCode, 200);
    const serviceBody = serviceResponse.json() as {
      messages: Array<{ quickActions: Array<{ label: string }> }>;
    };
    const suggestedDate = serviceBody.messages.at(-1)?.quickActions.find((item) => item.label !== 'Otra fecha' && item.label !== 'Cambiar servicio' && item.label !== 'Cancelar reserva' && item.label !== 'Hablar con el salón')?.label;
    assert.ok(suggestedDate);

    const dateResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: suggestedDate },
    });
    assert.equal(dateResponse.statusCode, 200);
    const dateBody = dateResponse.json() as {
      messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }>;
    };
    const lastMessage = dateBody.messages.at(-1);
    assert.equal(
      lastMessage?.textBody?.includes('Estos son algunos horarios disponibles para')
        || lastMessage?.textBody?.includes('El próximo día con turnos es'),
      true,
    );
    assert.equal(lastMessage?.quickActions.some((item) => /\b\d{1,2}:\d{2}\b/.test(item.label)), true);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT si la fecha elegida no tiene horarios salta al próximo día disponible sin handoff', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const service = await prisma.servicio.findUniqueOrThrow({
      where: { id: fixture.serviceAId },
      select: { nombre: true },
    });

    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });

    await prisma.professionalAvailability.deleteMany({
      where: {
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
      },
    });

    const dayAfterTomorrow = new Date();
    dayAfterTomorrow.setUTCDate(dayAfterTomorrow.getUTCDate() + 2);
    await prisma.professionalAvailability.create({
      data: {
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
        dayOfWeek: dayAfterTomorrow.getUTCDay(),
        startTime: '10:00',
        endTime: '12:00',
      },
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-no-slots' },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Reservar turno' },
    });

    const serviceResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: service.nombre },
    });
    assert.equal(serviceResponse.statusCode, 200);
    const manualDatePromptResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'Otra fecha' },
    });
    assert.equal(manualDatePromptResponse.statusCode, 200);

    const dateResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'mañana' },
    });
    assert.equal(dateResponse.statusCode, 200);
    const dateBody = dateResponse.json() as {
      messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }>;
    };
    const lastMessage = dateBody.messages.at(-1);
    assert.equal(lastMessage?.textBody?.includes('El próximo día con turnos es'), true);
    assert.equal(lastMessage?.textBody?.includes('te derivo con el salón'), false);
    assert.equal(lastMessage?.quickActions.some((item) => item.label.includes('10:00')), true);
    assert.equal(lastMessage?.quickActions.some((item) => item.label === 'Cambiar fecha'), true);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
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

test('LANDING_ASSISTANT crea PublicBookingRequest conversacional en CALENDAR_REQUEST sin crear turno directo', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const service = await prisma.servicio.findUniqueOrThrow({
      where: { id: fixture.serviceAId },
      select: { nombre: true },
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
        dayOfWeek: 4,
        startTime: '15:00',
        endTime: '18:00',
      },
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-booking-request',
      },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    const bookResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: 'Reservar turno',
      },
    });
    assert.equal(bookResponse.statusCode, 200);

    const serviceResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: service.nombre,
      },
    });
    assert.equal(serviceResponse.statusCode, 200);

    const dateResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: getNextWeekdayDateInput(4, 2),
      },
    });
    assert.equal(dateResponse.statusCode, 200);
    const dateBody = dateResponse.json() as {
      messages: Array<{ textBody: string | null; quickActions: Array<{ label: string }> }>;
    };
    const slotLabel = dateBody.messages.at(-1)?.quickActions[0]?.label ?? null;
    assert.ok(slotLabel);

    const slotResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: slotLabel,
      },
    });
    assert.equal(slotResponse.statusCode, 200);

    const nameResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: 'Camila Torres',
      },
    });
    assert.equal(nameResponse.statusCode, 200);
    const nameBody = nameResponse.json() as {
      messages: Array<{ textBody: string | null }>;
    };
    assert.equal(nameBody.messages.at(-1)?.textBody, 'Pasame tu WhatsApp con característica. Ej: 291 504 4843 o +54 9 291 504 4843.');

    const phoneResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: '2915044843',
      },
    });
    assert.equal(phoneResponse.statusCode, 200);
    const phoneBody = phoneResponse.json() as {
      conversation: { metadata?: { publicBookingRequestId?: string | null } };
      messages: Array<{ textBody: string | null }>;
    };

    assert.equal(phoneBody.messages.at(-1)?.textBody, 'Pasame un email para avisarte si el salón confirma o cambia la solicitud. Ej: nombre@mail.com.');
    assert.equal(phoneBody.conversation.metadata?.publicBookingRequestId ?? null, null);

    const emailResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: 'Camila.Torres@Example.com ',
      },
    });
    assert.equal(emailResponse.statusCode, 200);
    const emailBody = emailResponse.json() as {
      conversation: { metadata?: { publicBookingRequestId?: string | null; publicTurnoId?: string | null } };
      messages: Array<{ textBody: string | null }>;
    };

    const turnoId = emailBody.conversation.metadata?.publicTurnoId ?? null;
    assert.ok(turnoId);
    assert.equal(emailBody.conversation.metadata?.publicBookingRequestId ?? null, null);
    assert.equal(emailBody.messages.at(-1)?.textBody, '¡Listo! Tu turno quedó pendiente de aprobación. Te avisarán cuando lo confirmen.');

    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: turnoId } });
    assert.equal(turno.estado, 'PENDIENTE');
    assert.equal(turno.source, 'PUBLIC_LANDING');
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);

    const thread = await prisma.conversationThread.findUniqueOrThrow({
      where: { id: created.conversation.id },
      select: { participantPhone: true, metadataJson: true },
    });
    assert.equal(thread.participantPhone, '+542915044843');
    const metadata = thread.metadataJson as { publicBookingRequestId?: string | null; publicTurnoId?: string | null; booking?: unknown } | null;
    assert.equal(metadata?.publicBookingRequestId ?? null, null);
    assert.equal(metadata?.publicTurnoId, turnoId);
    assert.equal(metadata?.booking ?? null, null);

    const repeatedResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: 'hola',
      },
    });
    assert.equal(repeatedResponse.statusCode, 200);
    const repeatedBody = repeatedResponse.json() as {
      messages: Array<{ textBody: string | null }>;
      conversation: { metadata?: { publicBookingRequestId?: string | null; publicTurnoId?: string | null; bookingFlow?: { completed?: boolean } | null } };
    };
    assert.equal(repeatedBody.messages.at(-1)?.textBody, 'Tu turno está pendiente de aprobación.');
    assert.equal(repeatedBody.conversation.metadata?.publicBookingRequestId ?? null, null);
    assert.equal(repeatedBody.conversation.metadata?.publicTurnoId, turnoId);
    assert.equal(repeatedBody.conversation.metadata?.bookingFlow?.completed, true);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT en CALENDAR_AUTO crea turno confirmado y expone appointmentSummary limpio en Conversaciones', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_AUTO');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const service = await prisma.servicio.findUniqueOrThrow({
      where: { id: fixture.serviceAId },
      select: { nombre: true },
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
        dayOfWeek: 4,
        startTime: '15:00',
        endTime: '18:00',
      },
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-booking-auto',
      },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    for (const text of ['Reservar turno', service.nombre]) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
        payload: {
          sessionToken: created.conversation.sessionToken,
          text,
        },
      });
      assert.equal(response.statusCode, 200);
    }

    const dateResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: getNextWeekdayDateInput(4, 2),
      },
    });
    assert.equal(dateResponse.statusCode, 200);
    const dateBody = dateResponse.json() as {
      messages: Array<{ quickActions: Array<{ label: string }> }>;
    };
    const slotLabel = dateBody.messages.at(-1)?.quickActions[0]?.label ?? null;
    assert.ok(slotLabel);

    for (const text of [slotLabel, 'Camila Torres', '291 504 4843']) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
        payload: {
          sessionToken: created.conversation.sessionToken,
          text,
        },
      });
      assert.equal(response.statusCode, 200);

      if (text === '291 504 4843') {
        const body = response.json() as {
          conversation: { metadata?: { publicTurnoId?: string | null; publicBookingRequestId?: string | null } };
          messages: Array<{ textBody: string | null; visualState?: string | null }>;
        };
        const turnoId = body.conversation.metadata?.publicTurnoId ?? null;
        assert.ok(turnoId);
        assert.equal(body.conversation.metadata?.publicBookingRequestId ?? null, null);
        assert.equal(body.messages.at(-1)?.textBody, '¡Listo! Tu turno quedó confirmado.');
      }
    }

    const turnos = await prisma.turno.findMany({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(turnos.length, 1);
    const turno = turnos[0]!;
    assert.equal(turno.estado, 'CONFIRMADO');
    assert.equal(turno.source, 'PUBLIC_LANDING');
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId, status: 'PENDING' } }), 0);
    assert.equal(await prisma.venta.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(await prisma.movimientoCaja.count({ where: { barberiaId: fixture.barberiaId } }), 0);

    const thread = await prisma.conversationThread.findUniqueOrThrow({
      where: { id: created.conversation.id },
      select: { provider: true, mode: true, metadataJson: true },
    });
    assert.equal(thread.provider, 'INTERNAL');
    assert.equal(thread.mode, 'RESOLVED');
    const metadata = thread.metadataJson as { publicTurnoId?: string | null; publicBookingRequestId?: string | null } | null;
    assert.equal(metadata?.publicTurnoId, turno.id);
    assert.equal(metadata?.publicBookingRequestId ?? null, null);

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/me/conversations?channel=LANDING_ASSISTANT',
      headers: ownerAuthHeader(app, fixture, { sucursalId: null }),
    });
    assert.equal(listResponse.statusCode, 200);
    const listBody = listResponse.json() as {
      items: Array<{
        id: string;
        channel: string;
        metadataJson?: unknown;
        requestSummary?: unknown;
        appointmentSummary?: {
          turnoId: string;
          appointmentStatus: string;
          startsAt: string;
          serviceName: string;
          professionalName: string | null;
          branchName: string | null;
          customerName: string | null;
          customerPhone: string | null;
        } | null;
      }>;
    };
    const listedThread = listBody.items.find((item) => item.id === created.conversation.id) ?? null;
    assert.ok(listedThread);
    assert.equal(listedThread?.channel, 'LANDING_ASSISTANT');
    assert.equal('metadataJson' in (listedThread ?? {}), false);
    assert.equal(listedThread?.requestSummary ?? null, null);
    assert.equal(listedThread?.appointmentSummary?.turnoId, turno.id);
    assert.equal(listedThread?.appointmentSummary?.appointmentStatus, 'CONFIRMADO');
    assert.equal(listedThread?.appointmentSummary?.serviceName, service.nombre);
    assert.equal(listedThread?.appointmentSummary?.professionalName ? listedThread.appointmentSummary.professionalName.length > 0 : true, true);
    assert.equal(listedThread?.appointmentSummary?.branchName ? listedThread.appointmentSummary.branchName.length > 0 : true, true);
    assert.equal(listedThread?.appointmentSummary?.customerName, 'Camila Torres');
    assert.equal(listedThread?.appointmentSummary?.customerPhone, '+542915044843');

    const repeatedResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: 'hola',
      },
    });
    assert.equal(repeatedResponse.statusCode, 200);
    const repeatedBody = repeatedResponse.json() as {
      messages: Array<{ textBody: string | null }>;
      conversation: { metadata?: { publicTurnoId?: string | null; publicBookingRequestId?: string | null; bookingFlow?: { completed?: boolean } | null } };
    };
    assert.equal(repeatedBody.messages.at(-1)?.textBody, 'Tu turno ya está confirmado.');
    assert.equal(repeatedBody.conversation.metadata?.publicTurnoId, turno.id);
    assert.equal(repeatedBody.conversation.metadata?.publicBookingRequestId ?? null, null);
    assert.equal(repeatedBody.conversation.metadata?.bookingFlow?.completed, true);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT en espera de teléfono responde error funcional, conserva el flujo y acepta corregir con +54 9', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_REQUEST');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const service = await prisma.servicio.findUniqueOrThrow({
      where: { id: fixture.serviceAId },
      select: { nombre: true },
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
        dayOfWeek: 4,
        startTime: '15:00',
        endTime: '18:00',
      },
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: { sessionId: 'landing-session-invalid-phone-recovery' },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    for (const text of ['Reservar turno', service.nombre]) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
        payload: { sessionToken: created.conversation.sessionToken, text },
      });
      assert.equal(response.statusCode, 200);
    }

    const slotBody = (await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: getNextWeekdayDateInput(4, 2) },
    })).json() as { messages: Array<{ quickActions: Array<{ label: string }> }> };
    const slotLabel = slotBody.messages.at(-1)?.quickActions[0]?.label ?? null;
    assert.ok(slotLabel);

    for (const text of [slotLabel, 'Camila Torres']) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
        payload: { sessionToken: created.conversation.sessionToken, text },
      });
      assert.equal(response.statusCode, 200);
    }

    const invalidPhoneResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: '123' },
    });
    assert.equal(invalidPhoneResponse.statusCode, 200);
    const invalidPhoneBody = invalidPhoneResponse.json() as {
      conversation: { metadata?: { publicBookingRequestId?: string | null; booking?: { step?: string } | null } };
      messages: Array<{ textBody: string | null }>;
    };
    assert.equal(invalidPhoneBody.messages.at(-1)?.textBody, 'No pude reconocer ese teléfono. Probá con característica, por ejemplo: 291 504 4843.');
    assert.equal(invalidPhoneBody.conversation.metadata?.publicBookingRequestId ?? null, null);
    assert.equal(invalidPhoneBody.conversation.metadata?.booking?.step, 'AWAITING_PHONE');

    const validPhoneResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: '+54 9 291 504 4843' },
    });
    assert.equal(validPhoneResponse.statusCode, 200);
    const validPhoneBody = validPhoneResponse.json() as {
      conversation: { metadata?: { publicBookingRequestId?: string | null; booking?: { step?: string } | null } };
      messages: Array<{ textBody: string | null }>;
    };
    assert.equal(validPhoneBody.messages.at(-1)?.textBody, 'Pasame un email para avisarte si el salón confirma o cambia la solicitud. Ej: nombre@mail.com.');
    assert.equal(validPhoneBody.conversation.metadata?.publicBookingRequestId ?? null, null);
    assert.equal(validPhoneBody.conversation.metadata?.booking?.step, 'AWAITING_EMAIL');

    const invalidEmailResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'correo-invalido' },
    });
    assert.equal(invalidEmailResponse.statusCode, 200);
    const invalidEmailBody = invalidEmailResponse.json() as {
      conversation: { metadata?: { publicBookingRequestId?: string | null; booking?: { step?: string } | null } };
      messages: Array<{ textBody: string | null }>;
    };
    assert.equal(invalidEmailBody.messages.at(-1)?.textBody, 'No pude reconocer ese email. Probá con uno como nombre@mail.com.');
    assert.equal(invalidEmailBody.conversation.metadata?.publicBookingRequestId ?? null, null);
    assert.equal(invalidEmailBody.conversation.metadata?.booking?.step, 'AWAITING_EMAIL');

    const validEmailResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: { sessionToken: created.conversation.sessionToken, text: 'camila@example.com' },
    });
    assert.equal(validEmailResponse.statusCode, 200);
    const validEmailBody = validEmailResponse.json() as {
      conversation: { metadata?: { publicBookingRequestId?: string | null; publicTurnoId?: string | null } };
      messages: Array<{ textBody: string | null }>;
    };
    assert.equal(validEmailBody.messages.at(-1)?.textBody, '¡Listo! Tu turno quedó pendiente de aprobación. Te avisarán cuando lo confirmen.');
    const turnoId = validEmailBody.conversation.metadata?.publicTurnoId ?? null;
    assert.ok(turnoId);
    assert.equal(validEmailBody.conversation.metadata?.publicBookingRequestId ?? null, null);

    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: turnoId } });
    assert.equal(turno.estado, 'PENDIENTE');
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT en CALENDAR_AUTO informa falta de disponibilidad si el slot cae antes de confirmar', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'CALENDAR_AUTO');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const service = await prisma.servicio.findUniqueOrThrow({
      where: { id: fixture.serviceAId },
      select: { nombre: true },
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
        dayOfWeek: 4,
        startTime: '15:00',
        endTime: '18:00',
      },
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-booking-auto-conflict',
      },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    for (const text of ['Reservar turno', service.nombre]) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
        payload: {
          sessionToken: created.conversation.sessionToken,
          text,
        },
      });
      assert.equal(response.statusCode, 200);
    }

    const dateResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: getNextWeekdayDateInput(4, 2),
      },
    });
    assert.equal(dateResponse.statusCode, 200);
    const dateBody = dateResponse.json() as { messages: Array<{ quickActions: Array<{ label: string }> }> };
    const slotLabel = dateBody.messages.at(-1)?.quickActions[0]?.label ?? null;
    assert.ok(slotLabel);

    for (const text of [slotLabel, 'Camila Torres']) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
        payload: {
          sessionToken: created.conversation.sessionToken,
          text,
        },
      });
      assert.equal(response.statusCode, 200);
    }

    await createConflictingTurno(fixture, {
      fecha: getNextWeekdayDateValue(4, 2),
      horaInicio: '15:00',
      horaFin: '15:30',
    });

    const phoneResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: '+54 9 291 123 4567',
      },
    });
    assert.equal(phoneResponse.statusCode, 200);
    const phoneBody = phoneResponse.json() as {
      messages: Array<{ textBody: string | null; visualState: string | null }>;
      conversation: { metadata?: { publicTurnoId?: string | null; publicBookingRequestId?: string | null } };
    };

    assert.match(phoneBody.messages.at(-1)?.textBody ?? '', /ya no está disponible|no encontré horarios disponibles/i);
    assert.equal(phoneBody.messages.at(-1)?.visualState, 'PROBLEM');
    assert.equal(phoneBody.conversation.metadata?.publicTurnoId ?? null, null);
    assert.equal(phoneBody.conversation.metadata?.publicBookingRequestId ?? null, null);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 1);
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
    await cleanupPublicBookingFixture(fixture);
    await app.close();
  }
});

test('LANDING_ASSISTANT no crea solicitud conversacional cuando la landing usa bookingMode WHATSAPP', async () => {
  const app = await buildServer();
  const fixture = await createPublicBookingFixture('MULTI_BRANCH', true, false, 'WHATSAPP');

  try {
    await configureLandingAssistantForTest(fixture.ownerId);
    await enableLandingAssistantOnLanding(fixture, true);

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations`,
      payload: {
        sessionId: 'landing-session-booking-whatsapp',
      },
    });
    assert.equal(createResponse.statusCode, 201);
    const created = createResponse.json() as { conversation: { id: string; sessionToken: string } };

    const response = await app.inject({
      method: 'POST',
      url: `/api/public/landing/by-slug/${fixture.landingSlug}/assistant/conversations/${created.conversation.id}/messages`,
      payload: {
        sessionToken: created.conversation.sessionToken,
        text: 'Reservar turno',
      },
    });
    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      messages: Array<{ textBody: string | null }>;
    };

    assert.equal(body.messages.at(-1)?.textBody, 'Este salón gestiona los turnos por WhatsApp o atención directa.');
    assert.equal(await prisma.publicBookingRequest.count({ where: { barberiaId: fixture.barberiaId } }), 0);
    assert.equal(await prisma.turno.count({ where: { barberiaId: fixture.barberiaId } }), 0);
  } finally {
    await cleanupLandingAssistantConfig(fixture.ownerId);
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
        requestedStartsAt: getNextWeekdayLocalStartIso(3, 15, 0, 2),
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
    assert.equal(request.contactPhoneNormalized, '+542911234567');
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
        requestedStartsAt: getNextWeekdayLocalStartIso(3, 15, 0, 2),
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
    assert.equal(request.contactPhoneNormalized, '+542911234567');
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
    }>;
    assert.equal(turnos.length, 1);
    assert.equal(turnos[0]?.cliente.id, existingCustomer.id);
    assert.equal(turnos[0]?.cliente.nombre, 'Rodolfo');
    assert.equal(turnos[0]?.customerDisplayName, 'Rodolfo Moreno');
    assert.equal(turnos[0]?.linkedCustomerName, null);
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
        requestedStartsAt: getNextWeekdayLocalStartIso(3, 15, 0, 2),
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
    assert.equal((response.json() as { message: string }).message, 'No pude reconocer ese teléfono. Probá con característica, por ejemplo: 291 504 4843.');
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
        requestedStartsAt: getNextWeekdayLocalStartIso(3, 15, 0, 2),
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
    assert.equal((response.json() as { message: string }).message, 'No pude reconocer ese teléfono. Probá con característica, por ejemplo: 291 504 4843.');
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
          startsAt: getNextWeekdayLocalStartIso(4, hour, Number.parseInt(minute, 10), 2),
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
        startsAt: getNextWeekdayLocalStartIso(4, 14, 0, 2),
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
    await prisma.barbero.update({
      where: { id: fixture.secondBarberoId! },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.serviceAId }],
        },
      },
    });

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
        startsAt: getNextWeekdayLocalStartIso(4, 14, 0, 2),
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
        startsAt: getNextWeekdayLocalStartIso(4, 14, 0, 2),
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
    assert.equal(body.notification.portalUrl ?? null, null);
    assert.doesNotMatch(body.notification.messageText, /Gestioná tu solicitud desde este enlace seguro:/);

    const persistedToken = await prisma.publicBookingAccessToken.findFirst({
      where: { barberiaId: fixture.barberiaId },
    });
    assert.equal(persistedToken, null);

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

    const requestId = await createPendingBookingRequest(app, fixture, getNextWeekdayLocalStartIso(4, 11, 0, 2));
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

test('POST /api/public/booking-access/:token/confirm rechaza la confirmación porque Agenda administra el turno', async () => {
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

    const requestId = await createPendingBookingRequest(app, fixture, getNextWeekdayLocalStartIso(4, 10, 0, 2));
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
      turnoId: approveBody.turnoId,
      metadata: { issuedFrom: 'TEST' },
    }));

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/public/booking-access/${issued.rawToken}`,
    });

    assert.equal(getResponse.statusCode, 200);
    const getBody = getResponse.json() as { actions: { canConfirm: boolean } };
    assert.equal(getBody.actions.canConfirm, false);

    const confirmResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/confirm`,
    });

    assert.equal(confirmResponse.statusCode, 409);
    assert.match(confirmResponse.body, /agenda del negocio/i);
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
      turnoId: approveBody.turnoId,
      metadata: { issuedFrom: 'TEST' },
    }));

    const cancelResponse = await app.inject({
      method: 'POST',
      url: `/api/public/booking-access/${issued.rawToken}/cancel`,
    });

    assert.equal(cancelResponse.statusCode, 200);
    const cancelBody = cancelResponse.json() as { actions: { canCancel: boolean }; booking: { status: string; customerActions: { cancelledAt?: string | null } } };
    assert.equal(cancelBody.booking.status, 'CANCELADO');
    assert.ok(cancelBody.booking.customerActions.cancelledAt);
    assert.equal(cancelBody.actions.canCancel, false);

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(updatedRequest.status, 'APPROVED');
    assert.equal(updatedRequest.customerCancelledAt, null);

    const updatedTurno = await prisma.turno.findUniqueOrThrow({ where: { id: approveBody.turnoId } });
    assert.equal(updatedTurno.estado, 'CANCELADO');
    assert.equal(updatedTurno.estadoAtencion, 'CANCELADO');
    assert.equal(updatedTurno.estadoCobro, 'NO_APLICA');
    assert.ok(updatedTurno.observaciones?.includes('Cancelado por el cliente desde portal seguro'));

    const notificationCount = await prisma.appNotification.count({
      where: {
        barberiaId: fixture.barberiaId,
        entityId: approveBody.turnoId,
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
      turnoId: approveBody.turnoId,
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
    assert.equal(responseBody.booking.status, 'CANCELADO');
    assert.equal(responseBody.booking.approvedTurno?.estado, 'CANCELADO');
    assert.equal(responseBody.booking.customerActions.changeRequestedAt ?? null, null);
    assert.ok(responseBody.booking.customerActions.cancelledAt);
    assert.equal(responseBody.actions.canRequestChange, false);
    assert.equal(responseBody.actions.rebookLabel, 'Reservar nuevo turno');
    assert.ok(responseBody.actions.rebookPath?.startsWith('/turnos/'));

    const updatedRequest = await prisma.publicBookingRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(updatedRequest.status, 'APPROVED');
    assert.equal(updatedRequest.customerChangeRequestedAt, null);
    assert.equal(updatedRequest.customerChangeRequestMessage, null);
    assert.equal(updatedRequest.customerChangeRequestedDatePreference, null);
    assert.equal(updatedRequest.customerChangeRequestedTimePreference, null);
    assert.equal(updatedRequest.customerCancelledAt, null);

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
    assert.equal(await prisma.technicalAuditLog.count({
      where: {
        entityType: 'PublicBookingRequest',
        entityId: requestId,
        action: 'PUBLIC_BOOKING_REQUEST_CUSTOMER_CANCELLED_FOR_REBOOK',
      },
    }), 0);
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

    const requestId = await createPendingBookingRequest(app, fixture, getNextWeekdayLocalStartIso(4, 10, 0, 2));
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
      turnoId: approveBody.turnoId,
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
    const approveBody = approveResponse.json() as { turnoId: string };

    const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: fixture.barberiaId,
      turnoId: approveBody.turnoId,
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
    assert.match(secondResponse.body, /ya fue cancelado/i);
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

    const requestId = await createPendingBookingRequest(app, fixture, getNextWeekdayLocalStartIso(4, 10, 0, 2));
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
      turnoId: approveBody.turnoId,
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
    const approveBody = approveResponse.json() as { turnoId: string };

    const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: fixture.barberiaId,
      turnoId: approveBody.turnoId,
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