import type { AppNotification, AppNotificationArea, AppNotificationSeverity, AppNotificationStatus, Prisma, UserRole } from '@prisma/client';
import type { AppNotificationDto, NotificationStatus, NotificationUnreadCountDto, NotificationType } from '@barberos/shared';
import { canAccessPermission } from '@barberos/shared';
import { prisma } from '../lib/prisma';

type NotificationDbClient = Prisma.TransactionClient | typeof prisma;

const userRoles: UserRole[] = ['OWNER', 'ADMIN', 'BARBERO', 'CAJERO', 'STOCK'];

const notificationStatusToDb: Record<NotificationStatus, AppNotificationStatus> = {
  unread: 'UNREAD',
  read: 'READ',
  archived: 'ARCHIVED',
  resolved: 'RESOLVED',
};

const notificationStatusFromDb: Record<AppNotificationStatus, NotificationStatus> = {
  UNREAD: 'unread',
  READ: 'read',
  ARCHIVED: 'archived',
  RESOLVED: 'resolved',
};

const notificationSeverityFromDb: Record<AppNotificationSeverity, AppNotificationDto['severity']> = {
  INFO: 'info',
  SUCCESS: 'success',
  WARNING: 'warning',
  ERROR: 'error',
  CRITICAL: 'critical',
  ACTION_REQUIRED: 'action_required',
};

const notificationTypeFromDb: Record<AppNotification['type'], NotificationType> = {
  APPOINTMENT_REQUEST_CREATED: 'APPOINTMENT_REQUEST_CREATED',
  APPOINTMENT_REQUEST_UPDATED: 'APPOINTMENT_REQUEST_UPDATED',
  PAYMENT_APPROVED: 'PAYMENT_APPROVED',
  PAYMENT_PENDING: 'PAYMENT_PENDING',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  SUBSCRIPTION_PAST_DUE: 'SUBSCRIPTION_PAST_DUE',
  PUBLIC_CONTACT_RECEIVED: 'PUBLIC_CONTACT_RECEIVED',
  SYSTEM_ALERT_CREATED: 'SYSTEM_ALERT_CREATED',
  REFERRAL_ACCOUNT_CONVERTED: 'REFERRAL_ACCOUNT_CONVERTED',
};

const areaKeyFromDb: Record<AppNotificationArea, keyof NotificationUnreadCountDto['byArea']> = {
  APPOINTMENT_REQUESTS: 'appointmentRequests',
  PAYMENTS: 'payments',
  SUBSCRIPTIONS: 'subscriptions',
  REFERRALS: 'referrals',
  SECURITY: 'security',
  INVENTORY: 'inventory',
  SALES: 'sales',
  SYSTEM: 'system',
  GENERAL: 'general',
};

function maskPhone(value?: string | null) {
  const normalized = value?.replace(/\D+/g, '') ?? '';
  if (!normalized) {
    return null;
  }

  if (normalized.length <= 4) {
    return `***${normalized.slice(-2)}`;
  }

  return `${normalized.slice(0, 3)}***${normalized.slice(-2)}`;
}

function formatPlanName(input: { plan?: string | null; planCatalogName?: string | null }) {
  if (input.planCatalogName?.trim()) {
    return input.planCatalogName.trim();
  }

  switch (input.plan) {
    case 'INITIAL':
      return 'Plan Inicial';
    case 'MULTI_BRANCH':
      return 'Plan Multi Branch';
    case 'PROFESSIONAL':
    default:
      return 'Plan Professional';
  }
}

function formatBillingCycle(input: { recurringInterval?: number | null; recurringIntervalUnit?: string | null; provider?: string | null }) {
  if (input.recurringInterval && input.recurringIntervalUnit) {
    return `${input.recurringInterval}_${String(input.recurringIntervalUnit).toLowerCase()}`;
  }

  return input.provider === 'MANUAL' ? 'manual' : 'monthly';
}

