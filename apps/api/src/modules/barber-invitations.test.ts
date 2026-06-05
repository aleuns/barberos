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
  const suffix = `barber-invites-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

  await prisma.usuarioBarberia.create({
    data: {
      usuarioId: owner.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
      activo: true,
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

async function createBarberProfile(input: {
  accountId: string;
  barberiaId: string;
  sucursalId: string;
  nombre: string;
  apellido: string;
  email: string;
}) {
  return prisma.barbero.create({
    data: {
      cuentaId: input.accountId,
      barberiaId: input.barberiaId,
      sucursalId: input.sucursalId,
      nombre: input.nombre,
      apellido: input.apellido,
      telefono: '123456789',
      email: input.email,
    },
  });
}

async function cleanupFixture(fixture: Fixture) {
  const users = await prisma.usuarioBarberia.findMany({
    where: { barberiaId: fixture.barberiaId },
    select: { usuarioId: true },
  });

  await prisma.technicalAuditLog.deleteMany({
    where: {
      entityType: { in: ['PROFESSIONAL_INVITATION', 'PROFESSIONAL_ACCESS'] },
    },
  });
  await prisma.barberAccess.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberInvitation.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barbero.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: { in: users.map((item) => item.usuarioId) } } });
}

function ownerAuthHeader(app: Awaited<ReturnType<typeof buildServer>>, fixture: Fixture) {
  const token = app.jwt.sign({
    sub: fixture.ownerId,
    email: fixture.ownerEmail,
    barberiaId: fixture.barberiaId,
    sucursalId: fixture.sucursalId,
  });

  return { authorization: `Bearer ${token}` };
}

function userAuthHeader(app: Awaited<ReturnType<typeof buildServer>>, input: { userId: string; email: string }) {
  const token = app.jwt.sign({
    sub: input.userId,
    email: input.email,
  });

  return { authorization: `Bearer ${token}` };
}

test('OWNER crea una invitación profesional pendiente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const barber = await createBarberProfile({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      nombre: 'Invitado',
      apellido: 'Pendiente',
      email: `invite-${Date.now()}@example.com`,
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations`,
      headers: ownerAuthHeader(app, fixture),
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as {
      invitation: { id: string; status: string; email: string };
      delivery: { testToken?: string };
      invitationUrl?: string;
    };
    assert.equal(body.invitation.status, 'PENDING');
    assert.equal(body.invitation.email, barber.email);
    assert.ok(body.delivery.testToken);
    assert.ok(body.invitationUrl?.includes('professional-invitation'));

    const stored = await prisma.barberInvitation.findUniqueOrThrow({
      where: { id: body.invitation.id },
      select: { status: true, email: true },
    });
    assert.equal(stored.status, 'PENDING');
    assert.equal(stored.email, barber.email);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('reenviar permite cambiar el email de la invitación pendiente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const barber = await createBarberProfile({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      nombre: 'Invitado',
      apellido: 'CambioMail',
      email: `old-${Date.now()}@example.com`,
    });

    const firstResponse = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations`,
      headers: ownerAuthHeader(app, fixture),
    });
    assert.equal(firstResponse.statusCode, 201);

    const nextEmail = `new-${Date.now()}@example.com`;
    const resendResponse = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations/resend`,
      headers: ownerAuthHeader(app, fixture),
      payload: { email: nextEmail },
    });

    assert.equal(resendResponse.statusCode, 200);
    const body = resendResponse.json() as {
      invitation: { email: string; status: string };
      invitationUrl?: string;
    };
    assert.equal(body.invitation.email, nextEmail);
    assert.equal(body.invitation.status, 'PENDING');
    assert.ok(body.invitationUrl?.includes('professional-invitation'));

    const latestInvitation = await prisma.barberInvitation.findFirstOrThrow({
      where: { barberId: barber.id },
      orderBy: { createdAt: 'desc' },
      select: { email: true, status: true },
    });
    assert.equal(latestInvitation.email, nextEmail);
    assert.equal(latestInvitation.status, 'PENDING');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('reenviar crea una nueva invitación y supersede la pendiente anterior', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const barber = await createBarberProfile({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      nombre: 'Invitado',
      apellido: 'Reenvio',
      email: `resend-${Date.now()}@example.com`,
    });

    const firstResponse = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations`,
      headers: ownerAuthHeader(app, fixture),
    });
    assert.equal(firstResponse.statusCode, 201);
    const firstBody = firstResponse.json() as { invitation: { id: string }; delivery: { testToken?: string } };

    const resendResponse = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations/resend`,
      headers: ownerAuthHeader(app, fixture),
    });

    assert.equal(resendResponse.statusCode, 200);
    const resendBody = resendResponse.json() as { invitation: { id: string }; delivery: { testToken?: string } };
    assert.notEqual(resendBody.invitation.id, firstBody.invitation.id);
    assert.notEqual(resendBody.delivery.testToken, firstBody.delivery.testToken);

    const firstInvitation = await prisma.barberInvitation.findUniqueOrThrow({
      where: { id: firstBody.invitation.id },
      select: { status: true, supersededByInvitationId: true, revokeReason: true },
    });
    const secondInvitation = await prisma.barberInvitation.findUniqueOrThrow({
      where: { id: resendBody.invitation.id },
      select: { status: true },
    });

    assert.equal(firstInvitation.status, 'REVOKED');
    assert.equal(firstInvitation.revokeReason, 'SUPERSEDED');
    assert.equal(firstInvitation.supersededByInvitationId, resendBody.invitation.id);
    assert.equal(secondInvitation.status, 'PENDING');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('reenviar usa el email actual de la ficha cuando no se informa otro', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const wrongEmail = `wrong-${Date.now()}@example.com`;
    const correctEmail = `correct-${Date.now()}@example.com`;
    const barber = await createBarberProfile({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      nombre: 'Invitado',
      apellido: 'FichaActualizada',
      email: wrongEmail,
    });

    const firstResponse = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations`,
      headers: ownerAuthHeader(app, fixture),
    });
    assert.equal(firstResponse.statusCode, 201);

    const updateResponse = await app.inject({
      method: 'PUT',
      url: `/api/barberos/${barber.id}`,
      headers: ownerAuthHeader(app, fixture),
      payload: {
        nombre: barber.nombre,
        apellido: barber.apellido,
        telefono: barber.telefono,
        email: correctEmail,
        colorCalendario: barber.colorCalendario,
        porcentajeComision: barber.porcentajeComision,
        publicRole: null,
        bioShort: null,
        observaciones: null,
      },
    });
    assert.equal(updateResponse.statusCode, 200);

    const resendResponse = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations/resend`,
      headers: ownerAuthHeader(app, fixture),
    });

    assert.equal(resendResponse.statusCode, 200);
    const resendBody = resendResponse.json() as {
      invitation: { email: string };
    };
    assert.equal(resendBody.invitation.email, correctEmail);

    const latestInvitation = await prisma.barberInvitation.findFirstOrThrow({
      where: { barberId: barber.id },
      orderBy: { createdAt: 'desc' },
      select: { email: true },
    });
    assert.equal(latestInvitation.email, correctEmail);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('revocar marca la invitación pendiente como revocada', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const barber = await createBarberProfile({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      nombre: 'Invitado',
      apellido: 'Revocado',
      email: `revoke-${Date.now()}@example.com`,
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations`,
      headers: ownerAuthHeader(app, fixture),
    });
    assert.equal(createResponse.statusCode, 201);

    const revokeResponse = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations/revoke`,
      headers: ownerAuthHeader(app, fixture),
      payload: { reason: 'OWNER_CANCELLED' },
    });

    assert.equal(revokeResponse.statusCode, 200);
    const pending = await prisma.barberInvitation.findFirst({
      where: {
        barberId: barber.id,
        status: 'PENDING',
      },
      select: { id: true },
    });
    const revoked = await prisma.barberInvitation.findFirst({
      where: {
        barberId: barber.id,
        status: 'REVOKED',
      },
      select: { revokeReason: true },
    });

    assert.equal(pending, null);
    assert.equal(revoked?.revokeReason, 'OWNER_CANCELLED');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('aceptar invitación pública crea usuario nuevo, membership y acceso', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const barber = await createBarberProfile({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      nombre: 'Invitado',
      apellido: 'Nuevo',
      email: `accept-new-${Date.now()}@example.com`,
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations`,
      headers: ownerAuthHeader(app, fixture),
    });
    assert.equal(createResponse.statusCode, 201);
    const createBody = createResponse.json() as { delivery: { testToken?: string } };
    assert.ok(createBody.delivery.testToken);

    const acceptResponse = await app.inject({
      method: 'POST',
      url: '/api/auth/professional-invitations/accept',
      payload: {
        token: createBody.delivery.testToken,
        password: 'Segura1234',
      },
    });

    assert.equal(acceptResponse.statusCode, 200);
    const acceptBody = acceptResponse.json() as { accepted: boolean; userCreated: boolean; userId: string; token: string; activeBarberiaId: string | null };
    assert.equal(acceptBody.accepted, true);
    assert.equal(acceptBody.userCreated, true);
    assert.ok(acceptBody.token);
    assert.equal(acceptBody.activeBarberiaId, fixture.barberiaId);

    const membership = await prisma.usuarioBarberia.findUniqueOrThrow({
      where: {
        usuarioId_barberiaId: {
          usuarioId: acceptBody.userId,
          barberiaId: fixture.barberiaId,
        },
      },
      select: { rol: true, activo: true },
    });
    const access = await prisma.barberAccess.findFirst({
      where: {
        barberId: barber.id,
        userId: acceptBody.userId,
        status: 'ACTIVE',
      },
      select: { source: true },
    });
    const invitation = await prisma.barberInvitation.findFirstOrThrow({
      where: { barberId: barber.id },
      select: { status: true, acceptedByUserId: true },
    });
    const createdUser = await prisma.usuario.findUniqueOrThrow({
      where: { id: acceptBody.userId },
      select: { nombre: true, apellido: true },
    });

    assert.equal(membership.rol, 'BARBERO');
    assert.equal(membership.activo, true);
    assert.equal(access?.source, 'INVITATION');
    assert.equal(invitation.status, 'ACCEPTED');
    assert.equal(invitation.acceptedByUserId, acceptBody.userId);
    assert.equal(createdUser.nombre, barber.nombre);
    assert.equal(createdUser.apellido, barber.apellido);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('preview indica alta cuando no existe usuario y login cuando ya existe', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const signupBarber = await createBarberProfile({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      nombre: 'Preview',
      apellido: 'Alta',
      email: `preview-signup-${Date.now()}@example.com`,
    });

    const signupInvitation = await app.inject({
      method: 'POST',
      url: `/api/barberos/${signupBarber.id}/invitations`,
      headers: ownerAuthHeader(app, fixture),
    });
    assert.equal(signupInvitation.statusCode, 201);
    const signupBody = signupInvitation.json() as { delivery: { testToken?: string } };
    assert.ok(signupBody.delivery.testToken);

    const signupPreview = await app.inject({
      method: 'GET',
      url: `/api/auth/professional-invitations/preview?token=${signupBody.delivery.testToken}`,
    });

    assert.equal(signupPreview.statusCode, 200);
    const signupPreviewBody = signupPreview.json() as {
      invitation: { resolution: string; businessName: string; barberName: string; email: string };
    };
    assert.equal(signupPreviewBody.invitation.resolution, 'SIGNUP_REQUIRED');
    assert.equal(signupPreviewBody.invitation.businessName.includes('Cuenta'), true);
    assert.equal(signupPreviewBody.invitation.barberName, `${signupBarber.nombre} ${signupBarber.apellido}`);
    assert.equal(signupPreviewBody.invitation.email, signupBarber.email);

    const loginEmail = `preview-login-${Date.now()}@example.com`;
    const existingUser = await prisma.usuario.create({
      data: {
        nombre: 'Preview',
        apellido: 'Login',
        email: loginEmail,
        passwordHash: await bcrypt.hash('Segura1234', 10),
      },
    });

    const loginBarber = await createBarberProfile({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      nombre: 'Preview',
      apellido: 'Login',
      email: loginEmail,
    });

    const loginInvitation = await app.inject({
      method: 'POST',
      url: `/api/barberos/${loginBarber.id}/invitations`,
      headers: ownerAuthHeader(app, fixture),
    });
    assert.equal(loginInvitation.statusCode, 201);
    const loginBody = loginInvitation.json() as { delivery: { testToken?: string } };
    assert.ok(loginBody.delivery.testToken);

    const loginPreview = await app.inject({
      method: 'GET',
      url: `/api/auth/professional-invitations/preview?token=${loginBody.delivery.testToken}`,
    });
    assert.equal(loginPreview.statusCode, 200);
    assert.equal((loginPreview.json() as { invitation: { resolution: string } }).invitation.resolution, 'LOGIN_REQUIRED');

    const directAcceptPreview = await app.inject({
      method: 'GET',
      url: `/api/auth/professional-invitations/preview?token=${loginBody.delivery.testToken}`,
      headers: userAuthHeader(app, { userId: existingUser.id, email: loginEmail }),
    });
    assert.equal(directAcceptPreview.statusCode, 200);
    assert.equal((directAcceptPreview.json() as { invitation: { resolution: string } }).invitation.resolution, 'ACCEPT_DIRECTLY');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('si el email ya existe, aceptar requiere iniciar sesión con ese usuario', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const email = `accept-existing-${Date.now()}@example.com`;
    const existingUser = await prisma.usuario.create({
      data: {
        nombre: 'Existente',
        apellido: 'Usuario',
        email,
        passwordHash: await bcrypt.hash('Segura1234', 10),
      },
    });

    const barber = await createBarberProfile({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      nombre: 'Invitado',
      apellido: 'Existente',
      email,
    });

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/barberos/${barber.id}/invitations`,
      headers: ownerAuthHeader(app, fixture),
    });
    assert.equal(createResponse.statusCode, 201);
    const createBody = createResponse.json() as { delivery: { testToken?: string } };
    assert.ok(createBody.delivery.testToken);

    const unauthenticatedAccept = await app.inject({
      method: 'POST',
      url: '/api/auth/professional-invitations/accept',
      payload: {
        token: createBody.delivery.testToken,
        password: 'Segura1234',
      },
    });
    assert.equal(unauthenticatedAccept.statusCode, 409);

    const authenticatedAccept = await app.inject({
      method: 'POST',
      url: '/api/auth/professional-invitations/accept',
      headers: userAuthHeader(app, { userId: existingUser.id, email }),
      payload: {
        token: createBody.delivery.testToken,
      },
    });
    assert.equal(authenticatedAccept.statusCode, 200);
    assert.ok((authenticatedAccept.json() as { token: string; activeBarberiaId: string | null }).token);
    assert.equal((authenticatedAccept.json() as { token: string; activeBarberiaId: string | null }).activeBarberiaId, fixture.barberiaId);

    const access = await prisma.barberAccess.findFirst({
      where: {
        barberId: barber.id,
        userId: existingUser.id,
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    const membership = await prisma.usuarioBarberia.findUniqueOrThrow({
      where: {
        usuarioId_barberiaId: {
          usuarioId: existingUser.id,
          barberiaId: fixture.barberiaId,
        },
      },
      select: { rol: true },
    });

    assert.ok(access);
    assert.equal(membership.rol, 'BARBERO');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});