import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { normalizeWhatsappPhone } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { createAppointmentRequestUpdatedNotifications } from './notifications';
import { cancelTurnoWithSideEffects } from './turno-management.service';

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
              branding: {
                select: {
                  businessName: true,
                  logoUrl: true,
                  primaryColor: true,
                  whatsappNumber: true,
                },
              },
            },
          },
          landingConfig: {
            select: {
              slug: true,
              title: true,
              subtitle: true,
              primaryColor: true,
              publicEmail: true,
              publicPhone: true,
              address: true,
              city: true,
              province: true,
              bookingWhatsapp: true,
              whatsapp: true,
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

type CustomerPortalChangeMode = 'REQUEST_CHANGE' | 'CANCEL_AND_REBOOK';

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

function normalizeBrandColor(value: string | null | undefined) {
  const candidate = value?.trim() ?? '';
  return /^#[0-9a-fA-F]{6}$/.test(candidate) ? candidate : null;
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
    process.env.PUBLIC_BOOKING_PORTAL_BASE_URL,
    process.env.PUBLIC_MARKETING_SITE_URL,
    process.env.PUBLIC_WEB_BASE_URL,
    process.env.PUBLIC_APP_URL,
    process.env.APP_BASE_URL,
    process.env.WEB_BASE_URL,
    process.env.PUBLIC_MARKETING_URL,
    'https://turnogestor.com',
  ].find((value) => {
    if (typeof value !== 'string') {
      return false;
    }

    const normalized = value.trim();
    return normalized.length > 0 && normalized !== 'undefined' && normalized !== 'null';
  });

  return candidate!.replace(/\/+$/, '');
}

function resolveCustomerPortalOrigin(publicSlug: string | null) {
  const baseUrl = new URL(resolveCustomerPortalBaseUrl());

  if (!baseUrl.hostname.startsWith('localhost') && baseUrl.hostname !== '127.0.0.1' && !baseUrl.hostname.startsWith('192.168.') && publicSlug && !['turnogestor.com', 'www.turnogestor.com', 'turnosalon.com', 'turnoconsulta.com'].includes(baseUrl.hostname)) {
    const bareHostname = baseUrl.hostname.startsWith('app.')
      ? baseUrl.hostname.slice(4)
      : baseUrl.hostname;
    baseUrl.hostname = `${publicSlug}.${bareHostname}`;
  } else if (baseUrl.hostname.startsWith('app.')) {
    baseUrl.hostname = baseUrl.hostname.slice(4);
  }

  return baseUrl.origin.replace(/\/+$/, '');
}

function resolvePublicRebookingPath(record: PublicBookingAccessTokenRecord) {
  const accountSlug = record.publicBookingRequest.barberia.cuenta?.slug?.trim();
  return accountSlug ? `/turnos/${accountSlug}` : null;
}

function buildApprovedTurnoEndsAt(turno: NonNullable<PublicBookingAccessTokenRecord['publicBookingRequest']['approvedTurno']>) {
  const [hours, minutes] = turno.horaFin.split(':').map(Number);
  return new Date(Date.UTC(
    turno.fecha.getUTCFullYear(),
    turno.fecha.getUTCMonth(),
    turno.fecha.getUTCDate(),
    Number.isFinite(hours) ? hours : 0,
    Number.isFinite(minutes) ? minutes : 0,
    0,
    0,
  ));
}

function resolveApprovedTurnoPortalUnavailableReason(record: PublicBookingAccessTokenRecord, now = new Date()) {
  const approvedTurno = record.publicBookingRequest.approvedTurno;
  if (!approvedTurno) {
    return null;
  }

  if (approvedTurno.estado === 'CANCELADO') {
    return 'Este turno ya fue cancelado y no admite más acciones desde el portal.';
  }

  if (approvedTurno.estado === 'NO_ASISTIO') {
    return 'Este turno ya quedó cerrado y no admite más acciones desde el portal.';
  }

  if (approvedTurno.estado === 'ATENDIDO' || approvedTurno.estadoAtencion === 'ATENDIDO') {
    return 'Este turno ya fue atendido y no admite cambios desde el portal.';
  }

  if (approvedTurno.estado === 'EN_ATENCION' || approvedTurno.estadoAtencion === 'EN_ATENCION') {
    return 'Este turno ya está en atención y no admite cambios desde el portal.';
  }

  if (buildApprovedTurnoEndsAt(approvedTurno).getTime() <= now.getTime()) {
    return 'Este turno ya pasó y no admite cambios desde el portal.';
  }

  return null;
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

function resolvePortalBranding(record: PublicBookingAccessTokenRecord) {
  const accountBranding = record.publicBookingRequest.barberia.cuenta?.branding ?? null;
  const landing = record.publicBookingRequest.barberia.landingConfig;
  const businessName = accountBranding?.businessName?.trim()
    || record.publicBookingRequest.barberia.cuenta?.businessName?.trim()
    || landing?.title?.trim()
    || record.publicBookingRequest.barberia.nombre.trim();
  const subtitle = landing?.subtitle?.trim() || null;
  const primaryColor = normalizeBrandColor(landing?.primaryColor) ?? normalizeBrandColor(accountBranding?.primaryColor) ?? '#9a5a2b';
  const publicPhone = landing?.publicPhone?.trim() || accountBranding?.whatsappNumber?.trim() || null;
  const locationParts = [landing?.address?.trim(), landing?.city?.trim(), landing?.province?.trim()].filter(Boolean);

  return {
    businessName,
    logoUrl: accountBranding?.logoUrl?.trim() || null,
    primaryColor,
    subtitle,
    publicEmail: landing?.publicEmail?.trim() || null,
    publicPhone,
    publicSlug: landing?.slug?.trim() || null,
    publicAddress: locationParts.length > 0 ? locationParts.join(', ') : null,
  };
}

function resolveCustomerPortalActions(record: PublicBookingAccessTokenRecord) {
  const status = record.publicBookingRequest.status;
  const isClosed = status === 'REJECTED' || status === 'EXPIRED' || status === 'CANCELLED';
  const isPending = status === 'PENDING';
  const hasApprovedTurn = Boolean(record.publicBookingRequest.approvedTurnoId);
  const changeMode: CustomerPortalChangeMode = hasApprovedTurn ? 'CANCEL_AND_REBOOK' : 'REQUEST_CHANGE';
  const portalActionUnavailableReason = hasApprovedTurn ? resolveApprovedTurnoPortalUnavailableReason(record) : null;
  const cancelLabel = isPending && !hasApprovedTurn ? 'Cancelar solicitud' : 'Cancelar turno';

  return {
    canConfirm: !isClosed && !record.publicBookingRequest.customerConfirmedAt,
    canRequestChange: !isClosed && !record.publicBookingRequest.customerCancelledAt && !portalActionUnavailableReason,
    canCancel: !isClosed && !record.publicBookingRequest.customerCancelledAt && !portalActionUnavailableReason,
    confirmLabel: 'Confirmar que me sirve',
    cancelLabel,
    changeMode,
    rebookLabel: 'Reservar nuevo turno',
    rebookPath: resolvePublicRebookingPath(record),
    portalActionUnavailableReason,
  };
}

function serializeCustomerPortal(record: PublicBookingAccessTokenRecord) {
  const request = record.publicBookingRequest;
  const branding = resolvePortalBranding(record);
  const businessName = branding.businessName;
  const replyToEmail = branding.publicEmail;
  const whatsapp = resolveWhatsappContact(record);

  return {
    brand: {
      businessName,
      logoUrl: branding.logoUrl,
      primaryColor: branding.primaryColor,
      subtitle: branding.subtitle,
      publicSlug: branding.publicSlug,
      publicAddress: branding.publicAddress,
    },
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
      publicPhone: branding.publicPhone,
      publicAddress: branding.publicAddress,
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

  if ((action === 'request-change' || action === 'cancel') && record.publicBookingRequest.customerCancelledAt) {
    throw new PublicBookingCustomerPortalError('ACTION_NOT_ALLOWED', 'Esta solicitud ya no admite acciones desde el portal.', 409);
  }

  const portalActionUnavailableReason = resolveApprovedTurnoPortalUnavailableReason(record);
  if ((action === 'request-change' || action === 'cancel') && portalActionUnavailableReason) {
    throw new PublicBookingCustomerPortalError('ACTION_NOT_ALLOWED', portalActionUnavailableReason, 409);
  }

  if (action === 'confirm' && record.publicBookingRequest.customerConfirmedAt) {
    throw new PublicBookingCustomerPortalError('ACTION_NOT_ALLOWED', 'La solicitud ya fue confirmada desde este portal.', 409);
  }
}

async function cancelPublicBookingFromPortal(rawToken: string, mode: 'DIRECT_CANCEL' | 'CHANGE_AND_REBOOK') {
  const record = await prisma.$transaction(async (tx) => {
    const portalRecord = await requireActiveAccessToken(tx, rawToken);
    ensureActionAllowed(portalRecord, 'cancel');

    const shouldCancelApprovedTurn = Boolean(portalRecord.publicBookingRequest.approvedTurnoId);
    const cancelledAt = new Date();

    await tx.publicBookingRequest.update({
      where: { id: portalRecord.publicBookingRequest.id },
      data: {
        customerCancelledAt: cancelledAt,
        status: shouldCancelApprovedTurn || portalRecord.publicBookingRequest.status === 'PENDING'
          ? 'CANCELLED'
          : undefined,
      },
    });

    await touchAccessToken(tx, portalRecord.id);
    await notifyCustomerAction(tx, portalRecord, {
      title: shouldCancelApprovedTurn
        ? mode === 'CHANGE_AND_REBOOK'
          ? 'Cliente canceló el turno para reservar otro horario'
          : 'Cliente canceló un turno confirmado'
        : 'Cliente canceló la solicitud',
      message: shouldCancelApprovedTurn
        ? mode === 'CHANGE_AND_REBOOK'
          ? `${portalRecord.publicBookingRequest.customerName} canceló desde el portal público el turno confirmado para ${formatDateTime(portalRecord.publicBookingRequest.requestedStartsAt)} y seguirá con una nueva reserva desde la landing.`
          : `${portalRecord.publicBookingRequest.customerName} canceló desde el portal público el turno confirmado para ${formatDateTime(portalRecord.publicBookingRequest.requestedStartsAt)}.`
        : `${portalRecord.publicBookingRequest.customerName} canceló desde el portal público la solicitud para ${formatDateTime(portalRecord.publicBookingRequest.requestedStartsAt)}.`,
      severity: 'ACTION_REQUIRED',
      auditAction: shouldCancelApprovedTurn
        ? mode === 'CHANGE_AND_REBOOK'
          ? 'PUBLIC_BOOKING_REQUEST_CUSTOMER_CANCELLED_FOR_REBOOK'
          : 'PUBLIC_BOOKING_REQUEST_CUSTOMER_CANCELLED_APPROVED_TURNO'
        : 'PUBLIC_BOOKING_REQUEST_CUSTOMER_CANCELLED',
      metadata: {
        approvedTurnoId: portalRecord.publicBookingRequest.approvedTurnoId,
        requestStatusUpdatedToCancelled: shouldCancelApprovedTurn || portalRecord.publicBookingRequest.status === 'PENDING',
        mode,
      },
    });

    return portalRecord;
  });

  if (record.publicBookingRequest.approvedTurnoId) {
    const cancellationNote = mode === 'CHANGE_AND_REBOOK'
      ? `Cancelado por el cliente desde portal seguro para reservar un nuevo horario el ${formatDateTime(new Date())}.`
      : `Cancelado por el cliente desde portal seguro el ${formatDateTime(new Date())}.`;
    await cancelTurnoWithSideEffects({
      turnoId: record.publicBookingRequest.approvedTurnoId,
      barberiaId: record.publicBookingRequest.barberiaId,
      cuentaId: record.publicBookingRequest.barberia.cuenta?.id ?? null,
      requestedByUserId: null,
      observationNote: cancellationNote,
      auditAction: mode === 'CHANGE_AND_REBOOK'
        ? 'TURNO_CANCELLED_FROM_CUSTOMER_PORTAL_FOR_REBOOK'
        : 'TURNO_CANCELLED_FROM_CUSTOMER_PORTAL',
      auditMetadata: {
        publicBookingRequestId: record.publicBookingRequest.id,
        publicBookingAccessTokenId: record.id,
        mode,
      },
    });
  }

  return getPublicBookingCustomerPortal(rawToken);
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
  return `${resolveCustomerPortalOrigin(null)}${CUSTOMER_PORTAL_ROUTE}/${encodeURIComponent(rawToken)}`;
}

export function buildPublicBookingCustomerPortalUrlForSlug(rawToken: string, publicSlug?: string | null) {
  return `${resolveCustomerPortalOrigin(publicSlug?.trim() || null)}${CUSTOMER_PORTAL_ROUTE}/${encodeURIComponent(rawToken)}`;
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
  const request = await tx.publicBookingRequest.findUnique({
    where: { id: input.publicBookingRequestId },
    select: {
      barberiaId: true,
      barberia: {
        select: {
          landingConfig: {
            select: {
              slug: true,
            },
          },
        },
      },
    },
  });

  if (!request || request.barberiaId !== input.barberiaId) {
    throw new PublicBookingCustomerPortalError('NOT_FOUND', 'La reserva pública no está disponible para emitir acceso.', 404);
  }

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
    portalUrl: buildPublicBookingCustomerPortalUrlForSlug(rawToken, request.barberia.landingConfig?.slug ?? null),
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
    message?: string;
    requestedDate?: string | null;
    requestedTime?: string | null;
    confirmCancellation?: boolean;
  },
) {
  const currentRecord = await requireActiveAccessToken(prisma, rawToken);
  if (currentRecord.publicBookingRequest.approvedTurnoId) {
    if (!input.confirmCancellation) {
      throw new PublicBookingCustomerPortalError('INVALID_REQUEST', 'Confirmá la cancelación del turno actual para reservar uno nuevo.', 422);
    }

    return cancelPublicBookingFromPortal(rawToken, 'CHANGE_AND_REBOOK');
  }

  const message = input.message?.trim() ?? '';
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
        affectsApprovedTurno: false,
      },
    });
  });

  return getPublicBookingCustomerPortal(rawToken);
}

export async function cancelPublicBookingFromCustomerPortal(rawToken: string) {
  return cancelPublicBookingFromPortal(rawToken, 'DIRECT_CANCEL');
}