import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'node:path';
import process from 'node:process';
import {
  PrismaClient,
  type AccountPlan,
  type AccountSubscriptionStatus,
  type PaymentProvider,
  type Prisma,
  type UserRole,
} from '@prisma/client';
import { buildBillingWindow } from '../src/lib/payments';

export type SeedOrigin = 'SUPERADMIN' | 'DEMO' | 'DEV';

type SeedUser = {
  email: string;
  nombre: string;
  apellido: string;
  role: UserRole;
  createsBarberoProfile?: boolean;
};

type SeedScenario = {
  key: string;
  businessName: string;
  countryCode: string;
  plan: AccountPlan;
  subscriptionStatus: AccountSubscriptionStatus;
  provider: PaymentProvider | null;
  expectedAccess: 'app' | 'payment/pending' | 'payment/suspended' | 'payment/cancelled';
  branchNames: string[];
  users: SeedUser[];
};

type TrackedEntityType =
  | 'Usuario'
  | 'Cuenta'
  | 'AccountSubscription'
  | 'AccountBranding'
  | 'Barberia'
  | 'Sucursal'
  | 'UsuarioBarberia'
  | 'Cliente'
  | 'Servicio'
  | 'Barbero';

type TrackedEntity = {
  entityType: TrackedEntityType;
  entityId: string;
};

const fullRoleUsers = (prefix: string): SeedUser[] => [
  { email: `${prefix}.owner@barbermanager.test`, nombre: 'Owner', apellido: 'Seed', role: 'OWNER' },
  { email: `${prefix}.admin@barbermanager.test`, nombre: 'Admin', apellido: 'Seed', role: 'ADMIN' },
  { email: `${prefix}.barbero@barbermanager.test`, nombre: 'Barbero', apellido: 'Seed', role: 'BARBERO', createsBarberoProfile: true },
  { email: `${prefix}.cajero@barbermanager.test`, nombre: 'Cajero', apellido: 'Seed', role: 'CAJERO' },
  { email: `${prefix}.lector@barbermanager.test`, nombre: 'Lector', apellido: 'Seed', role: 'LECTOR' },
];

const ownerAndBarberUsers = (prefix: string): SeedUser[] => [
  { email: `${prefix}.owner@barbermanager.test`, nombre: 'Owner', apellido: 'Seed', role: 'OWNER' },
  { email: `${prefix}.barbero@barbermanager.test`, nombre: 'Barbero', apellido: 'Seed', role: 'BARBERO', createsBarberoProfile: true },
];

export const demoScenarios: SeedScenario[] = [
  {
    key: 'seed-initial-trial',
    businessName: 'Seed Inicial Trial',
    countryCode: 'AR',
    plan: 'INITIAL',
    subscriptionStatus: 'TRIAL',
    provider: null,
    expectedAccess: 'app',
    branchNames: ['Sucursal Principal'],
    users: fullRoleUsers('seed.initial'),
  },
  {
    key: 'seed-professional-active',
    businessName: 'Seed Professional Active',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'ACTIVE',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'app',
    branchNames: ['Sucursal Central'],
    users: fullRoleUsers('seed.professional.active'),
  },
  {
    key: 'seed-multi-active',
    businessName: 'Seed Multi Active',
    countryCode: 'AR',
    plan: 'MULTI_BRANCH',
    subscriptionStatus: 'ACTIVE',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'app',
    branchNames: ['Casa Matriz', 'Sucursal Centro'],
    users: fullRoleUsers('seed.multi.active'),
  },
  {
    key: 'seed-multi-pending-payment',
    businessName: 'Seed Multi Pending Payment',
    countryCode: 'AR',
    plan: 'MULTI_BRANCH',
    subscriptionStatus: 'PENDING_PAYMENT',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'payment/pending',
    branchNames: ['Sucursal Principal'],
    users: ownerAndBarberUsers('seed.multi.pending'),
  },
  {
    key: 'seed-professional-grace-period',
    businessName: 'Seed Professional Grace Period',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'GRACE_PERIOD',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'app',
    branchNames: ['Sucursal Principal'],
    users: ownerAndBarberUsers('seed.professional.grace'),
  },
  {
    key: 'seed-professional-past-due',
    businessName: 'Seed Professional Past Due',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'PAST_DUE',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'payment/pending',
    branchNames: ['Sucursal Principal'],
    users: ownerAndBarberUsers('seed.professional.pastdue'),
  },
  {
    key: 'seed-professional-payment-failed',
    businessName: 'Seed Professional Payment Failed',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'PAYMENT_FAILED',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'payment/pending',
    branchNames: ['Sucursal Principal'],
    users: ownerAndBarberUsers('seed.professional.failed'),
  },
  {
    key: 'seed-professional-suspended',
    businessName: 'Seed Professional Suspended',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'SUSPENDED',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'payment/suspended',
    branchNames: ['Sucursal Principal'],
    users: ownerAndBarberUsers('seed.professional.suspended'),
  },
  {
    key: 'seed-professional-cancelled',
    businessName: 'Seed Professional Cancelled',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'CANCELLED',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'payment/cancelled',
    branchNames: ['Sucursal Principal'],
    users: ownerAndBarberUsers('seed.professional.cancelled'),
  },
];

