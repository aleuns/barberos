import { Prisma } from '@prisma/client';
import { normalizeWhatsappPhone } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { resolveCommunicationProvider } from './communication-providers.service';
import { issuePublicBookingCustomerPortalToken } from './public-booking-access';
import { secretService } from './secret.service';
import { buildWhatsAppChannelSecretEnvironment, getTenantAccountWhatsAppChannel, updateAccountWhatsAppChannelLastError } from './whatsapp-channel.service';
import { whatsappSecretKeys } from './whatsapp-config.service';

type AppointmentConfirmationInput = {
  turnoId: string;
  barberiaId: string;
  cuentaId: string | null;
  requestedByUserId?: string | null;
};

type AppointmentReminder24hInput = AppointmentConfirmationInput & {
  now?: Date;
};

type AppointmentRescheduledStateInput = {
  fecha: Date;
  horaInicio: string;
  barberoId: string;
  servicioId: string;
  sucursalId: string;
};

type AppointmentRescheduledInput = AppointmentConfirmationInput & {
  previousState: AppointmentRescheduledStateInput;
};

type AppointmentReminder24hSweepInput = {
  now?: Date;
  requestedByUserId?: string | null;
  limit?: number;
};

type AppointmentNotificationTurno = Prisma.TurnoGetPayload<{
  include: {
    cliente: true;
    barbero: true;
    servicio: true;
    barberia: {
      select: {
        nombre: true;
        cuentaId: true;
        cuenta: {
          select: {
            businessName: true;
          };
        };
      };
    };
    approvedPublicBookingRequest: {
      select: {
        id: true;
        customerName: true;
      };
    };
  };
}>;

type AppointmentConfirmationSuccessAudit = {
  id: string;
  createdAt: Date;
  providerMessageId: string;
};

type AppointmentNotificationResult = {
  sent: boolean;
  skipped: boolean;
  reason: string | null;
  channelId: string | null;
  providerMessageId: string | null;
  usedPlatformFallback: false;
  portalUrlIncluded: boolean;
};

function formatAppointmentDate(value: Date) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(value);
}

function resolveClientName(turno: AppointmentNotificationTurno) {
  const publicName = turno.approvedPublicBookingRequest?.customerName?.trim();
  if (publicName) {
    return publicName;
  }

  return `${turno.cliente.nombre} ${turno.cliente.apellido}`.trim();
}

