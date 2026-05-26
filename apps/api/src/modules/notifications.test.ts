import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  ownerId: string;
  ownerEmail: string;
  barberiaId: string;
  sucursalId: string;
  accountId: string;
};

async function createFixture(): Promise<Fixture> {
  const suffix = `notifications-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);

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
    },
  });

  await prisma.usuarioBarberia.create({
    data: {
      usuarioId: owner.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
    },
  });

  const sucursal = await prisma.sucursal.create({
    data: {
      barberiaId: barberia.id,
      nombre: `Sucursal ${suffix}`,
    },
  });

  return {
    ownerId: owner.id,
    ownerEmail: owner.email,
    barberiaId: barberia.id,
    sucursalId: sucursal.id,
    accountId: account.id,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.appNotification.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.delete({ where: { id: fixture.ownerId } });
}

function authHeader(
  app: Awaited<ReturnType<typeof buildServer>>,
  input: { id: string; email: string; barberiaId: string; sucursalId: string | null },
) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    barberiaId: input.barberiaId,
    sucursalId: input.sucursalId,
    platformRole: 'USER',
  });

  return { authorization: `Bearer ${token}` };
}

test('notifications endpoint maps extended severities and areas in DTOs', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await prisma.appNotification.createMany({
      data: [
        {
          barberiaId: fixture.barberiaId,
          cuentaId: fixture.accountId,
          userId: fixture.ownerId,
          type: 'APPOINTMENT_REQUEST_CREATED',
          severity: 'ACTION_REQUIRED',
          status: 'UNREAD',
          primaryChannel: 'IN_APP',
          area: 'APPOINTMENT_REQUESTS',
          title: 'Nueva solicitud de turno',
          message: 'Hay una solicitud pendiente.',
          targetUrl: '/app/solicitudes-publicas',
        },
        {
          barberiaId: fixture.barberiaId,
          cuentaId: fixture.accountId,
          userId: fixture.ownerId,
          type: 'SYSTEM_ALERT_CREATED',
          severity: 'CRITICAL',
          status: 'UNREAD',
          primaryChannel: 'IN_APP',
          area: 'SYSTEM',
          title: 'Fallo tecnico critico',
          message: 'El backup automatico fallo.',
        },
      ],
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/notifications?limit=10&status=unread',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.length, 2);
    assert.equal(body.some((item: { severity: string; area: string }) => item.severity === 'action_required' && item.area === 'appointmentRequests'), true);
    assert.equal(body.some((item: { severity: string; area: string }) => item.severity === 'critical' && item.area === 'system'), true);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('unread-count returns the extended area buckets without breaking existing notifications', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    await prisma.appNotification.createMany({
      data: [
        {
          barberiaId: fixture.barberiaId,
          cuentaId: fixture.accountId,
          userId: fixture.ownerId,
          type: 'APPOINTMENT_REQUEST_CREATED',
          severity: 'INFO',
          status: 'UNREAD',
          primaryChannel: 'IN_APP',
          area: 'APPOINTMENT_REQUESTS',
          title: 'Solicitud existente',
          message: 'Compatibilidad hacia atras.',
        },
        {
          barberiaId: fixture.barberiaId,
          cuentaId: fixture.accountId,
          userId: fixture.ownerId,
          type: 'SUBSCRIPTION_PAST_DUE',
          severity: 'WARNING',
          status: 'UNREAD',
          primaryChannel: 'IN_APP',
          area: 'SUBSCRIPTIONS',
          title: 'Renovacion en riesgo',
          message: 'La cuenta esta cerca del vencimiento.',
        },
      ],
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/notifications/unread-count',
      headers: authHeader(app, {
        id: fixture.ownerId,
        email: fixture.ownerEmail,
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
      }),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.total, 2);
    assert.equal(body.byArea.appointmentRequests, 1);
    assert.equal(body.byArea.subscriptions, 1);
    assert.equal(body.byArea.security, 0);
    assert.equal(body.byArea.inventory, 0);
    assert.equal(body.byArea.sales, 0);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});
