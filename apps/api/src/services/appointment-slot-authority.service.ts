import { Prisma } from '@prisma/client';

export type AppointmentSlotAuthority = {
  barberiaId: string;
  barberoId: string;
  fecha: string;
};

export function appointmentSlotAuthorityKey(slot: AppointmentSlotAuthority) {
  return `booking-slot:${slot.barberiaId}:${slot.barberoId}:${slot.fecha}`;
}

/**
 * The only agenda occupancy authority. PostgreSQL advisory locks are scoped to
 * the transaction, work across API instances, and are acquired in lexical
 * order so a move involving an old and a new professional/day cannot deadlock.
 */
export async function acquireAppointmentSlotAuthorities(
  tx: Prisma.TransactionClient,
  slots: AppointmentSlotAuthority[],
) {
  const keys = [...new Set(slots.map(appointmentSlotAuthorityKey))].sort();
  for (const key of keys) {
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
  }
}
