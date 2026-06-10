import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { normalizeWhatsappPhone } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { createAppointmentRequestUpdatedNotifications } from './notifications';

const CUSTOMER_PORTAL_TOKEN_BYTES = 24;
const CUSTOMER_PORTAL_ROUTE = '/booking';

const publicBookingAccessTokenInclude = {
  publicBookingRequest: {
    include: {
      barberia: {
        include: {
          cuenta: {
            select: {
              id: true,
              businessName: true,
              slug: true,
            },
          },
          landingConfig: {
            select: {
              publicEmail: true,
              bookingWhatsapp: true,
              whatsapp: true,
              publicPhone: true,
            },
          },
        },
      },
      sucursal: {
        select: {
          id: true,
          nombre: true,
          telefono: true,
          publicWhatsappPhone: true,
        },
      },
      barber: {
        select: {
          id: true,
          nombre: true,
          apellido: true,
        },
      },
      service: {
        select: {
          id: true,
          nombre: true,
          duracionMinutos: true,
          precio: true,
        },
      },
      approvedTurno: {
        select: {
          id: true,
          fecha: true,
          horaInicio: true,
          horaFin: true,
          estado: true,
          estadoAtencion: true,
          estadoCobro: true,
          observaciones: true,
        },
      },
    },
  },
} satisfies Prisma.PublicBookingAccessTokenInclude;

type PublicBookingAccessTokenRecord = Prisma.PublicBookingAccessTokenGetPayload<{
  include: typeof publicBookingAccessTokenInclude;
}>;

export class PublicBookingCustomerPortalError extends Error {
  code: 'NOT_FOUND' | 'ACTION_NOT_ALLOWED' | 'INVALID_REQUEST';
  statusCode: number;

  constructor(code: 'NOT_FOUND' | 'ACTION_NOT_ALLOWED' | 'INVALID_REQUEST', message: string, statusCode: number) {
    super(message);
    this.name = 'PublicBookingCustomerPortalError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function hashPublicBookingAccessToken(rawToken: string) {
  return createHash('sha256').update(rawToken).digest('hex');
}

function formatDateTime(value: Date) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(value);
}

function formatDate(value: Date) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(value);
}

function appendObservation(existing: string | null | undefined, note: string) {
  const trimmedExisting = existing?.trim() ?? '';
  const trimmedNote = note.trim();

  if (!trimmedNote) {
    return trimmedExisting || null;
  }

  if (trimmedExisting.includes(trimmedNote)) {
    return trimmedExisting;
  }

  return trimmedExisting ? `${trimmedExisting}\n\n${trimmedNote}` : trimmedNote;
}

function resolveCustomerPortalBaseUrl() {
  const candidate = [
    process.env.PUBLIC_WEB_BASE_URL,
    process.env.PUBLIC_APP_URL,
    process.env.APP_BASE_URL,
    process.env.WEB_BASE_URL,
    'https://app.barberos.fashion',
  ].find((value) => typeof value === 'string' && value.trim().length > 0);

  return candidate!.replace(/\/+$/, '');
}

function resolveWhatsappContact(record: PublicBookingAccessTokenRecord) {
  const rawPhone = record.publicBookingRequest.sucursal.publicWhatsappPhone
    ?? record.publicBookingRequest.barberia.landingConfig?.bookingWhatsapp
    ?? record.publicBookingRequest.barberia.landingConfig?.whatsapp
    ?? record.publicBookingRequest.sucursal.telefono
    ?? record.publicBookingRequest.barberia.landingConfig?.publicPhone
    ?? null;
  const normalized = normalizeWhatsappPhone(rawPhone);

  return normalized
    ? {
        phone: normalized,
        url: `https://wa.me/${normalized}`,
      }
    : {
        phone: null,
        url: null,
      };
}

function resolveReplyToEmail(input: { publicEmail?: string | null; businessName?: string | null }) {
  if (!input.publicEmail) {
    return null;
  }

  return input.businessName?.trim()
    ? `${input.businessName.trim()} <${input.publicEmail}>`
    : input.publicEmail;
}

