import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { normalizeWhatsappPhone } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { createTurnoPortalActionNotifications } from './notifications';
import { cancelTurnoWithSideEffects } from './turno-management.service';

const CUSTOMER_PORTAL_TOKEN_BYTES = 24;
const CUSTOMER_PORTAL_ROUTE = '/booking';

const publicBookingAccessTokenInclude = {
  turno: {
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
      cliente: {
        select: {
          id: true,
          nombre: true,
          apellido: true,
          telefono: true,
          email: true,
        },
      },
      barbero: {
        select: {
          id: true,
          nombre: true,
          apellido: true,
        },
      },
      servicio: {
        select: {
          id: true,
          nombre: true,
          duracionMinutos: true,
          precio: true,
        },
      },
    },
  },
} satisfies Prisma.PublicBookingAccessTokenInclude;

type PublicBookingAccessTokenRecord = Prisma.PublicBookingAccessTokenGetPayload<{
  include: typeof publicBookingAccessTokenInclude;
}>;

type PortalTurno = PublicBookingAccessTokenRecord['turno'];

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
  const accountSlug = record.turno.barberia.cuenta?.slug?.trim();
  return accountSlug ? `/turnos/${accountSlug}` : null;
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
  const portalActionUnavailableReason = resolveTurnoPortalUnavailableReason(record.turno);

  return {
    canConfirm: false,
    canRequestChange: !portalActionUnavailableReason,
    canCancel: !portalActionUnavailableReason,
    confirmLabel: 'Confirmar que me sirve',
    cancelLabel: 'Cancelar turno',
    changeMode: 'CANCEL_AND_REBOOK' as const,
    rebookLabel: 'Reservar nuevo turno',
    rebookPath: resolvePublicRebookingPath(record),
    portalActionUnavailableReason,
  };
}

function serializeCustomerPortal(record: PublicBookingAccessTokenRecord) {
  return serializeTurnoCustomerPortal(record, record.turno);
}

function resolveTurnoPortalUnavailableReason(turno: PortalTurno, now = new Date()) {
  if (turno.estado === 'CANCELADO') return 'Este turno ya fue cancelado y no admite más acciones desde el portal.';
  if (turno.estado === 'NO_ASISTIO') return 'Este turno ya quedó cerrado y no admite más acciones desde el portal.';
  if (turno.estado === 'ATENDIDO' || turno.estadoAtencion === 'ATENDIDO') return 'Este turno ya fue atendido y no admite cambios desde el portal.';
  if (turno.estado === 'EN_ATENCION' || turno.estadoAtencion === 'EN_ATENCION') return 'Este turno ya está en atención y no admite cambios desde el portal.';
  if (buildTurnoEndsAt(turno).getTime() <= now.getTime()) return 'Este turno ya pasó y no admite más acciones desde el portal.';
  return null;
}

function buildTurnoEndsAt(turno: Pick<PortalTurno, 'fecha' | 'horaFin'>) {
  const [hours, minutes] = turno.horaFin.split(':').map(Number);
  return new Date(Date.UTC(turno.fecha.getUTCFullYear(), turno.fecha.getUTCMonth(), turno.fecha.getUTCDate(), hours || 0, minutes || 0));
}