function readAuditStringMetadata(metadataJson: Prisma.JsonValue | null | undefined, key: string) {
  if (!metadataJson || typeof metadataJson !== 'object' || Array.isArray(metadataJson)) {
    return null;
  }

  const value = (metadataJson as Record<string, unknown>)[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

async function findSuccessfulAppointmentConfirmationAudit(turnoId: string): Promise<AppointmentConfirmationSuccessAudit | null> {
  const audits = await prisma.technicalAuditLog.findMany({
    where: {
      action: 'WHATSAPP_APPOINTMENT_CONFIRMATION_SENT',
      entityType: 'Turno',
      entityId: turnoId,
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true,
      createdAt: true,
      metadataJson: true,
    },
  });

  for (const audit of audits) {
    const providerMessageId = readAuditStringMetadata(audit.metadataJson, 'providerMessageId');
    if (providerMessageId) {
      return {
        id: audit.id,
        createdAt: audit.createdAt,
        providerMessageId,
      };
    }
  }

  return null;
}

async function findSuccessfulAppointmentReminder24hAudit(turnoId: string): Promise<AppointmentConfirmationSuccessAudit | null> {
  const audits = await prisma.technicalAuditLog.findMany({
    where: {
      action: 'WHATSAPP_APPOINTMENT_REMINDER_24H_SENT',
      entityType: 'Turno',
      entityId: turnoId,
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true,
      createdAt: true,
      metadataJson: true,
    },
  });

  for (const audit of audits) {
    const providerMessageId = readAuditStringMetadata(audit.metadataJson, 'providerMessageId');
    if (providerMessageId) {
      return {
        id: audit.id,
        createdAt: audit.createdAt,
        providerMessageId,
      };
    }
  }

  return null;
}

async function findSuccessfulAppointmentCancelledAudit(turnoId: string): Promise<AppointmentConfirmationSuccessAudit | null> {
  const audits = await prisma.technicalAuditLog.findMany({
    where: {
      action: 'WHATSAPP_APPOINTMENT_CANCELLED_SENT',
      entityType: 'Turno',
      entityId: turnoId,
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true,
      createdAt: true,
      metadataJson: true,
    },
  });

  for (const audit of audits) {
    const providerMessageId = readAuditStringMetadata(audit.metadataJson, 'providerMessageId');
    if (providerMessageId) {
      return {
        id: audit.id,
        createdAt: audit.createdAt,
        providerMessageId,
      };
    }
  }

  return null;
}

async function findSuccessfulAppointmentRescheduledAudit(turnoId: string, eventKey: string): Promise<AppointmentConfirmationSuccessAudit | null> {
  const audits = await prisma.technicalAuditLog.findMany({
    where: {
      action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_SENT',
      entityType: 'Turno',
      entityId: turnoId,
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true,
      createdAt: true,
      metadataJson: true,
    },
  });

  for (const audit of audits) {
    const providerMessageId = readAuditStringMetadata(audit.metadataJson, 'providerMessageId');
    const previousEventKey = readAuditStringMetadata(audit.metadataJson, 'eventKey');
    if (providerMessageId && previousEventKey === eventKey) {
      return {
        id: audit.id,
        createdAt: audit.createdAt,
        providerMessageId,
      };
    }
  }

  return null;
}

async function loadTurnoForNotification(input: AppointmentConfirmationInput) {
  return prisma.turno.findFirst({
    where: {
      id: input.turnoId,
      barberiaId: input.barberiaId,
    },
    include: {
      cliente: true,
      barbero: true,
      servicio: true,
      barberia: {
        select: {
          nombre: true,
          cuentaId: true,
          cuenta: {
            select: {
              businessName: true,
            },
          },
        },
      },
      approvedPublicBookingRequest: {
        select: {
          id: true,
          customerName: true,
        },
      },
    },
  });
}

function buildTurnoStartAt(turno: Pick<AppointmentNotificationTurno, 'fecha' | 'horaInicio'>) {
  const [hours, minutes] = turno.horaInicio.split(':').map(Number);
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

function isTurnoWithinReminder24hWindow(turno: Pick<AppointmentNotificationTurno, 'fecha' | 'horaInicio'>, now: Date) {
  const turnoStartAt = buildTurnoStartAt(turno).getTime();
  const windowStartAt = now.getTime() + (23 * 60 * 60 * 1000);
  const windowEndAt = now.getTime() + (25 * 60 * 60 * 1000);
  return turnoStartAt >= windowStartAt && turnoStartAt <= windowEndAt;
}

function buildReminderWindowDateBounds(now: Date) {
  const windowStart = new Date(now.getTime() + (23 * 60 * 60 * 1000));
  const windowEnd = new Date(now.getTime() + (25 * 60 * 60 * 1000));

  const startDay = new Date(Date.UTC(
    windowStart.getUTCFullYear(),
    windowStart.getUTCMonth(),
    windowStart.getUTCDate(),
    0,
    0,
    0,
    0,
  ));
  const endExclusive = new Date(Date.UTC(
    windowEnd.getUTCFullYear(),
    windowEnd.getUTCMonth(),
    windowEnd.getUTCDate() + 1,
    0,
    0,
    0,
    0,
  ));

  return {
    windowStart,
    windowEnd,
    startDay,
    endExclusive,
  };
}

async function issuePortalUrlIfApplicable(turno: AppointmentNotificationTurno) {
  if (!turno.approvedPublicBookingRequest?.id) {
    return null;
  }

  const issued = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
    barberiaId: turno.barberiaId,
    publicBookingRequestId: turno.approvedPublicBookingRequest!.id,
    metadata: {
      source: 'appointment_confirmed',
      turnoId: turno.id,
    },
  }));

  return issued.portalUrl;
}