type ReferralConvertedNotificationInput = {
  referralId: string;
  referralCode: string;
  referrerId: string;
  referrerName: string;
  referrerType: string;
  referredAccountId: string;
  referredAccountName: string;
  referredOwnerName: string;
  referredOwnerEmailMasked: string | null;
  referredOwnerPhoneMasked: string | null;
  plan: string | null;
  planName: string;
  billingCycle: string | null;
  countryCode: string | null;
  currency: string | null;
  subscriptionStatus: string | null;
  provider: string | null;
  rewardEvent: string;
  awardedPoints: number;
  convertedAt: string;
};

export async function emitReferralAccountConvertedNotification(
  tx: Prisma.TransactionClient,
  input: ReferralConvertedNotificationInput,
) {
  const recipients = await tx.usuario.findMany({
    where: {
      platformRole: 'SUPERADMIN',
      activo: true,
    },
    select: { id: true },
  });

  if (recipients.length === 0) {
    return 0;
  }

  const existing = await tx.appNotification.findMany({
    where: {
      type: 'REFERRAL_ACCOUNT_CONVERTED',
      entityType: 'Referral',
      entityId: input.referralId,
      userId: { in: recipients.map((recipient) => recipient.id) },
      status: {
        not: 'ARCHIVED',
      },
    },
    select: { userId: true },
  });

  const existingUserIds = new Set(existing.map((item) => item.userId));
  const pendingRecipients = recipients.filter((recipient) => !existingUserIds.has(recipient.id));

  if (pendingRecipients.length === 0) {
    return 0;
  }

  const targetUrl = `/app/sistema/referidos?tab=referrals&referralId=${encodeURIComponent(input.referralId)}`;
  const result = await tx.appNotification.createMany({
    data: pendingRecipients.map((recipient) => ({
      barberiaId: null,
      cuentaId: input.referredAccountId,
      userId: recipient.id,
      type: 'REFERRAL_ACCOUNT_CONVERTED',
      severity: 'SUCCESS',
      status: 'UNREAD',
      primaryChannel: 'IN_APP',
      area: 'REFERRALS',
      title: 'Nueva cuenta convertida por referido',
      message: `${input.referredAccountName} convirtió a ${input.planName}. Referente: ${input.referrerName}.`,
      targetUrl,
      entityType: 'Referral',
      entityId: input.referralId,
      metadata: {
        event: 'REFERRAL_ACCOUNT_CONVERTED',
        referralId: input.referralId,
        referralCode: input.referralCode,
        referrerId: input.referrerId,
        referrerName: input.referrerName,
        referrerType: input.referrerType,
        referredAccountId: input.referredAccountId,
        referredAccountName: input.referredAccountName,
        referredOwnerName: input.referredOwnerName,
        referredOwnerEmailMasked: input.referredOwnerEmailMasked,
        referredOwnerPhoneMasked: input.referredOwnerPhoneMasked,
        plan: input.plan,
        billingCycle: input.billingCycle,
        countryCode: input.countryCode,
        currency: input.currency,
        subscriptionStatus: input.subscriptionStatus,
        provider: input.provider,
        rewardEvent: input.rewardEvent,
        awardedPoints: input.awardedPoints,
        convertedAt: input.convertedAt,
      },
    })),
  });

  return result.count;
}

function formatRequestedAt(value: Date) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(value);
}

function toNotificationDto(notification: AppNotification): AppNotificationDto {
  return {
    id: notification.id,
    barberiaId: notification.barberiaId ?? null,
    cuentaId: notification.cuentaId ?? null,
    userId: notification.userId,
    type: notificationTypeFromDb[notification.type],
    severity: notificationSeverityFromDb[notification.severity],
    area: areaKeyFromDb[notification.area],
    title: notification.title,
    message: notification.message,
    status: notificationStatusFromDb[notification.status],
    targetUrl: notification.targetUrl ?? null,
    entityType: notification.entityType ?? null,
    entityId: notification.entityId ?? null,
    createdAt: notification.createdAt.toISOString(),
    readAt: notification.readAt?.toISOString() ?? null,
  };
}

