import { Prisma } from '@prisma/client';
import { formatLocalDateInputValue } from '@barberos/shared';
import { prisma } from '../lib/prisma';

type LandingAssistantMetricsRange = 'today' | '7d' | '30d';

type LandingAssistantMetricsDailyPoint = {
  date: string;
  conversationsStarted: number;
  bookingRequestsCreated: number;
  appointmentsConfirmed: number;
  handoffsRequested: number;
  noAvailabilityCount: number;
};

export type LandingAssistantMetricsSnapshot = {
  range: LandingAssistantMetricsRange;
  conversationsStarted: number;
  bookingRequestsCreated: number;
  appointmentsConfirmed: number;
  handoffsRequested: number;
  noAvailabilityCount: number;
  botResolvedCount: number;
  lastActivityAt: string | null;
  dailySeries: LandingAssistantMetricsDailyPoint[];
};

const noAvailabilityMessage = 'No encontré horarios disponibles para esa fecha. Podés probar otra fecha o pedir hablar con el salón.';

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, amount: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function resolveRangeBounds(range: LandingAssistantMetricsRange, now = new Date()) {
  const dayStart = startOfDay(now);
  switch (range) {
    case '7d':
      return { start: addDays(dayStart, -6), end: addDays(dayStart, 1) };
    case '30d':
      return { start: addDays(dayStart, -29), end: addDays(dayStart, 1) };
    case 'today':
    default:
      return { start: dayStart, end: addDays(dayStart, 1) };
  }
}

function asRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function resolveThreadBranchId(metadataJson: Prisma.JsonValue | null | undefined) {
  const metadata = asRecord(metadataJson);
  const booking = asRecord(metadata?.booking as Prisma.JsonValue | undefined);
  return typeof booking?.branchId === 'string' ? booking.branchId : null;
}

function createEmptySeries(start: Date, end: Date) {
  const series = new Map<string, LandingAssistantMetricsDailyPoint>();
  for (let cursor = new Date(start); cursor < end; cursor = addDays(cursor, 1)) {
    const key = formatLocalDateInputValue(cursor);
    series.set(key, {
      date: key,
      conversationsStarted: 0,
      bookingRequestsCreated: 0,
      appointmentsConfirmed: 0,
      handoffsRequested: 0,
      noAvailabilityCount: 0,
    });
  }

  return series;
}