function resolveCustomerPortalActions(record: PublicBookingAccessTokenRecord) {
  const status = record.publicBookingRequest.status;
  const isClosed = status === 'REJECTED' || status === 'EXPIRED';
  const isPending = status === 'PENDING';
  const cancelLabel = isPending ? 'Cancelar solicitud' : 'Solicitar cancelación';

  return {
    canConfirm: !isClosed && !record.publicBookingRequest.customerConfirmedAt,
    canRequestChange: !isClosed,
    canCancel: !isClosed && status !== 'CANCELLED' && !record.publicBookingRequest.customerCancelledAt,
    confirmLabel: 'Confirmar que me sirve',
    cancelLabel,
  };
}

function serializeCustomerPortal(record: PublicBookingAccessTokenRecord) {
  const request = record.publicBookingRequest;
  const businessName = request.barberia.cuenta?.businessName ?? request.barberia.nombre;
  const replyToEmail = request.barberia.landingConfig?.publicEmail ?? null;
  const whatsapp = resolveWhatsappContact(record);

  return {
    booking: {
      requestId: request.id,
      status: request.status,
      customer: {
        name: request.customerName,
        phone: request.customerPhone,
        email: request.customerEmail,
      },
      branch: {
        id: request.sucursal.id,
        name: request.sucursal.nombre,
      },
      service: {
        id: request.service.id,
        name: request.service.nombre,
        durationMinutes: request.service.duracionMinutos,
        price: request.service.precio,
      },
      professional: request.barber
        ? {
            id: request.barber.id,
            displayName: `${request.barber.nombre} ${request.barber.apellido}`.trim(),
          }
        : null,
      requestedSlot: {
        startsAt: request.requestedStartsAt.toISOString(),
        endsAt: request.requestedEndsAt.toISOString(),
        formatted: formatDateTime(request.requestedStartsAt),
      },
      approvedTurno: request.approvedTurno
        ? {
            id: request.approvedTurno.id,
            date: request.approvedTurno.fecha.toISOString(),
            dateLabel: formatDate(request.approvedTurno.fecha),
            horaInicio: request.approvedTurno.horaInicio,
            horaFin: request.approvedTurno.horaFin,
            estado: request.approvedTurno.estado,
            estadoAtencion: request.approvedTurno.estadoAtencion,
            estadoCobro: request.approvedTurno.estadoCobro,
          }
        : null,
      customerActions: {
        confirmedAt: request.customerConfirmedAt?.toISOString() ?? null,
        changeRequestedAt: request.customerChangeRequestedAt?.toISOString() ?? null,
        changeRequestMessage: request.customerChangeRequestMessage ?? null,
        changeRequestedDatePreference: request.customerChangeRequestedDatePreference ?? null,
        changeRequestedTimePreference: request.customerChangeRequestedTimePreference ?? null,
        cancelledAt: request.customerCancelledAt?.toISOString() ?? null,
      },
    },
    contact: {
      businessName,
      replyToEmail,
      replyToLabel: resolveReplyToEmail({ publicEmail: replyToEmail, businessName }),
      whatsappPhone: whatsapp.phone,
      whatsappUrl: whatsapp.url,
      emailUrl: replyToEmail
        ? `mailto:${encodeURIComponent(replyToEmail)}?subject=${encodeURIComponent(`Consulta sobre mi turno en ${businessName}`)}`
        : null,
    },
    actions: resolveCustomerPortalActions(record),
  };
}

async function findActiveAccessTokenByRawToken(
  db: Prisma.TransactionClient | typeof prisma,
  rawToken: string,
) {
  const now = new Date();
  return db.publicBookingAccessToken.findFirst({
    where: {
      tokenHash: hashPublicBookingAccessToken(rawToken),
      revokedAt: null,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: now } },
      ],
    },
    include: publicBookingAccessTokenInclude,
  });
}

async function requireActiveAccessToken(
  db: Prisma.TransactionClient | typeof prisma,
  rawToken: string,
) {
  const record = await findActiveAccessTokenByRawToken(db, rawToken);
  if (!record) {
    throw new PublicBookingCustomerPortalError('NOT_FOUND', 'El acceso público no está disponible.', 404);
  }

  return record;
}