function buildAppointmentConfirmedMessage(turno: AppointmentNotificationTurno, portalUrl: string | null) {
  const clientName = resolveClientName(turno);
  const salonName = turno.barberia.cuenta?.businessName?.trim() || turno.barberia.nombre.trim();
  const professionalName = `${turno.barbero.nombre} ${turno.barbero.apellido}`.trim();
  const formattedDate = formatAppointmentDate(turno.fecha);

  const lines = [
    `Hola ${clientName}, confirmamos tu turno en ${salonName}.`,
    `Fecha: ${formattedDate}.`,
    `Horario: ${turno.horaInicio}.`,
    `Profesional: ${professionalName}.`,
    `Servicio: ${turno.servicio.nombre}.`,
    portalUrl
      ? `Gestioná cambios desde este enlace seguro: ${portalUrl}`
      : 'Si necesitás hacer cambios, comunicate con el salón.',
  ];

  return lines.join(' ');
}

function buildAppointmentReminder24hMessage(turno: AppointmentNotificationTurno, portalUrl: string | null) {
  const clientName = resolveClientName(turno);
  const salonName = turno.barberia.cuenta?.businessName?.trim() || turno.barberia.nombre.trim();
  const formattedDate = formatAppointmentDate(turno.fecha);

  const lines = [
    `Hola ${clientName}, te recordamos tu turno en ${salonName} para mañana ${formattedDate} a las ${turno.horaInicio}.`,
    portalUrl
      ? `Gestioná cambios desde este enlace seguro: ${portalUrl}`
      : 'Si necesitás hacer cambios, comunicate con el salón.',
  ];

  return lines.join(' ');
}

function buildAppointmentCancelledMessage(turno: AppointmentNotificationTurno) {
  const clientName = resolveClientName(turno);

  return `Hola ${clientName}, tu turno fue cancelado.`;
}

function buildAppointmentRescheduledEventKey(input: AppointmentRescheduledStateInput) {
  return [
    input.fecha.toISOString().slice(0, 10),
    input.horaInicio,
    input.barberoId,
    input.servicioId,
    input.sucursalId,
  ].join('|');
}

function buildAppointmentRescheduledMessage(turno: AppointmentNotificationTurno, portalUrl: string | null) {
  const clientName = resolveClientName(turno);
  const salonName = turno.barberia.cuenta?.businessName?.trim() || turno.barberia.nombre.trim();
  const formattedDate = formatAppointmentDate(turno.fecha);
  const professionalName = `${turno.barbero.nombre} ${turno.barbero.apellido}`.trim();

  const lines = [
    `Hola ${clientName}, tu turno en ${salonName} fue reprogramado para el ${formattedDate} a las ${turno.horaInicio}.`,
    `Profesional: ${professionalName}.`,
    `Servicio: ${turno.servicio.nombre}.`,
    portalUrl
      ? `Si necesitás hacer cambios, usá este enlace seguro: ${portalUrl}`
      : 'Si necesitás hacer cambios, comunicate con el salón.',
  ];

  return lines.join(' ');
}

function buildSkippedAppointmentNotificationResult(
  reason: string,
  channelId: string | null = null,
  providerMessageId: string | null = null,
): AppointmentNotificationResult {
  return {
    sent: false,
    skipped: true,
    reason,
    channelId,
    providerMessageId,
    usedPlatformFallback: false,
    portalUrlIncluded: false,
  };
}

async function createAppointmentAuditLog(input: {
  requestedByUserId?: string | null;
  action: string;
  turnoId: string;
  metadataJson: Prisma.InputJsonValue;
}) {
  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.requestedByUserId ?? null,
      action: input.action,
      entityType: 'Turno',
      entityId: input.turnoId,
      metadataJson: input.metadataJson,
    },
  });
}

