import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  ownerId: string;
  ownerEmail: string;
  barberUserId: string;
  barberUserEmail: string;
  barberiaId: string;
  sucursalId: string;
  accountId: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `barberos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('secret123', 10);

  const [owner, barberUser] = await Promise.all([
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
        nombre: 'Barbero',
        apellido: suffix,
        email: `barbero-${suffix}@example.com`,
        passwordHash,
      },
    }),
  ]);

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta ${suffix}`,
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
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      sucursales: {
        create: {
          nombre: 'Sucursal principal',
          activa: true,
        },
      },
    },
  });

  const sucursal = await prisma.sucursal.findFirstOrThrow({
    where: { barberiaId: barberia.id },
  });

  await prisma.usuarioBarberia.createMany({
    data: [
      { usuarioId: owner.id, barberiaId: barberia.id, rol: 'OWNER', activo: true },
      { usuarioId: barberUser.id, barberiaId: barberia.id, rol: 'BARBERO', activo: true },
    ],
  });

  return {
    ownerId: owner.id,
    ownerEmail: owner.email,
    barberUserId: barberUser.id,
    barberUserEmail: barberUser.email,
    barberiaId: barberia.id,
    sucursalId: sucursal.id,
    accountId: account.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.technicalAuditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: { in: [fixture.ownerId, fixture.barberUserId] } },
        { entityType: { in: ['PROFESSIONAL_ACCESS', 'PROFESSIONAL_INVITATION'] } },
      ],
    },
  });
  await prisma.accountAccessOverlay.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.benefitAssignment.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.benefitTemplate.deleteMany({ where: { createdByUserId: fixture.ownerId } });
  await prisma.professionalService.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberAccess.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberInvitation.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.servicio.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barbero.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: { in: [fixture.ownerId, fixture.barberUserId] } } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, input: {
  id: string;
  email: string;
  barberiaId: string;
  sucursalId?: string | null;
}) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    barberiaId: input.barberiaId,
    sucursalId: input.sucursalId,
  });

  return { authorization: `Bearer ${token}` };
}

async function setInitialTrialPlan(accountId: string) {
  await prisma.cuenta.update({
    where: { id: accountId },
    data: { plan: 'INITIAL' },
  });

  await prisma.accountSubscription.updateMany({
    where: { accountId },
    data: {
      plan: 'INITIAL',
      status: 'TRIAL',
    },
  });
}

