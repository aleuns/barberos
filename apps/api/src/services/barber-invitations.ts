import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { env } from '../lib/env';
import { sendMail } from '../lib/mail';
import { normalizePhone } from '../lib/phone';
import { prisma } from '../lib/prisma';
import { resolveCommunicationProvider } from './communication-providers.service';
import { resolveProfessionalInvitationDefaultChannels, resolveWhatsAppRuntimeConfig } from './whatsapp-config.service';
import { createBarberAccess, getActiveBarberAccessForBarber } from './barber-access';

type DbClient = Prisma.TransactionClient | typeof prisma;

type InvitationErrorName =
  | 'BarberInvitationConflictError'
  | 'BarberInvitationNotFoundError'
  | 'BarberInvitationExpiredError'
  | 'BarberInvitationInvalidError'
  | 'BarberInvitationAuthRequiredError';

function buildInvitationError(name: InvitationErrorName, message: string) {
  const error = new Error(message);
  error.name = name;
  return error;
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function splitFullName(name: string) {
  const normalized = name.trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return { nombre: '', apellido: '' };
  }

  const parts = normalized.split(' ');
  if (parts.length === 1) {
    return { nombre: parts[0], apellido: '' };
  }

  return {
    nombre: parts.slice(0, -1).join(' '),
    apellido: parts.at(-1) ?? '',
  };
}

function createInvitationToken() {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  return { rawToken, tokenHash };
}

function hashInvitationToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function buildInvitationUrl(rawToken: string) {
  const invitationUrl = new URL(env.EMAIL_VERIFICATION_URL);
  invitationUrl.searchParams.set('token', rawToken);
  invitationUrl.searchParams.set('flow', 'professional-invitation');
  return invitationUrl.toString();
}

export function buildBarberInvitationUrl(rawToken: string) {
  return buildInvitationUrl(rawToken);
}

export type BarberInvitationDeliveryChannel = 'EMAIL' | 'WHATSAPP';

export type BarberInvitationChannelDeliveryResult = {
  channel: BarberInvitationDeliveryChannel;
  enabled: boolean;
  attempted: boolean;
  sent: boolean;
  recipient: string | null;
  sentAt: string | null;
  expiresAt: string;
  errorCode?: string;
  errorMessage?: string;
  externalMessageId?: string | null;
  testToken?: string;
};

export type BarberInvitationDeliveryResult = {
  sent: boolean;
  sentChannels: BarberInvitationDeliveryChannel[];
  failedChannels: BarberInvitationDeliveryChannel[];
  channels: BarberInvitationChannelDeliveryResult[];
};

export type BarberInvitationPreviewResolution = 'ACCEPT_DIRECTLY' | 'LOGIN_REQUIRED' | 'SIGNUP_REQUIRED';

export async function previewBarberInvitation(
  db: DbClient,
  input: {
    token: string;
    authenticatedUserId?: string | null;
  },
) {
  const invitation = await db.barberInvitation.findUnique({
    where: { tokenHash: hashInvitationToken(input.token) },
    include: {
      cuenta: {
        select: {
          businessName: true,
        },
      },
      barberia: {
        select: {
          nombre: true,
        },
      },
      barber: {
        select: {
          id: true,
          nombre: true,
          apellido: true,
          activo: true,
        },
      },
    },
  });

  if (!invitation) {
    throw buildInvitationError('BarberInvitationInvalidError', 'La invitación no es válida.');
  }

  if (invitation.status !== 'PENDING') {
    throw buildInvitationError('BarberInvitationInvalidError', 'La invitación ya no está disponible.');
  }

  if (invitation.expiresAt.getTime() < Date.now()) {
    await db.barberInvitation.update({
      where: { id: invitation.id },
      data: { status: 'EXPIRED' },
    });
    throw buildInvitationError('BarberInvitationExpiredError', 'La invitación venció.');
  }

  const activeAccess = await getActiveBarberAccessForBarber(db, { barberId: invitation.barberId });
  if (activeAccess) {
    throw buildInvitationError('BarberInvitationConflictError', 'El profesional ya tiene un acceso activo vinculado.');
  }

  const normalizedEmail = normalizeEmail(invitation.email);
  const existingUser = await db.usuario.findFirst({
    where: {
      email: {
        equals: normalizedEmail,
        mode: 'insensitive',
      },
    },
    select: {
      id: true,
    },
  });

  let authenticatedEmailMatches = false;
  if (input.authenticatedUserId) {
    const authenticatedUser = await db.usuario.findUnique({
      where: { id: input.authenticatedUserId },
      select: {
        email: true,
      },
    });

    authenticatedEmailMatches = Boolean(authenticatedUser && normalizeEmail(authenticatedUser.email) === normalizedEmail);
  }

  const resolution: BarberInvitationPreviewResolution = authenticatedEmailMatches
    ? 'ACCEPT_DIRECTLY'
    : existingUser
      ? 'LOGIN_REQUIRED'
      : 'SIGNUP_REQUIRED';

  return {
    invitationId: invitation.id,
    barberId: invitation.barberId,
    barberiaId: invitation.barberiaId,
    businessName: invitation.cuenta?.businessName ?? invitation.barberia.nombre,
    barberName: `${invitation.barber.nombre} ${invitation.barber.apellido}`.trim(),
    email: normalizedEmail,
    expiresAt: invitation.expiresAt.toISOString(),
    resolution,
    hasExistingUser: Boolean(existingUser),
    hasAuthenticatedSession: Boolean(input.authenticatedUserId),
    authenticatedEmailMatches,
  };
}

