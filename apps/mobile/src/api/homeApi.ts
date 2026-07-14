import type { AppointmentRecord } from '@barberos/api-client';
import type { NotificationUnreadCountDto } from '@barberos/shared';
import { getLocalDateString } from '@barberos/shared';
import { mobileApi } from './mobileApi';

export type HomeCashSummary = {
  totalIngresos: number;
  totalEgresos: number;
  saldo: number;
};

export type HomeTodayData = {
  turnos: AppointmentRecord[];
  notifications: NotificationUnreadCountDto | null;
  cashSummary: HomeCashSummary | null;
  cashErrorCode: number | null;
  requestedDate: string;
};

export async function fetchHomeToday() : Promise<HomeTodayData> {
  const requestedDate = getLocalDateString(new Date(), 'America/Argentina/Buenos_Aires');

  const [appointmentsResult, notificationsResult, cashResult] = await Promise.allSettled([
    mobileApi.appointmentsClient.list({ fecha: requestedDate }),
    mobileApi.httpClient.get<NotificationUnreadCountDto>('/notifications/unread-count'),
    mobileApi.httpClient.get<HomeCashSummary & { movimientos?: unknown[] }>('/caja/diaria', { params: { fecha: requestedDate } }),
  ]);

  const notifications = notificationsResult.status === 'fulfilled'
    ? notificationsResult.value
    : null;

  let cashSummary: HomeCashSummary | null = null;
  let cashErrorCode: number | null = null;

  if (cashResult.status === 'fulfilled') {
    cashSummary = {
      totalIngresos: cashResult.value.totalIngresos,
      totalEgresos: cashResult.value.totalEgresos,
      saldo: cashResult.value.saldo,
    };
  } else {
    const error = cashResult.reason as { response?: { status?: number } } | undefined;
    cashErrorCode = error?.response?.status ?? null;
  }

  if (appointmentsResult.status === 'rejected') {
    throw appointmentsResult.reason;
  }

  return {
    turnos: appointmentsResult.value,
    notifications,
    cashSummary,
    cashErrorCode,
    requestedDate,
  };
}