export async function sendAppointmentConfirmedWhatsApp(input: AppointmentConfirmationInput) {
  const turno = await loadTurnoForNotification(input);
  if (!turno || turno.estado !== 'CONFIRMADO') {
    return {
      sent: false,
      skipped: true,
      reason: 'TURNO_NOT_CONFIRMED' as const,
      channelId: null,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const existingSuccess = await findSuccessfulAppointmentConfirmationAudit(turno.id);
  if (existingSuccess) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'APPOINTMENT_CONFIRMATION_ALREADY_SENT',
        previousAuditLogId: existingSuccess.id,
        previousProviderMessageId: existingSuccess.providerMessageId,
        previousSentAt: existingSuccess.createdAt.toISOString(),
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'APPOINTMENT_CONFIRMATION_ALREADY_SENT' as const,
      channelId: null,
      providerMessageId: existingSuccess.providerMessageId,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const accountId = input.cuentaId ?? turno.barberia.cuentaId ?? null;
  if (!accountId) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'ACCOUNT_ID_MISSING',
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'ACCOUNT_ID_MISSING' as const,
      channelId: null,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const customerPhone = normalizeWhatsappPhone(turno.cliente.telefono ?? null);
  if (!customerPhone) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'CUSTOMER_PHONE_MISSING',
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'CUSTOMER_PHONE_MISSING' as const,
      channelId: null,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const channel = await getTenantAccountWhatsAppChannel({
    accountId,
    barberiaId: turno.barberiaId,
  });

  if (!channel) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED',
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED' as const,
      channelId: null,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  if (channel.status !== 'CONECTADO') {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_INACTIVE',
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'WHATSAPP_ACCOUNT_CHANNEL_INACTIVE' as const,
      channelId: channel.id,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  if (!channel.phoneNumberId) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_PHONE_NUMBER_ID',
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_PHONE_NUMBER_ID' as const,
      channelId: channel.id,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const accessToken = await secretService.getSecret(
    whatsappSecretKeys.accessToken,
    buildWhatsAppChannelSecretEnvironment(channel.id!),
  ).catch(() => null);

  if (!accessToken) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CONFIRMATION_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS',
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS' as const,
      channelId: channel.id,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const portalUrl = await issuePortalUrlIfApplicable(turno);
  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'META_CLOUD' });
  try {
    const result = await provider.sendTextMessage({
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      to: `+${customerPhone}`,
      text: buildAppointmentConfirmedMessage(turno, portalUrl),
      actorKind: 'OWNER',
      requiredOwnerType: 'ACCOUNT',
      recipientScope: 'CUSTOMER_FINAL',
      useCase: 'BOOKING',
      requestedByUserId: input.requestedByUserId ?? null,
      clienteId: turno.clienteId,
      barberoId: turno.barberoId,
      cuentaId: accountId,
      barberiaId: turno.barberiaId,
      sucursalId: turno.sucursalId,
      metadata: {
        event: 'appointment_confirmed',
        turnoId: turno.id,
        whatsappChannelId: channel.id,
        portalUrlIncluded: Boolean(portalUrl),
      },
      whatsappRuntimeOverride: {
        phoneNumberId: channel.phoneNumberId,
        accessToken,
      },
    });

    await updateAccountWhatsAppChannelLastError({
      channelId: channel.id!,
      lastError: null,
    });

    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CONFIRMATION_SENT',
      turnoId: turno.id,
      metadataJson: {
        event: 'appointment_confirmed',
        channelId: channel.id,
        providerMessageId: result.externalMessageId,
        externalRecipientId: result.externalRecipientId,
        portalUrlIncluded: Boolean(portalUrl),
        usedPlatformFallback: false,
      },
    });

    return {
      sent: result.accepted,
      skipped: false,
      reason: null,
      channelId: channel.id,
      providerMessageId: result.externalMessageId,
      usedPlatformFallback: false,
      portalUrlIncluded: Boolean(portalUrl),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No pudimos enviar la confirmación por WhatsApp.';

    await updateAccountWhatsAppChannelLastError({
      channelId: channel.id!,
      lastError: message,
    });

    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CONFIRMATION_FAILED',
      turnoId: turno.id,
      metadataJson: {
        event: 'appointment_confirmed',
        channelId: channel.id,
        message,
        portalUrlIncluded: Boolean(portalUrl),
        usedPlatformFallback: false,
      },
    });

    throw error;
  }
}