function serializeTurnoCustomerPortal(record: PublicBookingAccessTokenRecord, turno: PortalTurno) {
  const accountBranding = turno.barberia.cuenta?.branding ?? null;
  const landing = turno.barberia.landingConfig;
  const businessName = accountBranding?.businessName?.trim()
    || turno.barberia.cuenta?.businessName?.trim()
    || landing?.title?.trim()
    || turno.barberia.nombre.trim();
  const primaryColor = normalizeBrandColor(landing?.primaryColor) ?? normalizeBrandColor(accountBranding?.primaryColor) ?? '#9a5a2b';
  const publicEmail = landing?.publicEmail?.trim() || null;
  const rawWhatsapp = turno.sucursal.publicWhatsappPhone ?? landing?.bookingWhatsapp ?? landing?.whatsapp ?? turno.sucursal.telefono ?? landing?.publicPhone ?? null;
  const whatsappPhone = normalizeWhatsappPhone(rawWhatsapp);
  const startsAt = new Date(Date.UTC(turno.fecha.getUTCFullYear(), turno.fecha.getUTCMonth(), turno.fecha.getUTCDate(), ...turno.horaInicio.split(':').map(Number), 0));
  const locationParts = [landing?.address?.trim(), landing?.city?.trim(), landing?.province?.trim()].filter(Boolean);

  return {
    brand: {
      businessName,
      logoUrl: accountBranding?.logoUrl?.trim() || null,
      primaryColor,
      subtitle: landing?.subtitle?.trim() || null,
      publicSlug: landing?.slug?.trim() || null,
      publicAddress: locationParts.length > 0 ? locationParts.join(', ') : null,
    },
    booking: {
      turnoId: turno.id,
      status: turno.estado,
      customer: {
        name: `${turno.cliente.nombre} ${turno.cliente.apellido}`.trim(),
        phone: turno.cliente.telefono,
        email: turno.cliente.email,
      },
      branch: { id: turno.sucursal.id, name: turno.sucursal.nombre },
      service: {
        id: turno.servicio.id,
        name: turno.servicio.nombre,
        durationMinutes: turno.servicio.duracionMinutos,
        price: turno.servicio.precio,
      },
      professional: { id: turno.barbero.id, displayName: `${turno.barbero.nombre} ${turno.barbero.apellido}`.trim() },
      requestedSlot: {
        startsAt: startsAt.toISOString(),
        endsAt: buildTurnoEndsAt(turno).toISOString(),
        formatted: formatDateTime(startsAt),
      },
      approvedTurno: {
        id: turno.id,
        date: turno.fecha.toISOString(),
        dateLabel: formatDate(turno.fecha),
        horaInicio: turno.horaInicio,
        horaFin: turno.horaFin,
        estado: turno.estado,
        estadoAtencion: turno.estadoAtencion,
        estadoCobro: turno.estadoCobro,
      },
      customerActions: {
        confirmedAt: null,
        changeRequestedAt: null,
        changeRequestMessage: null,
        changeRequestedDatePreference: null,
        changeRequestedTimePreference: null,
        cancelledAt: turno.estado === 'CANCELADO' ? turno.updatedAt.toISOString() : null,
      },
    },
    contact: {
      businessName,
      replyToEmail: publicEmail,
      publicPhone: landing?.publicPhone?.trim() || accountBranding?.whatsappNumber?.trim() || null,
      publicAddress: locationParts.length > 0 ? locationParts.join(', ') : null,
      replyToLabel: resolveReplyToEmail({ publicEmail, businessName }),
      whatsappPhone,
      whatsappUrl: whatsappPhone ? `https://wa.me/${whatsappPhone}` : null,
      emailUrl: publicEmail ? `mailto:${encodeURIComponent(publicEmail)}?subject=${encodeURIComponent(`Consulta sobre mi turno en ${businessName}`)}` : null,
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
  if (action === 'confirm') {
    throw new PublicBookingCustomerPortalError('ACTION_NOT_ALLOWED', 'La aprobación del turno se gestiona desde la agenda del negocio.', 409);
  }

  const unavailableReason = resolveTurnoPortalUnavailableReason(record.turno);
  if (unavailableReason) {
    throw new PublicBookingCustomerPortalError('ACTION_NOT_ALLOWED', unavailableReason, 409);
  }
}

async function cancelPublicBookingFromPortal(rawToken: string, mode: 'DIRECT_CANCEL' | 'CHANGE_AND_REBOOK') {
  const record = await requireActiveAccessToken(prisma, rawToken);
  ensureActionAllowed(record, 'cancel');
  const turno = record.turno;
  const cancellationNote = mode === 'CHANGE_AND_REBOOK'
    ? `Cancelado por el cliente desde portal seguro para reservar un nuevo horario el ${formatDateTime(new Date())}.`
    : `Cancelado por el cliente desde portal seguro el ${formatDateTime(new Date())}.`;

  await cancelTurnoWithSideEffects({
    turnoId: turno.id,
    barberiaId: turno.barberiaId,
    cuentaId: turno.barberia.cuenta?.id ?? null,
    requestedByUserId: null,
    observationNote: cancellationNote,
    auditAction: mode === 'CHANGE_AND_REBOOK'
      ? 'TURNO_CANCELLED_FROM_CUSTOMER_PORTAL_FOR_REBOOK'
      : 'TURNO_CANCELLED_FROM_CUSTOMER_PORTAL',
    auditMetadata: { publicBookingAccessTokenId: record.id, mode },
  });

  await prisma.$transaction(async (tx) => {
    await touchAccessToken(tx, record.id);
    await createTurnoPortalActionNotifications(tx, {
      barberiaId: turno.barberiaId,
      cuentaId: turno.barberia.cuenta?.id ?? null,
      turnoId: turno.id,
      title: mode === 'CHANGE_AND_REBOOK' ? 'Cliente canceló el turno para reservar otro horario' : 'Cliente canceló un turno',
      message: `${turno.cliente.nombre} ${turno.cliente.apellido}`.trim() + ` canceló desde el portal público el turno para ${formatDateTime(new Date(Date.UTC(turno.fecha.getUTCFullYear(), turno.fecha.getUTCMonth(), turno.fecha.getUTCDate(), ...turno.horaInicio.split(':').map(Number), 0)))}.`,
    });
  });

  return getPublicBookingCustomerPortal(rawToken);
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
    turnoId: string;
    expiresAt?: Date | null;
    metadata?: Prisma.InputJsonValue;
  },
) {
  const target = await tx.turno.findUnique({
    where: { id: input.turnoId },
    select: {
      barberiaId: true,
      barberia: { select: { landingConfig: { select: { slug: true } } } },
    },
  });

  if (!target || target.barberiaId !== input.barberiaId) {
    throw new PublicBookingCustomerPortalError('NOT_FOUND', 'La reserva pública no está disponible para emitir acceso.', 404);
  }

  const rawToken = randomBytes(CUSTOMER_PORTAL_TOKEN_BYTES).toString('base64url');
  const tokenHash = hashPublicBookingAccessToken(rawToken);

  await tx.publicBookingAccessToken.create({
    data: {
      barberiaId: input.barberiaId,
      turnoId: input.turnoId,
      purpose: 'CUSTOMER_PORTAL',
      tokenHash,
      expiresAt: input.expiresAt ?? null,
      metadataJson: input.metadata === undefined ? undefined : input.metadata,
    },
  });

  return {
    rawToken,
    portalUrl: buildPublicBookingCustomerPortalUrlForSlug(rawToken, target.barberia.landingConfig?.slug ?? null),
    expiresAt: input.expiresAt ?? null,
  };
}

export async function getPublicBookingCustomerPortal(rawToken: string) {
  const record = await requireActiveAccessToken(prisma, rawToken);
  await touchAccessToken(prisma, record.id);
  return serializeCustomerPortal(record);
}

export async function confirmPublicBookingCustomerPortal(rawToken: string) {
  const record = await requireActiveAccessToken(prisma, rawToken);
  ensureActionAllowed(record, 'confirm');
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
  if (!input.confirmCancellation) {
    throw new PublicBookingCustomerPortalError('INVALID_REQUEST', 'Confirmá la cancelación del turno actual para reservar uno nuevo.', 422);
  }

  ensureActionAllowed(currentRecord, 'request-change');
  return cancelPublicBookingFromPortal(rawToken, 'CHANGE_AND_REBOOK');
}

export async function cancelPublicBookingFromCustomerPortal(rawToken: string) {
  return cancelPublicBookingFromPortal(rawToken, 'DIRECT_CANCEL');
}