async function touchAccessToken(db: Prisma.TransactionClient | typeof prisma, accessTokenId: string) {
  await db.publicBookingAccessToken.update({
    where: { id: accessTokenId },
    data: { lastUsedAt: new Date() },
  });
}

function ensureActionAllowed(record: PublicBookingAccessTokenRecord, action: 'confirm' | 'request-change' | 'cancel') {
  if (record.publicBookingRequest.status === 'REJECTED' || record.publicBookingRequest.status === 'EXPIRED') {
    throw new PublicBookingCustomerPortalError('ACTION_NOT_ALLOWED', 'Esta solicitud ya no admite acciones desde el portal.', 409);
  }

  if (action === 'confirm' && record.publicBookingRequest.customerConfirmedAt) {
    throw new PublicBookingCustomerPortalError('ACTION_NOT_ALLOWED', 'La solicitud ya fue confirmada desde este portal.', 409);
  }
}

async function notifyCustomerAction(
  tx: Prisma.TransactionClient,
  record: PublicBookingAccessTokenRecord,
  input: {
    title: string;
    message: string;
    severity?: 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR' | 'CRITICAL' | 'ACTION_REQUIRED';
    auditAction: string;
    metadata?: Prisma.InputJsonValue;
  },
) {
  await createAppointmentRequestUpdatedNotifications(tx, {
    barberiaId: record.publicBookingRequest.barberiaId,
    cuentaId: record.publicBookingRequest.barberia.cuenta?.id ?? null,
    requestId: record.publicBookingRequest.id,
    title: input.title,
    message: input.message,
    severity: input.severity,
  });

  await tx.technicalAuditLog.create({
    data: {
      actorUserId: null,
      action: input.auditAction,
      entityType: 'PublicBookingRequest',
      entityId: record.publicBookingRequest.id,
      metadataJson: input.metadata === undefined ? undefined : input.metadata,
    },
  });
}

export function buildPublicBookingCustomerPortalUrl(rawToken: string) {
  return `${resolveCustomerPortalBaseUrl()}${CUSTOMER_PORTAL_ROUTE}/${encodeURIComponent(rawToken)}`;
}

export function resolvePublicBookingReplyTo(input: { publicEmail?: string | null; businessName?: string | null }) {
  return resolveReplyToEmail(input);
}

export async function issuePublicBookingCustomerPortalToken(
  tx: Prisma.TransactionClient,
  input: {
    barberiaId: string;
    publicBookingRequestId: string;
    expiresAt?: Date | null;
    metadata?: Prisma.InputJsonValue;
  },
) {
  const rawToken = randomBytes(CUSTOMER_PORTAL_TOKEN_BYTES).toString('base64url');
  const tokenHash = hashPublicBookingAccessToken(rawToken);

  await tx.publicBookingAccessToken.create({
    data: {
      barberiaId: input.barberiaId,
      publicBookingRequestId: input.publicBookingRequestId,
      purpose: 'CUSTOMER_PORTAL',
      tokenHash,
      expiresAt: input.expiresAt ?? null,
      metadataJson: input.metadata === undefined ? undefined : input.metadata,
    },
  });

  return {
    rawToken,
    portalUrl: buildPublicBookingCustomerPortalUrl(rawToken),
    expiresAt: input.expiresAt ?? null,
  };
}

export async function getPublicBookingCustomerPortal(rawToken: string) {
  const record = await requireActiveAccessToken(prisma, rawToken);
  await touchAccessToken(prisma, record.id);
  return serializeCustomerPortal(record);
}

export async function confirmPublicBookingCustomerPortal(rawToken: string) {
  await prisma.$transaction(async (tx) => {
    const record = await requireActiveAccessToken(tx, rawToken);
    ensureActionAllowed(record, 'confirm');

    await tx.publicBookingRequest.update({
      where: { id: record.publicBookingRequest.id },
      data: {
        customerConfirmedAt: new Date(),
      },
    });

    await touchAccessToken(tx, record.id);
    await notifyCustomerAction(tx, record, {
      title: 'Cliente confirmó la propuesta',
      message: `${record.publicBookingRequest.customerName} confirmó desde el portal público que el horario ${formatDateTime(record.publicBookingRequest.requestedStartsAt)} le sirve.`,
      severity: 'INFO',
      auditAction: 'PUBLIC_BOOKING_REQUEST_CUSTOMER_CONFIRMED',
      metadata: {
        requestedStartsAt: record.publicBookingRequest.requestedStartsAt.toISOString(),
      },
    });
  });

  return getPublicBookingCustomerPortal(rawToken);
}