export async function sendAppointmentReminder24hWhatsApp(input: AppointmentReminder24hInput) {
  const turno = await loadTurnoForNotification(input);
  if (!turno || turno.estado !== 'CONFIRMADO') {
    return {
      sent: false,
      skipped: true,
      reason: 'TURNO_NOT_CONFIRMED' as const,
      channelId: null,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const now = input.now ?? new Date();
  if (!isTurnoWithinReminder24hWindow(turno, now)) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_REMINDER_24H_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'APPOINTMENT_REMINDER_24H_OUTSIDE_WINDOW',
        now: now.toISOString(),
        turnoStartAt: buildTurnoStartAt(turno).toISOString(),
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'APPOINTMENT_REMINDER_24H_OUTSIDE_WINDOW' as const,
      channelId: null,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const existingSuccess = await findSuccessfulAppointmentReminder24hAudit(turno.id);
  if (existingSuccess) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_REMINDER_24H_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'APPOINTMENT_REMINDER_24H_ALREADY_SENT',
        previousAuditLogId: existingSuccess.id,
        previousProviderMessageId: existingSuccess.providerMessageId,
        previousSentAt: existingSuccess.createdAt.toISOString(),
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'APPOINTMENT_REMINDER_24H_ALREADY_SENT' as const,
      channelId: null,
      providerMessageId: existingSuccess.providerMessageId,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const accountId = input.cuentaId ?? turno.barberia.cuentaId ?? null;
  if (!accountId) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_REMINDER_24H_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'ACCOUNT_ID_MISSING',
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'ACCOUNT_ID_MISSING' as const,
      channelId: null,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const customerPhone = normalizeWhatsappPhone(turno.cliente.telefono ?? null);
  if (!customerPhone) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_REMINDER_24H_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'CUSTOMER_PHONE_MISSING',
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'CUSTOMER_PHONE_MISSING' as const,
      channelId: null,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const channel = await getTenantAccountWhatsAppChannel({
    accountId,
    barberiaId: turno.barberiaId,
  });

  if (!channel) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_REMINDER_24H_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED',
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED' as const,
      channelId: null,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  if (channel.status !== 'CONECTADO') {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_REMINDER_24H_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_INACTIVE',
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'WHATSAPP_ACCOUNT_CHANNEL_INACTIVE' as const,
      channelId: channel.id,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  if (!channel.phoneNumberId) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_REMINDER_24H_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_PHONE_NUMBER_ID',
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_PHONE_NUMBER_ID' as const,
      channelId: channel.id,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const accessToken = await secretService.getSecret(
    whatsappSecretKeys.accessToken,
    buildWhatsAppChannelSecretEnvironment(channel.id!),
  ).catch(() => null);

  if (!accessToken) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_REMINDER_24H_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS',
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return {
      sent: false,
      skipped: true,
      reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS' as const,
      channelId: channel.id,
      providerMessageId: null,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  }

  const portalUrl = await issuePortalUrlIfApplicable(turno);
  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'META_CLOUD' });

  try {
    const result = await provider.sendTextMessage({
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      to: `+${customerPhone}`,
      text: buildAppointmentReminder24hMessage(turno, portalUrl),
      actorKind: 'OWNER',
      requiredOwnerType: 'ACCOUNT',
      recipientScope: 'CUSTOMER_FINAL',
      useCase: 'BOOKING',
      requestedByUserId: input.requestedByUserId ?? null,
      clienteId: turno.clienteId,
      barberoId: turno.barberoId,
      cuentaId: accountId,
      barberiaId: turno.barberiaId,
      sucursalId: turno.sucursalId,
      metadata: {
        event: 'appointment_reminder_24h',
        turnoId: turno.id,
        whatsappChannelId: channel.id,
        portalUrlIncluded: Boolean(portalUrl),
      },
      whatsappRuntimeOverride: {
        phoneNumberId: channel.phoneNumberId,
        accessToken,
      },
    });

    await updateAccountWhatsAppChannelLastError({
      channelId: channel.id!,
      lastError: null,
    });

    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_REMINDER_24H_SENT',
      turnoId: turno.id,
      metadataJson: {
        event: 'appointment_reminder_24h',
        channelId: channel.id,
        providerMessageId: result.externalMessageId,
        externalRecipientId: result.externalRecipientId,
        portalUrlIncluded: Boolean(portalUrl),
        usedPlatformFallback: false,
      },
    });

    return {
      sent: result.accepted,
      skipped: false,
      reason: null,
      channelId: channel.id,
      providerMessageId: result.externalMessageId,
      usedPlatformFallback: false,
      portalUrlIncluded: Boolean(portalUrl),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No pudimos enviar el recordatorio por WhatsApp.';

    await updateAccountWhatsAppChannelLastError({
      channelId: channel.id!,
      lastError: message,
    });

    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_REMINDER_24H_FAILED',
      turnoId: turno.id,
      metadataJson: {
        event: 'appointment_reminder_24h',
        channelId: channel.id,
        message,
        portalUrlIncluded: Boolean(portalUrl),
        usedPlatformFallback: false,
      },
    });

    throw error;
  }
}

