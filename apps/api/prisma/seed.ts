import { buildBillingWindow } from '../src/lib/payments';

import bcrypt from 'bcryptjs';
import { PrismaClient, type AccountPlan, type AccountSubscriptionStatus, type PaymentProvider, type UserRole } from '@prisma/client';

const prisma = new PrismaClient();

const seedPassword = 'SeedBarber2026!';
const seedPasswordHashPromise = bcrypt.hash(seedPassword, 10);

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

const scenarios: SeedScenario[] = [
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

async function cleanupPreviousSeed() {
  const seededUsers = await prisma.usuario.findMany({
    where: { email: { startsWith: 'seed.' } },
    select: { id: true },
  });

  const seededUserIds = seededUsers.map((user) => user.id);

  if (seededUserIds.length) {
    await prisma.usuarioBarberia.deleteMany({
      where: { usuarioId: { in: seededUserIds } },
    });
  }

  await prisma.barberia.deleteMany({
    where: { nombre: { startsWith: 'Seed ' } },
  });

  await prisma.cuenta.deleteMany({
    where: { slug: { startsWith: 'seed-' } },
  });

  await prisma.usuario.deleteMany({
    where: { email: { startsWith: 'seed.' } },
  });
}

async function createScenario(scenario: SeedScenario) {
  const passwordHash = await seedPasswordHashPromise;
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

  const createdOwner = await prisma.usuario.create({
    data: {
      nombre: ownerUser.nombre,
      apellido: ownerUser.apellido,
      email: ownerUser.email,
      passwordHash,
    },
  });

  const account = await prisma.cuenta.create({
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
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Seed ${scenario.businessName}`,
      pais: scenario.countryCode === 'AR' ? 'Argentina' : scenario.countryCode,
      ciudad: 'Bahia Blanca',
      telefono: '5491111111111',
    },
  });

  const branches: Array<{ id: string; nombre: string }> = [];
  for (const [index, branchName] of scenario.branchNames.entries()) {
    const branch = await prisma.sucursal.create({
      data: {
        barberiaId: barberia.id,
        nombre: branchName,
        direccion: `Calle Seed ${index + 1}`,
        telefono: '5491111111111',
      },
      select: { id: true, nombre: true },
    });
    branches.push(branch);
  }

  await prisma.usuarioBarberia.create({
    data: {
      usuarioId: createdOwner.id,
      barberiaId: barberia.id,
      rol: ownerUser.role,
    },
  });

  await prisma.cliente.create({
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

  await prisma.servicio.create({
    data: {
      barberiaId: barberia.id,
      nombre: 'Corte clasico',
      categoria: 'Cortes',
      duracionMinutos: 30,
      precio: 12000,
      descripcion: `Servicio seed para ${scenario.businessName}`,
    },
  });

  for (const user of otherUsers) {
    const createdUser = await prisma.usuario.create({
      data: {
        nombre: user.nombre,
        apellido: user.apellido,
        email: user.email,
        passwordHash,
      },
    });

    await prisma.usuarioBarberia.create({
      data: {
        usuarioId: createdUser.id,
        barberiaId: barberia.id,
        rol: user.role,
      },
    });

    if (user.createsBarberoProfile) {
      await prisma.barbero.create({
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
    }
  }

  return {
    slug: account.slug,
    plan: scenario.plan,
    subscriptionStatus: scenario.subscriptionStatus,
    expectedAccess: scenario.expectedAccess,
    branches: branches.map((branch) => branch.nombre).join(', '),
    users: scenario.users.map((user) => `${user.role}:${user.email}`).join(' | '),
  };
}

async function main() {
  await cleanupPreviousSeed();

  const created: Array<Awaited<ReturnType<typeof createScenario>>> = [];
  for (const scenario of scenarios) {
    created.push(await createScenario(scenario));
  }

  console.log(`Seed de prueba generado. Clave comun: ${seedPassword}`);
  console.table(created);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
