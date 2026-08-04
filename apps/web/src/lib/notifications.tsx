import {
  ArrowRight,
  BadgeCheck,
  BellRing,
  CircleAlert,
  Info,
  OctagonAlert,
  TriangleAlert,
  X,
} from 'lucide-react';
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AppNotificationDto, NotificationPreferences, NotificationSeverity, NotificationUnreadCountDto } from '@barberos/shared';
import { api } from './api';
import { useAuth } from './auth';
import {
  buildToastStack,
  isNotificationToast,
  type NotificationToastItem,
} from './notificationToasts';
import {
  loadNotificationPreferences,
  mergeNotificationPreferences,
  resolveNotificationToastDuration,
  saveNotificationPreferences,
  isNotificationAreaEnabled,
  type NotificationPreferencesPatch,
} from './notificationPreferences';

type NotificationAreaCounts = NotificationUnreadCountDto['byArea'];
type AppointmentTurnoCounts = NotificationUnreadCountDto['appointmentTurnos'];
type AppNotification = AppNotificationDto;
type ActionToastInput = {
  title: string;
  message: string;
  severity?: NotificationSeverity;
  durationMs?: number | null;
};

type ActionToastItem = {
  id: string;
  kind: 'action';
  severity: NotificationSeverity;
  title: string;
  message: string;
  createdAt: string;
  durationMs: number | null;
};

type ToastItem = NotificationToastItem | ActionToastItem;

type NotificationsContextValue = {
  notifications: AppNotification[];
  unreadCount: number;
  unreadByArea: NotificationAreaCounts;
  unreadAppointmentTurnos: AppointmentTurnoCounts;
  preferences: NotificationPreferences;
  refreshNotifications: () => Promise<void>;
  markNotificationAsRead: (notificationId: string) => Promise<void>;
  markEntityAsRead: (entityType: string, entityId: string) => Promise<void>;
  updatePreferences: (patch: NotificationPreferencesPatch) => void;
  pushToast: (input: ActionToastInput) => void;
};

const NOTIFICATION_POLL_MS = 30000;