export async function sendAppointmentCancelledWhatsApp(input: AppointmentConfirmationInput): Promise<AppointmentNotificationResult> {
  const turno = await loadTurnoForNotification(input);
  if (!turno || turno.estado !== 'CANCELADO') {
    return buildSkippedAppointmentNotificationResult('TURNO_NOT_CANCELLED');
  }

  const existingSuccess = await findSuccessfulAppointmentCancelledAudit(turno.id);
  if (existingSuccess) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CANCELLED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'APPOINTMENT_CANCELLED_ALREADY_SENT',
        previousAuditLogId: existingSuccess.id,
        previousProviderMessageId: existingSuccess.providerMessageId,
        previousSentAt: existingSuccess.createdAt.toISOString(),
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('APPOINTMENT_CANCELLED_ALREADY_SENT', null, existingSuccess.providerMessageId);
  }

  const accountId = input.cuentaId ?? turno.barberia.cuentaId ?? null;
  if (!accountId) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CANCELLED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'ACCOUNT_ID_MISSING',
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('ACCOUNT_ID_MISSING');
  }

  const customerPhone = normalizeWhatsappPhone(turno.cliente.telefono ?? null);
  if (!customerPhone) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CANCELLED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'CUSTOMER_PHONE_MISSING',
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('CUSTOMER_PHONE_MISSING');
  }

  const channel = await getTenantAccountWhatsAppChannel({
    accountId,
    barberiaId: turno.barberiaId,
  });

  if (!channel) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CANCELLED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED',
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED');
  }

  if (channel.status !== 'CONECTADO') {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CANCELLED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_INACTIVE',
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('WHATSAPP_ACCOUNT_CHANNEL_INACTIVE', channel.id);
  }

  if (!channel.phoneNumberId) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CANCELLED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_PHONE_NUMBER_ID',
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('WHATSAPP_ACCOUNT_CHANNEL_MISSING_PHONE_NUMBER_ID', channel.id);
  }

  const accessToken = await secretService.getSecret(
    whatsappSecretKeys.accessToken,
    buildWhatsAppChannelSecretEnvironment(channel.id!),
  ).catch(() => null);

  if (!accessToken) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CANCELLED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS',
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS', channel.id);
  }

  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'META_CLOUD' });

  try {
    const result = await provider.sendTextMessage({
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      to: `+${customerPhone}`,
      text: buildAppointmentCancelledMessage(turno),
      actorKind: 'OWNER',
      requiredOwnerType: 'ACCOUNT',
      recipientScope: 'CUSTOMER_FINAL',
      useCase: 'BOOKING',
      requestedByUserId: input.requestedByUserId ?? null,
      clienteId: turno.clienteId,
      barberoId: turno.barberoId,
      cuentaId: accountId,
      barberiaId: turno.barberiaId,
      sucursalId: turno.sucursalId,
      metadata: {
        event: 'appointment_cancelled',
        turnoId: turno.id,
        whatsappChannelId: channel.id,
      },
      whatsappRuntimeOverride: {
        phoneNumberId: channel.phoneNumberId,
        accessToken,
      },
    });

    await updateAccountWhatsAppChannelLastError({
      channelId: channel.id!,
      lastError: null,
    });

    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CANCELLED_SENT',
      turnoId: turno.id,
      metadataJson: {
        event: 'appointment_cancelled',
        channelId: channel.id,
        providerMessageId: result.externalMessageId,
        externalRecipientId: result.externalRecipientId,
        usedPlatformFallback: false,
      },
    });

    return {
      sent: result.accepted,
      skipped: false,
      reason: null,
      channelId: channel.id,
      providerMessageId: result.externalMessageId,
      usedPlatformFallback: false,
      portalUrlIncluded: false,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No pudimos enviar la cancelación por WhatsApp.';

    await updateAccountWhatsAppChannelLastError({
      channelId: channel.id!,
      lastError: message,
    });

    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_CANCELLED_FAILED',
      turnoId: turno.id,
      metadataJson: {
        event: 'appointment_cancelled',
        channelId: channel.id,
        message,
        usedPlatformFallback: false,
      },
    });

    throw error;
  }
}