export async function getLandingAssistantMetrics(input: {
  barberiaId: string;
  sucursalId?: string | null;
  allSucursales?: boolean;
  range: LandingAssistantMetricsRange;
  now?: Date;
}) : Promise<LandingAssistantMetricsSnapshot> {
  const db = prisma;
  const now = input.now ?? new Date();
  const { start, end } = resolveRangeBounds(input.range, now);
  const applySucursalScope = !input.allSucursales && Boolean(input.sucursalId);
  const scopedSucursalId = applySucursalScope ? input.sucursalId! : null;

  const candidateThreads = await db.conversationThread.findMany({
    where: {
      barberiaId: input.barberiaId,
      channel: 'LANDING_ASSISTANT',
      OR: [
        { createdAt: { gte: start, lt: end } },
        { botPausedAt: { gte: start, lt: end } },
        { resolvedAt: { gte: start, lt: end } },
        { lastMessageAt: { gte: start, lt: end } },
      ],
    },
    select: {
      id: true,
      sucursalId: true,
      createdAt: true,
      botPausedAt: true,
      resolvedAt: true,
      lastMessageAt: true,
      handoffReason: true,
      metadataJson: true,
      bookingSession: {
        select: {
          createdPublicBookingRequestId: true,
          createdTurnoId: true,
        },
      },
    },
  });

  const relatedRequestIds = candidateThreads
    .map((thread) => thread.bookingSession?.createdPublicBookingRequestId ?? null)
    .filter((value): value is string => Boolean(value));
  const relatedTurnoIds = candidateThreads
    .map((thread) => thread.bookingSession?.createdTurnoId ?? null)
    .filter((value): value is string => Boolean(value));

  const [relatedRequests, relatedTurnos] = await Promise.all([
    relatedRequestIds.length
      ? db.publicBookingRequest.findMany({
          where: { id: { in: relatedRequestIds } },
          select: { id: true, sucursalId: true },
        })
      : Promise.resolve([]),
    relatedTurnoIds.length
      ? db.turno.findMany({
          where: { id: { in: relatedTurnoIds } },
          select: { id: true, sucursalId: true },
        })
      : Promise.resolve([]),
  ]);

  const requestBranchById = new Map(relatedRequests.map((item) => [item.id, item.sucursalId]));
  const turnoBranchById = new Map(relatedTurnos.map((item) => [item.id, item.sucursalId]));

  const scopedThreads = candidateThreads.filter((thread) => {
    if (!scopedSucursalId) {
      return true;
    }

    const requestBranchId = thread.bookingSession?.createdPublicBookingRequestId
      ? requestBranchById.get(thread.bookingSession.createdPublicBookingRequestId)
      : null;
    const turnoBranchId = thread.bookingSession?.createdTurnoId
      ? turnoBranchById.get(thread.bookingSession.createdTurnoId)
      : null;
    const metadataBranchId = resolveThreadBranchId(thread.metadataJson);

    return thread.sucursalId === scopedSucursalId
      || requestBranchId === scopedSucursalId
      || turnoBranchId === scopedSucursalId
      || metadataBranchId === scopedSucursalId;
  });

  const scopedThreadIds = scopedThreads.map((thread) => thread.id);
  const [bookingRequests, approvedRequests, noAvailabilityMessages] = scopedThreadIds.length
    ? await Promise.all([
        db.publicBookingRequest.findMany({
          where: {
            barberiaId: input.barberiaId,
            source: 'PUBLIC_LANDING',
            whatsappThreadId: { in: scopedThreadIds },
            createdAt: { gte: start, lt: end },
            ...(scopedSucursalId ? { sucursalId: scopedSucursalId } : {}),
          },
          select: { id: true, createdAt: true, sucursalId: true },
        }),
        db.publicBookingRequest.findMany({
          where: {
            barberiaId: input.barberiaId,
            source: 'PUBLIC_LANDING',
            whatsappThreadId: { in: scopedThreadIds },
            approvedAt: { gte: start, lt: end },
            approvedTurnoId: { not: null },
            ...(scopedSucursalId ? { sucursalId: scopedSucursalId } : {}),
          },
          select: { id: true, approvedAt: true, sucursalId: true },
        }),
        db.conversationMessage.findMany({
        where: {
          barberiaId: input.barberiaId,
          threadId: { in: scopedThreadIds },
          channel: 'LANDING_ASSISTANT',
          direction: 'OUTBOUND',
          createdAt: { gte: start, lt: end },
          textBody: noAvailabilityMessage,
        },
        select: { id: true, createdAt: true },
      }),
      ])
    : [[], [], []];

  const series = createEmptySeries(start, end);
  const increment = (date: Date, field: keyof Omit<LandingAssistantMetricsDailyPoint, 'date'>) => {
    const key = formatLocalDateInputValue(date);
    const point = series.get(key);
    if (point) {
      point[field] += 1;
    }
  };

  scopedThreads.forEach((thread) => {
    if (thread.createdAt >= start && thread.createdAt < end) {
      increment(thread.createdAt, 'conversationsStarted');
    }
    if (thread.botPausedAt && thread.handoffReason === 'CUSTOMER_REQUESTED_HUMAN' && thread.botPausedAt >= start && thread.botPausedAt < end) {
      increment(thread.botPausedAt, 'handoffsRequested');
    }
  });

  bookingRequests.forEach((request) => {
    increment(request.createdAt, 'bookingRequestsCreated');
  });

  approvedRequests.forEach((request) => {
    if (request.approvedAt) {
      increment(request.approvedAt, 'appointmentsConfirmed');
    }
  });

  noAvailabilityMessages.forEach((message) => {
    increment(message.createdAt, 'noAvailabilityCount');
  });

  const lastActivity = scopedThreads.reduce<Date | null>((latest, thread) => {
    if (!thread.lastMessageAt || thread.lastMessageAt < start || thread.lastMessageAt >= end) {
      return latest;
    }

    if (!latest || thread.lastMessageAt > latest) {
      return thread.lastMessageAt;
    }

    return latest;
  }, null);

  const handoffsRequested = scopedThreads.filter((thread) => thread.botPausedAt && thread.handoffReason === 'CUSTOMER_REQUESTED_HUMAN' && thread.botPausedAt >= start && thread.botPausedAt < end).length;
  const botResolvedCount = scopedThreads.filter((thread) => thread.resolvedAt && thread.resolvedAt >= start && thread.resolvedAt < end).length;

  return {
    range: input.range,
    conversationsStarted: scopedThreads.filter((thread) => thread.createdAt >= start && thread.createdAt < end).length,
    bookingRequestsCreated: bookingRequests.length,
    appointmentsConfirmed: approvedRequests.length,
    handoffsRequested,
    noAvailabilityCount: noAvailabilityMessages.length,
    botResolvedCount,
    lastActivityAt: lastActivity ? lastActivity.toISOString() : null,
    dailySeries: Array.from(series.values()),
  };
}