export function loadSeedEnv() {
  const cwd = process.cwd();
  const envCandidates = [
    path.resolve(cwd, '.env'),
    path.resolve(cwd, 'apps/api/.env'),
    path.resolve(cwd, '../../.env'),
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../../../../.env'),
  ];

  for (const envPath of envCandidates) {
    dotenv.config({ path: envPath, override: false });
  }
}

export async function recordSeedAudit(prisma: PrismaClient, action: string, metadataJson: Prisma.InputJsonValue) {
  try {
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: null,
        action,
        entityType: 'SeedScript',
        entityId: null,
        metadataJson,
      },
    });
  } catch {
    // Best effort audit for seed scripts.
  }
}

export async function createSeedBatch(
  prisma: PrismaClient,
  input: { name: string; origin: SeedOrigin; environment: string; createdBy?: string | null; metadataJson?: Prisma.InputJsonValue },
) {
  return prisma.seedBatch.create({
    data: {
      name: input.name,
      origin: input.origin,
      environment: input.environment,
      createdBy: input.createdBy ?? null,
      metadataJson: input.metadataJson,
    },
  });
}

function groupTrackedEntities(batch: { entities: Array<{ entityType: string; entityId: string }> }) {
  return batch.entities.reduce<Record<string, string[]>>((accumulator, entity) => {
    accumulator[entity.entityType] = accumulator[entity.entityType] ?? [];
    accumulator[entity.entityType].push(entity.entityId);
    return accumulator;
  }, {});
}

async function deleteManyIf(
  action: () => Promise<unknown>,
  ids?: string[],
) {
  if (!ids?.length) {
    return;
  }

  await action();
}

