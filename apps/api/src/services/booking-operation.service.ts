import crypto from 'node:crypto';
import { BookingOperationStatus, Prisma, type BookingOperation } from '@prisma/client';
import { prisma } from '../lib/prisma';

const LEASE_MS = 60_000;
type OperationIdentity = Pick<BookingOperation, 'cuentaId' | 'barberiaId' | 'origin' | 'operationKey' | 'fingerprint'>;

function operationError(name: string) {
  const error = new Error(name === 'BOOKING_OPERATION_PAYLOAD_MISMATCH'
    ? 'La clave de operación fue reutilizada con datos diferentes.'
    : name);
  error.name = name;
  return error;
}

export async function withBookingOperation<T>(
  identity: OperationIdentity,
  effect: (tx: Prisma.TransactionClient, operation: BookingOperation) => Promise<T>,
  existingTransaction?: Prisma.TransactionClient,
): Promise<T> {
  const leaseOwner = crypto.randomUUID();
  const where = { barberiaId_origin_operationKey: {
    barberiaId: identity.barberiaId, origin: identity.origin, operationKey: identity.operationKey,
  } };
  const run = async (tx: Prisma.TransactionClient) => {
      // The lock covers claiming as well as effects. A concurrent replay waits
      // here without borrowing the current owner's token or another connection.
      const lockKey = `booking-operation:${identity.barberiaId}:${identity.origin}:${identity.operationKey}`;
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
      let operation = await tx.bookingOperation.upsert({
        where,
        create: { ...identity, leaseOwner, leaseExpiresAt: new Date(Date.now() + LEASE_MS) },
        update: {},
      });
      if (operation.cuentaId !== identity.cuentaId || operation.fingerprint !== identity.fingerprint) {
        throw operationError('BOOKING_OPERATION_PAYLOAD_MISMATCH');
      }
      if (operation.status === BookingOperationStatus.PROCESSING && operation.leaseOwner !== leaseOwner) {
        const now = new Date();
        const claimed = await tx.bookingOperation.updateMany({
          where: {
            id: operation.id, fingerprint: identity.fingerprint, status: BookingOperationStatus.PROCESSING,
            OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lte: now } }],
          },
          data: { leaseOwner, leaseExpiresAt: new Date(now.getTime() + LEASE_MS) },
        });
        if (claimed.count !== 1) throw operationError('BOOKING_OPERATION_IN_PROGRESS');
        operation = { ...operation, leaseOwner };
      }
      return effect(tx, operation);
  };
  try {
    return existingTransaction
      ? await run(existingTransaction)
      : await prisma.$transaction(run, { timeout: 10_000, maxWait: 10_000 });
  } catch (error) {
    if (error instanceof Error && ['BOOKING_OPERATION_PAYLOAD_MISMATCH', 'BOOKING_OPERATION_IN_PROGRESS'].includes(error.name)) throw error;
    // Initial creation rolls back with the effect. Keep its identity recoverable
    // after rollback, without overwriting a winning replay or an existing lease.
    try {
      // An outer transaction will roll back as one unit with its fenced inbound
      // transition; writing a recovery row from another client would escape it.
      if (!existingTransaction) await prisma.bookingOperation.upsert({ where, create: { ...identity, leaseOwner: null, leaseExpiresAt: null }, update: {} });
    } catch {
      // Preserve the effect's error if the database itself is unavailable. A
      // later replay can still create the missing operation with this identity.
    }
    throw error;
  }
}

export async function completeBookingOperation(
  tx: Prisma.TransactionClient,
  operation: Pick<BookingOperation, 'id' | 'leaseOwner'>,
  data: { turnoId?: string | null; status: BookingOperationStatus; resultCode?: string | null },
) {
  if (!operation.leaseOwner) throw operationError('BOOKING_OPERATION_LEASE_LOST');
  const completed = await tx.bookingOperation.updateMany({
    where: {
      id: operation.id, status: BookingOperationStatus.PROCESSING,
      leaseOwner: operation.leaseOwner, leaseExpiresAt: { gt: new Date() },
    },
    data: { ...data, leaseOwner: null, leaseExpiresAt: null },
  });
  if (completed.count !== 1) throw operationError('BOOKING_OPERATION_LEASE_LOST');
}