async function recordProfessionalInvitationAudit(db: DbClient, input: {
  actorUserId?: string | null;
  action: string;
  entityId?: string | null;
  metadataJson?: Prisma.InputJsonValue | null;
}) {
  await db.technicalAuditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: 'PROFESSIONAL_INVITATION',
      entityId: input.entityId ?? null,
      metadataJson: input.metadataJson ?? Prisma.JsonNull,
    },
  });
}

async function ensureBarberMembership(db: DbClient, input: { userId: string; barberiaId: string }) {
  const membership = await db.usuarioBarberia.findUnique({
    where: {
      usuarioId_barberiaId: {
        usuarioId: input.userId,
        barberiaId: input.barberiaId,
      },
    },
    select: {
      id: true,
      rol: true,
      activo: true,
    },
  });

  if (membership && membership.rol !== 'BARBERO') {
    throw buildInvitationError('BarberInvitationConflictError', 'El usuario ya pertenece a la barbería activa con otro rol.');
  }

  if (!membership) {
    await db.usuarioBarberia.create({
      data: {
        usuarioId: input.userId,
        barberiaId: input.barberiaId,
        rol: 'BARBERO',
        activo: true,
      },
    });
    return;
  }

  if (!membership.activo) {
    await db.usuarioBarberia.update({
      where: { id: membership.id },
      data: { activo: true },
    });
  }
}

async function getLatestInvitationForBarber(db: DbClient, input: { barberId: string }) {
  return db.barberInvitation.findFirst({
    where: { barberId: input.barberId },
    orderBy: [{ createdAt: 'desc' }],
  });
}

export async function getPendingInvitationForBarber(db: DbClient, input: { barberId: string }) {
  return db.barberInvitation.findFirst({
    where: {
      barberId: input.barberId,
      status: 'PENDING',
    },
    orderBy: [{ createdAt: 'desc' }],
  });
}

async function expireInvitationIfNeeded(db: DbClient, invitation: {
  id: string;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
  expiresAt: Date;
}) {
  if (invitation.status !== 'PENDING' || invitation.expiresAt.getTime() >= Date.now()) {
    return invitation;
  }

  return db.barberInvitation.update({
    where: { id: invitation.id },
    data: {
      status: 'EXPIRED',
    },
  });
}

