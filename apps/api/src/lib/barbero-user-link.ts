import { Prisma } from '@prisma/client';
import { prisma } from './prisma';

type LinkClient = Prisma.TransactionClient | typeof prisma;

type EmailScopedParams = {
  barberiaId: string;
  email: string | null | undefined;
};

type UserLinkParams = EmailScopedParams & {
  userId: string;
};

function normalizeEmail(email: string | null | undefined) {
  return email?.trim().toLowerCase() ?? null;
}

export async function findBarberoUserIdByEmail(db: LinkClient, params: EmailScopedParams) {
  const normalizedEmail = normalizeEmail(params.email);
  if (!normalizedEmail) {
    return null;
  }

  const membership = await db.usuarioBarberia.findFirst({
    where: {
      barberiaId: params.barberiaId,
      rol: 'BARBERO',
      activo: true,
      usuario: {
        activo: true,
        email: {
          equals: normalizedEmail,
          mode: 'insensitive',
        },
      },
    },
    select: {
      usuarioId: true,
    },
  });

  return membership?.usuarioId ?? null;
}

export async function linkExistingBarberoToUserByEmail(db: LinkClient, params: UserLinkParams) {
  const normalizedEmail = normalizeEmail(params.email);
  if (!normalizedEmail) {
    return null;
  }

  const existingBarbero = await db.barbero.findFirst({
    where: {
      barberiaId: params.barberiaId,
      email: {
        equals: normalizedEmail,
        mode: 'insensitive',
      },
    },
    orderBy: [
      { activo: 'desc' },
      { createdAt: 'asc' },
    ],
    select: {
      id: true,
      usuarioId: true,
    },
  });

  if (!existingBarbero) {
    return null;
  }

  if (existingBarbero.usuarioId && existingBarbero.usuarioId !== params.userId) {
    return existingBarbero.id;
  }

  if (existingBarbero.usuarioId === params.userId) {
    return existingBarbero.id;
  }

  await db.barbero.update({
    where: { id: existingBarbero.id },
    data: { usuarioId: params.userId },
  });

  return existingBarbero.id;
}