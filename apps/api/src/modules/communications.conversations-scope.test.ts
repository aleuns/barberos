import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  owner: { id: string; email: string };
  stockUser: { id: string; email: string };
  externalOwner: { id: string; email: string };
  accountId: string;
  barberiaId: string;
  primarySucursalId: string;
  otherSucursalId: string;
  siblingBarberiaId: string;
  externalAccountId: string;
  externalBarberiaId: string;
};

const actions = [
  { path: 'take', expectedMode: 'HUMAN_ACTIVE' },
  { path: 'resolve', expectedMode: 'RESOLVED' },
  { path: 'return-to-bot', expectedMode: 'BOT_ACTIVE' },
] as const;

let app: Awaited<ReturnType<typeof buildServer>>;
let fixture: Fixture;

function authHeader(input: { id: string; email: string; barberiaId: string }) {
  const token = app.jwt.sign({
    sub: input.id,
    email: input.email,
    platformRole: 'USER',
    barberiaId: input.barberiaId,
    sucursalId: fixture.primarySucursalId,
  });

  return { authorization: `Bearer ${token}` };
}

async function createFixture(): Promise<Fixture> {
  const suffix = `conversation-scope-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('Segura1234!Aa', 10);
  const [owner, stockUser, externalOwner] = await Promise.all([
    prisma.usuario.create({ data: { nombre: 'Owner', apellido: 'Scope', email: `owner-${suffix}@example.com`, passwordHash } }),
    prisma.usuario.create({ data: { nombre: 'Stock', apellido: 'Scope', email: `stock-${suffix}@example.com`, passwordHash } }),
    prisma.usuario.create({ data: { nombre: 'Owner', apellido: 'External', email: `external-${suffix}@example.com`, passwordHash } }),
  ]);

  const [account, externalAccount] = await Promise.all([
    prisma.cuenta.create({
      data: {
        ownerId: owner.id,
        plan: 'PROFESSIONAL',
        businessName: `Cuenta ${suffix}`,
        slug: `scope-${suffix}`,
        countryCode: 'AR',
        branding: { create: { businessName: `Cuenta ${suffix}` } },
      },
    }),
    prisma.cuenta.create({
      data: {
        ownerId: externalOwner.id,
        plan: 'PROFESSIONAL',
        businessName: `Cuenta externa ${suffix}`,
        slug: `scope-external-${suffix}`,
        countryCode: 'AR',
        branding: { create: { businessName: `Cuenta externa ${suffix}` } },
      },
    }),
  ]);

  const [barberia, siblingBarberia, externalBarberia] = await Promise.all([
    prisma.barberia.create({
      data: {
        cuentaId: account.id,
        nombre: `Barbería ${suffix}`,
        pais: 'Argentina',
        sucursales: { create: [{ nombre: 'Principal', activa: true }, { nombre: 'Otra Sucursal', activa: true }] },
      },
    }),
    prisma.barberia.create({
      data: {
        cuentaId: account.id,
        nombre: `Barbería hermana ${suffix}`,
        pais: 'Argentina',
        sucursales: { create: { nombre: 'Sucursal hermana', activa: true } },
      },
    }),
    prisma.barberia.create({
      data: {
        cuentaId: externalAccount.id,
        nombre: `Barbería externa ${suffix}`,
        pais: 'Argentina',
        sucursales: { create: { nombre: 'Sucursal externa', activa: true } },
      },
    }),
  ]);

  const sucursales = await prisma.sucursal.findMany({
    where: { barberiaId: barberia.id },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });

  await prisma.usuarioBarberia.createMany({
    data: [
      { usuarioId: owner.id, barberiaId: barberia.id, rol: 'OWNER' },
      { usuarioId: stockUser.id, barberiaId: barberia.id, rol: 'STOCK' },
      { usuarioId: externalOwner.id, barberiaId: externalBarberia.id, rol: 'OWNER' },
    ],
  });

  return {
    owner: { id: owner.id, email: owner.email },
    stockUser: { id: stockUser.id, email: stockUser.email },
    externalOwner: { id: externalOwner.id, email: externalOwner.email },
    accountId: account.id,
    barberiaId: barberia.id,
    primarySucursalId: sucursales[0]!.id,
    otherSucursalId: sucursales[1]!.id,
    siblingBarberiaId: siblingBarberia.id,
    externalAccountId: externalAccount.id,
    externalBarberiaId: externalBarberia.id,
  };
}

async function cleanupFixture(input: Fixture) {
  const barberiaIds = [input.barberiaId, input.siblingBarberiaId, input.externalBarberiaId];
  const accountIds = [input.accountId, input.externalAccountId];
  const userIds = [input.owner.id, input.stockUser.id, input.externalOwner.id];

  await prisma.conversationMessage.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  await prisma.conversationThread.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  await prisma.technicalAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
  await prisma.barberia.deleteMany({ where: { id: { in: barberiaIds } } });
  await prisma.cuenta.deleteMany({ where: { id: { in: accountIds } } });
  await prisma.usuario.deleteMany({ where: { id: { in: userIds } } });
}

async function createThread(input: { accountId: string; barberiaId: string; sucursalId: string | null; label: string }) {
  return prisma.conversationThread.create({
    data: {
      channel: 'LANDING_ASSISTANT',
      provider: 'INTERNAL',
      externalContactKey: `${input.label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      externalContactId: `contact-${input.label}`,
      displayName: 'Cliente Scope',
      cuentaId: input.accountId,
      barberiaId: input.barberiaId,
      sucursalId: input.sucursalId,
      mode: 'WAITING_USER',
    },
  });
}