const emptyCounts: NotificationAreaCounts = {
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

const emptyAppointmentTurnoCounts: AppointmentTurnoCounts = {
  pending: 0,
  confirmed: 0,
};

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

function severityMeta(severity: AppNotification['severity']): {
  label: string;
  icon: ReactNode;
  cardClassName: string;
  pillClassName: string;
  actionClassName: string;
} {
  switch (severity) {
    case 'success':
      return {
        label: 'Exito',
        icon: <BadgeCheck size={16} aria-hidden="true" />,
        cardClassName: 'border-emerald-200 bg-emerald-50/95 text-emerald-950',
        pillClassName: 'bg-emerald-100 text-emerald-900',
        actionClassName: 'border-emerald-300 text-emerald-900 hover:bg-emerald-100',
      };
    case 'action_required':
      return {
        label: 'Accion requerida',
        icon: <BellRing size={16} aria-hidden="true" />,
        cardClassName: 'border-orange-200 bg-orange-50/95 text-orange-950',
        pillClassName: 'bg-orange-100 text-orange-900',
        actionClassName: 'border-orange-300 text-orange-900 hover:bg-orange-100',
      };
    case 'warning':
      return {
        label: 'Advertencia',
        icon: <TriangleAlert size={16} aria-hidden="true" />,
        cardClassName: 'border-amber-200 bg-amber-50/95 text-amber-950',
        pillClassName: 'bg-amber-100 text-amber-900',
        actionClassName: 'border-amber-300 text-amber-900 hover:bg-amber-100',
      };
    case 'error':
      return {
        label: 'Error',
        icon: <CircleAlert size={16} aria-hidden="true" />,
        cardClassName: 'border-red-200 bg-red-50/95 text-red-950',
        pillClassName: 'bg-red-100 text-red-900',
        actionClassName: 'border-red-300 text-red-900 hover:bg-red-100',
      };
    case 'critical':
      return {
        label: 'Critica',
        icon: <OctagonAlert size={16} aria-hidden="true" />,
        cardClassName: 'border-red-300 bg-red-100/95 text-red-950',
        pillClassName: 'bg-red-200 text-red-950',
        actionClassName: 'border-red-400 text-red-950 hover:bg-red-200',
      };
    case 'info':
    default:
      return {
        label: 'Informacion',
        icon: <Info size={16} aria-hidden="true" />,
        cardClassName: 'border-sky-200 bg-sky-50/95 text-sky-950',
        pillClassName: 'bg-sky-100 text-sky-900',
        actionClassName: 'border-sky-300 text-sky-900 hover:bg-sky-100',
      };
  }
}

function getToastDuration(item: ToastItem, preferences: NotificationPreferences) {
  if (item.kind === 'action') {
    return item.durationMs ?? resolveNotificationToastDuration(item.severity, preferences);
  }

  if (!preferences.autoDismissEnabled) {
    return null;
  }

  if (item.kind === 'summary') {
    return Math.max(4000, Math.min(10000, preferences.defaultToastDurationMs));
  }

  return resolveNotificationToastDuration(item.severity, preferences);
}

function stackMixedToasts(current: ToastItem[], incoming: AppNotificationDto[], maxVisibleToasts: number) {
  const safeLimit = Math.max(1, maxVisibleToasts);
  const actionToasts = current.filter((item): item is ActionToastItem => item.kind === 'action').slice(0, safeLimit);
  const remainingSlots = safeLimit - actionToasts.length;

  if (remainingSlots <= 0) {
    return actionToasts;
  }

  const notificationToasts = current.filter((item): item is NotificationToastItem => item.kind !== 'action');
  return [...actionToasts, ...buildToastStack(notificationToasts, incoming, remainingSlots)];
}

function NotificationViewport({
  toasts,
  onOpen,
  onDismiss,
}: {
  toasts: ToastItem[];
  onOpen: (notification: AppNotification) => void;
  onDismiss: (toastId: string) => void;
}) {
  return (
    <div aria-live="polite" aria-relevant="additions text" className="pointer-events-none fixed right-4 top-4 z-[70] flex w-[min(92vw,24rem)] flex-col gap-3">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.severity === 'critical' || toast.severity === 'error' ? 'alert' : 'status'}
          className={`pointer-events-auto rounded-[1.5rem] border px-4 py-4 shadow-[0_18px_50px_rgba(28,20,12,0.18)] backdrop-blur ${severityMeta(toast.severity).cardClassName}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] ${severityMeta(toast.severity).pillClassName}`}>
                  {severityMeta(toast.severity).icon}
                  <span>{severityMeta(toast.severity).label}</span>
                </span>
              </div>
              <p className="mt-3 text-sm font-semibold text-current">{toast.title}</p>
              <p className="mt-2 text-sm leading-6 text-current/85">{toast.message}</p>
              {toast.kind === 'notification' && toast.targetUrl ? (
                <button
                  type="button"
                  className={`mt-4 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${severityMeta(toast.severity).actionClassName}`}
                  onClick={() => onOpen(toast.notification!)}
                >
                  Ver
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <button
              type="button"
              aria-label="Cerrar notificacion"
              className="rounded-full border border-black/10 bg-white/70 p-2 text-current transition hover:bg-white"
              onClick={() => onDismiss(toast.id)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function NotificationsProvider({ children }: PropsWithChildren) {
  const navigate = useNavigate();
  const { token, activeBarberiaId, sessionMode } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadByArea, setUnreadByArea] = useState<NotificationAreaCounts>(emptyCounts);
  const [unreadAppointmentTurnos, setUnreadAppointmentTurnos] = useState<AppointmentTurnoCounts>(emptyAppointmentTurnoCounts);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreferences>(() => loadNotificationPreferences());
  const bootstrappedRef = useRef(false);
  const seenUnreadIdsRef = useRef<Set<string>>(new Set());
  const unreadCountRef = useRef(0);
  const unreadCountsKeyRef = useRef(JSON.stringify(emptyCounts));
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioUnlockedRef = useRef(false);
  const toastTimeoutsRef = useRef<Map<string, number>>(new Map());

  const canPollNotifications = Boolean(token && (sessionMode === 'PLATFORM_SUPERADMIN' || activeBarberiaId));

  const dismissToast = useCallback((toastId: string) => {
    const timeoutId = toastTimeoutsRef.current.get(toastId);
    if (timeoutId) {
      window.clearTimeout(timeoutId);
      toastTimeoutsRef.current.delete(toastId);
    }
    setToasts((current) => current.filter((item) => item.id !== toastId));
  }, []);

  const updatePreferences = useCallback((patch: NotificationPreferencesPatch) => {
    setPreferences((current) => {
      const next = mergeNotificationPreferences(current, patch);
      saveNotificationPreferences(next);
      return next;
    });
  }, []);

  const pushToast = useCallback((input: ActionToastInput) => {
    const toast: ActionToastItem = {
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `action-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      kind: 'action',
      severity: input.severity ?? 'info',
      title: input.title,
      message: input.message,
      createdAt: new Date().toISOString(),
      durationMs: input.durationMs ?? null,
    };

    setToasts((current) => stackMixedToasts([toast, ...current], [], preferences.maxVisibleToasts));
  }, [preferences.maxVisibleToasts]);

  const markNotificationAsRead = useCallback(async (notificationId: string) => {
    const response = await api.post<{ ok: boolean; updated?: number }>(`/notifications/${notificationId}/read`);
    if (!response.data?.updated || response.data.updated <= 0) {
      return;
    }

    setNotifications((current) => {
      const matched = current.find((item) => item.id === notificationId);
      if (!matched) {
        return current;
      }

      setUnreadCount((value) => {
        const nextValue = Math.max(0, value - 1);
        unreadCountRef.current = nextValue;
        return nextValue;
      });
      setUnreadByArea((currentCounts) => {
        const nextCounts = {
          ...currentCounts,
          [matched.area]: Math.max(0, currentCounts[matched.area] - 1),
        };
        unreadCountsKeyRef.current = JSON.stringify(nextCounts);
        return nextCounts;
      });

      return current.filter((item) => item.id !== notificationId);
    });
  }, []);

  const markEntityAsRead = useCallback(async (entityType: string, entityId: string) => {
    const response = await api.post<{ ok: boolean; updated?: number }>('/notifications/read-entity', { entityType, entityId });
    if (!response.data?.updated || response.data.updated <= 0) {
      return;
    }

    setNotifications((current) => {
      const matched = current.filter((item) => item.entityType === entityType && item.entityId === entityId);
      if (matched.length === 0) {
        return current;
      }

      setUnreadCount((value) => {
        const nextValue = Math.max(0, value - matched.length);
        unreadCountRef.current = nextValue;
        return nextValue;
      });
      setUnreadByArea((currentCounts) => {
        const nextCounts = { ...currentCounts };
        for (const item of matched) {
          nextCounts[item.area] = Math.max(0, nextCounts[item.area] - 1);
        }
        unreadCountsKeyRef.current = JSON.stringify(nextCounts);
        return nextCounts;
      });

      return current.filter((item) => !(item.entityType === entityType && item.entityId === entityId));
    });
  }, []);

  const playSoftChime = useCallback(() => {
    if (!preferences.soundEnabled || !audioUnlockedRef.current || typeof window === 'undefined') {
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
  }, [preferences.soundEnabled]);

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

  const syncUnreadNotifications = useCallback(async () => {
    const unreadResponse = await api.get<AppNotification[]>('/notifications', { params: { limit: 12, status: 'unread' } });
    const nextUnread = unreadResponse.data ?? [];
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

    const toastableNotifications = newNotifications.filter((item) => isNotificationAreaEnabled(item.area, preferences));
    if (toastableNotifications.length === 0) {
      return;
    }

    setToasts((current) => stackMixedToasts(current, toastableNotifications, preferences.maxVisibleToasts));
    playSoftChime();
  }, [playSoftChime, preferences]);

  const refreshNotifications = useCallback(async () => {
    if (!canPollNotifications) {
      setNotifications([]);
      setUnreadCount(0);
      setUnreadByArea(emptyCounts);
      setUnreadAppointmentTurnos(emptyAppointmentTurnoCounts);
      unreadCountRef.current = 0;
      unreadCountsKeyRef.current = JSON.stringify(emptyCounts);
      return;
    }

    const countResponse = await api.get<{ total: number; byArea: NotificationAreaCounts; appointmentTurnos: AppointmentTurnoCounts }>('/notifications/unread-count');
    const nextTotal = countResponse.data.total ?? 0;
    const nextByArea = countResponse.data.byArea ?? emptyCounts;
    unreadCountRef.current = nextTotal;
    unreadCountsKeyRef.current = JSON.stringify(nextByArea);
    setUnreadCount(nextTotal);
    setUnreadByArea(nextByArea);
    setUnreadAppointmentTurnos(countResponse.data.appointmentTurnos ?? emptyAppointmentTurnoCounts);
    await syncUnreadNotifications();
  }, [canPollNotifications, syncUnreadNotifications]);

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
        const countResponse = await api.get<{ total: number; byArea: NotificationAreaCounts; appointmentTurnos: AppointmentTurnoCounts }>('/notifications/unread-count');
        const nextTotal = countResponse.data.total ?? 0;
        const nextByArea = countResponse.data.byArea ?? emptyCounts;
        const nextByAreaKey = JSON.stringify(nextByArea);
        const shouldRefreshUnread = !bootstrappedRef.current
          || nextTotal !== unreadCountRef.current
          || nextByAreaKey !== unreadCountsKeyRef.current;

        unreadCountRef.current = nextTotal;
        unreadCountsKeyRef.current = nextByAreaKey;
        setUnreadCount(nextTotal);
        setUnreadByArea(nextByArea);
        setUnreadAppointmentTurnos(countResponse.data.appointmentTurnos ?? emptyAppointmentTurnoCounts);

        if (shouldRefreshUnread) {
          await syncUnreadNotifications();
        }
      } catch {
        if (!cancelled) {
          setUnreadCount(0);
          setUnreadByArea(emptyCounts);
          setUnreadAppointmentTurnos(emptyAppointmentTurnoCounts);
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
  }, [canPollNotifications, refreshNotifications, syncUnreadNotifications]);

  useEffect(() => {
    setToasts((current) => stackMixedToasts(current, [], preferences.maxVisibleToasts));
  }, [preferences.maxVisibleToasts]);

  useEffect(() => {
    const nextIds = new Set(toasts.map((item) => item.id));

    for (const [toastId, timeoutId] of toastTimeoutsRef.current.entries()) {
      if (!nextIds.has(toastId)) {
        window.clearTimeout(timeoutId);
        toastTimeoutsRef.current.delete(toastId);
      }
    }

    for (const toast of toasts) {
      if (toastTimeoutsRef.current.has(toast.id)) {
        continue;
      }

      const duration = getToastDuration(toast, preferences);
      if (duration == null) {
        continue;
      }

      const timeoutId = window.setTimeout(() => dismissToast(toast.id), duration);
      toastTimeoutsRef.current.set(toast.id, timeoutId);
    }
  }, [dismissToast, preferences, toasts]);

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
    unreadAppointmentTurnos,
    preferences,
    refreshNotifications,
    markNotificationAsRead,
    markEntityAsRead,
    updatePreferences,
    pushToast,
  }), [markEntityAsRead, markNotificationAsRead, notifications, preferences, pushToast, refreshNotifications, unreadAppointmentTurnos, unreadByArea, unreadCount, updatePreferences]);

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