export async function createAppointmentRequestNotifications(
  tx: NotificationDbClient,
  input: {
    barberiaId: string;
    cuentaId: string | null;
    requestId: string;
    customerName: string;
    serviceName: string;
    barberName?: string | null;
    requestedStartsAt: Date;
  },
) {
  const recipients = await tx.usuarioBarberia.findMany({
    where: {
      barberiaId: input.barberiaId,
      rol: {
        in: userRoles.filter((role) => canAccessPermission(role, 'appointments')),
      },
      usuario: { activo: true },
    },
    select: { usuarioId: true },
  });

  if (recipients.length === 0) {
    return 0;
  }

  const formattedDate = formatRequestedAt(input.requestedStartsAt);
  const barberSegment = input.barberName ? ` con ${input.barberName}` : '';
  const targetUrl = `/app/solicitudes-publicas?requestId=${encodeURIComponent(input.requestId)}`;

  const result = await tx.appNotification.createMany({
    data: recipients.map((recipient) => ({
      barberiaId: input.barberiaId,
      cuentaId: input.cuentaId,
      userId: recipient.usuarioId,
      type: 'APPOINTMENT_REQUEST_CREATED',
      severity: 'ACTION_REQUIRED',
      status: 'UNREAD',
      primaryChannel: 'IN_APP',
      area: 'APPOINTMENT_REQUESTS',
      title: 'Nueva solicitud de turno',
      message: `${input.customerName} pidió ${input.serviceName}${barberSegment} para ${formattedDate}.`,
      targetUrl,
      entityType: 'PUBLIC_BOOKING_REQUEST',
      entityId: input.requestId,
      metadata: {
        source: 'PUBLIC_LANDING',
        requestId: input.requestId,
      },
    })),
  });

  return result.count;
}

export async function createPendingTurnoNotifications(
  tx: NotificationDbClient,
  input: {
    barberiaId: string;
    cuentaId: string | null;
    turnoId: string;
    customerName: string;
    serviceName: string;
    barberName?: string | null;
    startsAt: Date;
    estado?: 'PENDIENTE' | 'CONFIRMADO';
  },
) {
  const recipients = await tx.usuarioBarberia.findMany({
    where: {
      barberiaId: input.barberiaId,
      rol: {
        in: userRoles.filter((role) => canAccessPermission(role, 'appointments')),
      },
      usuario: { activo: true },
    },
    select: { usuarioId: true },
  });

  if (recipients.length === 0) {
    return 0;
  }

  const formattedDate = formatRequestedAt(input.startsAt);
  const barberSegment = input.barberName ? ` con ${input.barberName}` : '';
  const targetUrl = `/app/turnos?turnoId=${encodeURIComponent(input.turnoId)}`;
  const isPending = input.estado !== 'CONFIRMADO';

  const result = await tx.appNotification.createMany({
    data: recipients.map((recipient) => ({
      barberiaId: input.barberiaId,
      cuentaId: input.cuentaId,
      userId: recipient.usuarioId,
      type: 'APPOINTMENT_REQUEST_CREATED',
      severity: isPending ? 'ACTION_REQUIRED' : 'INFO',
      status: 'UNREAD',
      primaryChannel: 'IN_APP',
      area: 'APPOINTMENT_REQUESTS',
      title: isPending ? 'Turno pendiente de aprobación' : 'Nuevo turno confirmado',
      message: `${input.customerName} reservó ${input.serviceName}${barberSegment} para ${formattedDate}.${isPending ? '' : ' El turno quedó confirmado automáticamente.'}`,
      targetUrl,
      entityType: 'Turno',
      entityId: input.turnoId,
      metadata: {
        source: 'PUBLIC_LANDING',
        turnoId: input.turnoId,
        estado: input.estado ?? 'PENDIENTE',
      },
    })),
  });

  return result.count;
}

