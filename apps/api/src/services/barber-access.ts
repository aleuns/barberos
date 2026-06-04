import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

type DbClient = Prisma.TransactionClient | typeof prisma;

const authenticatedBarberSelect = {
  id: true,
  barberiaId: true,
  sucursalId: true,
  nombre: true,
  apellido: true,
  activo: true,
} as const;

function buildConflictError(message: string) {
  const error = new Error(message);
  error.name = 'BarberAccessConflictError';
  return error;
}

async function recordProfessionalAccessAudit(db: DbClient, input: {
  actorUserId?: string | null;
  action: string;
  entityId?: string | null;
  metadataJson?: Prisma.InputJsonValue | null;
}) {
  await db.technicalAuditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: 'PROFESSIONAL_ACCESS',
      entityId: input.entityId ?? null,
      metadataJson: input.metadataJson ?? Prisma.JsonNull,
    },
  });
}

export async function getActiveBarberAccessForUserInBarbershop(
  db: DbClient,
  input: { userId: string; barberiaId: string },
) {
  return db.barberAccess.findFirst({
    where: {
      userId: input.userId,
      barberiaId: input.barberiaId,
      status: 'ACTIVE',
      barber: { activo: true },
    },
    orderBy: [
      { activatedAt: 'asc' },
      { createdAt: 'asc' },
    ],
    select: {
      id: true,
      barberId: true,
      barberiaId: true,
      sucursalId: true,
      userId: true,
      source: true,
      status: true,
      barber: {
        select: authenticatedBarberSelect,
      },
    },
  });
}

export async function getActiveBarberAccessForBarber(
  db: DbClient,
  input: { barberId: string },
) {
  return db.barberAccess.findFirst({
    where: {
      barberId: input.barberId,
      status: 'ACTIVE',
    },
    orderBy: [
      { activatedAt: 'asc' },
      { createdAt: 'asc' },
    ],
  });
}

async function findLegacyAuthenticatedBarber(
  db: DbClient,
  input: { userId: string; barberiaId: string },
) {
  return db.barbero.findFirst({
    where: {
      usuarioId: input.userId,
      barberiaId: input.barberiaId,
      activo: true,
    },
    orderBy: [{ createdAt: 'asc' }],
    select: authenticatedBarberSelect,
  });
}

export async function resolveAuthenticatedBarberByAccess(input: {
  userId: string;
  barberiaId: string;
  db?: DbClient;
}) {
  const db = input.db ?? prisma;
  const activeAccess = await getActiveBarberAccessForUserInBarbershop(db, {
    userId: input.userId,
    barberiaId: input.barberiaId,
  });

  return activeAccess?.barber ?? null;
}

export async function resolveAuthenticatedBarberByAccessOrLegacy(input: {
  userId: string;
  barberiaId: string;
  db?: DbClient;
}) {
  const db = input.db ?? prisma;
  const activeAccess = await getActiveBarberAccessForUserInBarbershop(db, {
    userId: input.userId,
    barberiaId: input.barberiaId,
  });

  if (activeAccess?.barber) {
    return activeAccess.barber;
  }

  const historicalAccess = await db.barberAccess.findFirst({
    where: {
      userId: input.userId,
      barberiaId: input.barberiaId,
    },
    select: { id: true },
  });

  if (historicalAccess) {
    return null;
  }

  return findLegacyAuthenticatedBarber(db, input);
}

