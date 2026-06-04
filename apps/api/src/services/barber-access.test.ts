import assert from 'node:assert/strict';
import test from 'node:test';
import { prisma } from '../lib/prisma';
import { ensurePlanCatalogSeeded } from './plan-catalog.service';
import {
  backfillLegacyBarberAccess,
  createBarberAccess,
  getActiveBarberAccessForUserInBarbershop,
  resolveAuthenticatedBarberByAccess,
  resolveAuthenticatedBarberByAccessOrLegacy,
  revokeBarberAccess,
} from './barber-access';

async function createOperationalFixture(label: string) {
  const suffix = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await ensurePlanCatalogSeeded(prisma);

  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: label,
      email: `owner-${suffix}@example.com`,
      passwordHash: 'secret',
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta ${suffix}`,
      slug: `cuenta-${suffix}`,
      countryCode: 'AR',
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      activa: true,
    },
  });

  const sucursal = await prisma.sucursal.create({
    data: {
      barberiaId: barberia.id,
      nombre: `Sucursal ${suffix}`,
      activa: true,
    },
  });

  return { owner, account, barberia, sucursal };
}

async function createUser(label: string) {
  const suffix = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return prisma.usuario.create({
    data: {
      nombre: 'User',
      apellido: label,
      email: `user-${suffix}@example.com`,
      passwordHash: 'secret',
    },
  });
}

async function cleanupUsersAndAccounts(userIds: string[], accountIds: string[], barberiaIds: string[], sucursalIds: string[], barberIds: string[]) {
  if (barberIds.length > 0) {
    await prisma.barberAccess.deleteMany({ where: { barberId: { in: barberIds } } });
    await prisma.barberInvitation.deleteMany({ where: { barberId: { in: barberIds } } });
  }

  await prisma.technicalAuditLog.deleteMany({ where: { entityType: 'PROFESSIONAL_ACCESS' } });

  if (barberiaIds.length > 0) {
    await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  }

  if (barberIds.length > 0) {
    await prisma.barbero.deleteMany({ where: { id: { in: barberIds } } });
  }

  if (sucursalIds.length > 0) {
    await prisma.sucursal.deleteMany({ where: { id: { in: sucursalIds } } });
  }

  if (barberiaIds.length > 0) {
    await prisma.barberia.deleteMany({ where: { id: { in: barberiaIds } } });
  }

  if (accountIds.length > 0) {
    await prisma.cuenta.deleteMany({ where: { id: { in: accountIds } } });
  }

  if (userIds.length > 0) {
    await prisma.usuario.deleteMany({ where: { id: { in: userIds } } });
  }
}

test('resolveAuthenticatedBarber prioriza BarberAccess sobre el vínculo legacy', async () => {
  const fixture = await createOperationalFixture('access-priority');
  const user = await createUser('access-priority');

  const legacyBarber = await prisma.barbero.create({
    data: {
      usuarioId: user.id,
      cuentaId: fixture.account.id,
      barberiaId: fixture.barberia.id,
      sucursalId: fixture.sucursal.id,
      nombre: 'Legacy',
      apellido: 'Barber',
      telefono: '111',
      activo: true,
    },
  });

  const accessBarber = await prisma.barbero.create({
    data: {
      cuentaId: fixture.account.id,
      barberiaId: fixture.barberia.id,
      sucursalId: fixture.sucursal.id,
      nombre: 'Access',
      apellido: 'Barber',
      telefono: '222',
      activo: true,
    },
  });

  try {
    await prisma.usuarioBarberia.create({
      data: {
        usuarioId: user.id,
        barberiaId: fixture.barberia.id,
        rol: 'BARBERO',
        activo: true,
      },
    });

    await createBarberAccess(prisma, {
      cuentaId: fixture.account.id,
      barberiaId: fixture.barberia.id,
      sucursalId: fixture.sucursal.id,
      barberId: accessBarber.id,
      userId: user.id,
      source: 'MANUAL_LINK',
    });

    const resolved = await resolveAuthenticatedBarberByAccessOrLegacy({
      userId: user.id,
      barberiaId: fixture.barberia.id,
    });

    assert.equal(resolved?.id, accessBarber.id);
    assert.notEqual(resolved?.id, legacyBarber.id);
  } finally {
    await cleanupUsersAndAccounts(
      [fixture.owner.id, user.id],
      [fixture.account.id],
      [fixture.barberia.id],
      [fixture.sucursal.id],
      [legacyBarber.id, accessBarber.id],
    );
  }
});

test('resolveAuthenticatedBarberByAccess ignora el vínculo legacy sin acceso activo', async () => {
  const fixture = await createOperationalFixture('strict-access-only');
  const user = await createUser('strict-access-only');

  const legacyBarber = await prisma.barbero.create({
    data: {
      usuarioId: user.id,
      cuentaId: fixture.account.id,
      barberiaId: fixture.barberia.id,
      sucursalId: fixture.sucursal.id,
      nombre: 'Legacy',
      apellido: 'Only',
      telefono: '777',
      activo: true,
    },
  });

  try {
    await prisma.usuarioBarberia.create({
      data: {
        usuarioId: user.id,
        barberiaId: fixture.barberia.id,
        rol: 'BARBERO',
        activo: true,
      },
    });

    const resolved = await resolveAuthenticatedBarberByAccess({
      userId: user.id,
      barberiaId: fixture.barberia.id,
    });

    assert.equal(resolved, null);
  } finally {
    await cleanupUsersAndAccounts(
      [fixture.owner.id, user.id],
      [fixture.account.id],
      [fixture.barberia.id],
      [fixture.sucursal.id],
      [legacyBarber.id],
    );
  }
});

test('resolveAuthenticatedBarber no usa fallback legacy cuando existe un acceso revocado', async () => {
  const fixture = await createOperationalFixture('revoked-fallback');
  const user = await createUser('revoked-fallback');

  const barber = await prisma.barbero.create({
    data: {
      usuarioId: user.id,
      cuentaId: fixture.account.id,
      barberiaId: fixture.barberia.id,
      sucursalId: fixture.sucursal.id,
      nombre: 'Revoked',
      apellido: 'Barber',
      telefono: '333',
      activo: true,
    },
  });

  try {
    await prisma.usuarioBarberia.create({
      data: {
        usuarioId: user.id,
        barberiaId: fixture.barberia.id,
        rol: 'BARBERO',
        activo: true,
      },
    });

    const access = await createBarberAccess(prisma, {
      cuentaId: fixture.account.id,
      barberiaId: fixture.barberia.id,
      sucursalId: fixture.sucursal.id,
      barberId: barber.id,
      userId: user.id,
      source: 'MANUAL_LINK',
    });

    await revokeBarberAccess(prisma, { accessId: access.id });

    const resolved = await resolveAuthenticatedBarberByAccessOrLegacy({
      userId: user.id,
      barberiaId: fixture.barberia.id,
    });

    assert.equal(resolved, null);
  } finally {
    await cleanupUsersAndAccounts(
      [fixture.owner.id, user.id],
      [fixture.account.id],
      [fixture.barberia.id],
      [fixture.sucursal.id],
      [barber.id],
    );
  }
});

test('un usuario puede tener accesos activos en barberías distintas', async () => {
  const fixtureA = await createOperationalFixture('multi-a');
  const fixtureB = await createOperationalFixture('multi-b');
  const user = await createUser('multi-account');

  const barberA = await prisma.barbero.create({
    data: {
      cuentaId: fixtureA.account.id,
      barberiaId: fixtureA.barberia.id,
      sucursalId: fixtureA.sucursal.id,
      nombre: 'Barber',
      apellido: 'A',
      telefono: '444',
      activo: true,
    },
  });

  const barberB = await prisma.barbero.create({
    data: {
      cuentaId: fixtureB.account.id,
      barberiaId: fixtureB.barberia.id,
      sucursalId: fixtureB.sucursal.id,
      nombre: 'Barber',
      apellido: 'B',
      telefono: '555',
      activo: true,
    },
  });

  try {
    await prisma.usuarioBarberia.createMany({
      data: [
        { usuarioId: user.id, barberiaId: fixtureA.barberia.id, rol: 'BARBERO', activo: true },
        { usuarioId: user.id, barberiaId: fixtureB.barberia.id, rol: 'BARBERO', activo: true },
      ],
    });

    await createBarberAccess(prisma, {
      cuentaId: fixtureA.account.id,
      barberiaId: fixtureA.barberia.id,
      sucursalId: fixtureA.sucursal.id,
      barberId: barberA.id,
      userId: user.id,
      source: 'MANUAL_LINK',
    });

    await createBarberAccess(prisma, {
      cuentaId: fixtureB.account.id,
      barberiaId: fixtureB.barberia.id,
      sucursalId: fixtureB.sucursal.id,
      barberId: barberB.id,
      userId: user.id,
      source: 'MANUAL_LINK',
    });

    const accessA = await getActiveBarberAccessForUserInBarbershop(prisma, {
      userId: user.id,
      barberiaId: fixtureA.barberia.id,
    });
    const accessB = await getActiveBarberAccessForUserInBarbershop(prisma, {
      userId: user.id,
      barberiaId: fixtureB.barberia.id,
    });

    assert.equal(accessA?.barberId, barberA.id);
    assert.equal(accessB?.barberId, barberB.id);
  } finally {
    await cleanupUsersAndAccounts(
      [fixtureA.owner.id, fixtureB.owner.id, user.id],
      [fixtureA.account.id, fixtureB.account.id],
      [fixtureA.barberia.id, fixtureB.barberia.id],
      [fixtureA.sucursal.id, fixtureB.sucursal.id],
      [barberA.id, barberB.id],
    );
  }
});

test('backfill crea BarberAccess sólo para vínculos legacy consistentes', async () => {
  const fixture = await createOperationalFixture('backfill');
  const validUser = await createUser('backfill-valid');
  const invalidUser = await createUser('backfill-invalid');

  const validBarber = await prisma.barbero.create({
    data: {
      usuarioId: validUser.id,
      cuentaId: fixture.account.id,
      barberiaId: fixture.barberia.id,
      sucursalId: fixture.sucursal.id,
      nombre: 'Valid',
      apellido: 'Barber',
      telefono: '666',
      email: 'valid@example.com',
      activo: true,
    },
  });

  const invalidBarber = await prisma.barbero.create({
    data: {
      usuarioId: invalidUser.id,
      cuentaId: fixture.account.id,
      barberiaId: fixture.barberia.id,
      sucursalId: fixture.sucursal.id,
      nombre: 'Invalid',
      apellido: 'Barber',
      telefono: '777',
      email: 'invalid@example.com',
      activo: true,
    },
  });

  try {
    await prisma.usuarioBarberia.create({
      data: {
        usuarioId: validUser.id,
        barberiaId: fixture.barberia.id,
        rol: 'BARBERO',
        activo: true,
      },
    });

    const result = await backfillLegacyBarberAccess(prisma);

    const validAccess = await prisma.barberAccess.findFirst({ where: { barberId: validBarber.id, userId: validUser.id } });
    const invalidAccess = await prisma.barberAccess.findFirst({ where: { barberId: invalidBarber.id, userId: invalidUser.id } });
    const auditEntry = await prisma.technicalAuditLog.findFirst({
      where: {
        action: 'PROFESSIONAL_ACCESS_LINKED',
        entityType: 'PROFESSIONAL_ACCESS',
        entityId: validAccess?.id,
      },
    });

    assert.equal(result.created, 1);
    assert.equal(result.skipped, 1);
    assert.ok(result.skippedBarberIds.includes(invalidBarber.id));
    assert.equal(validAccess?.source, 'BACKFILL');
    assert.equal(validAccess?.status, 'ACTIVE');
    assert.equal(invalidAccess, null);
    assert.ok(auditEntry);
  } finally {
    await cleanupUsersAndAccounts(
      [fixture.owner.id, validUser.id, invalidUser.id],
      [fixture.account.id],
      [fixture.barberia.id],
      [fixture.sucursal.id],
      [validBarber.id, invalidBarber.id],
    );
  }
});

test('no permite dos accesos activos del mismo usuario en la misma barbería', async () => {
  const fixture = await createOperationalFixture('same-barbershop-conflict');
  const user = await createUser('same-barbershop-conflict');

  const barberA = await prisma.barbero.create({
    data: {
      cuentaId: fixture.account.id,
      barberiaId: fixture.barberia.id,
      sucursalId: fixture.sucursal.id,
      nombre: 'Conflict',
      apellido: 'A',
      telefono: '888',
      activo: true,
    },
  });

  const barberB = await prisma.barbero.create({
    data: {
      cuentaId: fixture.account.id,
      barberiaId: fixture.barberia.id,
      sucursalId: fixture.sucursal.id,
      nombre: 'Conflict',
      apellido: 'B',
      telefono: '999',
      activo: true,
    },
  });

  try {
    await prisma.usuarioBarberia.create({
      data: {
        usuarioId: user.id,
        barberiaId: fixture.barberia.id,
        rol: 'BARBERO',
        activo: true,
      },
    });

    await createBarberAccess(prisma, {
      cuentaId: fixture.account.id,
      barberiaId: fixture.barberia.id,
      sucursalId: fixture.sucursal.id,
      barberId: barberA.id,
      userId: user.id,
      source: 'MANUAL_LINK',
    });

    await assert.rejects(
      () => createBarberAccess(prisma, {
        cuentaId: fixture.account.id,
        barberiaId: fixture.barberia.id,
        sucursalId: fixture.sucursal.id,
        barberId: barberB.id,
        userId: user.id,
        source: 'MANUAL_LINK',
      }),
      /acceso profesional activo en esta barbería/i,
    );
  } finally {
    await cleanupUsersAndAccounts(
      [fixture.owner.id, user.id],
      [fixture.account.id],
      [fixture.barberia.id],
      [fixture.sucursal.id],
      [barberA.id, barberB.id],
    );
  }
});