export async function requestPublicBookingCustomerChange(
  rawToken: string,
  input: {
    message: string;
    requestedDate?: string | null;
    requestedTime?: string | null;
  },
) {
  const message = input.message.trim();
  if (message.length < 3) {
    throw new PublicBookingCustomerPortalError('INVALID_REQUEST', 'Describí brevemente el cambio que necesitás.', 422);
  }

  await prisma.$transaction(async (tx) => {
    const record = await requireActiveAccessToken(tx, rawToken);
    ensureActionAllowed(record, 'request-change');

    await tx.publicBookingRequest.update({
      where: { id: record.publicBookingRequest.id },
      data: {
        status: 'PENDING',
        customerChangeRequestedAt: new Date(),
        customerChangeRequestMessage: message,
        customerChangeRequestedDatePreference: input.requestedDate?.trim() || null,
        customerChangeRequestedTimePreference: input.requestedTime?.trim() || null,
      },
    });

    await touchAccessToken(tx, record.id);
    await notifyCustomerAction(tx, record, {
      title: 'Cliente pidió reprogramar',
      message: `${record.publicBookingRequest.customerName} pidió un cambio desde el portal público para ${formatDateTime(record.publicBookingRequest.requestedStartsAt)}.`,
      severity: 'ACTION_REQUIRED',
      auditAction: 'PUBLIC_BOOKING_REQUEST_CUSTOMER_CHANGE_REQUESTED',
      metadata: {
        message,
        requestedDate: input.requestedDate?.trim() || null,
        requestedTime: input.requestedTime?.trim() || null,
      },
    });
  });

  return getPublicBookingCustomerPortal(rawToken);
}

export async function cancelPublicBookingFromCustomerPortal(rawToken: string) {
  await prisma.$transaction(async (tx) => {
    const record = await requireActiveAccessToken(tx, rawToken);
    ensureActionAllowed(record, 'cancel');

    const shouldCancelRequest = record.publicBookingRequest.status === 'PENDING';
    const cancellationRequestedAt = new Date();
    await tx.publicBookingRequest.update({
      where: { id: record.publicBookingRequest.id },
      data: {
        customerCancelledAt: cancellationRequestedAt,
        status: shouldCancelRequest ? 'CANCELLED' : undefined,
      },
    });

    if (!shouldCancelRequest && record.publicBookingRequest.approvedTurnoId) {
      const note = `Cliente pidió cancelar desde portal público el ${formatDateTime(cancellationRequestedAt)}.`;
      await tx.turno.update({
        where: { id: record.publicBookingRequest.approvedTurnoId },
        data: {
          observaciones: appendObservation(record.publicBookingRequest.approvedTurno?.observaciones, note),
        },
      });
    }

    await touchAccessToken(tx, record.id);
    await notifyCustomerAction(tx, record, {
      title: shouldCancelRequest ? 'Cliente canceló la solicitud' : 'Cliente pidió cancelar un turno aprobado',
      message: shouldCancelRequest
        ? `${record.publicBookingRequest.customerName} canceló desde el portal público la solicitud para ${formatDateTime(record.publicBookingRequest.requestedStartsAt)}.`
        : `${record.publicBookingRequest.customerName} pidió cancelar desde el portal público el turno aprobado para ${formatDateTime(record.publicBookingRequest.requestedStartsAt)}.`,
      severity: 'ACTION_REQUIRED',
      auditAction: shouldCancelRequest
        ? 'PUBLIC_BOOKING_REQUEST_CUSTOMER_CANCELLED'
        : 'PUBLIC_BOOKING_REQUEST_CUSTOMER_CANCELLATION_REQUESTED',
      metadata: {
        approvedTurnoId: record.publicBookingRequest.approvedTurnoId,
        requestStatusUpdatedToCancelled: shouldCancelRequest,
      },
    });
  });

  return getPublicBookingCustomerPortal(rawToken);
}