async function grantMultiOverlay(input: { accountId: string; actorUserId: string; permanent?: boolean; endsAt?: Date | null }) {
  const template = await prisma.benefitTemplate.create({
    data: {
      code: `MULTI_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: 'Overlay Multi',
      accessStatus: 'ACTIVE',
      effectivePlan: 'MULTI_BRANCH',
      allowsPermanent: true,
      createdByUserId: input.actorUserId,
      updatedByUserId: input.actorUserId,
    },
  });

  return prisma.benefitAssignment.create({
    data: {
      templateId: template.id,
      accountId: input.accountId,
      grantedByUserId: input.actorUserId,
      permanent: input.permanent ?? false,
      endsAt: input.endsAt ?? null,
      accessOverlay: {
        create: {
          accountId: input.accountId,
          displayName: 'Overlay Multi',
          reasonCode: template.code,
          accessStatus: 'ACTIVE',
          effectivePlan: 'MULTI_BRANCH',
          permanent: input.permanent ?? false,
          endsAt: input.endsAt ?? null,
        },
      },
    },
    include: {
      accessOverlay: true,
      template: true,
    },
  });
}

test('BARBERO autenticado resuelve su perfil por BarberAccess activo', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const linkedBarber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Perfil',
        apellido: 'Explicit',
        telefono: '123456789',
        email: null,
      },
    });

    await prisma.barberAccess.create({
      data: {
        barberId: linkedBarber.id,
        userId: fixture.barberUserId,
        cuentaId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        status: 'ACTIVE',
        source: 'MANUAL_LINK',
        activatedAt: new Date(),
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/barberos',
      headers: authHeader(app, {
        id: fixture.barberUserId,
        email: fixture.barberUserEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as Array<{ id: string; nombre: string; apellido: string }>;
    assert.equal(body.length, 1);
    assert.equal(body[0]?.id, linkedBarber.id);
    assert.equal(body[0]?.nombre, 'Perfil');
    assert.equal(body[0]?.apellido, 'Explicit');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cuenta INITIAL sin overlay bloquea al superar el límite de profesionales', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await setInitialTrialPlan(fixture.accountId);

    await prisma.barbero.createMany({
      data: [
        {
          cuentaId: fixture.accountId,
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          nombre: 'Uno',
          apellido: 'Inicial',
          telefono: '111',
          email: 'uno@example.com',
        },
        {
          cuentaId: fixture.accountId,
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          nombre: 'Dos',
          apellido: 'Inicial',
          telefono: '222',
          email: 'dos@example.com',
        },
      ],
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/barberos',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        nombre: 'Tres',
        apellido: 'Inicial',
        telefono: '333333',
        email: 'tres@example.com',
        colorCalendario: '#a95d2d',
        porcentajeComision: 0,
      },
    });

    assert.equal(response.statusCode, 403);
    const body = response.json() as { code: string; limitKey: string; message: string };
    assert.equal(body.code, 'PLAN_LIMIT_REACHED');
    assert.equal(body.limitKey, 'barbers');
    assert.equal(body.message, 'Llegaste al límite de profesionales de tu plan. Mejorá tu plan para agregar más.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cuenta INITIAL con overlay MULTI activo usa el límite efectivo para crear profesionales sin tocar el plan real', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await setInitialTrialPlan(fixture.accountId);
    await grantMultiOverlay({ accountId: fixture.accountId, actorUserId: fixture.ownerId, permanent: true });

    await prisma.barbero.createMany({
      data: [
        {
          cuentaId: fixture.accountId,
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          nombre: 'Uno',
          apellido: 'Overlay',
          telefono: '111',
          email: 'uno.overlay@example.com',
        },
        {
          cuentaId: fixture.accountId,
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          nombre: 'Dos',
          apellido: 'Overlay',
          telefono: '222',
          email: 'dos.overlay@example.com',
        },
      ],
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/barberos',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        nombre: 'Tres',
        apellido: 'Overlay',
        telefono: '333333',
        email: 'tres.overlay@example.com',
        colorCalendario: '#a95d2d',
        porcentajeComision: 0,
      },
    });

    assert.equal(response.statusCode, 201);

    const account = await prisma.cuenta.findUniqueOrThrow({
      where: { id: fixture.accountId },
      select: { plan: true },
    });
    const subscription = await prisma.accountSubscription.findFirstOrThrow({
      where: { accountId: fixture.accountId },
      select: { plan: true, status: true },
    });

    assert.equal(account.plan, 'INITIAL');
    assert.equal(subscription.plan, 'INITIAL');
    assert.equal(subscription.status, 'TRIAL');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cuenta INITIAL con overlay MULTI revocado o vencido vuelve a bloquear por límite real', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await setInitialTrialPlan(fixture.accountId);
    const revoked = await grantMultiOverlay({ accountId: fixture.accountId, actorUserId: fixture.ownerId, permanent: true });
    await prisma.accountAccessOverlay.update({
      where: { id: revoked.accessOverlay!.id },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
      },
    });

    const expired = await grantMultiOverlay({
      accountId: fixture.accountId,
      actorUserId: fixture.ownerId,
      permanent: false,
      endsAt: new Date(Date.now() - 60_000),
    });
    assert.ok(expired.accessOverlay);

    await prisma.barbero.createMany({
      data: [
        {
          cuentaId: fixture.accountId,
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          nombre: 'Uno',
          apellido: 'Real',
          telefono: '111',
          email: 'uno.real@example.com',
        },
        {
          cuentaId: fixture.accountId,
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          nombre: 'Dos',
          apellido: 'Real',
          telefono: '222',
          email: 'dos.real@example.com',
        },
      ],
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/barberos',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        nombre: 'Tres',
        apellido: 'Real',
        telefono: '333333',
        email: 'tres.real@example.com',
        colorCalendario: '#a95d2d',
        porcentajeComision: 0,
      },
    });

    assert.equal(response.statusCode, 403);
    const body = response.json() as { code: string; limitKey: string; message: string };
    assert.equal(body.code, 'PLAN_LIMIT_REACHED');
    assert.equal(body.limitKey, 'barbers');
    assert.equal(body.message, 'Llegaste al límite de profesionales de tu plan. Mejorá tu plan para agregar más.');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('BARBERO puede consultar y editar su perfil profesional propio', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const linkedBarber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Perfil',
        apellido: 'Editable',
        telefono: '5491122222222',
        email: 'perfil@example.com',
        publicRole: 'Colorista',
        bioShort: 'Bio inicial',
      },
    });

    const servicio = await prisma.servicio.create({
      data: {
        barberiaId: fixture.barberiaId,
        nombre: 'Corte premium',
        categoria: 'Cortes',
        duracionMinutos: 45,
        precio: 18000,
      },
    });

    await prisma.barbero.update({
      where: { id: linkedBarber.id },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: servicio.id }],
        },
      },
    });

    await prisma.barberAccess.create({
      data: {
        barberId: linkedBarber.id,
        userId: fixture.barberUserId,
        cuentaId: fixture.accountId,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        status: 'ACTIVE',
        source: 'MANUAL_LINK',
        activatedAt: new Date(),
      },
    });

    const profileResponse = await app.inject({
      method: 'GET',
      url: '/api/me/professional-profile',
      headers: authHeader(app, {
        id: fixture.barberUserId,
        email: fixture.barberUserEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
    });

    assert.equal(profileResponse.statusCode, 200);
    const profileBody = profileResponse.json();
    assert.equal(profileBody.id, linkedBarber.id);
    assert.deepEqual(profileBody.serviceIds, [servicio.id]);
    assert.equal(profileBody.publicRole, 'Colorista');

    const updateResponse = await app.inject({
      method: 'PUT',
      url: '/api/me/professional-profile',
      headers: authHeader(app, {
        id: fixture.barberUserId,
        email: fixture.barberUserEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        nombre: 'Perfil actualizado',
        apellido: 'Profesional',
        telefono: '5491199988877',
        email: 'nuevo.perfil@example.com',
        publicRole: 'Especialista en fades',
        bioShort: 'Perfil actualizado para el portal profesional.',
        especialidades: 'Fades, barba, color',
        instagramUrl: 'https://instagram.com/perfil.actualizado',
        facebookUrl: '',
        tiktokUrl: 'https://tiktok.com/@perfil.actualizado',
      },
    });

    assert.equal(updateResponse.statusCode, 200);
    const updateBody = updateResponse.json();
    assert.equal(updateBody.nombre, 'Perfil actualizado');
    assert.equal(updateBody.apellido, 'Profesional');
    assert.equal(updateBody.telefono, '5491199988877');
    assert.equal(updateBody.publicRole, 'Especialista en fades');
    assert.equal(updateBody.especialidades, 'Fades, barba, color');
    assert.equal(updateBody.instagramUrl, 'https://instagram.com/perfil.actualizado');
    assert.equal(updateBody.facebookUrl, null);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('crear barbero no vincula usuario por coincidencia de email si no hay vínculo explícito', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/barberos',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        nombre: 'Nuevo',
        apellido: 'Profesional',
        telefono: '123456789',
        email: fixture.barberUserEmail,
        colorCalendario: '#a95d2d',
        porcentajeComision: 20,
      },
    });

    assert.equal(response.statusCode, 201);
    assert.equal(response.json().usuarioId, null);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('GET /barberos degrades safely when modern Barbero columns are missing', async () => {
  const app = await buildServer();
  const fixture = await createFixture();
  const originalFindMany = prisma.barbero.findMany.bind(prisma.barbero);

  try {
    await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Barbero',
        apellido: 'Legacy',
        telefono: '123456789',
      },
    });

    (prisma.barbero as any).findMany = async (args: any) => {
      if (args?.select?.publicRole) {
        throw new Prisma.PrismaClientKnownRequestError(
          'The column `Barbero.publicRole` does not exist in the current database.',
          {
            code: 'P2022',
            clientVersion: 'test',
            meta: { modelName: 'Barbero', column: 'Barbero.publicRole' },
          },
        );
      }

      return originalFindMany(args);
    };

    const response = await app.inject({
      method: 'GET',
      url: '/api/barberos',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as Array<{ nombre: string; publicRole: string | null; availability: unknown[] }>;
    assert.equal(body.length, 1);
    assert.equal(body[0]?.nombre, 'Barbero');
    assert.equal(body[0]?.publicRole, null);
    assert.equal(Array.isArray(body[0]?.availability), true);
  } finally {
    (prisma.barbero as any).findMany = originalFindMany;
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('editar barbero no vincula usuario por coincidencia de email si no hay vínculo explícito', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const barber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Editar',
        apellido: 'Profesional',
        telefono: '123456789',
        email: null,
      },
    });

    const response = await app.inject({
      method: 'PUT',
      url: `/api/barberos/${barber.id}`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        nombre: 'Editar',
        apellido: 'Profesional',
        telefono: '123456789',
        email: fixture.barberUserEmail,
        colorCalendario: '#a95d2d',
        porcentajeComision: 25,
      },
    });

    assert.equal(response.statusCode, 200);

    const updated = await prisma.barbero.findUniqueOrThrow({
      where: { id: barber.id },
      select: { usuarioId: true, email: true },
    });

    assert.equal(updated.usuarioId, null);
    assert.equal(updated.email, fixture.barberUserEmail);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('servicios y agenda del profesional se editan sin landing configurada', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const [barber, servicio] = await Promise.all([
      prisma.barbero.create({
        data: {
          barberiaId: fixture.barberiaId,
          sucursalId: fixture.sucursalId,
          nombre: 'Agenda',
          apellido: 'Interna',
          telefono: '123456789',
          email: null,
        },
      }),
      prisma.servicio.create({
        data: {
          barberiaId: fixture.barberiaId,
          nombre: 'Corte clásico',
          categoria: 'Cortes',
          duracionMinutos: 45,
          precio: 12000,
        },
      }),
    ]);

    const servicesResponse = await app.inject({
      method: 'PUT',
      url: `/api/barberos/${barber.id}/services`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        serviceIds: [servicio.id],
      },
    });

    const availabilityResponse = await app.inject({
      method: 'PUT',
      url: `/api/barberos/${barber.id}/availability`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        availability: [
          { dayOfWeek: 1, startTime: '09:00', endTime: '18:00' },
          { dayOfWeek: 3, startTime: '10:00', endTime: '16:00' },
        ],
      },
    });

    assert.equal(servicesResponse.statusCode, 200);
    assert.equal(availabilityResponse.statusCode, 200);

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/barberos',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
    });

    assert.equal(listResponse.statusCode, 200);

    const body = listResponse.json() as Array<{
      id: string;
      serviceIds: string[];
      availability: Array<{ dayOfWeek: number; startTime: string; endTime: string }>;
    }>;
    const updatedBarber = body.find((item) => item.id === barber.id);

    assert.deepEqual(updatedBarber?.serviceIds, [servicio.id]);
    assert.deepEqual(updatedBarber?.availability, [
      { dayOfWeek: 1, startTime: '09:00', endTime: '18:00' },
      { dayOfWeek: 3, startTime: '10:00', endTime: '16:00' },
    ]);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('crear profesional con invitación automática deja acceso pendiente y no crea vínculo inmediato', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/barberos',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        nombre: 'Invitado',
        apellido: 'Profesional',
        telefono: '123456789',
        email: 'contacto@example.com',
        accessEmail: `invite-${Date.now()}@example.com`,
        createUserAccess: true,
        sendActivationEmail: true,
        colorCalendario: '#a95d2d',
        porcentajeComision: 20,
      },
    });

    assert.equal(response.statusCode, 201);
    assert.equal(response.json().usuarioId, null);
    assert.equal(response.json().accessStatus, 'PENDING_INVITATION');
    assert.equal(response.json().invitationCreated, true);
    assert.ok(response.json().pendingInvitation);
    assert.equal(response.json().pendingInvitation.email.includes('invite-'), true);
    assert.deepEqual(response.json().invitationDelivery.sentChannels, []);
    assert.deepEqual(response.json().invitationDelivery.channels.map((channel: { channel: string }) => channel.channel), ['EMAIL', 'WHATSAPP']);

    const createdBarber = await prisma.barbero.findUniqueOrThrow({
      where: { id: response.json().id },
      select: { id: true },
    });
    const activeAccess = await prisma.barberAccess.findFirst({
      where: { barberId: createdBarber.id, status: 'ACTIVE' },
      select: { id: true },
    });
    const pendingInvitation = await prisma.barberInvitation.findFirst({
      where: { barberId: createdBarber.id, status: 'PENDING' },
      select: { id: true },
    });

    assert.equal(activeAccess, null);
    assert.ok(pendingInvitation);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('crear invitación profesional respeta flags de Superadmin y conserva la invitación', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await prisma.systemSetting.upsert({
      where: {
        key_environment: {
          key: 'whatsapp.capabilities.professional_invitations.email_enabled',
          environment: 'global',
        },
      },
      update: { value: 'false', category: 'communications', updatedByUserId: fixture.ownerId },
      create: {
        key: 'whatsapp.capabilities.professional_invitations.email_enabled',
        environment: 'global',
        value: 'false',
        category: 'communications',
        updatedByUserId: fixture.ownerId,
      },
    });

    const barber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        nombre: 'Invitacion',
        apellido: 'Mixta',
        telefono: '5491122334455',
        email: 'invitacion-mixta@example.com',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        email: 'invitacion-mixta@example.com',
        channels: ['EMAIL', 'WHATSAPP'],
      },
    });

    assert.equal(response.statusCode, 201);
    assert.equal(response.json().invitation.email, 'invitacion-mixta@example.com');
    assert.equal(Array.isArray(response.json().delivery.channels), true);
    assert.equal(response.json().delivery.channels.length, 2);

    const emailChannel = response.json().delivery.channels.find((channel: { channel: string }) => channel.channel === 'EMAIL');
    const whatsappChannel = response.json().delivery.channels.find((channel: { channel: string }) => channel.channel === 'WHATSAPP');

    assert.equal(emailChannel.enabled, false);
    assert.equal(emailChannel.sent, false);
    assert.equal(emailChannel.errorCode, 'CHANNEL_DISABLED');
    assert.ok(whatsappChannel);

    const pendingInvitation = await prisma.barberInvitation.findFirst({
      where: { barberId: barber.id, status: 'PENDING' },
      select: { id: true, email: true },
    });

    assert.ok(pendingInvitation);
    assert.equal(pendingInvitation?.email, 'invitacion-mixta@example.com');
  } finally {
    await prisma.systemSetting.deleteMany({
      where: {
        key: 'whatsapp.capabilities.professional_invitations.email_enabled',
        environment: 'global',
      },
    });
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cambiar email con invitación pendiente supersede la anterior y crea una nueva', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const barber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        nombre: 'Cambio',
        apellido: 'Pendiente',
        telefono: '555555111',
        email: 'contacto@example.com',
      },
    });

    const originalInvitation = await prisma.barberInvitation.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        barberId: barber.id,
        email: 'old-access@example.com',
        tokenHash: `token-change-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        invitedByUserId: fixture.ownerId,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 60_000),
        lastSentAt: new Date(),
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/access/change-email`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: { email: 'new-access@example.com' },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().accessStatus, 'PENDING_INVITATION');
    assert.equal(response.json().invitation.email, 'new-access@example.com');

    const previous = await prisma.barberInvitation.findUniqueOrThrow({
      where: { id: originalInvitation.id },
      select: { status: true, supersededByInvitationId: true },
    });
    const latest = await prisma.barberInvitation.findFirstOrThrow({
      where: { barberId: barber.id },
      orderBy: { createdAt: 'desc' },
      select: { id: true, email: true, status: true },
    });

    assert.equal(previous.status, 'REVOKED');
    assert.equal(previous.supersededByInvitationId, latest.id);
    assert.equal(latest.email, 'new-access@example.com');
    assert.equal(latest.status, 'PENDING');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cambiar email con acceso activo pide confirmación, revoca acceso y crea nueva invitación', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const barber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        nombre: 'Cambio',
        apellido: 'Activo',
        telefono: '555555222',
        email: 'contacto@example.com',
      },
    });

    const access = await prisma.barberAccess.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        barberId: barber.id,
        userId: fixture.barberUserId,
        status: 'ACTIVE',
        source: 'MANUAL_LINK',
        invitedEmail: fixture.barberUserEmail,
        activatedAt: new Date(),
      },
    });

    const firstAttempt = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/access/change-email`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: { email: 'replacement@example.com' },
    });

    assert.equal(firstAttempt.statusCode, 409);
    assert.equal(firstAttempt.json().requiresConfirmation, true);

    const confirmed = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/access/change-email`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: { email: 'replacement@example.com', confirmRevokeActiveAccess: true },
    });

    assert.equal(confirmed.statusCode, 200);
    const revokedAccess = await prisma.barberAccess.findUniqueOrThrow({
      where: { id: access.id },
      select: { status: true, revokeReason: true },
    });
    const invitation = await prisma.barberInvitation.findFirstOrThrow({
      where: { barberId: barber.id },
      orderBy: { createdAt: 'desc' },
      select: { email: true, status: true },
    });

    assert.equal(revokedAccess.status, 'REVOKED');
    assert.equal(revokedAccess.revokeReason, 'ACCESS_EMAIL_CHANGED');
    assert.equal(invitation.email, 'replacement@example.com');
    assert.equal(invitation.status, 'PENDING');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('listar profesionales expone el estado visible de acceso derivado', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const linkedBarber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Con',
        apellido: 'Acceso',
        telefono: '111111111',
        email: fixture.barberUserEmail,
      },
    });
    await prisma.barberAccess.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        barberId: linkedBarber.id,
        userId: fixture.barberUserId,
        status: 'ACTIVE',
        source: 'MANUAL_LINK',
        activatedAt: new Date(),
      },
    });

    const pendingBarber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Pendiente',
        apellido: 'Invitacion',
        telefono: '222222222',
        email: `pending-${Date.now()}@example.com`,
      },
    });
    await prisma.barberInvitation.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        barberId: pendingBarber.id,
        email: pendingBarber.email!,
        tokenHash: `token-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        invitedByUserId: fixture.ownerId,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 60_000),
        lastSentAt: new Date(),
      },
    });

    const expiredInvitationBarber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Invitacion',
        apellido: 'Vencida',
        telefono: '223333333',
        email: `expired-${Date.now()}@example.com`,
      },
    });
    await prisma.barberInvitation.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        barberId: expiredInvitationBarber.id,
        email: expiredInvitationBarber.email!,
        tokenHash: `token-expired-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        invitedByUserId: fixture.ownerId,
        status: 'PENDING',
        expiresAt: new Date(Date.now() - 60_000),
        lastSentAt: new Date(Date.now() - 120_000),
      },
    });

    const revokedInvitationBarber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Invitacion',
        apellido: 'Revocada',
        telefono: '224444444',
        email: `invite-revoked-${Date.now()}@example.com`,
      },
    });
    await prisma.barberInvitation.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        barberId: revokedInvitationBarber.id,
        email: revokedInvitationBarber.email!,
        tokenHash: `token-revoked-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        invitedByUserId: fixture.ownerId,
        status: 'REVOKED',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(),
        revokeReason: 'TEST_REVOKED_INVITATION',
      },
    });

    const revokedBarber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Acceso',
        apellido: 'Revocado',
        telefono: '333333333',
        email: `revoked-${Date.now()}@example.com`,
      },
    });
    await prisma.barberAccess.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        barberId: revokedBarber.id,
        userId: fixture.barberUserId,
        status: 'REVOKED',
        source: 'MANUAL_LINK',
        revokedAt: new Date(),
        revokeReason: 'TEST',
      },
    });

    const noAccessBarber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        nombre: 'Sin',
        apellido: 'Acceso',
        telefono: '444444444',
        email: `none-${Date.now()}@example.com`,
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/barberos',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
    });

    assert.equal(response.statusCode, 200);

    const items = response.json() as Array<{
      id: string;
      usuarioId?: string | null;
      accessStatus: string;
      pendingInvitation?: { id: string } | null;
    }>;
    const byId = new Map(items.map((item) => [item.id, item]));

    assert.equal(byId.get(linkedBarber.id)?.accessStatus, 'LINKED');
    assert.equal(byId.get(linkedBarber.id)?.usuarioId, fixture.barberUserId);
    assert.equal(byId.get(pendingBarber.id)?.accessStatus, 'PENDING_INVITATION');
    assert.ok(byId.get(pendingBarber.id)?.pendingInvitation?.id);
    assert.equal(byId.get(expiredInvitationBarber.id)?.accessStatus, 'EXPIRED_INVITATION');
    assert.equal(byId.get(expiredInvitationBarber.id)?.pendingInvitation ?? null, null);
    assert.equal(byId.get(revokedInvitationBarber.id)?.accessStatus, 'REVOKED_INVITATION');
    assert.equal(byId.get(revokedBarber.id)?.accessStatus, 'REVOKED_ACCESS');
    assert.equal(byId.get(revokedBarber.id)?.usuarioId ?? null, null);
    assert.equal(byId.get(noAccessBarber.id)?.accessStatus, 'NO_ACCESS');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('revocar acceso profesional desde barberos invalida el vínculo activo', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const barber = await prisma.barbero.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        nombre: 'Revocar',
        apellido: 'Acceso',
        telefono: '555555555',
        email: fixture.barberUserEmail,
      },
    });

    const access = await prisma.barberAccess.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        cuentaId: fixture.accountId,
        barberId: barber.id,
        userId: fixture.barberUserId,
        status: 'ACTIVE',
        source: 'MANUAL_LINK',
        activatedAt: new Date(),
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/access/revoke`,
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
      payload: {
        reason: 'MANUAL_UI_REVOKE',
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.json().ok, true);
    assert.equal(response.json().revokedAccessId, access.id);

    const revokedAccess = await prisma.barberAccess.findUniqueOrThrow({
      where: { id: access.id },
      select: { status: true, revokeReason: true },
    });

    assert.equal(revokedAccess.status, 'REVOKED');
    assert.equal(revokedAccess.revokeReason, 'MANUAL_UI_REVOKE');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});