export async function deliverBarberInvitationEmail(input: {
  email: string;
  nombre: string;
  rawToken: string;
  expiresAt: Date;
}) {
  const invitationUrl = buildInvitationUrl(input.rawToken);

  try {
    await sendMail({
      to: input.email,
      subject: 'Invitación para acceder como profesional en Barberia Manager',
      text: [
        `Hola ${input.nombre},`,
        '',
        'Te invitaron a acceder como profesional en Barberia Manager.',
        `Aceptá tu invitación desde este enlace: ${invitationUrl}`,
        '',
        `Este enlace vence el ${input.expiresAt.toISOString()}.`,
      ].join('\n'),
      html: `<p>Hola ${input.nombre},</p><p>Te invitaron a acceder como profesional en Barberia Manager.</p><p><a href="${invitationUrl}">Aceptar invitación</a></p><p>Este enlace vence el ${input.expiresAt.toISOString()}.</p>`,
    });

    return {
      channel: 'EMAIL' as const,
      enabled: true,
      attempted: true,
      sent: true,
      recipient: input.email,
      sentAt: new Date().toISOString(),
      expiresAt: input.expiresAt.toISOString(),
      ...(env.APP_ENV === 'test' || process.env.NODE_ENV === 'test'
        ? { testToken: input.rawToken }
        : {}),
    };
  } catch (error) {
    return {
      channel: 'EMAIL' as const,
      enabled: true,
      attempted: true,
      sent: false,
      recipient: input.email,
      sentAt: null,
      expiresAt: input.expiresAt.toISOString(),
      errorCode: error instanceof Error ? error.name : 'UNKNOWN_ERROR',
      errorMessage: error instanceof Error ? error.message : 'No se pudo enviar la invitación.',
      ...(env.APP_ENV === 'test' || process.env.NODE_ENV === 'test'
        ? { testToken: input.rawToken }
        : {}),
    };
  }
}

export async function deliverBarberInvitationWhatsApp(input: {
  phone: string | null | undefined;
  nombre: string;
  rawToken: string;
  expiresAt: Date;
  requestedByUserId?: string | null;
  barberoId?: string | null;
  cuentaId?: string | null;
  barberiaId?: string | null;
  sucursalId?: string | null;
}) {
  const recipient = normalizePhone(input.phone);
  const expiresAt = input.expiresAt.toISOString();

  if (!recipient) {
    return {
      channel: 'WHATSAPP' as const,
      enabled: true,
      attempted: false,
      sent: false,
      recipient: null,
      sentAt: null,
      expiresAt,
      errorCode: 'MISSING_PHONE',
      errorMessage: 'El profesional no tiene un teléfono válido para WhatsApp.',
      ...(env.APP_ENV === 'test' || process.env.NODE_ENV === 'test'
        ? { testToken: input.rawToken }
        : {}),
    };
  }

  const invitationUrl = buildInvitationUrl(input.rawToken);
  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'META_CLOUD' });

  try {
    const result = await provider.sendTextMessage({
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      to: recipient,
      text: [
        `Hola ${input.nombre},`,
        '',
        'Te invitaron a acceder como profesional en Barberia Manager.',
        `Aceptá tu invitación desde este enlace: ${invitationUrl}`,
        '',
        `Este enlace vence el ${expiresAt}.`,
      ].join('\n'),
      actorKind: 'OWNER',
      requestedByUserId: input.requestedByUserId ?? null,
      participantUserId: null,
      barberoId: input.barberoId ?? null,
      cuentaId: input.cuentaId ?? null,
      barberiaId: input.barberiaId ?? null,
      sucursalId: input.sucursalId ?? null,
      metadata: {
        source: 'professional_invitation',
        expiresAt,
      },
    });

    return {
      channel: 'WHATSAPP' as const,
      enabled: true,
      attempted: true,
      sent: result.accepted,
      recipient,
      sentAt: result.accepted ? new Date().toISOString() : null,
      expiresAt,
      externalMessageId: result.externalMessageId,
      ...(env.APP_ENV === 'test' || process.env.NODE_ENV === 'test'
        ? { testToken: input.rawToken }
        : {}),
    };
  } catch (error) {
    return {
      channel: 'WHATSAPP' as const,
      enabled: true,
      attempted: true,
      sent: false,
      recipient,
      sentAt: null,
      expiresAt,
      errorCode: error instanceof Error ? error.name : 'UNKNOWN_ERROR',
      errorMessage: error instanceof Error ? error.message : 'No se pudo enviar la invitación por WhatsApp.',
      ...(env.APP_ENV === 'test' || process.env.NODE_ENV === 'test'
        ? { testToken: input.rawToken }
        : {}),
    };
  }
}

function buildDisabledChannelResult(input: {
  channel: BarberInvitationDeliveryChannel;
  recipient: string | null;
  expiresAt: Date;
  rawToken: string;
  errorCode: string;
  errorMessage: string;
}): BarberInvitationChannelDeliveryResult {
  return {
    channel: input.channel,
    enabled: false,
    attempted: false,
    sent: false,
    recipient: input.recipient,
    sentAt: null,
    expiresAt: input.expiresAt.toISOString(),
    errorCode: input.errorCode,
    errorMessage: input.errorMessage,
    ...(env.APP_ENV === 'test' || process.env.NODE_ENV === 'test'
      ? { testToken: input.rawToken }
      : {}),
  };
}

