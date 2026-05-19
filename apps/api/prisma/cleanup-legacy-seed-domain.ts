import process from 'node:process';
import { PrismaClient } from '@prisma/client';
import { loadSeedEnv, recordSeedAudit } from './seed-support';

const prisma = new PrismaClient();
const LEGACY_DOMAIN = 'barbermanager.test';
const CONFIRMATION_TOKEN = 'DELETE_LEGACY_SEED_DOMAIN';

async function deleteManyIf(action: () => Promise<unknown>, ids: string[]) {
  if (!ids.length) {
    return;
  }

  await action();
}

async function main() {
  loadSeedEnv();

  if (process.env.CONFIRM_LEGACY_SEED_CLEANUP !== CONFIRMATION_TOKEN) {
    throw new Error(
      `Abortado: este comando elimina usuarios seed legacy @${LEGACY_DOMAIN} y su historia trackeada. Ejecutalo solo con CONFIRM_LEGACY_SEED_CLEANUP=${CONFIRMATION_TOKEN}.`,
    );
  }

  const legacyUsers = await prisma.usuario.findMany({
    where: { email: { endsWith: `@${LEGACY_DOMAIN}` } },
    select: { id: true, email: true },
    orderBy: { email: 'asc' },
  });

  if (!legacyUsers.length) {
    console.log(`No se encontraron usuarios legacy @${LEGACY_DOMAIN}.`);
    return;
  }

  const legacyUserIds = legacyUsers.map((user) => user.id);

  const legacyBarberos = await prisma.barbero.findMany({
    where: { email: { endsWith: `@${LEGACY_DOMAIN}` } },
    select: { id: true, email: true },
    orderBy: { email: 'asc' },
  });
  const legacyClientes = await prisma.cliente.findMany({
    where: { email: { endsWith: `@${LEGACY_DOMAIN}` } },
    select: { id: true, email: true },
    orderBy: { email: 'asc' },
  });

  const legacyBarberoIds = legacyBarberos.map((item) => item.id);
  const legacyClienteIds = legacyClientes.map((item) => item.id);

  const legacyTurnos = await prisma.turno.findMany({
    where: {
      OR: [
        legacyBarberoIds.length ? { barberoId: { in: legacyBarberoIds } } : undefined,
        legacyClienteIds.length ? { clienteId: { in: legacyClienteIds } } : undefined,
      ].filter(Boolean) as Array<Record<string, unknown>>,
    },
    select: { id: true },
  });
  const legacyTurnoIds = legacyTurnos.map((item) => item.id);

  const legacyVentas = await prisma.venta.findMany({
    where: {
      OR: [
        legacyBarberoIds.length ? { barberoId: { in: legacyBarberoIds } } : undefined,
        legacyClienteIds.length ? { clienteId: { in: legacyClienteIds } } : undefined,
        legacyTurnoIds.length ? { turnoId: { in: legacyTurnoIds } } : undefined,
      ].filter(Boolean) as Array<Record<string, unknown>>,
    },
    select: { id: true },
  });
  const legacyVentaIds = legacyVentas.map((item) => item.id);

  const legacyCobros = await prisma.cobroCliente.findMany({
    where: {
      OR: [
        legacyClienteIds.length ? { clienteId: { in: legacyClienteIds } } : undefined,
        legacyVentaIds.length ? { ventaId: { in: legacyVentaIds } } : undefined,
      ].filter(Boolean) as Array<Record<string, unknown>>,
    },
    select: { id: true },
  });
  const legacyCobroIds = legacyCobros.map((item) => item.id);

  const affectedSeedBatchIds = Array.from(new Set((await prisma.seedBatchEntity.findMany({
    where: {
      OR: [
        { entityType: 'Usuario', entityId: { in: legacyUserIds.length ? legacyUserIds : ['__none__'] } },
        { entityType: 'Barbero', entityId: { in: legacyBarberoIds.length ? legacyBarberoIds : ['__none__'] } },
        { entityType: 'Cliente', entityId: { in: legacyClienteIds.length ? legacyClienteIds : ['__none__'] } },
        { entityType: 'Turno', entityId: { in: legacyTurnoIds.length ? legacyTurnoIds : ['__none__'] } },
        { entityType: 'Venta', entityId: { in: legacyVentaIds.length ? legacyVentaIds : ['__none__'] } },
      ],
      seedBatch: { origin: { in: ['DEMO', 'DEV'] } },
    },
    select: { seedBatchId: true },
  })).map((row) => row.seedBatchId)));

  await recordSeedAudit(prisma, 'SEED_LEGACY_DOMAIN_CLEANUP_STARTED', {
    legacyDomain: LEGACY_DOMAIN,
    legacyUsers: legacyUsers.length,
    legacyBarberos: legacyBarberos.length,
    legacyClientes: legacyClientes.length,
    affectedBatches: affectedSeedBatchIds.length,
    timestamp: new Date().toISOString(),
  });

  await prisma.$transaction(async (tx) => {
    await deleteManyIf(
      () => tx.movimientoInventario.deleteMany({
        where: {
          OR: [
            legacyUserIds.length ? { usuarioId: { in: legacyUserIds } } : undefined,
            legacyVentaIds.length ? { referenciaTipo: 'VENTA', referenciaId: { in: legacyVentaIds } } : undefined,
          ].filter(Boolean) as Array<Record<string, unknown>>,
        },
      }),
      [...legacyUserIds, ...legacyVentaIds],
    );

    await deleteManyIf(
      () => tx.movimientoCaja.deleteMany({
        where: {
          OR: [
            legacyBarberoIds.length ? { barberoId: { in: legacyBarberoIds } } : undefined,
            legacyClienteIds.length ? { clienteId: { in: legacyClienteIds } } : undefined,
            legacyTurnoIds.length ? { turnoId: { in: legacyTurnoIds } } : undefined,
            legacyVentaIds.length ? { ventaId: { in: legacyVentaIds } } : undefined,
          ].filter(Boolean) as Array<Record<string, unknown>>,
        },
      }),
      [...legacyBarberoIds, ...legacyClienteIds, ...legacyTurnoIds, ...legacyVentaIds],
    );

    await deleteManyIf(
      () => tx.movimientoCuentaCliente.deleteMany({
        where: {
          OR: [
            legacyClienteIds.length ? { clienteId: { in: legacyClienteIds } } : undefined,
            legacyVentaIds.length ? { ventaId: { in: legacyVentaIds } } : undefined,
            legacyCobroIds.length ? { cobroId: { in: legacyCobroIds } } : undefined,
          ].filter(Boolean) as Array<Record<string, unknown>>,
        },
      }),
      [...legacyClienteIds, ...legacyVentaIds, ...legacyCobroIds],
    );

    await deleteManyIf(() => tx.cobroCliente.deleteMany({ where: { id: { in: legacyCobroIds } } }), legacyCobroIds);
    await deleteManyIf(() => tx.ventaItem.deleteMany({ where: { ventaId: { in: legacyVentaIds } } }), legacyVentaIds);
    await deleteManyIf(() => tx.venta.deleteMany({ where: { id: { in: legacyVentaIds } } }), legacyVentaIds);
    await deleteManyIf(() => tx.turno.deleteMany({ where: { id: { in: legacyTurnoIds } } }), legacyTurnoIds);
    await deleteManyIf(() => tx.usuarioBarberia.deleteMany({ where: { usuarioId: { in: legacyUserIds } } }), legacyUserIds);
    await deleteManyIf(() => tx.barbero.deleteMany({ where: { id: { in: legacyBarberoIds } } }), legacyBarberoIds);
    await deleteManyIf(() => tx.cliente.deleteMany({ where: { id: { in: legacyClienteIds } } }), legacyClienteIds);
    await deleteManyIf(() => tx.technicalAuditLog.deleteMany({ where: { actorUserId: { in: legacyUserIds } } }), legacyUserIds);
    await deleteManyIf(() => tx.usuario.deleteMany({ where: { id: { in: legacyUserIds } } }), legacyUserIds);

    if (affectedSeedBatchIds.length) {
      await tx.seedBatchEntity.deleteMany({
        where: {
          seedBatchId: { in: affectedSeedBatchIds },
          OR: [
            { entityType: 'Usuario', entityId: { in: legacyUserIds.length ? legacyUserIds : ['__none__'] } },
            { entityType: 'UsuarioBarberia', entityId: { in: ['__cleanup_by_query__'] } },
            { entityType: 'Barbero', entityId: { in: legacyBarberoIds.length ? legacyBarberoIds : ['__none__'] } },
            { entityType: 'Cliente', entityId: { in: legacyClienteIds.length ? legacyClienteIds : ['__none__'] } },
            { entityType: 'Turno', entityId: { in: legacyTurnoIds.length ? legacyTurnoIds : ['__none__'] } },
            { entityType: 'Venta', entityId: { in: legacyVentaIds.length ? legacyVentaIds : ['__none__'] } },
            { entityType: 'VentaItem', entityId: { in: ['__cleanup_by_query__'] } },
            { entityType: 'MovimientoCaja', entityId: { in: ['__cleanup_by_query__'] } },
            { entityType: 'MovimientoInventario', entityId: { in: ['__cleanup_by_query__'] } },
          ],
        },
      });
    }
  });

  const remainingLegacyUsers = await prisma.usuario.findMany({
    where: { email: { endsWith: `@${LEGACY_DOMAIN}` } },
    select: { id: true, email: true },
  });

  const remainingLegacyBarberos = await prisma.barbero.findMany({
    where: { email: { endsWith: `@${LEGACY_DOMAIN}` } },
    select: { email: true },
  });

  const remainingLegacyClientes = await prisma.cliente.findMany({
    where: { email: { endsWith: `@${LEGACY_DOMAIN}` } },
    select: { email: true },
  });

  if (remainingLegacyUsers.length || remainingLegacyBarberos.length || remainingLegacyClientes.length) {
    throw new Error(
      `Quedaron entidades legacy sin limpiar. Usuarios: ${remainingLegacyUsers.map((user) => user.email).join(', ') || '0'}. Barberos: ${remainingLegacyBarberos.map((item) => item.email).join(', ') || '0'}. Clientes: ${remainingLegacyClientes.map((item) => item.email).join(', ') || '0'}.`,
    );
  }

  await recordSeedAudit(prisma, 'SEED_LEGACY_DOMAIN_CLEANUP_COMPLETED', {
    legacyDomain: LEGACY_DOMAIN,
    deletedUsers: legacyUsers.length,
    deletedBarberos: legacyBarberos.length,
    deletedClientes: legacyClientes.length,
    affectedBatches: affectedSeedBatchIds.length,
    timestamp: new Date().toISOString(),
  });

  console.log(`Cleanup completado. Usuarios legacy eliminados: ${legacyUsers.length}. Barberos legacy eliminados: ${legacyBarberos.length}. Clientes legacy eliminados: ${legacyClientes.length}.`);
  console.table(legacyUsers.map((user) => ({ email: user.email })));
}

void main()
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos limpiar los seeds legacy.');
    process.exitCode = 1;
    try {
      await recordSeedAudit(prisma, 'SEED_LEGACY_DOMAIN_CLEANUP_ABORTED', {
        legacyDomain: LEGACY_DOMAIN,
        error: error instanceof Error ? error.message : 'unknown-error',
        timestamp: new Date().toISOString(),
      });
    } catch {
      // ignore audit failure on abort
    }
  })
  .finally(async () => {
    await prisma.$disconnect();
  });