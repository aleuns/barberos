import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from './api';
import { useAuth } from './auth';
import { canAccessPermission } from './permissions';

type NotificationAreaCounts = {
  appointmentRequests: number;
  payments: number;
  system: number;
  general: number;
};

type AppNotification = {
  id: string;
  barberiaId?: string | null;
  cuentaId?: string | null;
  userId?: string | null;
  type: 'APPOINTMENT_REQUEST_CREATED' | 'APPOINTMENT_REQUEST_UPDATED' | 'PAYMENT_PENDING' | 'PAYMENT_FAILED' | 'SUBSCRIPTION_PAST_DUE' | 'PUBLIC_CONTACT_RECEIVED' | 'SYSTEM_ALERT_CREATED';
  severity: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  message: string;
  status: 'unread' | 'read' | 'archived' | 'resolved';
  targetUrl?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  createdAt: string;
  readAt?: string | null;
};

type ToastItem = {
  id: string;
  notification: AppNotification;
};

type NotificationsContextValue = {
  notifications: AppNotification[];
  unreadCount: number;
  unreadByArea: NotificationAreaCounts;
  refreshNotifications: () => Promise<void>;
  markNotificationAsRead: (notificationId: string) => Promise<void>;
  markEntityAsRead: (entityType: string, entityId: string) => Promise<void>;
};

const ENABLE_IN_APP_NOTIFICATION_SOUND = true;
const NOTIFICATION_POLL_MS = 30000;
const TOAST_TTL_MS = 8000;

const emptyCounts: NotificationAreaCounts = {
  appointmentRequests: 0,
  payments: 0,
  system: 0,
  general: 0,
};

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

function severityClasses(severity: AppNotification['severity']) {
  switch (severity) {
    case 'success':
      return 'border-emerald-200 bg-emerald-50 text-emerald-950';
    case 'warning':
      return 'border-amber-200 bg-amber-50 text-amber-950';
    case 'critical':
      return 'border-red-200 bg-red-50 text-red-950';
    case 'info':
    default:
      return 'border-copper/30 bg-white text-ink';
  }
}