export async function sendAppointmentRescheduledWhatsApp(input: AppointmentRescheduledInput): Promise<AppointmentNotificationResult> {
  const turno = await loadTurnoForNotification(input);
  if (!turno || turno.estado !== 'CONFIRMADO') {
    return buildSkippedAppointmentNotificationResult('TURNO_NOT_CONFIRMED');
  }

  const previousEventKey = buildAppointmentRescheduledEventKey(input.previousState);
  const currentEventKey = buildAppointmentRescheduledEventKey({
    fecha: turno.fecha,
    horaInicio: turno.horaInicio,
    barberoId: turno.barberoId,
    servicioId: turno.servicioId,
    sucursalId: turno.sucursalId,
  });

  if (previousEventKey === currentEventKey) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'APPOINTMENT_RESCHEDULED_OPERATIONAL_DATA_UNCHANGED',
        eventKey: currentEventKey,
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('APPOINTMENT_RESCHEDULED_OPERATIONAL_DATA_UNCHANGED');
  }

  const existingSuccess = await findSuccessfulAppointmentRescheduledAudit(turno.id, currentEventKey);
  if (existingSuccess) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'APPOINTMENT_RESCHEDULED_ALREADY_SENT',
        eventKey: currentEventKey,
        previousAuditLogId: existingSuccess.id,
        previousProviderMessageId: existingSuccess.providerMessageId,
        previousSentAt: existingSuccess.createdAt.toISOString(),
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('APPOINTMENT_RESCHEDULED_ALREADY_SENT', null, existingSuccess.providerMessageId);
  }

  const accountId = input.cuentaId ?? turno.barberia.cuentaId ?? null;
  if (!accountId) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'ACCOUNT_ID_MISSING',
        eventKey: currentEventKey,
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('ACCOUNT_ID_MISSING');
  }

  const customerPhone = normalizeWhatsappPhone(turno.cliente.telefono ?? null);
  if (!customerPhone) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'CUSTOMER_PHONE_MISSING',
        eventKey: currentEventKey,
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('CUSTOMER_PHONE_MISSING');
  }

  const channel = await getTenantAccountWhatsAppChannel({
    accountId,
    barberiaId: turno.barberiaId,
  });

  if (!channel) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED',
        eventKey: currentEventKey,
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED');
  }

  if (channel.status !== 'CONECTADO') {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_INACTIVE',
        eventKey: currentEventKey,
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('WHATSAPP_ACCOUNT_CHANNEL_INACTIVE', channel.id);
  }

  if (!channel.phoneNumberId) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_PHONE_NUMBER_ID',
        eventKey: currentEventKey,
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('WHATSAPP_ACCOUNT_CHANNEL_MISSING_PHONE_NUMBER_ID', channel.id);
  }

  const accessToken = await secretService.getSecret(
    whatsappSecretKeys.accessToken,
    buildWhatsAppChannelSecretEnvironment(channel.id!),
  ).catch(() => null);

  if (!accessToken) {
    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_SKIPPED',
      turnoId: turno.id,
      metadataJson: {
        reason: 'WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS',
        eventKey: currentEventKey,
        channelId: channel.id,
        usedPlatformFallback: false,
      },
    });

    return buildSkippedAppointmentNotificationResult('WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS', channel.id);
  }

  const portalUrl = await issuePortalUrlIfApplicable(turno);
  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'META_CLOUD' });

  try {
    const result = await provider.sendTextMessage({
      channel: 'WHATSAPP',
      provider: 'META_CLOUD',
      to: `+${customerPhone}`,
      text: buildAppointmentRescheduledMessage(turno, portalUrl),
      actorKind: 'OWNER',
      requiredOwnerType: 'ACCOUNT',
      recipientScope: 'CUSTOMER_FINAL',
      useCase: 'BOOKING',
      requestedByUserId: input.requestedByUserId ?? null,
      clienteId: turno.clienteId,
      barberoId: turno.barberoId,
      cuentaId: accountId,
      barberiaId: turno.barberiaId,
      sucursalId: turno.sucursalId,
      metadata: {
        event: 'appointment_rescheduled',
        eventKey: currentEventKey,
        turnoId: turno.id,
        whatsappChannelId: channel.id,
        portalUrlIncluded: Boolean(portalUrl),
      },
      whatsappRuntimeOverride: {
        phoneNumberId: channel.phoneNumberId,
        accessToken,
      },
    });

    await updateAccountWhatsAppChannelLastError({
      channelId: channel.id!,
      lastError: null,
    });

    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_SENT',
      turnoId: turno.id,
      metadataJson: {
        event: 'appointment_rescheduled',
        eventKey: currentEventKey,
        channelId: channel.id,
        providerMessageId: result.externalMessageId,
        externalRecipientId: result.externalRecipientId,
        portalUrlIncluded: Boolean(portalUrl),
        usedPlatformFallback: false,
      },
    });

    return {
      sent: result.accepted,
      skipped: false,
      reason: null,
      channelId: channel.id,
      providerMessageId: result.externalMessageId,
      usedPlatformFallback: false,
      portalUrlIncluded: Boolean(portalUrl),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'No pudimos enviar la reprogramación por WhatsApp.';

    await updateAccountWhatsAppChannelLastError({
      channelId: channel.id!,
      lastError: message,
    });

    await createAppointmentAuditLog({
      requestedByUserId: input.requestedByUserId,
      action: 'WHATSAPP_APPOINTMENT_RESCHEDULED_FAILED',
      turnoId: turno.id,
      metadataJson: {
        event: 'appointment_rescheduled',
        eventKey: currentEventKey,
        channelId: channel.id,
        message,
        portalUrlIncluded: Boolean(portalUrl),
        usedPlatformFallback: false,
      },
    });

    throw error;
  }
}