export async function createTurnoPortalActionNotifications(
  tx: NotificationDbClient,
  input: {
    barberiaId: string;
    cuentaId: string | null;
    turnoId: string;
    title: string;
    message: string;
    severity?: AppNotificationSeverity;
  },
) {
  const recipients = await tx.usuarioBarberia.findMany({
    where: {
      barberiaId: input.barberiaId,
      rol: {
        in: userRoles.filter((role) => canAccessPermission(role, 'appointments')),
      },
      usuario: { activo: true },
    },
    select: { usuarioId: true },
  });

  if (recipients.length === 0) {
    return 0;
  }

  const result = await tx.appNotification.createMany({
    data: recipients.map((recipient) => ({
      barberiaId: input.barberiaId,
      cuentaId: input.cuentaId,
      userId: recipient.usuarioId,
      type: 'APPOINTMENT_REQUEST_UPDATED',
      severity: input.severity ?? 'ACTION_REQUIRED',
      status: 'UNREAD',
      primaryChannel: 'IN_APP',
      area: 'APPOINTMENT_REQUESTS',
      title: input.title,
      message: input.message,
      targetUrl: `/app/turnos?turnoId=${encodeURIComponent(input.turnoId)}`,
      entityType: 'Turno',
      entityId: input.turnoId,
      metadata: {
        source: 'PUBLIC_BOOKING_PORTAL',
        turnoId: input.turnoId,
      },
    })),
  });

  return result.count;
}

export async function createAppointmentRequestUpdatedNotifications(
  tx: NotificationDbClient,
  input: {
    barberiaId: string;
    cuentaId: string | null;
    requestId: string;
    title: string;
    message: string;
    severity?: AppNotificationSeverity;
  },
) {
  const recipients = await tx.usuarioBarberia.findMany({
    where: {
      barberiaId: input.barberiaId,
      rol: {
        in: userRoles.filter((role) => canAccessPermission(role, 'appointments')),
      },
      usuario: { activo: true },
    },
    select: { usuarioId: true },
  });

  if (recipients.length === 0) {
    return 0;
  }

  const targetUrl = `/app/solicitudes-publicas?requestId=${encodeURIComponent(input.requestId)}`;
  const result = await tx.appNotification.createMany({
    data: recipients.map((recipient) => ({
      barberiaId: input.barberiaId,
      cuentaId: input.cuentaId,
      userId: recipient.usuarioId,
      type: 'APPOINTMENT_REQUEST_UPDATED',
      severity: input.severity ?? 'ACTION_REQUIRED',
      status: 'UNREAD',
      primaryChannel: 'IN_APP',
      area: 'APPOINTMENT_REQUESTS',
      title: input.title,
      message: input.message,
      targetUrl,
      entityType: 'PUBLIC_BOOKING_REQUEST',
      entityId: input.requestId,
      metadata: {
        source: 'PUBLIC_LANDING',
        requestId: input.requestId,
      },
    })),
  });

  return result.count;
}

export async function createPublicWhatsappLeadNotifications(
  tx: NotificationDbClient,
  input: {
    barberiaId: string;
    cuentaId: string | null;
    leadId: string;
    messagePreview: string;
    occurredAt: Date;
  },
) {
  const recipients = await tx.usuarioBarberia.findMany({
    where: {
      barberiaId: input.barberiaId,
      rol: {
        in: userRoles.filter((role) => canAccessPermission(role, 'appointments')),
      },
      usuario: { activo: true },
    },
    select: { usuarioId: true },
  });

  if (recipients.length === 0) {
    return 0;
  }

  const targetUrl = '/app/notificaciones';
  const preview = input.messagePreview.trim().slice(0, 120);
  const result = await tx.appNotification.createMany({
    data: recipients.map((recipient) => ({
      barberiaId: input.barberiaId,
      cuentaId: input.cuentaId,
      userId: recipient.usuarioId,
      type: 'PUBLIC_CONTACT_RECEIVED',
      severity: 'ACTION_REQUIRED',
      status: 'UNREAD',
      primaryChannel: 'IN_APP',
      area: 'APPOINTMENT_REQUESTS',
      title: 'Nueva consulta por WhatsApp',
      message: preview ? `Llegó una consulta por WhatsApp: ${preview}` : 'Llegó una consulta nueva por WhatsApp para revisar.',
      targetUrl,
      entityType: 'PUBLIC_BOOKING_LEAD',
      entityId: input.leadId,
      metadata: {
        source: 'WHATSAPP',
        leadId: input.leadId,
        occurredAt: input.occurredAt.toISOString(),
      },
    })),
  });

  return result.count;
}