function NotificationViewport({ toasts, onOpen, onDismiss }: { toasts: ToastItem[]; onOpen: (notification: AppNotification) => void; onDismiss: (toastId: string) => void }) {
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[70] flex w-[min(92vw,24rem)] flex-col gap-3">
      {toasts.map((toast) => (
        <div key={toast.id} className={`pointer-events-auto rounded-[1.5rem] border px-4 py-4 shadow-[0_18px_50px_rgba(28,20,12,0.18)] backdrop-blur ${severityClasses(toast.notification.severity)}`}>
          <div className="flex items-start gap-3">
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(toast.notification)}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-copper">Nueva notificación</p>
              <p className="mt-1 text-sm font-semibold">{toast.notification.title}</p>
              <p className="mt-2 text-sm leading-6 text-stone-700">{toast.notification.message}</p>
            </button>
            <button type="button" className="rounded-full border border-stone-300 px-2 py-1 text-[11px] font-semibold text-stone-600" onClick={() => onDismiss(toast.id)}>
              Cerrar
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function NotificationsProvider({ children }: PropsWithChildren) {
  const navigate = useNavigate();
  const { token, activeBarberiaId, effectiveRole, sessionMode } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadByArea, setUnreadByArea] = useState<NotificationAreaCounts>(emptyCounts);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const bootstrappedRef = useRef(false);
  const seenUnreadIdsRef = useRef<Set<string>>(new Set());
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioUnlockedRef = useRef(false);
  const toastTimeoutsRef = useRef<Map<string, number>>(new Map());

  const canPollNotifications = Boolean(token && activeBarberiaId && sessionMode !== 'PLATFORM_SUPERADMIN' && canAccessPermission(effectiveRole, 'appointments'));

  const dismissToast = useCallback((toastId: string) => {
    const timeoutId = toastTimeoutsRef.current.get(toastId);
    if (timeoutId) {
      window.clearTimeout(timeoutId);
      toastTimeoutsRef.current.delete(toastId);
    }
    setToasts((current) => current.filter((item) => item.id !== toastId));
  }, []);

  const markNotificationAsRead = useCallback(async (notificationId: string) => {
    await api.post(`/notifications/${notificationId}/read`);
    setNotifications((current) => current.map((item) => item.id === notificationId ? { ...item, status: 'read', readAt: new Date().toISOString() } : item));
  }, []);

  const markEntityAsRead = useCallback(async (entityType: string, entityId: string) => {
    await api.post('/notifications/read-entity', { entityType, entityId });
    setNotifications((current) => current.map((item) => item.entityType === entityType && item.entityId === entityId ? { ...item, status: 'read', readAt: item.readAt ?? new Date().toISOString() } : item));
  }, []);

  const playSoftChime = useCallback(() => {
    if (!ENABLE_IN_APP_NOTIFICATION_SOUND || !audioUnlockedRef.current || typeof window === 'undefined') {
      return;
    }

    const AudioContextCtor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) {
      return;
    }

    const context = audioContextRef.current ?? new AudioContextCtor();
    audioContextRef.current = context;
    if (context.state === 'suspended') {
      void context.resume();
    }

    const now = context.currentTime;
    const masterGain = context.createGain();
    masterGain.connect(context.destination);
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.05, now + 0.02);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);

    const primary = context.createOscillator();
    primary.type = 'triangle';
    primary.frequency.setValueAtTime(740, now);
    primary.frequency.exponentialRampToValueAtTime(1046, now + 0.16);
    primary.frequency.exponentialRampToValueAtTime(880, now + 0.4);
    primary.connect(masterGain);

    const harmony = context.createOscillator();
    harmony.type = 'sine';
    harmony.frequency.setValueAtTime(1108, now);
    harmony.frequency.exponentialRampToValueAtTime(1318, now + 0.12);
    harmony.frequency.exponentialRampToValueAtTime(988, now + 0.38);
    harmony.connect(masterGain);

    primary.start(now);
    harmony.start(now + 0.015);
    primary.stop(now + 0.52);
    harmony.stop(now + 0.42);
  }, []);

  const openNotification = useCallback(async (notification: AppNotification) => {
    dismissToast(notification.id);
    if (notification.status === 'unread') {
      try {
        await markNotificationAsRead(notification.id);
      } catch {
        // Ignore transient read failures; navigation is still the primary action.
      }
    }
    if (notification.targetUrl) {
      navigate(notification.targetUrl);
    }
  }, [dismissToast, markNotificationAsRead, navigate]);

  const refreshNotifications = useCallback(async () => {
    if (!canPollNotifications) {
      setNotifications([]);
      setUnreadCount(0);
      setUnreadByArea(emptyCounts);
      return;
    }

    const [countResponse, unreadResponse] = await Promise.all([
      api.get<{ total: number; byArea: NotificationAreaCounts }>('/notifications/unread-count'),
      api.get<AppNotification[]>('/notifications', { params: { limit: 12, status: 'unread' } }),
    ]);

    const nextUnread = unreadResponse.data ?? [];
    setUnreadCount(countResponse.data.total ?? 0);
    setUnreadByArea(countResponse.data.byArea ?? emptyCounts);
    setNotifications(nextUnread);

    const nextUnreadIds = new Set(nextUnread.map((item) => item.id));
    if (!bootstrappedRef.current) {
      seenUnreadIdsRef.current = nextUnreadIds;
      bootstrappedRef.current = true;
      return;
    }

    const newNotifications = nextUnread.filter((item) => !seenUnreadIdsRef.current.has(item.id));
    seenUnreadIdsRef.current = nextUnreadIds;

    if (newNotifications.length === 0) {
      return;
    }

    setToasts((current) => {
      const existing = new Set(current.map((item) => item.id));
      const additions = newNotifications.filter((item) => !existing.has(item.id)).map((item) => ({ id: item.id, notification: item }));

      for (const toast of additions) {
        const timeoutId = window.setTimeout(() => dismissToast(toast.id), TOAST_TTL_MS);
        toastTimeoutsRef.current.set(toast.id, timeoutId);
      }

      return [...additions, ...current].slice(0, 4);
    });

    playSoftChime();
  }, [canPollNotifications, dismissToast, playSoftChime]);

  useEffect(() => {
    if (!canPollNotifications) {
      bootstrappedRef.current = false;
      seenUnreadIdsRef.current = new Set();
      setToasts([]);
      return;
    }

    let cancelled = false;

    async function tick() {
      try {
        await refreshNotifications();
      } catch {
        if (!cancelled) {
          setUnreadCount(0);
          setUnreadByArea(emptyCounts);
        }
      }
    }

    void tick();
    const intervalId = window.setInterval(() => {
      void tick();
    }, NOTIFICATION_POLL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [canPollNotifications, refreshNotifications]);

  useEffect(() => {
    function unlockAudio() {
      audioUnlockedRef.current = true;
      if (audioContextRef.current?.state === 'suspended') {
        void audioContextRef.current.resume();
      }
    }

    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('keydown', unlockAudio);

    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      for (const timeoutId of toastTimeoutsRef.current.values()) {
        window.clearTimeout(timeoutId);
      }
      toastTimeoutsRef.current.clear();
      void audioContextRef.current?.close();
      audioContextRef.current = null;
    };
  }, []);

  const value = useMemo<NotificationsContextValue>(() => ({
    notifications,
    unreadCount,
    unreadByArea,
    refreshNotifications,
    markNotificationAsRead,
    markEntityAsRead,
  }), [markEntityAsRead, markNotificationAsRead, notifications, refreshNotifications, unreadByArea, unreadCount]);

  return (
    <NotificationsContext.Provider value={value}>
      {children}
      <NotificationViewport toasts={toasts} onOpen={openNotification} onDismiss={dismissToast} />
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationsContext);
  if (!context) {
    throw new Error('useNotifications must be used within NotificationsProvider');
  }

  return context;
}