export async function deliverBarberInvitation(input: {
  invitationId: string;
  rawToken: string;
  expiresAt: Date;
  nombre: string;
  email: string;
  phone?: string | null;
  requestedChannels?: BarberInvitationDeliveryChannel[] | null;
  requestedByUserId?: string | null;
  actorUserId?: string | null;
  barberoId?: string | null;
  cuentaId?: string | null;
  barberiaId?: string | null;
  sucursalId?: string | null;
}) : Promise<BarberInvitationDeliveryResult> {
  const config = await resolveWhatsAppRuntimeConfig();
  const requestedChannels: BarberInvitationDeliveryChannel[] = input.requestedChannels && input.requestedChannels.length > 0
    ? [...new Set(input.requestedChannels)]
    : [...resolveProfessionalInvitationDefaultChannels(config.capabilities.professionalInvitations.defaultChannelMode)];
  const results: BarberInvitationChannelDeliveryResult[] = [];

  for (const channel of requestedChannels) {
    if (channel === 'EMAIL') {
      if (!config.capabilities.professionalInvitations.emailEnabled) {
        results.push(buildDisabledChannelResult({
          channel,
          recipient: input.email,
          expiresAt: input.expiresAt,
          rawToken: input.rawToken,
          errorCode: 'CHANNEL_DISABLED',
          errorMessage: 'El envío por correo electrónico está deshabilitado para invitaciones profesionales.',
        }));
        continue;
      }

      results.push(await deliverBarberInvitationEmail({
        email: input.email,
        nombre: input.nombre,
        rawToken: input.rawToken,
        expiresAt: input.expiresAt,
      }));
      continue;
    }

    if (!config.capabilities.professionalInvitations.whatsappEnabled) {
      results.push(buildDisabledChannelResult({
        channel,
        recipient: normalizePhone(input.phone),
        expiresAt: input.expiresAt,
        rawToken: input.rawToken,
        errorCode: 'CHANNEL_DISABLED',
        errorMessage: 'El envío por WhatsApp está deshabilitado para invitaciones profesionales.',
      }));
      continue;
    }

    results.push(await deliverBarberInvitationWhatsApp({
      phone: input.phone,
      nombre: input.nombre,
      rawToken: input.rawToken,
      expiresAt: input.expiresAt,
      requestedByUserId: input.requestedByUserId ?? null,
      barberoId: input.barberoId ?? null,
      cuentaId: input.cuentaId ?? null,
      barberiaId: input.barberiaId ?? null,
      sucursalId: input.sucursalId ?? null,
    }));
  }

  await recordProfessionalInvitationAudit(prisma, {
    actorUserId: input.actorUserId ?? input.requestedByUserId ?? null,
    action: 'PROFESSIONAL_INVITATION_DELIVERY_REQUESTED',
    entityId: input.invitationId,
    metadataJson: {
      invitationId: input.invitationId,
      barberoId: input.barberoId ?? null,
      barberiaId: input.barberiaId ?? null,
      cuentaId: input.cuentaId ?? null,
      requestedChannels,
      results,
    },
  });

  return {
    sent: results.some((result) => result.sent),
    sentChannels: results.filter((result) => result.sent).map((result) => result.channel),
    failedChannels: results.filter((result) => !result.sent).map((result) => result.channel),
    channels: results,
  };
}

