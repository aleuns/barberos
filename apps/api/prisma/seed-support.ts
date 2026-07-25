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
import { ensurePlanCatalogSeeded } from '../src/services/plan-catalog.service';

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

type SeedServiceDefinition = {
  nombre: string;
  categoria: string;
  duracionMinutos: number;
  precio: number;
  descripcion: string;
};

type SeedBarberoProfile = {
  email: string;
  nombre: string;
  apellido: string;
  sucursalIndex: number;
  telefono: string;
  porcentajeComision: number;
  publicRole: string;
  bioShort: string;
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
  | 'Barbero'
  | 'Producto'
  | 'Proveedor'
  | 'Compra'
  | 'CompraDetalle'
  | 'PagoProveedor'
  | 'Turno'
  | 'Venta'
  | 'VentaItem'
  | 'CobroCliente'
  | 'MovimientoCaja'
  | 'MovimientoInventario'
  | 'MovimientoCuentaCliente'
  | 'MovimientoCuentaProveedor';

type TrackedEntity = {
  entityType: TrackedEntityType;
  entityId: string;
};

function splitSeedName(fullName: string) {
  const [nombre, ...apellidoParts] = fullName.trim().split(/\s+/);
  return { nombre, apellido: apellidoParts.join(' ') || 'Demo' };
}

function buildSeedUser(prefix: string, mailbox: string, fullName: string, role: UserRole, createsBarberoProfile = false): SeedUser {
  const parsed = splitSeedName(fullName);
  return {
    email: `${prefix}.${mailbox}@barberos.fashion`,
    nombre: parsed.nombre,
    apellido: parsed.apellido,
    role,
    createsBarberoProfile,
  };
}

const fullRoleUsers = (prefix: string, names: { owner: string; admin: string; barbero: string; cajero: string; stock: string }): SeedUser[] => [
  buildSeedUser(prefix, 'owner', names.owner, 'OWNER'),
  buildSeedUser(prefix, 'admin', names.admin, 'ADMIN'),
  buildSeedUser(prefix, 'barbero', names.barbero, 'BARBERO', true),
  buildSeedUser(prefix, 'cajero', names.cajero, 'CAJERO'),
  buildSeedUser(prefix, 'stock', names.stock, 'STOCK'),
];

const ownerAndBarberUsers = (prefix: string, names: { owner: string; barbero: string }): SeedUser[] => [
  buildSeedUser(prefix, 'owner', names.owner, 'OWNER'),
  buildSeedUser(prefix, 'barbero', names.barbero, 'BARBERO', true),
];

export const demoScenarios: SeedScenario[] = [
  {
    key: 'seed-initial-trial',
    businessName: 'Barrio Norte Barber Starter',
    countryCode: 'AR',
    plan: 'INITIAL',
    subscriptionStatus: 'TRIAL',
    provider: null,
    expectedAccess: 'app',
    branchNames: ['Sucursal Centro'],
    users: fullRoleUsers('seed.initial', {
      owner: 'Bruno Acosta',
      admin: 'Paula Mendez',
      barbero: 'Tomas Rios',
      cajero: 'Lara Vega',
      stock: 'Sofia Mercado',
    }),
  },
  {
    key: 'seed-professional-active',
    businessName: 'Distrito Barber Pro',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'ACTIVE',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'app',
    branchNames: ['Sucursal Palermo'],
    users: fullRoleUsers('seed.professional.active', {
      owner: 'Valentina Costa',
      admin: 'Nicolas Sucre',
      barbero: 'Mateo Luna',
      cajero: 'Camila Torres',
      stock: 'Julieta Gomez',
    }),
  },
  {
    key: 'seed-multi-active',
    businessName: 'Atlas Barber Club',
    countryCode: 'AR',
    plan: 'MULTI_BRANCH',
    subscriptionStatus: 'ACTIVE',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'app',
    branchNames: ['Casa Matriz Recoleta', 'Sucursal Caballito'],
    users: fullRoleUsers('seed.multi.active', {
      owner: 'Federico Vidal',
      admin: 'Agustina Paredes',
      barbero: 'Thiago Duarte',
      cajero: 'Milagros Sosa',
      stock: 'Carolina Prado',
    }),
  },
  {
    key: 'seed-multi-pending-payment',
    businessName: 'Atlas Barber Club Pending',
    countryCode: 'AR',
    plan: 'MULTI_BRANCH',
    subscriptionStatus: 'PENDING_PAYMENT',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'payment/pending',
    branchNames: ['Sucursal Belgrano'],
    users: ownerAndBarberUsers('seed.multi.pending', {
      owner: 'Federico Vidal',
      barbero: 'Thiago Duarte',
    }),
  },
  {
    key: 'seed-professional-grace-period',
    businessName: 'Distrito Barber Grace',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'GRACE_PERIOD',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'app',
    branchNames: ['Sucursal Palermo'],
    users: ownerAndBarberUsers('seed.professional.grace', {
      owner: 'Valentina Costa',
      barbero: 'Mateo Luna',
    }),
  },
  {
    key: 'seed-professional-past-due',
    businessName: 'Distrito Barber Past Due',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'PAST_DUE',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'payment/pending',
    branchNames: ['Sucursal Palermo'],
    users: ownerAndBarberUsers('seed.professional.pastdue', {
      owner: 'Valentina Costa',
      barbero: 'Mateo Luna',
    }),
  },
  {
    key: 'seed-professional-payment-failed',
    businessName: 'Distrito Barber Payment Failed',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'PAYMENT_FAILED',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'payment/pending',
    branchNames: ['Sucursal Palermo'],
    users: ownerAndBarberUsers('seed.professional.failed', {
      owner: 'Valentina Costa',
      barbero: 'Mateo Luna',
    }),
  },
  {
    key: 'seed-professional-suspended',
    businessName: 'Distrito Barber Suspended',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'SUSPENDED',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'payment/suspended',
    branchNames: ['Sucursal Palermo'],
    users: ownerAndBarberUsers('seed.professional.suspended', {
      owner: 'Valentina Costa',
      barbero: 'Mateo Luna',
    }),
  },
  {
    key: 'seed-professional-cancelled',
    businessName: 'Distrito Barber Cancelled',
    countryCode: 'AR',
    plan: 'PROFESSIONAL',
    subscriptionStatus: 'CANCELLED',
    provider: 'MERCADO_PAGO',
    expectedAccess: 'payment/cancelled',
    branchNames: ['Sucursal Palermo'],
    users: ownerAndBarberUsers('seed.professional.cancelled', {
      owner: 'Valentina Costa',
      barbero: 'Mateo Luna',
    }),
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

function buildServiceDefinitionsForScenario(scenario: SeedScenario): SeedServiceDefinition[] {
  if (scenario.key === 'seed-multi-active') {
    return [
      { nombre: 'Corte clásico', categoria: 'Corte y Peinado', duracionMinutos: 40, precio: 16000, descripcion: 'Corte tradicional con terminación prolija y asesoramiento de estilo.' },
      { nombre: 'Corte y peinado ejecutivo', categoria: 'Corte y Peinado', duracionMinutos: 50, precio: 19000, descripcion: 'Corte premium con styling final para un look definido y profesional.' },
      { nombre: 'Corte dama: desde', categoria: 'Corte y Peinado', duracionMinutos: 60, precio: 22000, descripcion: 'Corte femenino de base con diagnóstico, forma y terminación personalizada.' },
      { nombre: 'Skin fade de autor', categoria: 'Corte y Peinado', duracionMinutos: 55, precio: 21000, descripcion: 'Fade alto o medio con detalles de contorno, textura y acabado editorial.' },
      { nombre: 'Lavado + brushing', categoria: 'Corte y Peinado', duracionMinutos: 35, precio: 12000, descripcion: 'Lavado profesional y peinado de terminación para eventos o rutina semanal.' },
      { nombre: 'Peinado social', categoria: 'Corte y Peinado', duracionMinutos: 30, precio: 11000, descripcion: 'Styling rápido con producto y forma final para noche, evento o sesión.' },
      { nombre: 'Color global', categoria: 'Color y Técnica', duracionMinutos: 90, precio: 32000, descripcion: 'Aplicación completa de color con preparación y sellado de brillo.' },
      { nombre: 'Cobertura de canas', categoria: 'Color y Técnica', duracionMinutos: 75, precio: 24000, descripcion: 'Servicio pensado para cubrir canas y mantener un tono parejo y natural.' },
      { nombre: 'Reflejos / balayage corto', categoria: 'Color y Técnica', duracionMinutos: 120, precio: 39000, descripcion: 'Técnica de iluminación para cabellos cortos o medios con acabado moderno.' },
      { nombre: 'Decoloración global', categoria: 'Color y Técnica', duracionMinutos: 150, precio: 45000, descripcion: 'Aclaración integral con evaluación previa y protección capilar.' },
      { nombre: 'Manicuría express', categoria: 'Manos y Cuidado', duracionMinutos: 30, precio: 9000, descripcion: 'Limpieza, forma y acabado rápido para manos prolijas en poco tiempo.' },
      { nombre: 'Spa de manos', categoria: 'Manos y Cuidado', duracionMinutos: 45, precio: 13500, descripcion: 'Tratamiento de manos con exfoliación, hidratación y terminación estética.' },
    ];
  }

  return [
    { nombre: 'Corte Signature', categoria: 'Cortes', duracionMinutos: 45, precio: 18000, descripcion: `Servicio estrella de ${scenario.businessName}` },
    { nombre: 'Barba Premium', categoria: 'Barba', duracionMinutos: 30, precio: 12000, descripcion: `Complemento premium de ${scenario.businessName}` },
  ];
}

function buildBarberoProfilesForScenario(scenario: SeedScenario, branches: Array<{ id: string; nombre: string }>, otherUsers: SeedUser[]): SeedBarberoProfile[] {
  if (scenario.key === 'seed-multi-active') {
    const primaryUser = otherUsers.find((user) => user.createsBarberoProfile);

    return [
      {
        email: primaryUser?.email ?? `${scenario.key}.barbero.principal@barberos.fashion`,
        nombre: primaryUser?.nombre ?? 'Thiago',
        apellido: primaryUser?.apellido ?? 'Duarte',
        sucursalIndex: 0,
        telefono: '5493333333333',
        porcentajeComision: 40,
        publicRole: 'Barbero Senior',
        bioShort: 'Especialista en fades, contornos y look urbano de alta precisión.',
      },
      {
        email: `${scenario.key}.recoleta.peluquero@barberos.fashion`,
        nombre: 'Luciano',
        apellido: 'Mena',
        sucursalIndex: 0,
        telefono: '5493333333301',
        porcentajeComision: 36,
        publicRole: 'Peluquero Stylist',
        bioShort: 'Cortes dama, brushing y definición de peinados con acabado comercial.',
      },
      {
        email: `${scenario.key}.recoleta.manicuria@barberos.fashion`,
        nombre: 'Valeria',
        apellido: 'Roldan',
        sucursalIndex: 0,
        telefono: '5493333333302',
        porcentajeComision: 30,
        publicRole: 'Manicurista',
        bioShort: 'Manos prolijas, spa express y atención de detalle para complementar la experiencia.',
      },
      {
        email: `${scenario.key}.caballito.barbero@barberos.fashion`,
        nombre: 'Diego',
        apellido: 'Caballito',
        sucursalIndex: 1,
        telefono: '5493444444444',
        porcentajeComision: 35,
        publicRole: 'Barbero Clásico',
        bioShort: 'Corte clásico, perfilado y atención personalizada para clientes frecuentes.',
      },
      {
        email: `${scenario.key}.caballito.colorista@barberos.fashion`,
        nombre: 'Camila',
        apellido: 'Serrano',
        sucursalIndex: 1,
        telefono: '5493444444401',
        porcentajeComision: 34,
        publicRole: 'Colorista',
        bioShort: 'Color global, cobertura de canas y técnicas de iluminación para cabello corto y medio.',
      },
      {
        email: `${scenario.key}.caballito.peluquero@barberos.fashion`,
        nombre: 'Nicolas',
        apellido: 'Ferreyra',
        sucursalIndex: 1,
        telefono: '5493444444402',
        porcentajeComision: 33,
        publicRole: 'Peluquero',
        bioShort: 'Cortes modernos, styling social y asesoramiento de imagen para eventos.',
      },
    ].filter((profile) => branches[profile.sucursalIndex]);
  }

  const userBackedProfiles = otherUsers
    .filter((user) => user.createsBarberoProfile)
    .map((user) => ({
      email: user.email,
      nombre: user.nombre,
      apellido: user.apellido,
      sucursalIndex: 0,
      telefono: '5493333333333',
      porcentajeComision: 40,
      publicRole: 'Barbero',
      bioShort: `Profesional operativo visible para ${scenario.businessName}.`,
    } satisfies SeedBarberoProfile));

  if (branches[1]) {
    userBackedProfiles.push({
      email: `${scenario.key}.branch2.barbero@barberos.fashion`,
      nombre: 'Diego',
      apellido: 'Caballito',
      sucursalIndex: 1,
      telefono: '5493444444444',
      porcentajeComision: 35,
      publicRole: 'Barbero',
      bioShort: `Profesional operativo visible para ${scenario.businessName}.`,
    });
  }

  return userBackedProfiles;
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

  return deleteTrackedSeedBatches(prisma, batches);
}

export async function deleteTrackedSeedBatches(
  prisma: PrismaClient,
  batches: Array<{ id: string; entities: Array<{ entityType: string; entityId: string }> }>,
) {
  if (!batches.length) {
    return 0;
  }

  for (const batch of batches) {
    const grouped = groupTrackedEntities(batch);
    const barberiaIds = grouped.Barberia ?? [];
    const cuentaIds = grouped.Cuenta ?? [];
    const usuarioIds = grouped.Usuario ?? [];

    await prisma.$transaction(async (tx) => {
      if (barberiaIds.length) {
        await tx.movimientoInventario.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.movimientoCaja.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.movimientoCuentaCliente.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.movimientoCuentaProveedor.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.cobroCliente.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.pagoProveedor.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.venta.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.turno.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.compra.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.conteoInventario.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.producto.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.proveedor.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.cliente.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.barbero.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.servicio.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.sucursal.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.usuarioBarberia.deleteMany({ where: { barberiaId: { in: barberiaIds } } });
        await tx.barberia.deleteMany({ where: { id: { in: barberiaIds } } });
      }

      await deleteManyIf(() => tx.accountBranding.deleteMany({ where: { id: { in: grouped.AccountBranding } } }), grouped.AccountBranding);
      await deleteManyIf(() => tx.accountSubscription.deleteMany({ where: { id: { in: grouped.AccountSubscription } } }), grouped.AccountSubscription);

      if (cuentaIds.length) {
        await tx.cuenta.deleteMany({ where: { id: { in: cuentaIds } } });
      }

      if (usuarioIds.length) {
        await tx.usuarioBarberia.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
        await tx.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
      }

      await deleteManyIf(() => tx.seedBatchEntity.deleteMany({ where: { seedBatchId: batch.id } }), batch.entities.map((entity) => entity.entityId));
      await tx.seedBatch.delete({ where: { id: batch.id } });
    });
  }

  return batches.length;
}

function dedupeTrackedEntities(entities: TrackedEntity[]) {
  const seen = new Set<string>();
  return entities.filter((entity) => {
    const key = `${entity.entityType}:${entity.entityId}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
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
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    yesterday.setHours(16, 0, 0, 0);
    tomorrow.setHours(11, 0, 0, 0);

    const createdOwner = await tx.usuario.upsert({
      where: { email: ownerUser.email },
      update: {
        nombre: ownerUser.nombre,
        apellido: ownerUser.apellido,
        passwordHash,
        activo: true,
      },
      create: {
        nombre: ownerUser.nombre,
        apellido: ownerUser.apellido,
        email: ownerUser.email,
        passwordHash,
      },
      select: { id: true },
    });
    track('Usuario', createdOwner.id);

    const account = await tx.cuenta.upsert({
      where: { slug: scenario.key },
      update: {
        ownerId: createdOwner.id,
        plan: scenario.plan,
        businessName: scenario.businessName,
        phone: '5491111111111',
        countryCode: scenario.countryCode,
        isActive: true,
      },
      create: {
        ownerId: createdOwner.id,
        plan: scenario.plan,
        businessName: scenario.businessName,
        phone: '5491111111111',
        countryCode: scenario.countryCode,
        slug: scenario.key,
      },
      select: { id: true, slug: true },
    });
    track('Cuenta', account.id);

    const branding = await tx.accountBranding.upsert({
      where: { accountId: account.id },
      update: {
        businessName: scenario.businessName,
        welcomeText: `Bienvenido a ${scenario.businessName}`,
        whatsappNumber: '5491111111111',
        publicBookingSlug: scenario.plan === 'INITIAL' ? null : scenario.key,
      },
      create: {
        accountId: account.id,
        businessName: scenario.businessName,
        welcomeText: `Bienvenido a ${scenario.businessName}`,
        whatsappNumber: '5491111111111',
        publicBookingSlug: scenario.plan === 'INITIAL' ? null : scenario.key,
      },
      select: { id: true },
    });
    track('AccountBranding', branding.id);

    const subscription = await tx.accountSubscription.upsert({
      where: { accountId: account.id },
      update: {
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
      create: {
        accountId: account.id,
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
      select: { id: true },
    });
    track('AccountSubscription', subscription.id);

    const existingBarberia = await tx.barberia.findFirst({ where: { cuentaId: account.id }, select: { id: true } });
    const barberia = existingBarberia
      ? await tx.barberia.update({
          where: { id: existingBarberia.id },
          data: {
            cuentaId: account.id,
            nombre: scenario.businessName,
            pais: scenario.countryCode === 'AR' ? 'Argentina' : scenario.countryCode,
            ciudad: 'Bahia Blanca',
            telefono: '5491111111111',
            activa: true,
          },
        })
      : await tx.barberia.create({
          data: {
            cuentaId: account.id,
            nombre: scenario.businessName,
            pais: scenario.countryCode === 'AR' ? 'Argentina' : scenario.countryCode,
            ciudad: 'Bahia Blanca',
            telefono: '5491111111111',
          },
        });
    track('Barberia', barberia.id);

    const branches: Array<{ id: string; nombre: string }> = [];
    for (const [index, branchName] of scenario.branchNames.entries()) {
      const existingBranch = await tx.sucursal.findFirst({
        where: { barberiaId: barberia.id, nombre: branchName },
        select: { id: true },
      });
      const branch = existingBranch
        ? await tx.sucursal.update({
            where: { id: existingBranch.id },
            data: {
              direccion: `Calle Seed ${index + 1}`,
              telefono: '5491111111111',
              activa: true,
            },
            select: { id: true, nombre: true },
          })
        : await tx.sucursal.create({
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

    const ownerMembership = await tx.usuarioBarberia.upsert({
      where: {
        usuarioId_barberiaId: {
          usuarioId: createdOwner.id,
          barberiaId: barberia.id,
        },
      },
      update: { rol: ownerUser.role },
      create: {
        usuarioId: createdOwner.id,
        barberiaId: barberia.id,
        rol: ownerUser.role,
      },
    });
    track('UsuarioBarberia', ownerMembership.id);

    const clienteEmail = `${scenario.key}.cliente@barberos.fashion`;
    const existingCliente = await tx.cliente.findFirst({
      where: { barberiaId: barberia.id, email: clienteEmail },
      select: { id: true },
    });
    const cliente = existingCliente
      ? await tx.cliente.update({
          where: { id: existingCliente.id },
          data: {
            cuentaId: account.id,
            sucursalId: branches[0].id,
            nombre: 'Mateo',
            apellido: 'Cliente Frecuente',
            telefono: '5492222222222',
            email: clienteEmail,
            activo: true,
          },
        })
      : await tx.cliente.create({
          data: {
            cuentaId: account.id,
            barberiaId: barberia.id,
            sucursalId: branches[0].id,
            nombre: 'Mateo',
            apellido: 'Cliente Frecuente',
            telefono: '5492222222222',
            email: clienteEmail,
          },
        });
    track('Cliente', cliente.id);

    const serviceDefinitions = buildServiceDefinitionsForScenario(scenario);
    const services: Array<{ id: string; nombre: string; precio: number }> = [];
    for (const serviceDefinition of serviceDefinitions) {
      const existingService = await tx.servicio.findFirst({
        where: { barberiaId: barberia.id, nombre: serviceDefinition.nombre },
        select: { id: true },
      });
      const service = existingService
        ? await tx.servicio.update({ where: { id: existingService.id }, data: serviceDefinition, select: { id: true, nombre: true, precio: true } })
        : await tx.servicio.create({ data: { barberiaId: barberia.id, ...serviceDefinition }, select: { id: true, nombre: true, precio: true } });
      track('Servicio', service.id);
      services.push(service);
    }

    const providerDefinitions = [
      {
        key: 'principal',
        nombre: 'Ritual Supply Co.',
        contacto: 'Lucia Benitez',
        telefono: '5491155550101',
        email: `${scenario.key}.proveedor.principal@barberos.fashion`,
        direccion: 'Av. Córdoba 4100',
      },
      {
        key: 'secundario',
        nombre: 'Norte Insumos Barber',
        contacto: 'Ramiro Paz',
        telefono: '5491155550202',
        email: `${scenario.key}.proveedor.secundario@barberos.fashion`,
        direccion: 'Av. Santa Fe 2550',
      },
    ];
    const providers: Array<{ id: string; key: string; nombre: string }> = [];
    for (const providerDefinition of providerDefinitions) {
      const existingProvider = await tx.proveedor.findFirst({
        where: { barberiaId: barberia.id, nombre: providerDefinition.nombre },
        select: { id: true },
      });
      const provider = existingProvider
        ? await tx.proveedor.update({
            where: { id: existingProvider.id },
            data: {
              contacto: providerDefinition.contacto,
              telefono: providerDefinition.telefono,
              email: providerDefinition.email,
              direccion: providerDefinition.direccion,
              activo: true,
            },
            select: { id: true, nombre: true },
          })
        : await tx.proveedor.create({
            data: {
              barberiaId: barberia.id,
              nombre: providerDefinition.nombre,
              contacto: providerDefinition.contacto,
              telefono: providerDefinition.telefono,
              email: providerDefinition.email,
              direccion: providerDefinition.direccion,
            },
            select: { id: true, nombre: true },
          });
      track('Proveedor', provider.id);
      providers.push({ ...provider, key: providerDefinition.key });
    }

    const productDefinitions = [
      {
        codigoInterno: `${scenario.key}-pomada`,
        nombre: 'Pomada Mate Barber Manager',
        categoria: 'Styling',
        proveedorKey: 'principal',
        precioCompra: 6000,
        precioVenta: 12000,
        stockActual: 9,
        stockMinimo: 3,
        referenciaId: `${scenario.key}:pomada`,
        ventaCantidad: 1,
        compraCantidad: 6,
      },
      {
        codigoInterno: `${scenario.key}-shampoo`,
        nombre: 'Shampoo Ritual Diario',
        categoria: 'Cuidado',
        proveedorKey: 'secundario',
        precioCompra: 4500,
        precioVenta: 9500,
        stockActual: 2,
        stockMinimo: 3,
        referenciaId: `${scenario.key}:shampoo`,
        ventaCantidad: 0,
        compraCantidad: 2,
      },
    ];
    const products: Array<{ id: string; codigoInterno: string; nombre: string; precioCompra: number; precioVenta: number; stockActual: number; initialStock: number; ventaCantidad: number; compraCantidad: number }> = [];
    for (const productDefinition of productDefinitions) {
      const initialStock = productDefinition.stockActual + productDefinition.ventaCantidad - productDefinition.compraCantidad;
      const provider = providers.find((item) => item.key === productDefinition.proveedorKey);
      const existingProduct = await tx.producto.findFirst({
        where: { barberiaId: barberia.id, codigoInterno: productDefinition.codigoInterno },
        select: { id: true },
      });
      const productData = {
        nombre: productDefinition.nombre,
        categoria: productDefinition.categoria,
        precioCompra: productDefinition.precioCompra,
        precioVenta: productDefinition.precioVenta,
        stockActual: productDefinition.stockActual,
        stockMinimo: productDefinition.stockMinimo,
        proveedorPrincipalId: provider?.id ?? null,
        permiteVenta: true,
        controlaStock: true,
        tipoInventario: 'RETAIL' as const,
        unidadMedida: 'UNIDAD' as const,
      };
      const product = existingProduct
        ? await tx.producto.update({ where: { id: existingProduct.id }, data: productData, select: { id: true, nombre: true, precioVenta: true, stockActual: true } })
        : await tx.producto.create({ data: { barberiaId: barberia.id, codigoInterno: productDefinition.codigoInterno, ...productData }, select: { id: true, nombre: true, precioVenta: true, stockActual: true } });
      track('Producto', product.id);

      const initialMovement = await tx.movimientoInventario.findFirst({
        where: {
          barberiaId: barberia.id,
          productoId: product.id,
          referenciaTipo: 'SEED_STOCK',
          referenciaId: `${productDefinition.referenciaId}:initial`,
        },
        select: { id: true },
      });
      const initialMovementRecord = initialMovement
        ? await tx.movimientoInventario.update({
            where: { id: initialMovement.id },
            data: {
              tipoMovimiento: 'ENTRADA',
              origen: 'MIGRACION_INICIAL',
              cantidad: initialStock,
              stockAnterior: 0,
              stockNuevo: initialStock,
              observacion: `Stock inicial demo para ${scenario.businessName}`,
            },
          })
        : await tx.movimientoInventario.create({
            data: {
              barberiaId: barberia.id,
              productoId: product.id,
              tipoMovimiento: 'ENTRADA',
              origen: 'MIGRACION_INICIAL',
              cantidad: initialStock,
              stockAnterior: 0,
              stockNuevo: initialStock,
              referenciaTipo: 'SEED_STOCK',
              referenciaId: `${productDefinition.referenciaId}:initial`,
              observacion: `Stock inicial demo para ${scenario.businessName}`,
            },
          });
      products.push({
        ...product,
        codigoInterno: productDefinition.codigoInterno,
        precioCompra: productDefinition.precioCompra,
        initialStock,
        ventaCantidad: productDefinition.ventaCantidad,
        compraCantidad: productDefinition.compraCantidad,
      });
      track('MovimientoInventario', initialMovementRecord.id);
    }

    const primaryPurchaseDate = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
    primaryPurchaseDate.setHours(10, 30, 0, 0);
    const primaryPaymentDate = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
    primaryPaymentDate.setHours(13, 15, 0, 0);
    const secondaryPurchaseDate = new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000);
    secondaryPurchaseDate.setHours(11, 45, 0, 0);

    const primaryPurchaseProduct = products.find((item) => item.codigoInterno === `${scenario.key}-pomada`);
    const secondaryPurchaseProduct = products.find((item) => item.codigoInterno === `${scenario.key}-shampoo`);
    const primaryProvider = providers.find((item) => item.key === 'principal');
    const secondaryProvider = providers.find((item) => item.key === 'secundario');

    if (!primaryPurchaseProduct || !secondaryPurchaseProduct || !primaryProvider || !secondaryProvider) {
      throw new Error(`No pudimos preparar compras demo para ${scenario.businessName}`);
    }

    const primaryPurchaseTotal = primaryPurchaseProduct.compraCantidad * primaryPurchaseProduct.precioCompra;
    const primaryPurchasePayment = 18000;
    const secondaryPurchaseTotal = secondaryPurchaseProduct.compraCantidad * secondaryPurchaseProduct.precioCompra;

    const existingPrimaryPurchase = await tx.compra.findFirst({
      where: { barberiaId: barberia.id, numeroComprobante: `${scenario.key.toUpperCase()}-C001` },
      select: { id: true },
    });
    const primaryPurchase = existingPrimaryPurchase
      ? await tx.compra.update({
          where: { id: existingPrimaryPurchase.id },
          data: {
            proveedorId: primaryProvider.id,
            fecha: primaryPurchaseDate,
            tipoComprobante: 'FACTURA',
            estado: 'CONFIRMADA',
            subtotal: primaryPurchaseTotal,
            descuentoTotal: 0,
            impuestosTotal: 0,
            total: primaryPurchaseTotal,
            saldoPendiente: primaryPurchaseTotal - primaryPurchasePayment,
            observacion: `Compra demo principal ${scenario.key}`,
          },
        })
      : await tx.compra.create({
          data: {
            barberiaId: barberia.id,
            proveedorId: primaryProvider.id,
            fecha: primaryPurchaseDate,
            numeroComprobante: `${scenario.key.toUpperCase()}-C001`,
            tipoComprobante: 'FACTURA',
            estado: 'CONFIRMADA',
            subtotal: primaryPurchaseTotal,
            descuentoTotal: 0,
            impuestosTotal: 0,
            total: primaryPurchaseTotal,
            saldoPendiente: primaryPurchaseTotal - primaryPurchasePayment,
            observacion: `Compra demo principal ${scenario.key}`,
          },
        });
    track('Compra', primaryPurchase.id);

    const existingPrimaryPurchaseDetail = await tx.compraDetalle.findFirst({
      where: { compraId: primaryPurchase.id, productoId: primaryPurchaseProduct.id },
      select: { id: true },
    });
    const primaryPurchaseDetail = existingPrimaryPurchaseDetail
      ? await tx.compraDetalle.update({
          where: { id: existingPrimaryPurchaseDetail.id },
          data: {
            descripcion: primaryPurchaseProduct.nombre,
            cantidad: primaryPurchaseProduct.compraCantidad,
            costoUnitario: primaryPurchaseProduct.precioCompra,
            descuento: 0,
            subtotal: primaryPurchaseTotal,
          },
        })
      : await tx.compraDetalle.create({
          data: {
            compraId: primaryPurchase.id,
            productoId: primaryPurchaseProduct.id,
            descripcion: primaryPurchaseProduct.nombre,
            cantidad: primaryPurchaseProduct.compraCantidad,
            costoUnitario: primaryPurchaseProduct.precioCompra,
            descuento: 0,
            subtotal: primaryPurchaseTotal,
          },
        });
    track('CompraDetalle', primaryPurchaseDetail.id);

    const primaryPurchaseStockMovement = await tx.movimientoInventario.findFirst({
      where: {
        barberiaId: barberia.id,
        productoId: primaryPurchaseProduct.id,
        referenciaTipo: 'COMPRA',
        referenciaId: primaryPurchase.id,
      },
      select: { id: true },
    });
    const primaryPurchaseStockMovementRecord = primaryPurchaseStockMovement
      ? await tx.movimientoInventario.update({
          where: { id: primaryPurchaseStockMovement.id },
          data: {
            tipoMovimiento: 'ENTRADA',
            origen: 'COMPRA',
            cantidad: primaryPurchaseProduct.compraCantidad,
            stockAnterior: primaryPurchaseProduct.initialStock,
            stockNuevo: primaryPurchaseProduct.initialStock + primaryPurchaseProduct.compraCantidad,
            costoUnitario: primaryPurchaseProduct.precioCompra,
            referenciaTipo: 'COMPRA',
            referenciaId: primaryPurchase.id,
            observacion: `Compra demo principal ${scenario.businessName}`,
          },
        })
      : await tx.movimientoInventario.create({
          data: {
            barberiaId: barberia.id,
            productoId: primaryPurchaseProduct.id,
            tipoMovimiento: 'ENTRADA',
            origen: 'COMPRA',
            cantidad: primaryPurchaseProduct.compraCantidad,
            stockAnterior: primaryPurchaseProduct.initialStock,
            stockNuevo: primaryPurchaseProduct.initialStock + primaryPurchaseProduct.compraCantidad,
            costoUnitario: primaryPurchaseProduct.precioCompra,
            referenciaTipo: 'COMPRA',
            referenciaId: primaryPurchase.id,
            observacion: `Compra demo principal ${scenario.businessName}`,
          },
        });
    track('MovimientoInventario', primaryPurchaseStockMovementRecord.id);

    const primaryPurchaseCuentaMovimiento = await tx.movimientoCuentaProveedor.findFirst({
      where: { barberiaId: barberia.id, compraId: primaryPurchase.id, tipo: 'COMPRA_A_CREDITO' },
      select: { id: true },
    });
    const primaryPurchaseCuentaMovimientoRecord = primaryPurchaseCuentaMovimiento
      ? await tx.movimientoCuentaProveedor.update({
          where: { id: primaryPurchaseCuentaMovimiento.id },
          data: {
            proveedorId: primaryProvider.id,
            fecha: primaryPurchaseDate,
            debe: primaryPurchaseTotal,
            haber: 0,
            saldo: primaryPurchaseTotal,
            referenciaTipo: 'COMPRA',
            referenciaId: primaryPurchase.id,
            observacion: `Cuenta corriente compra demo ${scenario.key}`,
          },
        })
      : await tx.movimientoCuentaProveedor.create({
          data: {
            barberiaId: barberia.id,
            proveedorId: primaryProvider.id,
            compraId: primaryPurchase.id,
            tipo: 'COMPRA_A_CREDITO',
            fecha: primaryPurchaseDate,
            debe: primaryPurchaseTotal,
            haber: 0,
            saldo: primaryPurchaseTotal,
            referenciaTipo: 'COMPRA',
            referenciaId: primaryPurchase.id,
            observacion: `Cuenta corriente compra demo ${scenario.key}`,
          },
        });
    track('MovimientoCuentaProveedor', primaryPurchaseCuentaMovimientoRecord.id);

    const primaryPurchaseCashMovement = await tx.movimientoCaja.findFirst({
      where: { barberiaId: barberia.id, descripcion: `Pago compra demo principal ${scenario.key}`, tipo: 'EGRESO' },
      select: { id: true },
    });
    const primaryPurchaseCashMovementRecord = primaryPurchaseCashMovement
      ? await tx.movimientoCaja.update({
          where: { id: primaryPurchaseCashMovement.id },
          data: {
            sucursalId: branches[0].id,
            fecha: primaryPaymentDate,
            categoria: 'PAGO_PROVEEDOR',
            descripcion: `Pago compra demo principal ${scenario.key}`,
            medioPago: 'TRANSFERENCIA',
            importe: primaryPurchasePayment,
            estado: 'CONFIRMADO',
          },
        })
      : await tx.movimientoCaja.create({
          data: {
            barberiaId: barberia.id,
            sucursalId: branches[0].id,
            fecha: primaryPaymentDate,
            tipo: 'EGRESO',
            categoria: 'PAGO_PROVEEDOR',
            descripcion: `Pago compra demo principal ${scenario.key}`,
            medioPago: 'TRANSFERENCIA',
            importe: primaryPurchasePayment,
            estado: 'CONFIRMADO',
          },
        });
    track('MovimientoCaja', primaryPurchaseCashMovementRecord.id);

    const existingPrimarySupplierPayment = await tx.pagoProveedor.findFirst({
      where: { barberiaId: barberia.id, compraId: primaryPurchase.id, observacion: `Pago parcial compra demo ${scenario.key}` },
      select: { id: true },
    });
    const primarySupplierPayment = existingPrimarySupplierPayment
      ? await tx.pagoProveedor.update({
          where: { id: existingPrimarySupplierPayment.id },
          data: {
            proveedorId: primaryProvider.id,
            fecha: primaryPaymentDate,
            medioPago: 'TRANSFERENCIA',
            monto: primaryPurchasePayment,
            movimientoCajaId: primaryPurchaseCashMovementRecord.id,
            observacion: `Pago parcial compra demo ${scenario.key}`,
          },
        })
      : await tx.pagoProveedor.create({
          data: {
            barberiaId: barberia.id,
            proveedorId: primaryProvider.id,
            compraId: primaryPurchase.id,
            fecha: primaryPaymentDate,
            medioPago: 'TRANSFERENCIA',
            monto: primaryPurchasePayment,
            movimientoCajaId: primaryPurchaseCashMovementRecord.id,
            observacion: `Pago parcial compra demo ${scenario.key}`,
          },
        });
    track('PagoProveedor', primarySupplierPayment.id);

    const primarySupplierPaymentCuentaMovimiento = await tx.movimientoCuentaProveedor.findFirst({
      where: { barberiaId: barberia.id, pagoId: primarySupplierPayment.id, tipo: 'PAGO' },
      select: { id: true },
    });
    const primarySupplierPaymentCuentaMovimientoRecord = primarySupplierPaymentCuentaMovimiento
      ? await tx.movimientoCuentaProveedor.update({
          where: { id: primarySupplierPaymentCuentaMovimiento.id },
          data: {
            proveedorId: primaryProvider.id,
            compraId: primaryPurchase.id,
            fecha: primaryPaymentDate,
            debe: 0,
            haber: primaryPurchasePayment,
            saldo: primaryPurchaseTotal - primaryPurchasePayment,
            referenciaTipo: 'PAGO',
            referenciaId: primarySupplierPayment.id,
            observacion: `Pago proveedor demo ${scenario.key}`,
          },
        })
      : await tx.movimientoCuentaProveedor.create({
          data: {
            barberiaId: barberia.id,
            proveedorId: primaryProvider.id,
            compraId: primaryPurchase.id,
            pagoId: primarySupplierPayment.id,
            tipo: 'PAGO',
            fecha: primaryPaymentDate,
            debe: 0,
            haber: primaryPurchasePayment,
            saldo: primaryPurchaseTotal - primaryPurchasePayment,
            referenciaTipo: 'PAGO',
            referenciaId: primarySupplierPayment.id,
            observacion: `Pago proveedor demo ${scenario.key}`,
          },
        });
    track('MovimientoCuentaProveedor', primarySupplierPaymentCuentaMovimientoRecord.id);

    const existingSecondaryPurchase = await tx.compra.findFirst({
      where: { barberiaId: barberia.id, numeroComprobante: `${scenario.key.toUpperCase()}-C002` },
      select: { id: true },
    });
    const secondaryPurchase = existingSecondaryPurchase
      ? await tx.compra.update({
          where: { id: existingSecondaryPurchase.id },
          data: {
            proveedorId: secondaryProvider.id,
            fecha: secondaryPurchaseDate,
            tipoComprobante: 'TICKET',
            estado: 'CONFIRMADA',
            subtotal: secondaryPurchaseTotal,
            descuentoTotal: 0,
            impuestosTotal: 0,
            total: secondaryPurchaseTotal,
            saldoPendiente: 0,
            observacion: `Compra demo secundaria ${scenario.key}`,
          },
        })
      : await tx.compra.create({
          data: {
            barberiaId: barberia.id,
            proveedorId: secondaryProvider.id,
            fecha: secondaryPurchaseDate,
            numeroComprobante: `${scenario.key.toUpperCase()}-C002`,
            tipoComprobante: 'TICKET',
            estado: 'CONFIRMADA',
            subtotal: secondaryPurchaseTotal,
            descuentoTotal: 0,
            impuestosTotal: 0,
            total: secondaryPurchaseTotal,
            saldoPendiente: 0,
            observacion: `Compra demo secundaria ${scenario.key}`,
          },
        });
    track('Compra', secondaryPurchase.id);

    const existingSecondaryPurchaseDetail = await tx.compraDetalle.findFirst({
      where: { compraId: secondaryPurchase.id, productoId: secondaryPurchaseProduct.id },
      select: { id: true },
    });
    const secondaryPurchaseDetail = existingSecondaryPurchaseDetail
      ? await tx.compraDetalle.update({
          where: { id: existingSecondaryPurchaseDetail.id },
          data: {
            descripcion: secondaryPurchaseProduct.nombre,
            cantidad: secondaryPurchaseProduct.compraCantidad,
            costoUnitario: secondaryPurchaseProduct.precioCompra,
            descuento: 0,
            subtotal: secondaryPurchaseTotal,
          },
        })
      : await tx.compraDetalle.create({
          data: {
            compraId: secondaryPurchase.id,
            productoId: secondaryPurchaseProduct.id,
            descripcion: secondaryPurchaseProduct.nombre,
            cantidad: secondaryPurchaseProduct.compraCantidad,
            costoUnitario: secondaryPurchaseProduct.precioCompra,
            descuento: 0,
            subtotal: secondaryPurchaseTotal,
          },
        });
    track('CompraDetalle', secondaryPurchaseDetail.id);

    const secondaryPurchaseStockMovement = await tx.movimientoInventario.findFirst({
      where: {
        barberiaId: barberia.id,
        productoId: secondaryPurchaseProduct.id,
        referenciaTipo: 'COMPRA',
        referenciaId: secondaryPurchase.id,
      },
      select: { id: true },
    });
    const secondaryPurchaseStockMovementRecord = secondaryPurchaseStockMovement
      ? await tx.movimientoInventario.update({
          where: { id: secondaryPurchaseStockMovement.id },
          data: {
            tipoMovimiento: 'ENTRADA',
            origen: 'COMPRA',
            cantidad: secondaryPurchaseProduct.compraCantidad,
            stockAnterior: secondaryPurchaseProduct.initialStock,
            stockNuevo: secondaryPurchaseProduct.initialStock + secondaryPurchaseProduct.compraCantidad,
            costoUnitario: secondaryPurchaseProduct.precioCompra,
            referenciaTipo: 'COMPRA',
            referenciaId: secondaryPurchase.id,
            observacion: `Compra demo secundaria ${scenario.businessName}`,
          },
        })
      : await tx.movimientoInventario.create({
          data: {
            barberiaId: barberia.id,
            productoId: secondaryPurchaseProduct.id,
            tipoMovimiento: 'ENTRADA',
            origen: 'COMPRA',
            cantidad: secondaryPurchaseProduct.compraCantidad,
            stockAnterior: secondaryPurchaseProduct.initialStock,
            stockNuevo: secondaryPurchaseProduct.initialStock + secondaryPurchaseProduct.compraCantidad,
            costoUnitario: secondaryPurchaseProduct.precioCompra,
            referenciaTipo: 'COMPRA',
            referenciaId: secondaryPurchase.id,
            observacion: `Compra demo secundaria ${scenario.businessName}`,
          },
        });
    track('MovimientoInventario', secondaryPurchaseStockMovementRecord.id);

    await tx.proveedor.update({ where: { id: primaryProvider.id }, data: { saldoCuentaCorriente: primaryPurchaseTotal - primaryPurchasePayment } });
    await tx.proveedor.update({ where: { id: secondaryProvider.id }, data: { saldoCuentaCorriente: 0 } });

    const barberoProfiles: Array<{ id: string; nombre: string; apellido: string; sucursalId: string }> = [];

    for (const user of otherUsers) {
      const createdUser = await tx.usuario.upsert({
        where: { email: user.email },
        update: {
          nombre: user.nombre,
          apellido: user.apellido,
          passwordHash,
          activo: true,
        },
        create: {
          nombre: user.nombre,
          apellido: user.apellido,
          email: user.email,
          passwordHash,
        },
      });
      track('Usuario', createdUser.id);

      const membership = await tx.usuarioBarberia.upsert({
        where: {
          usuarioId_barberiaId: {
            usuarioId: createdUser.id,
            barberiaId: barberia.id,
          },
        },
        update: { rol: user.role },
        create: {
          usuarioId: createdUser.id,
          barberiaId: barberia.id,
          rol: user.role,
        },
      });
      track('UsuarioBarberia', membership.id);

    }

    for (const profile of buildBarberoProfilesForScenario(scenario, branches, otherUsers)) {
      const targetBranch = branches[profile.sucursalIndex] ?? branches[0];
      const existingBarbero = await tx.barbero.findFirst({
        where: { barberiaId: barberia.id, email: profile.email },
        select: { id: true },
      });
      const barbero = existingBarbero
        ? await tx.barbero.update({
            where: { id: existingBarbero.id },
            data: {
              cuentaId: account.id,
              sucursalId: targetBranch.id,
              nombre: profile.nombre,
              apellido: profile.apellido,
              telefono: profile.telefono,
              porcentajeComision: profile.porcentajeComision,
              publicRole: profile.publicRole,
              bioShort: profile.bioShort,
              activo: true,
              activeForPublicBooking: true,
              acceptsPublicBookings: true,
              publicCanChoose: true,
            },
          })
        : await tx.barbero.create({
            data: {
              cuentaId: account.id,
              barberiaId: barberia.id,
              sucursalId: targetBranch.id,
              nombre: profile.nombre,
              apellido: profile.apellido,
              telefono: profile.telefono,
              email: profile.email,
              porcentajeComision: profile.porcentajeComision,
              publicRole: profile.publicRole,
              bioShort: profile.bioShort,
            },
          });
      track('Barbero', barbero.id);
      barberoProfiles.push({ id: barbero.id, nombre: barbero.nombre, apellido: barbero.apellido, sucursalId: targetBranch.id });
    }

    const primaryBarbero = barberoProfiles[0];
    const primaryService = services[0];
    const productForSale = products[0];
    const pendingTurno = await tx.turno.findFirst({
      where: {
        barberiaId: barberia.id,
        clienteId: cliente.id,
        barberoId: primaryBarbero.id,
        fecha: tomorrow,
        horaInicio: '11:00',
      },
      select: { id: true },
    });
    const pendingTurnoRecord = pendingTurno
      ? await tx.turno.update({
          where: { id: pendingTurno.id },
          data: {
            sucursalId: primaryBarbero.sucursalId,
            servicioId: primaryService.id,
            horaFin: '11:45',
            estado: 'CONFIRMADO',
            estadoAtencion: 'PENDIENTE',
            estadoCobro: 'PENDIENTE',
            precioEstimado: primaryService.precio,
            observaciones: `Turno demo para ${scenario.businessName}`,
          },
        })
      : await tx.turno.create({
          data: {
            barberiaId: barberia.id,
            sucursalId: primaryBarbero.sucursalId,
            clienteId: cliente.id,
            barberoId: primaryBarbero.id,
            servicioId: primaryService.id,
            fecha: tomorrow,
            horaInicio: '11:00',
            horaFin: '11:45',
            estado: 'CONFIRMADO',
            estadoAtencion: 'PENDIENTE',
            estadoCobro: 'PENDIENTE',
            precioEstimado: primaryService.precio,
            observaciones: `Turno demo para ${scenario.businessName}`,
          },
        });
    track('Turno', pendingTurnoRecord.id);

    const attendedTurno = await tx.turno.findFirst({
      where: {
        barberiaId: barberia.id,
        clienteId: cliente.id,
        barberoId: primaryBarbero.id,
        fecha: yesterday,
        horaInicio: '16:00',
      },
      select: { id: true },
    });
    const attendedTurnoRecord = attendedTurno
      ? await tx.turno.update({
          where: { id: attendedTurno.id },
          data: {
            sucursalId: primaryBarbero.sucursalId,
            servicioId: primaryService.id,
            horaFin: '16:45',
            estado: 'ATENDIDO',
            estadoAtencion: 'ATENDIDO',
            estadoCobro: 'COBRADO',
            precioEstimado: primaryService.precio,
            precioFinal: primaryService.precio + productForSale.precioVenta,
            observaciones: `Atención demo cerrada para ${scenario.businessName}`,
          },
        })
      : await tx.turno.create({
          data: {
            barberiaId: barberia.id,
            sucursalId: primaryBarbero.sucursalId,
            clienteId: cliente.id,
            barberoId: primaryBarbero.id,
            servicioId: primaryService.id,
            fecha: yesterday,
            horaInicio: '16:00',
            horaFin: '16:45',
            estado: 'ATENDIDO',
            estadoAtencion: 'ATENDIDO',
            estadoCobro: 'COBRADO',
            precioEstimado: primaryService.precio,
            precioFinal: primaryService.precio + productForSale.precioVenta,
            observaciones: `Atención demo cerrada para ${scenario.businessName}`,
          },
        });
    track('Turno', attendedTurnoRecord.id);

    const partialTurnoDate = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
    partialTurnoDate.setHours(12, 30, 0, 0);
    const partialTurno = await tx.turno.findFirst({
      where: {
        barberiaId: barberia.id,
        clienteId: cliente.id,
        barberoId: primaryBarbero.id,
        fecha: partialTurnoDate,
        horaInicio: '12:30',
      },
      select: { id: true },
    });
    const partialTurnoRecord = partialTurno
      ? await tx.turno.update({
          where: { id: partialTurno.id },
          data: {
            sucursalId: primaryBarbero.sucursalId,
            servicioId: primaryService.id,
            horaFin: '13:15',
            estado: 'ATENDIDO',
            estadoAtencion: 'ATENDIDO',
            estadoCobro: 'PENDIENTE',
            precioEstimado: primaryService.precio,
            precioFinal: primaryService.precio,
            observaciones: `Atención demo con saldo pendiente para ${scenario.businessName}`,
          },
        })
      : await tx.turno.create({
          data: {
            barberiaId: barberia.id,
            sucursalId: primaryBarbero.sucursalId,
            clienteId: cliente.id,
            barberoId: primaryBarbero.id,
            servicioId: primaryService.id,
            fecha: partialTurnoDate,
            horaInicio: '12:30',
            horaFin: '13:15',
            estado: 'ATENDIDO',
            estadoAtencion: 'ATENDIDO',
            estadoCobro: 'PENDIENTE',
            precioEstimado: primaryService.precio,
            precioFinal: primaryService.precio,
            observaciones: `Atención demo con saldo pendiente para ${scenario.businessName}`,
          },
        });
    track('Turno', partialTurnoRecord.id);

    const attendedNoInvoiceDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    attendedNoInvoiceDate.setHours(9, 30, 0, 0);
    const attendedNoInvoiceTurno = await tx.turno.findFirst({
      where: {
        barberiaId: barberia.id,
        clienteId: cliente.id,
        barberoId: primaryBarbero.id,
        fecha: attendedNoInvoiceDate,
        horaInicio: '09:30',
      },
      select: { id: true },
    });
    const attendedNoInvoiceTurnoRecord = attendedNoInvoiceTurno
      ? await tx.turno.update({
          where: { id: attendedNoInvoiceTurno.id },
          data: {
            sucursalId: primaryBarbero.sucursalId,
            servicioId: services[1]?.id ?? primaryService.id,
            horaFin: '10:00',
            estado: 'ATENDIDO',
            estadoAtencion: 'ATENDIDO',
            estadoCobro: 'PENDIENTE',
            precioEstimado: services[1]?.precio ?? primaryService.precio,
            precioFinal: services[1]?.precio ?? primaryService.precio,
            observaciones: `Atención demo pendiente de facturar para ${scenario.businessName}`,
          },
        })
      : await tx.turno.create({
          data: {
            barberiaId: barberia.id,
            sucursalId: primaryBarbero.sucursalId,
            clienteId: cliente.id,
            barberoId: primaryBarbero.id,
            servicioId: services[1]?.id ?? primaryService.id,
            fecha: attendedNoInvoiceDate,
            horaInicio: '09:30',
            horaFin: '10:00',
            estado: 'ATENDIDO',
            estadoAtencion: 'ATENDIDO',
            estadoCobro: 'PENDIENTE',
            precioEstimado: services[1]?.precio ?? primaryService.precio,
            precioFinal: services[1]?.precio ?? primaryService.precio,
            observaciones: `Atención demo pendiente de facturar para ${scenario.businessName}`,
          },
        });
    track('Turno', attendedNoInvoiceTurnoRecord.id);

    const saleTotal = primaryService.precio + productForSale.precioVenta;
    const existingSale = await tx.venta.findFirst({ where: { turnoId: attendedTurnoRecord.id }, select: { id: true } });
    const sale = existingSale
      ? await tx.venta.update({
          where: { id: existingSale.id },
          data: {
            sucursalId: primaryBarbero.sucursalId,
            clienteId: cliente.id,
            barberoId: primaryBarbero.id,
            fecha: yesterday,
            estado: 'COBRADA',
            subtotal: saleTotal,
            descuentoTotal: 0,
            total: saleTotal,
            saldoPendiente: 0,
            medioPago: 'EFECTIVO',
            observacion: `Venta demo principal ${scenario.key}`,
            stockDescontado: true,
          },
        })
      : await tx.venta.create({
          data: {
            barberiaId: barberia.id,
            sucursalId: primaryBarbero.sucursalId,
            clienteId: cliente.id,
            turnoId: attendedTurnoRecord.id,
            barberoId: primaryBarbero.id,
            fecha: yesterday,
            estado: 'COBRADA',
            subtotal: saleTotal,
            descuentoTotal: 0,
            total: saleTotal,
            saldoPendiente: 0,
            medioPago: 'EFECTIVO',
            observacion: `Venta demo principal ${scenario.key}`,
            stockDescontado: true,
          },
        });
    track('Venta', sale.id);

    await tx.ventaItem.deleteMany({ where: { ventaId: sale.id } });
    const serviceItem = await tx.ventaItem.create({
      data: {
        ventaId: sale.id,
        tipoItem: 'SERVICIO',
        servicioId: primaryService.id,
        barberoId: primaryBarbero.id,
        descripcion: primaryService.nombre,
        cantidad: 1,
        precioUnitario: primaryService.precio,
        descuento: 0,
        subtotal: primaryService.precio,
      },
    });
    track('VentaItem', serviceItem.id);
    const productItem = await tx.ventaItem.create({
      data: {
        ventaId: sale.id,
        tipoItem: 'PRODUCTO',
        productoId: productForSale.id,
        descripcion: productForSale.nombre,
        cantidad: 1,
        precioUnitario: productForSale.precioVenta,
        descuento: 0,
        subtotal: productForSale.precioVenta,
      },
    });
    track('VentaItem', productItem.id);

    const inventorySaleMovement = await tx.movimientoInventario.findFirst({
      where: {
        barberiaId: barberia.id,
        productoId: productForSale.id,
        referenciaTipo: 'VENTA',
        referenciaId: sale.id,
      },
      select: { id: true },
    });
    const inventorySaleMovementRecord = inventorySaleMovement
      ? await tx.movimientoInventario.update({
          where: { id: inventorySaleMovement.id },
          data: {
            tipoMovimiento: 'SALIDA',
            origen: 'VENTA',
            cantidad: 1,
            stockAnterior: productForSale.stockActual + 1,
            stockNuevo: productForSale.stockActual,
            observacion: `Venta demo para ${scenario.businessName}`,
          },
        })
      : await tx.movimientoInventario.create({
          data: {
            barberiaId: barberia.id,
            productoId: productForSale.id,
            tipoMovimiento: 'SALIDA',
            origen: 'VENTA',
            cantidad: 1,
            stockAnterior: productForSale.stockActual + 1,
            stockNuevo: productForSale.stockActual,
            referenciaTipo: 'VENTA',
            referenciaId: sale.id,
            observacion: `Venta demo para ${scenario.businessName}`,
          },
        });
    track('MovimientoInventario', inventorySaleMovementRecord.id);

    const cashIncome = await tx.movimientoCaja.findFirst({
      where: { barberiaId: barberia.id, ventaId: sale.id, tipo: 'INGRESO' },
      select: { id: true },
    });
    const cashIncomeRecord = cashIncome
      ? await tx.movimientoCaja.update({
          where: { id: cashIncome.id },
          data: {
            sucursalId: primaryBarbero.sucursalId,
            fecha: yesterday,
            categoria: 'SERVICIO',
            descripcion: `Venta demo ${scenario.businessName}`,
            clienteId: cliente.id,
            barberoId: primaryBarbero.id,
            servicioId: primaryService.id,
            productoId: productForSale.id,
            turnoId: attendedTurnoRecord.id,
            ventaId: sale.id,
            importe: saleTotal,
            medioPago: 'EFECTIVO',
            estado: 'CONFIRMADO',
          },
        })
      : await tx.movimientoCaja.create({
          data: {
            barberiaId: barberia.id,
            sucursalId: primaryBarbero.sucursalId,
            fecha: yesterday,
            tipo: 'INGRESO',
            categoria: 'SERVICIO',
            descripcion: `Venta demo ${scenario.businessName}`,
            clienteId: cliente.id,
            barberoId: primaryBarbero.id,
            servicioId: primaryService.id,
            productoId: productForSale.id,
            turnoId: attendedTurnoRecord.id,
            ventaId: sale.id,
            importe: saleTotal,
            medioPago: 'EFECTIVO',
            estado: 'CONFIRMADO',
          },
        });
    track('MovimientoCaja', cashIncomeRecord.id);

    const partialSaleTotal = primaryService.precio;
    const partialSalePayment = 13000;
    const existingPartialSale = await tx.venta.findFirst({ where: { turnoId: partialTurnoRecord.id }, select: { id: true } });
    const partialSale = existingPartialSale
      ? await tx.venta.update({
          where: { id: existingPartialSale.id },
          data: {
            sucursalId: primaryBarbero.sucursalId,
            clienteId: cliente.id,
            barberoId: primaryBarbero.id,
            fecha: partialTurnoDate,
            estado: 'COBRADA_PARCIAL',
            subtotal: partialSaleTotal,
            descuentoTotal: 0,
            total: partialSaleTotal,
            saldoPendiente: partialSaleTotal - partialSalePayment,
            medioPago: 'TRANSFERENCIA',
            observacion: `Venta demo parcial ${scenario.key}`,
            stockDescontado: false,
          },
        })
      : await tx.venta.create({
          data: {
            barberiaId: barberia.id,
            sucursalId: primaryBarbero.sucursalId,
            clienteId: cliente.id,
            turnoId: partialTurnoRecord.id,
            barberoId: primaryBarbero.id,
            fecha: partialTurnoDate,
            estado: 'COBRADA_PARCIAL',
            subtotal: partialSaleTotal,
            descuentoTotal: 0,
            total: partialSaleTotal,
            saldoPendiente: partialSaleTotal - partialSalePayment,
            medioPago: 'TRANSFERENCIA',
            observacion: `Venta demo parcial ${scenario.key}`,
            stockDescontado: false,
          },
        });
    track('Venta', partialSale.id);
    await tx.ventaItem.deleteMany({ where: { ventaId: partialSale.id } });
    const partialSaleItem = await tx.ventaItem.create({
      data: {
        ventaId: partialSale.id,
        tipoItem: 'SERVICIO',
        servicioId: primaryService.id,
        barberoId: primaryBarbero.id,
        descripcion: `${primaryService.nombre} pendiente`,
        cantidad: 1,
        precioUnitario: partialSaleTotal,
        descuento: 0,
        subtotal: partialSaleTotal,
      },
    });
    track('VentaItem', partialSaleItem.id);

    const partialSaleCash = await tx.movimientoCaja.findFirst({
      where: { barberiaId: barberia.id, ventaId: partialSale.id, tipo: 'INGRESO' },
      select: { id: true },
    });
    const partialSaleCashRecord = partialSaleCash
      ? await tx.movimientoCaja.update({
          where: { id: partialSaleCash.id },
          data: {
            sucursalId: primaryBarbero.sucursalId,
            fecha: partialTurnoDate,
            categoria: 'SERVICIO',
            descripcion: `Cobro parcial demo ${scenario.businessName}`,
            clienteId: cliente.id,
            barberoId: primaryBarbero.id,
            servicioId: primaryService.id,
            turnoId: partialTurnoRecord.id,
            ventaId: partialSale.id,
            importe: partialSalePayment,
            medioPago: 'TRANSFERENCIA',
            estado: 'CONFIRMADO',
          },
        })
      : await tx.movimientoCaja.create({
          data: {
            barberiaId: barberia.id,
            sucursalId: primaryBarbero.sucursalId,
            fecha: partialTurnoDate,
            tipo: 'INGRESO',
            categoria: 'SERVICIO',
            descripcion: `Cobro parcial demo ${scenario.businessName}`,
            clienteId: cliente.id,
            barberoId: primaryBarbero.id,
            servicioId: primaryService.id,
            turnoId: partialTurnoRecord.id,
            ventaId: partialSale.id,
            importe: partialSalePayment,
            medioPago: 'TRANSFERENCIA',
            estado: 'CONFIRMADO',
          },
        });
    track('MovimientoCaja', partialSaleCashRecord.id);

    const partialSaleCharge = await tx.movimientoCuentaCliente.findFirst({
      where: { barberiaId: barberia.id, ventaId: partialSale.id, tipo: 'VENTA_A_CREDITO' },
      select: { id: true },
    });
    const partialSaleChargeRecord = partialSaleCharge
      ? await tx.movimientoCuentaCliente.update({
          where: { id: partialSaleCharge.id },
          data: {
            fecha: partialTurnoDate,
            debe: partialSaleTotal,
            haber: 0,
            saldo: partialSaleTotal,
            referenciaTipo: 'VENTA',
            referenciaId: partialSale.id,
            observacion: `Cargo venta demo parcial ${scenario.key}`,
          },
        })
      : await tx.movimientoCuentaCliente.create({
          data: {
            barberiaId: barberia.id,
            clienteId: cliente.id,
            ventaId: partialSale.id,
            tipo: 'VENTA_A_CREDITO',
            fecha: partialTurnoDate,
            debe: partialSaleTotal,
            haber: 0,
            saldo: partialSaleTotal,
            referenciaTipo: 'VENTA',
            referenciaId: partialSale.id,
            observacion: `Cargo venta demo parcial ${scenario.key}`,
          },
        });
    track('MovimientoCuentaCliente', partialSaleChargeRecord.id);

    const partialSaleCobro = await tx.cobroCliente.findFirst({
      where: { barberiaId: barberia.id, ventaId: partialSale.id, observacion: `Cobro parcial venta demo ${scenario.key}` },
      select: { id: true },
    });
    const partialSaleCobroRecord = partialSaleCobro
      ? await tx.cobroCliente.update({
          where: { id: partialSaleCobro.id },
          data: {
            fecha: partialTurnoDate,
            medioPago: 'TRANSFERENCIA',
            monto: partialSalePayment,
            observacion: `Cobro parcial venta demo ${scenario.key}`,
            movimientoCajaId: partialSaleCashRecord.id,
          },
        })
      : await tx.cobroCliente.create({
          data: {
            barberiaId: barberia.id,
            clienteId: cliente.id,
            ventaId: partialSale.id,
            fecha: partialTurnoDate,
            medioPago: 'TRANSFERENCIA',
            monto: partialSalePayment,
            observacion: `Cobro parcial venta demo ${scenario.key}`,
            movimientoCajaId: partialSaleCashRecord.id,
          },
        });
    track('CobroCliente', partialSaleCobroRecord.id);

    const partialSalePaymentMovement = await tx.movimientoCuentaCliente.findFirst({
      where: { barberiaId: barberia.id, cobroId: partialSaleCobroRecord.id, tipo: 'COBRO' },
      select: { id: true },
    });
    const partialSalePaymentMovementRecord = partialSalePaymentMovement
      ? await tx.movimientoCuentaCliente.update({
          where: { id: partialSalePaymentMovement.id },
          data: {
            fecha: partialTurnoDate,
            debe: 0,
            haber: partialSalePayment,
            saldo: partialSaleTotal - partialSalePayment,
            referenciaTipo: 'COBRO',
            referenciaId: partialSaleCobroRecord.id,
            observacion: `Cobro venta demo parcial ${scenario.key}`,
          },
        })
      : await tx.movimientoCuentaCliente.create({
          data: {
            barberiaId: barberia.id,
            clienteId: cliente.id,
            ventaId: partialSale.id,
            cobroId: partialSaleCobroRecord.id,
            tipo: 'COBRO',
            fecha: partialTurnoDate,
            debe: 0,
            haber: partialSalePayment,
            saldo: partialSaleTotal - partialSalePayment,
            referenciaTipo: 'COBRO',
            referenciaId: partialSaleCobroRecord.id,
            observacion: `Cobro venta demo parcial ${scenario.key}`,
          },
        });
    track('MovimientoCuentaCliente', partialSalePaymentMovementRecord.id);

    await tx.cliente.update({ where: { id: cliente.id }, data: { saldoCuentaCorriente: partialSaleTotal - partialSalePayment } });

    const expenseDate = new Date(now);
    expenseDate.setHours(12, 0, 0, 0);
    const cashExpense = await tx.movimientoCaja.findFirst({
      where: { barberiaId: barberia.id, descripcion: `Reposición demo ${scenario.key}`, tipo: 'EGRESO' },
      select: { id: true },
    });
    const cashExpenseRecord = cashExpense
      ? await tx.movimientoCaja.update({
          where: { id: cashExpense.id },
          data: {
            sucursalId: branches[0].id,
            fecha: expenseDate,
            categoria: 'INSUMOS',
            importe: 4500,
            medioPago: 'TRANSFERENCIA',
            estado: 'CONFIRMADO',
          },
        })
      : await tx.movimientoCaja.create({
          data: {
            barberiaId: barberia.id,
            sucursalId: branches[0].id,
            fecha: expenseDate,
            tipo: 'EGRESO',
            categoria: 'INSUMOS',
            descripcion: `Reposición demo ${scenario.key}`,
            importe: 4500,
            medioPago: 'TRANSFERENCIA',
            estado: 'CONFIRMADO',
          },
        });
    track('MovimientoCaja', cashExpenseRecord.id);

    if (branches[1]) {
      const secondaryService = services[1] ?? primaryService;
      const secondaryBarbero = barberoProfiles.find((item) => item.sucursalId === branches[1].id) ?? primaryBarbero;
      const secondaryTurnoDate = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
      secondaryTurnoDate.setHours(14, 0, 0, 0);
      const secondaryTurno = await tx.turno.findFirst({
        where: {
          barberiaId: barberia.id,
          sucursalId: branches[1].id,
          fecha: secondaryTurnoDate,
          horaInicio: '14:00',
        },
        select: { id: true },
      });
      const secondaryTurnoRecord = secondaryTurno
        ? await tx.turno.update({
            where: { id: secondaryTurno.id },
            data: {
              clienteId: cliente.id,
              barberoId: secondaryBarbero.id,
              servicioId: secondaryService.id,
              horaFin: '14:30',
              estado: 'ATENDIDO',
              estadoAtencion: 'ATENDIDO',
              estadoCobro: 'COBRADO',
              precioEstimado: secondaryService.precio,
              precioFinal: secondaryService.precio,
            },
          })
        : await tx.turno.create({
            data: {
              barberiaId: barberia.id,
              sucursalId: branches[1].id,
              clienteId: cliente.id,
              barberoId: secondaryBarbero.id,
              servicioId: secondaryService.id,
              fecha: secondaryTurnoDate,
              horaInicio: '14:00',
              horaFin: '14:30',
              estado: 'ATENDIDO',
              estadoAtencion: 'ATENDIDO',
              estadoCobro: 'COBRADO',
              precioEstimado: secondaryService.precio,
              precioFinal: secondaryService.precio,
            },
          });
      track('Turno', secondaryTurnoRecord.id);

      const secondarySaleKey = `Venta demo sucursal secundaria ${scenario.key}`;
      const existingSecondarySale = await tx.venta.findFirst({
        where: { barberiaId: barberia.id, sucursalId: branches[1].id, observacion: secondarySaleKey },
        select: { id: true },
      });
      const secondarySale = existingSecondarySale
        ? await tx.venta.update({
            where: { id: existingSecondarySale.id },
            data: {
              clienteId: cliente.id,
              turnoId: secondaryTurnoRecord.id,
              barberoId: secondaryBarbero.id,
              fecha: secondaryTurnoDate,
              estado: 'COBRADA',
              subtotal: secondaryService.precio,
              total: secondaryService.precio,
              saldoPendiente: 0,
              medioPago: 'TRANSFERENCIA',
              observacion: secondarySaleKey,
              stockDescontado: false,
            },
          })
        : await tx.venta.create({
            data: {
              barberiaId: barberia.id,
              sucursalId: branches[1].id,
              clienteId: cliente.id,
              turnoId: secondaryTurnoRecord.id,
              barberoId: secondaryBarbero.id,
              fecha: secondaryTurnoDate,
              estado: 'COBRADA',
              subtotal: secondaryService.precio,
              total: secondaryService.precio,
              saldoPendiente: 0,
              medioPago: 'TRANSFERENCIA',
              observacion: secondarySaleKey,
              stockDescontado: false,
            },
          });
      track('Venta', secondarySale.id);
      await tx.ventaItem.deleteMany({ where: { ventaId: secondarySale.id } });
      const secondarySaleItem = await tx.ventaItem.create({
        data: {
          ventaId: secondarySale.id,
          tipoItem: 'SERVICIO',
          servicioId: secondaryService.id,
          barberoId: secondaryBarbero.id,
          descripcion: secondaryService.nombre,
          cantidad: 1,
          precioUnitario: secondaryService.precio,
          subtotal: secondaryService.precio,
        },
      });
      track('VentaItem', secondarySaleItem.id);
      const secondaryCash = await tx.movimientoCaja.findFirst({
        where: { barberiaId: barberia.id, ventaId: secondarySale.id, tipo: 'INGRESO' },
        select: { id: true },
      });
      const secondaryCashRecord = secondaryCash
        ? await tx.movimientoCaja.update({
            where: { id: secondaryCash.id },
            data: {
              sucursalId: branches[1].id,
              fecha: secondaryTurnoDate,
              categoria: 'SERVICIO',
              descripcion: `Venta demo ${scenario.businessName} - ${branches[1].nombre}`,
              clienteId: cliente.id,
              barberoId: secondaryBarbero.id,
              servicioId: secondaryService.id,
              turnoId: secondaryTurnoRecord.id,
              ventaId: secondarySale.id,
              importe: secondaryService.precio,
              medioPago: 'TRANSFERENCIA',
              estado: 'CONFIRMADO',
            },
          })
        : await tx.movimientoCaja.create({
            data: {
              barberiaId: barberia.id,
              sucursalId: branches[1].id,
              fecha: secondaryTurnoDate,
              tipo: 'INGRESO',
              categoria: 'SERVICIO',
              descripcion: `Venta demo ${scenario.businessName} - ${branches[1].nombre}`,
              clienteId: cliente.id,
              barberoId: secondaryBarbero.id,
              servicioId: secondaryService.id,
              turnoId: secondaryTurnoRecord.id,
              ventaId: secondarySale.id,
              importe: secondaryService.precio,
              medioPago: 'TRANSFERENCIA',
              estado: 'CONFIRMADO',
            },
          });
      track('MovimientoCaja', secondaryCashRecord.id);
    }

    await tx.seedBatchEntity.createMany({
      data: dedupeTrackedEntities(tracked).map((entity) => ({
        seedBatchId: batchId,
        entityType: entity.entityType,
        entityId: entity.entityId,
      })),
      skipDuplicates: true,
    });

    return {
      slug: account.slug,
      plan: scenario.plan,
      subscriptionStatus: scenario.subscriptionStatus,
      expectedAccess: scenario.expectedAccess,
      branches: branches.map((branch) => branch.nombre).join(', '),
    };
  });
}

export async function createScenarioBatchFixtures(
  prisma: PrismaClient,
  input: { batchId: string; password: string },
) {
  await ensurePlanCatalogSeeded(prisma);
  const passwordHash = await bcrypt.hash(input.password, 10);
  const created: Array<Awaited<ReturnType<typeof createScenarioFixtures>>> = [];

  for (const scenario of demoScenarios) {
    created.push(await createScenarioFixtures(prisma, input.batchId, scenario, passwordHash));
  }

  return created;
}