export async function createWhatsAppAssistantHandoffNotifications(
  tx: NotificationDbClient,
  input: {
    barberiaId: string;
    cuentaId: string | null;
    sessionId: string;
    customerName?: string | null;
    customerPhone?: string | null;
    messagePreview: string;
    occurredAt: Date;
    sourceChannel?: 'WHATSAPP' | 'LANDING_ASSISTANT';
    targetUrl?: string | null;
    metadata?: Record<string, unknown> | null;
  },
) {
  const recipients = await tx.usuarioBarberia.findMany({
    where: {
      barberiaId: input.barberiaId,
      rol: {
        in: userRoles.filter((role) => canAccessPermission(role, 'appointments')),
      },
      usuario: { activo: true },
    },
    select: { usuarioId: true },
  });

  if (recipients.length === 0) {
    return 0;
  }

  const customerLabel = input.customerName?.trim()
    || maskPhone(input.customerPhone)
    || 'Un cliente';
  const preview = input.messagePreview.trim().slice(0, 120);
  const sourceChannel = input.sourceChannel ?? 'WHATSAPP';
  const sourceLabel = sourceChannel === 'LANDING_ASSISTANT' ? 'asistente de landing' : 'WhatsApp';
  const title = sourceChannel === 'LANDING_ASSISTANT'
    ? 'Cliente pide atención humana desde landing'
    : 'Cliente pide atención humana por WhatsApp';

  const result = await tx.appNotification.createMany({
    data: recipients.map((recipient) => ({
      barberiaId: input.barberiaId,
      cuentaId: input.cuentaId,
      userId: recipient.usuarioId,
      type: 'PUBLIC_CONTACT_RECEIVED',
      severity: 'ACTION_REQUIRED',
      status: 'UNREAD',
      primaryChannel: 'IN_APP',
      area: 'APPOINTMENT_REQUESTS',
      title,
      message: preview
        ? `${customerLabel} pidió hablar con una persona desde ${sourceLabel}: ${preview}`
        : `${customerLabel} pidió hablar con una persona desde ${sourceLabel}.`,
      targetUrl: input.targetUrl?.trim() || '/app/conversaciones',
      entityType: 'WHATSAPP_BOOKING_SESSION',
      entityId: input.sessionId,
      metadata: {
        source: sourceChannel === 'LANDING_ASSISTANT' ? 'LANDING_ASSISTANT' : 'WHATSAPP_ASSISTANT',
        sessionId: input.sessionId,
        occurredAt: input.occurredAt.toISOString(),
        ...(input.metadata ?? {}),
      },
    })),
  });

  return result.count;
}