export async function runAppointmentReminder24hSweep(input: AppointmentReminder24hSweepInput = {}) {
  const now = input.now ?? new Date();
  const bounds = buildReminderWindowDateBounds(now);
  const limit = Math.max(1, Math.min(input.limit ?? 200, 500));
  const turnos = await prisma.turno.findMany({
    where: {
      estado: 'CONFIRMADO',
      fecha: {
        gte: bounds.startDay,
        lt: bounds.endExclusive,
      },
    },
    include: {
      cliente: true,
      barbero: true,
      servicio: true,
      barberia: {
        select: {
          nombre: true,
          cuentaId: true,
          cuenta: {
            select: {
              businessName: true,
            },
          },
        },
      },
      approvedPublicBookingRequest: {
        select: {
          id: true,
          customerName: true,
        },
      },
    },
    orderBy: [{ fecha: 'asc' }, { horaInicio: 'asc' }, { createdAt: 'asc' }],
    take: limit,
  });

  const candidates = turnos.filter((turno) => isTurnoWithinReminder24hWindow(turno, now));
  const results: Array<{ turnoId: string; sent: boolean; skipped: boolean; reason: string | null; channelId: string | null; providerMessageId: string | null }> = [];

  for (const turno of candidates) {
    try {
      const result = await sendAppointmentReminder24hWhatsApp({
        turnoId: turno.id,
        barberiaId: turno.barberiaId,
        cuentaId: turno.barberia.cuentaId ?? null,
        requestedByUserId: input.requestedByUserId,
        now,
      });
      results.push({
        turnoId: turno.id,
        sent: result.sent,
        skipped: result.skipped,
        reason: result.reason,
        channelId: result.channelId,
        providerMessageId: result.providerMessageId,
      });
    } catch (error) {
      results.push({
        turnoId: turno.id,
        sent: false,
        skipped: false,
        reason: error instanceof Error ? error.message : 'UNKNOWN_ERROR',
        channelId: null,
        providerMessageId: null,
      });
    }
  }

  return {
    now: now.toISOString(),
    windowStart: bounds.windowStart.toISOString(),
    windowEnd: bounds.windowEnd.toISOString(),
    examined: turnos.length,
    candidates: candidates.length,
    sent: results.filter((item) => item.sent).length,
    skipped: results.filter((item) => item.skipped).length,
    failed: results.filter((item) => !item.sent && !item.skipped).length,
    results,
  };
}