export async function cleanupSeedBatches(prisma: PrismaClient, origin: SeedOrigin, environment: string) {
  const batches = await prisma.seedBatch.findMany({
    where: { origin, environment },
    include: { entities: true },
    orderBy: { createdAt: 'desc' },
  });

  for (const batch of batches) {
    const grouped = groupTrackedEntities(batch);

    await prisma.$transaction(async (tx) => {
      await deleteManyIf(() => tx.usuarioBarberia.deleteMany({ where: { id: { in: grouped.UsuarioBarberia } } }), grouped.UsuarioBarberia);
      await deleteManyIf(() => tx.cliente.deleteMany({ where: { id: { in: grouped.Cliente } } }), grouped.Cliente);
      await deleteManyIf(() => tx.barbero.deleteMany({ where: { id: { in: grouped.Barbero } } }), grouped.Barbero);
      await deleteManyIf(() => tx.servicio.deleteMany({ where: { id: { in: grouped.Servicio } } }), grouped.Servicio);
      await deleteManyIf(() => tx.sucursal.deleteMany({ where: { id: { in: grouped.Sucursal } } }), grouped.Sucursal);
      await deleteManyIf(() => tx.barberia.deleteMany({ where: { id: { in: grouped.Barberia } } }), grouped.Barberia);
      await deleteManyIf(() => tx.accountBranding.deleteMany({ where: { id: { in: grouped.AccountBranding } } }), grouped.AccountBranding);
      await deleteManyIf(() => tx.accountSubscription.deleteMany({ where: { id: { in: grouped.AccountSubscription } } }), grouped.AccountSubscription);
      await deleteManyIf(() => tx.cuenta.deleteMany({ where: { id: { in: grouped.Cuenta } } }), grouped.Cuenta);
      await deleteManyIf(() => tx.usuario.deleteMany({ where: { id: { in: grouped.Usuario } } }), grouped.Usuario);
      await tx.seedBatch.delete({ where: { id: batch.id } });
    });
  }

  return batches.length;
}

