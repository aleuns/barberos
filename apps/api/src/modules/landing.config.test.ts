import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { updateLandingAssistantPlatformConfig } from '../services/landing-assistant-config.service';

type LandingFixture = {
  accountId: string;
  barberiaId: string;
  ownerId: string;
  ownerEmail: string;
};

async function createLandingFixture(plan: 'PROFESSIONAL' | 'MULTI_BRANCH' = 'MULTI_BRANCH'): Promise<LandingFixture> {
  const suffix = `landing-config-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

  return {
    accountId: account.id,
    barberiaId: barberia.id,
    ownerId: owner.id,
    ownerEmail: owner.email,
  };
}

async function cleanupLandingFixture(fixture: LandingFixture) {
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, fixture: LandingFixture) {
  const token = app.jwt.sign({
    sub: fixture.ownerId,
    email: fixture.ownerEmail,
    barberiaId: fixture.barberiaId,
  });

  return { authorization: `Bearer ${token}` };
}

function landingPayload(slug: string) {
  return {
    landingEnabled: true,
    bookingEnabled: true,
    bookingMode: 'CALENDAR_AUTO',
    bookingConfirmationMode: 'CALENDAR_AUTO',
    bookingWhatsappDestination: 'BUSINESS',
    bookingWhatsapp: '',
    bookingWhatsappText: '',
    whatsappAssistantEnabled: false,
    landingSlug: slug,
    landingTitle: 'Landing de prueba',
    landingSubtitle: 'Presencia pública',
    landingBannerImageUrl: '',
    landingBannerPhrase: 'Turnos y marca',
    landingAboutText: 'Texto de prueba',
    landingPrimaryColor: '#9a5a2b',
    landingWhatsapp: '',
    landingInstagram: '',
    landingFacebook: '',
    landingTiktok: '',
    landingWebsite: '',
    landingEmail: '',
    landingPhone: '',
    landingAddress: '',
    landingCity: '',
    landingProvince: '',
  };
}

for (const reservedSlug of ['api', 'app', 'www'] as const) {
  test(`PUT /api/landing-config rechaza slug reservado ${reservedSlug}`, async () => {
    const app = await buildServer();
    const fixture = await createLandingFixture();

    try {
      const response = await app.inject({
        method: 'PUT',
        url: '/api/landing-config',
        headers: {
          ...authHeader(app, fixture),
          'content-type': 'application/json',
        },
        payload: landingPayload(reservedSlug),
      });

      assert.equal(response.statusCode, 422);
      const body = response.json() as { fields?: Record<string, string> };
      assert.equal(
        body.fields?.landingSlug,
        'Ese nombre está reservado para la plataforma. Probá con el nombre de tu barbería.',
      );
    } finally {
      await cleanupLandingFixture(fixture);
      await app.close();
    }
  });
}

test('PUT /api/landing-config acepta slug válido y lo normaliza a lowercase', async () => {
  const app = await buildServer();
  const fixture = await createLandingFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: landingPayload('Barberia-Centro'),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as { item: { slug: string } };
    assert.equal(body.item.slug, 'barberia-centro');

    const saved = await prisma.landingConfig.findUniqueOrThrow({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(saved.slug, 'barberia-centro');
  } finally {
    await cleanupLandingFixture(fixture);
    await app.close();
  }
});

test('PUT /api/landing-config acepta campos URL opcionales con espacios en blanco y los limpia', async () => {
  const app = await buildServer();
  const fixture = await createLandingFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        ...landingPayload('landing-url-whitespace'),
        landingInstagram: '   ',
        landingFacebook: '   ',
        landingTiktok: '   ',
        landingWebsite: '   ',
        landingEmail: '   ',
      },
    });

    assert.equal(response.statusCode, 200);

    const saved = await prisma.landingConfig.findUniqueOrThrow({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(saved.instagramUrl, null);
    assert.equal(saved.facebookUrl, null);
    assert.equal(saved.tiktokUrl, null);
    assert.equal(saved.websiteUrl, null);
    assert.equal(saved.publicEmail, null);
  } finally {
    await cleanupLandingFixture(fixture);
    await app.close();
  }
});

test('PUT /api/landing-config normaliza URLs públicas sin protocolo', async () => {
  const app = await buildServer();
  const fixture = await createLandingFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        ...landingPayload('landing-url-normalized'),
        landingInstagram: 'instagram.com/barberosfashion',
        landingWebsite: 'josefina.barberos.fashion',
      },
    });

    assert.equal(response.statusCode, 200);

    const saved = await prisma.landingConfig.findUniqueOrThrow({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(saved.instagramUrl, 'https://instagram.com/barberosfashion');
    assert.equal(saved.websiteUrl, 'https://josefina.barberos.fashion');
  } finally {
    await cleanupLandingFixture(fixture);
    await app.close();
  }
});

test('PUT /api/landing-config persiste activación del asistente WhatsApp', async () => {
  const app = await buildServer();
  const fixture = await createLandingFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        ...landingPayload('landing-whatsapp-assistant'),
        bookingConfirmationMode: 'CALENDAR_REQUEST',
        bookingWhatsappDestination: 'ASSISTED',
        whatsappAssistantEnabled: true,
      },
    });

    assert.equal(response.statusCode, 200);

    const saved = await prisma.landingConfig.findUniqueOrThrow({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(saved.whatsappAssistantEnabled, true);
    assert.equal(saved.bookingWhatsappDestination, 'ASSISTED');
  } finally {
    await cleanupLandingFixture(fixture);
    await app.close();
  }
});

test('PUT /api/landing-config persiste sólo el toggle del asistente de landing para el Owner', async () => {
  const app = await buildServer();
  const fixture = await createLandingFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        ...landingPayload('landing-assistant-channel'),
        landingAssistantEnabled: true,
      },
    });

    assert.equal(response.statusCode, 200);

    const saved = await prisma.landingConfig.findUniqueOrThrow({ where: { barberiaId: fixture.barberiaId } });
    assert.deepEqual(saved.assistantConfigJson, { enabled: true });

    const getResponse = await app.inject({
      method: 'GET',
      url: '/api/landing-config',
      headers: authHeader(app, fixture),
    });

    assert.equal(getResponse.statusCode, 200);
    const body = getResponse.json() as { config: { landingAssistantEnabled: boolean } };
    assert.equal(body.config.landingAssistantEnabled, true);
  } finally {
    await cleanupLandingFixture(fixture);
    await app.close();
  }
});

test('GET /api/landing-config y /api/landing/assistant/metrics siguen respondiendo si la config global del asistente usa /uploads relativos', async () => {
  const app = await buildServer();
  const fixture = await createLandingFixture();

  try {
    await updateLandingAssistantPlatformConfig({
      actorUserId: fixture.ownerId,
      config: {
        assistantEnabledGlobally: true,
        assistantName: 'Brisa',
        welcomeMessage: 'Hola. Soy el asistente del salón. ¿En qué te puedo ayudar hoy?',
        collapsedTooltip: '¿Necesitás ayuda?',
        defaultPrimaryOptions: [
          'Reservar turno',
          'Ver servicios y precios',
          'Cambiar o cancelar turno',
          'Consultar horarios',
          'Hablar con el salón',
        ],
        handoffEnabledByDefault: true,
        askPhoneBeforeHandoff: true,
        accentColor: '#9a5a2b',
        assets: {
          GREETING: '/uploads/system/landing-assistant/GREETING-example.gif',
          RESTING: '/uploads/system/landing-assistant/RESTING-example.gif',
          WAITING: null,
          ALERT: null,
          RESPONDING: null,
          SCARED: null,
          PROBLEM: null,
          SUCCESS: null,
        },
      },
    });

    const putResponse = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        ...landingPayload('landing-assistant-relative-uploads'),
        landingAssistantEnabled: true,
      },
    });

    assert.equal(putResponse.statusCode, 200);

    const getConfigResponse = await app.inject({
      method: 'GET',
      url: '/api/landing-config',
      headers: authHeader(app, fixture),
    });

    assert.equal(getConfigResponse.statusCode, 200);

    const getMetricsResponse = await app.inject({
      method: 'GET',
      url: '/api/landing/assistant/metrics?range=today',
      headers: authHeader(app, fixture),
    });

    assert.equal(getMetricsResponse.statusCode, 200);
  } finally {
    await prisma.systemSetting.deleteMany({ where: { key: 'landingAssistant.config', environment: 'global' } });
    await cleanupLandingFixture(fixture);
    await app.close();
  }
});

test('GET /api/landing-config y /api/landing/assistant/metrics toleran assets legacy guardados como https:///uploads/...', async () => {
  const app = await buildServer();
  const fixture = await createLandingFixture();

  try {
    await prisma.systemSetting.create({
      data: {
        key: 'landingAssistant.config',
        environment: 'global',
        category: 'LANDING_ASSISTANT',
        value: JSON.stringify({
          assistantEnabledGlobally: true,
          assistantName: 'Brisa',
          welcomeMessage: 'Hola. Soy el asistente del salón. ¿En qué te puedo ayudar hoy?',
          collapsedTooltip: '¿Necesitás ayuda?',
          defaultPrimaryOptions: [
            'Reservar turno',
            'Ver servicios y precios',
            'Cambiar o cancelar turno',
            'Consultar horarios',
            'Hablar con el salón',
          ],
          handoffEnabledByDefault: true,
          askPhoneBeforeHandoff: true,
          accentColor: '#9a5a2b',
          assets: {
            GREETING: 'https:///uploads/system/landing-assistant/GREETING-legacy.gif',
            RESTING: 'https:///uploads/system/landing-assistant/RESTING-legacy.gif',
            WAITING: null,
            ALERT: null,
            RESPONDING: null,
            SCARED: null,
            PROBLEM: null,
            SUCCESS: null,
          },
        }),
      },
    });

    const putResponse = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        ...landingPayload('landing-assistant-legacy-uploads'),
        landingAssistantEnabled: true,
      },
    });

    assert.equal(putResponse.statusCode, 200);

    const getConfigResponse = await app.inject({
      method: 'GET',
      url: '/api/landing-config',
      headers: authHeader(app, fixture),
    });

    assert.equal(getConfigResponse.statusCode, 200);

    const getMetricsResponse = await app.inject({
      method: 'GET',
      url: '/api/landing/assistant/metrics?range=today',
      headers: authHeader(app, fixture),
    });

    assert.equal(getMetricsResponse.statusCode, 200);
  } finally {
    await prisma.systemSetting.deleteMany({ where: { key: 'landingAssistant.config', environment: 'global' } });
    await cleanupLandingFixture(fixture);
    await app.close();
  }
});

test('PUT /api/public-booking-settings acepta payload legacy y no reexpone el flag removido', async () => {
  const app = await buildServer();
  const fixture = await createLandingFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/public-booking-settings',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        publicBookingHoldMinutes: 15,
        publicBookingDefaultAppointmentStatus: 'PENDIENTE',
        publicBookingCreateDraftSale: true,
        publicBookingAllowChooseBranch: true,
        publicBookingAllowChooseBarber: true,
        publicBookingAllowAnyBarber: false,
        publicBookingBranchMode: 'CHOOSE_BRANCH',
        defaultSucursalId: null,
        publicRequestBlocksSlot: false,
        publicBookingRequirePhone: true,
        publicBookingRequireEmail: false,
        publicBookingRequireTransactionalConsent: true,
        publicBookingAskMarketingConsent: false,
      },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as Record<string, unknown>;
    assert.equal(body.publicBookingHoldMinutes, 15);
    assert.equal(body.publicBookingAskMarketingConsent, false);
    assert.equal('publicRequestBlocksSlot' in body, false);

    const getResponse = await app.inject({
      method: 'GET',
      url: '/api/public-booking-settings',
      headers: authHeader(app, fixture),
    });

    assert.equal(getResponse.statusCode, 200);
    const getBody = getResponse.json() as Record<string, unknown>;
    assert.equal(getBody.publicBookingHoldMinutes, 15);
    assert.equal('publicRequestBlocksSlot' in getBody, false);
  } finally {
    await cleanupLandingFixture(fixture);
    await app.close();
  }
});

test('PUT /api/landing-config guarda bookingMode WHATSAPP con número válido', async () => {
  const app = await buildServer();
  const fixture = await createLandingFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        ...landingPayload('landing-whatsapp'),
        bookingMode: 'WHATSAPP',
        bookingConfirmationMode: 'CALENDAR_REQUEST',
        bookingWhatsappDestination: 'BUSINESS',
        bookingWhatsapp: '+54 9 11 5555-4444',
        bookingWhatsappText: 'Quiero reservar por WhatsApp.',
      },
    });

    assert.equal(response.statusCode, 200);

    const saved = await prisma.landingConfig.findUniqueOrThrow({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(saved.bookingMode, 'WHATSAPP');
    assert.equal(saved.bookingConfirmationMode, 'CALENDAR_REQUEST');
    assert.equal(saved.bookingWhatsappDestination, 'BUSINESS');
    assert.equal(saved.bookingWhatsapp, '+54 9 11 5555-4444');
  } finally {
    await cleanupLandingFixture(fixture);
    await app.close();
  }
});

test('PUT /api/landing-config rechaza reservas por WhatsApp sin número válido', async () => {
  const app = await buildServer();
  const fixture = await createLandingFixture();

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        ...landingPayload('landing-whatsapp-invalida'),
        bookingMode: 'WHATSAPP',
        bookingConfirmationMode: 'CALENDAR_REQUEST',
        bookingWhatsappDestination: 'BUSINESS',
        bookingWhatsapp: '123',
      },
    });

    assert.equal(response.statusCode, 422);
    const body = response.json() as { fields?: Record<string, string> };
    assert.equal(body.fields?.bookingWhatsapp, 'Ingresá un WhatsApp válido en formato internacional para usar reservas por WhatsApp.');
  } finally {
    await cleanupLandingFixture(fixture);
    await app.close();
  }
});

test('PUT /api/landing-config guarda WhatsApp asistido por BarberOS para solicitud con aprobación', async () => {
  const app = await buildServer();
  const fixture = await createLandingFixture('MULTI_BRANCH');

  try {
    const response = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        ...landingPayload('landing-whatsapp-assisted'),
        bookingMode: 'WHATSAPP',
        bookingConfirmationMode: 'CALENDAR_REQUEST',
        bookingWhatsappDestination: 'ASSISTED',
        bookingWhatsapp: '+54 9 11 5555-4444',
      },
    });

    assert.equal(response.statusCode, 200);

    const saved = await prisma.landingConfig.findUniqueOrThrow({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(saved.bookingMode, 'WHATSAPP');
    assert.equal(saved.bookingConfirmationMode, 'CALENDAR_REQUEST');
    assert.equal(saved.bookingWhatsappDestination, 'ASSISTED');
  } finally {
    await cleanupLandingFixture(fixture);
    await app.close();
  }
});

test('PUT /api/landing-config rechaza slug duplicado globalmente', async () => {
  const app = await buildServer();
  const firstFixture = await createLandingFixture();
  const secondFixture = await createLandingFixture();

  try {
    const firstResponse = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, firstFixture),
        'content-type': 'application/json',
      },
      payload: landingPayload('barberia-centro'),
    });

    assert.equal(firstResponse.statusCode, 200);

    const duplicateResponse = await app.inject({
      method: 'PUT',
      url: '/api/landing-config',
      headers: {
        ...authHeader(app, secondFixture),
        'content-type': 'application/json',
      },
      payload: landingPayload('barberia-centro'),
    });

    assert.equal(duplicateResponse.statusCode, 409);
    const body = duplicateResponse.json() as { message?: string };
    assert.equal(body.message, 'El slug elegido ya está en uso.');
  } finally {
    await cleanupLandingFixture(firstFixture);
    await cleanupLandingFixture(secondFixture);
    await app.close();
  }
});