export async function createAccountBillingNotifications(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string;
    type: AppNotification['type'];
    severity: AppNotificationSeverity;
    area: AppNotificationArea;
    title: string;
    message: string;
    targetUrl?: string | null;
    entityType?: string | null;
    entityId?: string | null;
    metadata?: Prisma.InputJsonValue;
  },
) {
  const memberships = await tx.usuarioBarberia.findMany({
    where: {
      barberia: { cuentaId: input.accountId },
      rol: {
        in: userRoles.filter((role) => canAccessPermission(role, 'settings')),
      },
      usuario: { activo: true },
    },
    select: {
      barberiaId: true,
      usuarioId: true,
    },
  });

  if (memberships.length === 0) {
    return 0;
  }

  const uniqueMemberships = memberships.filter((membership, index, collection) => (
    collection.findIndex((candidate) => candidate.barberiaId === membership.barberiaId && candidate.usuarioId === membership.usuarioId) === index
  ));

  const result = await tx.appNotification.createMany({
    data: uniqueMemberships.map((membership) => ({
      barberiaId: membership.barberiaId,
      cuentaId: input.accountId,
      userId: membership.usuarioId,
      type: input.type,
      severity: input.severity,
      status: 'UNREAD',
      primaryChannel: 'IN_APP',
      area: input.area,
      title: input.title,
      message: input.message,
      targetUrl: input.targetUrl ?? null,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      metadata: input.metadata,
    })),
  });

  return result.count;
}

export async function listUserNotifications(input: {
  userId: string;
  barberiaId: string | null;
  limit: number;
  status?: NotificationStatus;
}) {
  const items = await prisma.appNotification.findMany({
    where: {
      userId: input.userId,
      barberiaId: input.barberiaId,
      ...(input.status ? { status: notificationStatusToDb[input.status] } : {}),
    },
    orderBy: [{ createdAt: 'desc' }],
    take: input.limit,
  });

  return items.map(toNotificationDto);
}

export async function getNotificationUnreadCount(input: {
  userId: string;
  barberiaId: string | null;
}): Promise<NotificationUnreadCountDto> {
  const unreadWhere = {
    userId: input.userId,
    barberiaId: input.barberiaId,
    status: 'UNREAD' as const,
  };
  const [groups, turnoNotifications] = await Promise.all([
    prisma.appNotification.groupBy({
      by: ['area'],
      where: unreadWhere,
      _count: {
        _all: true,
      },
    }),
    prisma.appNotification.findMany({
      where: { ...unreadWhere, entityType: 'Turno' },
      select: { metadata: true },
    }),
  ]);

  const byArea: NotificationUnreadCountDto['byArea'] = {
    appointmentRequests: 0,
    payments: 0,
    subscriptions: 0,
    referrals: 0,
    security: 0,
    inventory: 0,
    sales: 0,
    system: 0,
    general: 0,
  };

  for (const group of groups) {
    byArea[areaKeyFromDb[group.area]] = group._count._all;
  }

  const appointmentTurnos = turnoNotifications.reduce((counts, notification) => {
    const estado = notification.metadata && typeof notification.metadata === 'object' && !Array.isArray(notification.metadata)
      ? notification.metadata.estado
      : null;
    if (estado === 'PENDIENTE') {
      counts.pending += 1;
    }
    if (estado === 'CONFIRMADO') {
      counts.confirmed += 1;
    }
    return counts;
  }, { pending: 0, confirmed: 0 });

  return {
    total: Object.values(byArea).reduce((sum, value) => sum + value, 0),
    appointmentTurnos,
    byArea,
  };
}

export async function markNotificationAsRead(input: {
  userId: string;
  barberiaId: string | null;
  notificationId: string;
}) {
  const result = await prisma.appNotification.updateMany({
    where: {
      id: input.notificationId,
      userId: input.userId,
      barberiaId: input.barberiaId,
      status: 'UNREAD',
    },
    data: {
      status: 'READ',
      readAt: new Date(),
    },
  });

  return result.count;
}

export async function markNotificationsByEntityAsRead(input: {
  userId: string;
  barberiaId: string | null;
  entityType: string;
  entityId: string;
}) {
  const result = await prisma.appNotification.updateMany({
    where: {
      userId: input.userId,
      barberiaId: input.barberiaId,
      entityType: input.entityType,
      entityId: input.entityId,
      status: 'UNREAD',
    },
    data: {
      status: 'READ',
      readAt: new Date(),
    },
  });

  return result.count;
}