export async function createBarberInvitation(
  db: DbClient,
  input: {
    cuentaId?: string | null;
    barberiaId: string;
    sucursalId?: string | null;
    barberId: string;
    email: string;
    invitedByUserId: string;
    actorUserId?: string | null;
    ttlMs?: number;
  },
) {
  const normalizedEmail = normalizeEmail(input.email);
  const activeAccess = await getActiveBarberAccessForBarber(db, { barberId: input.barberId });
  if (activeAccess) {
    throw buildInvitationError('BarberInvitationConflictError', 'El profesional ya tiene un acceso activo vinculado.');
  }

  const existingPending = await getPendingInvitationForBarber(db, { barberId: input.barberId });
  if (existingPending) {
    const pending = await expireInvitationIfNeeded(db, existingPending);
    if (pending.status === 'PENDING') {
      throw buildInvitationError('BarberInvitationConflictError', 'Ya existe una invitación pendiente para este profesional.');
    }
  }

  const { rawToken, tokenHash } = createInvitationToken();
  const expiresAt = new Date(Date.now() + (input.ttlMs ?? (24 * 60 * 60 * 1000)));
  const invitation = await db.barberInvitation.create({
    data: {
      cuentaId: input.cuentaId ?? null,
      barberiaId: input.barberiaId,
      sucursalId: input.sucursalId ?? null,
      barberId: input.barberId,
      email: normalizedEmail,
      tokenHash,
      invitedByUserId: input.invitedByUserId,
      expiresAt,
      lastSentAt: new Date(),
    },
  });

  await recordProfessionalInvitationAudit(db, {
    actorUserId: input.actorUserId ?? input.invitedByUserId,
    action: 'PROFESSIONAL_INVITATION_CREATED',
    entityId: invitation.id,
    metadataJson: {
      barberId: input.barberId,
      barberiaId: input.barberiaId,
      cuentaId: input.cuentaId ?? null,
      email: normalizedEmail,
    },
  });

  return {
    invitation,
    rawToken,
  };
}

export async function resendBarberInvitation(
  db: DbClient,
  input: {
    barberId: string;
    actorUserId: string;
    email?: string;
    ttlMs?: number;
  },
) {
  const current = await getLatestInvitationForBarber(db, { barberId: input.barberId });
  if (!current) {
    throw buildInvitationError('BarberInvitationNotFoundError', 'No existe una invitación previa para este profesional.');
  }

  const activeAccess = await getActiveBarberAccessForBarber(db, { barberId: input.barberId });
  if (activeAccess) {
    throw buildInvitationError('BarberInvitationConflictError', 'El profesional ya tiene un acceso activo vinculado.');
  }

  const invitationEmail = input.email ? normalizeEmail(input.email) : current.email;

  const { rawToken, tokenHash } = createInvitationToken();
  const expiresAt = new Date(Date.now() + (input.ttlMs ?? (24 * 60 * 60 * 1000)));
  const invitation = await db.barberInvitation.create({
    data: {
      cuentaId: current.cuentaId,
      barberiaId: current.barberiaId,
      sucursalId: current.sucursalId,
      barberId: current.barberId,
      email: invitationEmail,
      tokenHash,
      invitedByUserId: input.actorUserId,
      expiresAt,
      lastSentAt: new Date(),
    },
  });

  if (current.status === 'PENDING') {
    await db.barberInvitation.update({
      where: { id: current.id },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
        revokeReason: 'SUPERSEDED',
        supersededByInvitationId: invitation.id,
      },
    });
  }

  await recordProfessionalInvitationAudit(db, {
    actorUserId: input.actorUserId,
    action: 'PROFESSIONAL_INVITATION_RESENT',
    entityId: invitation.id,
    metadataJson: {
      barberId: current.barberId,
      barberiaId: current.barberiaId,
      cuentaId: current.cuentaId,
      email: invitationEmail,
      supersedesInvitationId: current.id,
    },
  });

  return {
    invitation,
    rawToken,
  };
}

export async function revokeBarberInvitation(
  db: DbClient,
  input: {
    barberId: string;
    actorUserId: string;
    revokeReason?: string | null;
  },
) {
  const existingPending = await getPendingInvitationForBarber(db, { barberId: input.barberId });
  if (!existingPending) {
    throw buildInvitationError('BarberInvitationNotFoundError', 'No existe una invitación pendiente para este profesional.');
  }

  const invitation = await db.barberInvitation.update({
    where: { id: existingPending.id },
    data: {
      status: 'REVOKED',
      revokedAt: new Date(),
      revokeReason: input.revokeReason ?? 'MANUAL_REVOKE',
    },
  });

  await recordProfessionalInvitationAudit(db, {
    actorUserId: input.actorUserId,
    action: 'PROFESSIONAL_INVITATION_REVOKED',
    entityId: invitation.id,
    metadataJson: {
      barberId: invitation.barberId,
      barberiaId: invitation.barberiaId,
      cuentaId: invitation.cuentaId,
      email: invitation.email,
      reason: invitation.revokeReason,
    },
  });

  return invitation;
}