async function createScenarioFixtures(
  prisma: PrismaClient,
  batchId: string,
  scenario: SeedScenario,
  passwordHash: string,
) {
  const [ownerUser, ...otherUsers] = scenario.users;
  const now = new Date();
  const activeBillingWindow = buildBillingWindow(now);
  const graceBillingWindow = buildBillingWindow(new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000));
  const overdueBillingWindow = buildBillingWindow(new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000));

  const billingDates = scenario.subscriptionStatus === 'ACTIVE'
    ? activeBillingWindow
    : scenario.subscriptionStatus === 'GRACE_PERIOD'
      ? graceBillingWindow
      : ['PAST_DUE', 'PAYMENT_FAILED', 'SUSPENDED', 'CANCELLED'].includes(scenario.subscriptionStatus)
        ? overdueBillingWindow
        : { nextBillingAt: null, gracePeriodEndsAt: null };

  return prisma.$transaction(async (tx) => {
    const tracked: TrackedEntity[] = [];
    const track = (entityType: TrackedEntityType, entityId: string) => tracked.push({ entityType, entityId });

    const createdOwner = await tx.usuario.create({
      data: {
        nombre: ownerUser.nombre,
        apellido: ownerUser.apellido,
        email: ownerUser.email,
        passwordHash,
      },
    });
    track('Usuario', createdOwner.id);

    const account = await tx.cuenta.create({
      data: {
        ownerId: createdOwner.id,
        plan: scenario.plan,
        businessName: scenario.businessName,
        phone: '5491111111111',
        countryCode: scenario.countryCode,
        slug: scenario.key,
        branding: {
          create: {
            businessName: scenario.businessName,
            welcomeText: `Bienvenido a ${scenario.businessName}`,
            whatsappNumber: '5491111111111',
            publicBookingSlug: scenario.plan === 'INITIAL' ? null : scenario.key,
          },
        },
        subscription: {
          create: {
            plan: scenario.plan,
            countryCode: scenario.countryCode,
            status: scenario.subscriptionStatus,
            provider: scenario.provider,
            externalReference: `ext-${scenario.key}`,
            lastProviderStatus: scenario.provider ? scenario.subscriptionStatus.toLowerCase() : null,
            checkoutUrl: scenario.subscriptionStatus === 'PENDING_PAYMENT' ? `https://example.test/checkout/${scenario.key}` : null,
            activatedAt: ['ACTIVE', 'GRACE_PERIOD'].includes(scenario.subscriptionStatus) ? new Date() : null,
            nextBillingAt: billingDates.nextBillingAt,
            gracePeriodEndsAt: billingDates.gracePeriodEndsAt,
          },
        },
      },
      include: {
        branding: { select: { id: true } },
        subscription: { select: { id: true } },
      },
    });
    track('Cuenta', account.id);
    if (account.branding) {
      track('AccountBranding', account.branding.id);
    }
    if (account.subscription) {
      track('AccountSubscription', account.subscription.id);
    }

    const barberia = await tx.barberia.create({
      data: {
        cuentaId: account.id,
        nombre: `Seed ${scenario.businessName}`,
        pais: scenario.countryCode === 'AR' ? 'Argentina' : scenario.countryCode,
        ciudad: 'Bahia Blanca',
        telefono: '5491111111111',
      },
    });
    track('Barberia', barberia.id);

    const branches: Array<{ id: string; nombre: string }> = [];
    for (const [index, branchName] of scenario.branchNames.entries()) {
      const branch = await tx.sucursal.create({
        data: {
          barberiaId: barberia.id,
          nombre: branchName,
          direccion: `Calle Seed ${index + 1}`,
          telefono: '5491111111111',
        },
        select: { id: true, nombre: true },
      });
      track('Sucursal', branch.id);
      branches.push(branch);
    }

    const ownerMembership = await tx.usuarioBarberia.create({
      data: {
        usuarioId: createdOwner.id,
        barberiaId: barberia.id,
        rol: ownerUser.role,
      },
    });
    track('UsuarioBarberia', ownerMembership.id);

    const cliente = await tx.cliente.create({
      data: {
        cuentaId: account.id,
        barberiaId: barberia.id,
        sucursalId: branches[0].id,
        nombre: 'Cliente',
        apellido: scenario.businessName,
        telefono: '5492222222222',
        email: `${scenario.key}.cliente@barbermanager.test`,
      },
    });
    track('Cliente', cliente.id);

    const servicio = await tx.servicio.create({
      data: {
        barberiaId: barberia.id,
        nombre: 'Corte clasico',
        categoria: 'Cortes',
        duracionMinutos: 30,
        precio: 12000,
        descripcion: `Servicio seed para ${scenario.businessName}`,
      },
    });
    track('Servicio', servicio.id);

    for (const user of otherUsers) {
      const createdUser = await tx.usuario.create({
        data: {
          nombre: user.nombre,
          apellido: user.apellido,
          email: user.email,
          passwordHash,
        },
      });
      track('Usuario', createdUser.id);

      const membership = await tx.usuarioBarberia.create({
        data: {
          usuarioId: createdUser.id,
          barberiaId: barberia.id,
          rol: user.role,
        },
      });
      track('UsuarioBarberia', membership.id);

      if (user.createsBarberoProfile) {
        const barbero = await tx.barbero.create({
          data: {
            cuentaId: account.id,
            barberiaId: barberia.id,
            sucursalId: branches[0].id,
            nombre: user.nombre,
            apellido: user.apellido,
            telefono: '5493333333333',
            email: user.email,
            porcentajeComision: 40,
          },
        });
        track('Barbero', barbero.id);
      }
    }

    await tx.seedBatchEntity.createMany({
      data: tracked.map((entity) => ({
        seedBatchId: batchId,
        entityType: entity.entityType,
        entityId: entity.entityId,
      })),
    });

    return {
      slug: account.slug,
      plan: scenario.plan,
      subscriptionStatus: scenario.subscriptionStatus,
      expectedAccess: scenario.expectedAccess,
      branches: branches.map((branch) => branch.nombre).join(', '),
      users: scenario.users.map((user) => `${user.role}:${user.email}`).join(' | '),
    };
  });
}

export async function createScenarioBatchFixtures(
  prisma: PrismaClient,
  input: { batchId: string; password: string },
) {
  const passwordHash = await bcrypt.hash(input.password, 10);
  const created: Array<Awaited<ReturnType<typeof createScenarioFixtures>>> = [];

  for (const scenario of demoScenarios) {
    created.push(await createScenarioFixtures(prisma, input.batchId, scenario, passwordHash));
  }

  return created;
}