export async function createBarberAccess(
  db: DbClient,
  input: {
    cuentaId?: string | null;
    barberiaId: string;
    sucursalId?: string | null;
    barberId: string;
    userId: string;
    source: 'INVITATION' | 'MANUAL_LINK' | 'BACKFILL';
    invitedEmail?: string | null;
    invitedByUserId?: string | null;
    linkedByUserId?: string | null;
    invitationId?: string | null;
    activatedAt?: Date | null;
    actorUserId?: string | null;
  },
) {
  const existingSamePair = await db.barberAccess.findFirst({
    where: {
      barberId: input.barberId,
      userId: input.userId,
      status: 'ACTIVE',
    },
    select: { id: true },
  });

  if (existingSamePair) {
    return db.barberAccess.findUniqueOrThrow({ where: { id: existingSamePair.id } });
  }

  const activeForBarber = await db.barberAccess.findFirst({
    where: {
      barberId: input.barberId,
      status: 'ACTIVE',
    },
    select: { id: true },
  });

  if (activeForBarber) {
    throw buildConflictError('El profesional ya tiene un acceso activo vinculado.');
  }

  const activeForUserInBarbershop = await db.barberAccess.findFirst({
    where: {
      userId: input.userId,
      barberiaId: input.barberiaId,
      status: 'ACTIVE',
    },
    select: { id: true },
  });

  if (activeForUserInBarbershop) {
    throw buildConflictError('El usuario ya tiene un acceso profesional activo en esta barbería.');
  }

  const created = await db.barberAccess.create({
    data: {
      cuentaId: input.cuentaId ?? null,
      barberiaId: input.barberiaId,
      sucursalId: input.sucursalId ?? null,
      barberId: input.barberId,
      userId: input.userId,
      status: 'ACTIVE',
      source: input.source,
      invitedEmail: input.invitedEmail ?? null,
      invitedByUserId: input.invitedByUserId ?? null,
      linkedByUserId: input.linkedByUserId ?? null,
      invitationId: input.invitationId ?? null,
      activatedAt: input.activatedAt ?? new Date(),
    },
  });

  await recordProfessionalAccessAudit(db, {
    actorUserId: input.actorUserId ?? null,
    action: 'PROFESSIONAL_ACCESS_LINKED',
    entityId: created.id,
    metadataJson: {
      barberId: input.barberId,
      barberiaId: input.barberiaId,
      cuentaId: input.cuentaId ?? null,
      userId: input.userId,
      source: input.source,
      invitationId: input.invitationId ?? null,
    },
  });

  return created;
}

export async function revokeBarberAccess(
  db: DbClient,
  input: {
    accessId: string;
    actorUserId?: string | null;
    revokeReason?: string | null;
  },
) {
  const access = await db.barberAccess.update({
    where: { id: input.accessId },
    data: {
      status: 'REVOKED',
      revokedAt: new Date(),
      revokeReason: input.revokeReason ?? null,
    },
  });

  await recordProfessionalAccessAudit(db, {
    actorUserId: input.actorUserId ?? null,
    action: 'PROFESSIONAL_ACCESS_UNLINKED',
    entityId: access.id,
    metadataJson: {
      barberId: access.barberId,
      barberiaId: access.barberiaId,
      userId: access.userId,
      reason: input.revokeReason ?? null,
    },
  });

  return access;
}

export async function createBarberAccessFromBackfill(
  db: DbClient,
  input: {
    cuentaId?: string | null;
    barberiaId: string;
    sucursalId?: string | null;
    barberId: string;
    userId: string;
    invitedEmail?: string | null;
    activatedAt?: Date | null;
  },
) {
  return createBarberAccess(db, {
    ...input,
    source: 'BACKFILL',
    actorUserId: null,
  });
}

export async function backfillLegacyBarberAccess(db: DbClient = prisma) {
  const legacyBarbers = await db.barbero.findMany({
    where: {
      usuarioId: { not: null },
      activo: true,
    },
    select: {
      id: true,
      usuarioId: true,
      cuentaId: true,
      barberiaId: true,
      sucursalId: true,
      email: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: [{ createdAt: 'asc' }],
  });

  const result = {
    created: 0,
    skipped: 0,
    skippedBarberIds: [] as string[],
  };

  for (const barber of legacyBarbers) {
    const userId = barber.usuarioId;
    if (!userId) {
      result.skipped += 1;
      result.skippedBarberIds.push(barber.id);
      continue;
    }

    const membership = await db.usuarioBarberia.findFirst({
      where: {
        usuarioId: userId,
        barberiaId: barber.barberiaId,
        rol: 'BARBERO',
        activo: true,
      },
      select: { id: true },
    });

    if (!membership) {
      result.skipped += 1;
      result.skippedBarberIds.push(barber.id);
      continue;
    }

    const existingAccess = await db.barberAccess.findFirst({
      where: {
        barberId: barber.id,
        userId,
      },
      select: { id: true },
    });

    if (existingAccess) {
      continue;
    }

    await createBarberAccessFromBackfill(db, {
      cuentaId: barber.cuentaId,
      barberiaId: barber.barberiaId,
      sucursalId: barber.sucursalId,
      barberId: barber.id,
      userId,
      invitedEmail: barber.email,
      activatedAt: barber.updatedAt ?? barber.createdAt,
    });

    result.created += 1;
  }

  return result;
}