export async function acceptBarberInvitation(
  db: DbClient,
  input: {
    token: string;
    authenticatedUserId?: string | null;
    name?: string | null;
    password?: string | null;
  },
) {
  const invitation = await db.barberInvitation.findUnique({
    where: { tokenHash: hashInvitationToken(input.token) },
    include: {
      barber: {
        select: {
          id: true,
          nombre: true,
          apellido: true,
          activo: true,
        },
      },
    },
  });

  if (!invitation) {
    throw buildInvitationError('BarberInvitationInvalidError', 'La invitación no es válida.');
  }

  const normalizedEmail = normalizeEmail(invitation.email);
  if (invitation.status !== 'PENDING') {
    throw buildInvitationError('BarberInvitationInvalidError', 'La invitación ya no está disponible.');
  }

  if (invitation.expiresAt.getTime() < Date.now()) {
    await db.barberInvitation.update({
      where: { id: invitation.id },
      data: { status: 'EXPIRED' },
    });
    throw buildInvitationError('BarberInvitationExpiredError', 'La invitación venció.');
  }

  const activeAccess = await getActiveBarberAccessForBarber(db, { barberId: invitation.barberId });
  if (activeAccess) {
    throw buildInvitationError('BarberInvitationConflictError', 'El profesional ya tiene un acceso activo vinculado.');
  }

  let acceptedUserId: string;
  let userCreated = false;

  if (input.authenticatedUserId) {
    const authenticatedUser = await db.usuario.findUnique({
      where: { id: input.authenticatedUserId },
      select: {
        id: true,
        email: true,
      },
    });

    if (!authenticatedUser || normalizeEmail(authenticatedUser.email) !== normalizedEmail) {
      throw buildInvitationError('BarberInvitationConflictError', 'La invitación sólo puede aceptarse con un usuario autenticado del mismo email.');
    }

    acceptedUserId = authenticatedUser.id;
  } else {
    const existingUser = await db.usuario.findFirst({
      where: {
        email: {
          equals: normalizedEmail,
          mode: 'insensitive',
        },
      },
      select: { id: true },
    });

    if (existingUser) {
      throw buildInvitationError('BarberInvitationAuthRequiredError', 'Ya existe un usuario con este email. Iniciá sesión para aceptar la invitación.');
    }

    const password = input.password?.trim() ?? '';
    if (password.length < 8) {
      throw buildInvitationError('BarberInvitationConflictError', 'Debes indicar una contraseña válida para aceptar la invitación.');
    }

    const createdUser = await db.usuario.create({
      data: {
        nombre: invitation.barber.nombre.trim() || 'Profesional',
        apellido: invitation.barber.apellido.trim() || '',
        email: normalizedEmail,
        passwordHash: await bcrypt.hash(password, 10),
        platformRole: 'USER',
        emailVerifiedAt: new Date(),
      },
      select: { id: true },
    });

    acceptedUserId = createdUser.id;
    userCreated = true;
  }

  await ensureBarberMembership(db, {
    userId: acceptedUserId,
    barberiaId: invitation.barberiaId,
  });

  const access = await createBarberAccess(db, {
    cuentaId: invitation.cuentaId,
    barberiaId: invitation.barberiaId,
    sucursalId: invitation.sucursalId,
    barberId: invitation.barberId,
    userId: acceptedUserId,
    source: 'INVITATION',
    invitedEmail: invitation.email,
    invitedByUserId: invitation.invitedByUserId,
    invitationId: invitation.id,
    activatedAt: new Date(),
    actorUserId: acceptedUserId,
  });

  const acceptedInvitation = await db.barberInvitation.update({
    where: { id: invitation.id },
    data: {
      status: 'ACCEPTED',
      acceptedAt: new Date(),
      acceptedByUserId: acceptedUserId,
    },
  });

  await recordProfessionalInvitationAudit(db, {
    actorUserId: acceptedUserId,
    action: 'PROFESSIONAL_INVITATION_ACCEPTED',
    entityId: acceptedInvitation.id,
    metadataJson: {
      barberId: acceptedInvitation.barberId,
      barberiaId: acceptedInvitation.barberiaId,
      cuentaId: acceptedInvitation.cuentaId,
      email: acceptedInvitation.email,
      acceptedByUserId: acceptedUserId,
      accessId: access.id,
      userCreated,
    },
  });

  return {
    invitation: acceptedInvitation,
    access,
    userId: acceptedUserId,
    userCreated,
  };
}