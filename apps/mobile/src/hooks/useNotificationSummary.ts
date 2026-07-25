import type { NotificationUnreadCountDto } from '@barberos/shared';
import { useQuery } from '@tanstack/react-query';
import { mobileApi } from '../api/mobileApi';
import { useAuth } from '../auth/AuthProvider';

export function useNotificationSummary() {
  const { status } = useAuth();

  return useQuery({
    queryKey: ['notifications.unread-count'],
    queryFn: () => mobileApi.httpClient.get<NotificationUnreadCountDto>('/notifications/unread-count'),
    enabled: status === 'signed-in',
    staleTime: 30_000,
  });
}
