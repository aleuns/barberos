import { prisma } from './prisma';

export async function resolveAuthenticatedBarber(input: {
  barberiaId: string;
  userId: string;
}) {
  return prisma.barbero.findFirst({
    where: {
      barberiaId: input.barberiaId,
      usuarioId: input.userId,
      activo: true,
    },
    orderBy: [
      { createdAt: 'asc' },
    ],
    select: {
      id: true,
      barberiaId: true,
      sucursalId: true,
      nombre: true,
      apellido: true,
      activo: true,
    },
  });
}