async function effects(threadId: string) {
  const [thread, messages, audits] = await Promise.all([
    prisma.conversationThread.findUniqueOrThrow({
      where: { id: threadId },
      select: {
        mode: true,
        assignedToUserId: true,
        handoffReason: true,
        botPausedAt: true,
        humanTakenAt: true,
        resolvedAt: true,
        lastMessageAt: true,
      },
    }),
    prisma.conversationMessage.count({ where: { threadId } }),
    prisma.technicalAuditLog.count({ where: { entityType: 'ConversationThread', entityId: threadId } }),
  ]);

  return { thread, messages, audits };
}

async function mutate(path: (typeof actions)[number]['path'], threadId: string, headers: Record<string, string>) {
  return app.inject({ method: 'POST', url: `/api/me/conversations/${threadId}/${path}`, headers });
}

before(async () => {
  app = await buildServer();
  await app.ready();
  fixture = await createFixture();
});

after(async () => {
  await cleanupFixture(fixture);
  await app.close();
});

test('take, resolve y return-to-bot rechazan otra cuenta sin efectos y sin filtrar el recurso', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.externalAccountId,
      barberiaId: fixture.externalBarberiaId,
      sucursalId: null,
      label: `external-${action.path}`,
    });
    const beforeEffects = await effects(thread.id);
    const response = await mutate(action.path, thread.id, headers);

    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.json(), { message: 'No encontramos la conversación solicitada.' });
    assert.deepEqual(await effects(thread.id), beforeEffects);
  }
});

test('take, resolve y return-to-bot rechazan otra barbería de la misma cuenta sin efectos', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.accountId,
      barberiaId: fixture.siblingBarberiaId,
      sucursalId: null,
      label: `sibling-${action.path}`,
    });
    const beforeEffects = await effects(thread.id);
    const response = await mutate(action.path, thread.id, headers);

    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.json(), { message: 'No encontramos la conversación solicitada.' });
    assert.deepEqual(await effects(thread.id), beforeEffects);
  }
});

test('las tres acciones preservan el contrato de éxito para threads de la misma barbería', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.primarySucursalId,
      label: `same-${action.path}`,
    });
    const response = await mutate(action.path, thread.id, headers);
    const body = response.json() as { thread: { id: string; mode: string } };

    assert.equal(response.statusCode, 200);
    assert.deepEqual(Object.keys(body), ['thread']);
    assert.equal(body.thread.id, thread.id);
    assert.equal(body.thread.mode, action.expectedMode);
  }
});

test('las tres acciones permiten threads de la misma barbería sin Sucursal', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: null,
      label: `no-branch-${action.path}`,
    });
    const response = await mutate(action.path, thread.id, headers);

    assert.equal(response.statusCode, 200);
    assert.equal((response.json() as { thread: { mode: string } }).thread.mode, action.expectedMode);
  }
});

test('las tres acciones no crean una restricción por otra Sucursal de la misma barbería', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.otherSucursalId,
      label: `other-branch-${action.path}`,
    });
    const response = await mutate(action.path, thread.id, headers);

    assert.equal(response.statusCode, 200);
    assert.equal((response.json() as { thread: { mode: string } }).thread.mode, action.expectedMode);
  }
});

test('un usuario sin permiso no puede mutar y no provoca efectos', async () => {
  const headers = authHeader({ ...fixture.stockUser, barberiaId: fixture.barberiaId });

  for (const action of actions) {
    const thread = await createThread({
      accountId: fixture.accountId,
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.primarySucursalId,
      label: `forbidden-${action.path}`,
    });
    const beforeEffects = await effects(thread.id);
    const response = await mutate(action.path, thread.id, headers);

    assert.equal(response.statusCode, 403);
    assert.deepEqual(response.json(), {
      error: 'REQUEST_ERROR',
      message: 'No tienes permisos para acceder a este recurso.',
    });
    assert.deepEqual(await effects(thread.id), beforeEffects);
  }
});

test('la respuesta de thread ajeno y la de un ID inexistente son indistinguibles', async () => {
  const headers = authHeader({ ...fixture.owner, barberiaId: fixture.barberiaId });
  const externalThread = await createThread({
    accountId: fixture.externalAccountId,
    barberiaId: fixture.externalBarberiaId,
    sucursalId: null,
    label: 'leak-check',
  });

  const [externalResponse, missingResponse] = await Promise.all([
    mutate('take', externalThread.id, headers),
    mutate('take', 'clxxxxxxxxxxxxxxxxxxxxxxxxx', headers),
  ]);

  assert.equal(externalResponse.statusCode, 404);
  assert.equal(missingResponse.statusCode, 404);
  assert.deepEqual(externalResponse.json(), missingResponse.json());
});
