import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BellRing,
  BadgeCheck,
  CircleAlert,
  Info,
  OctagonAlert,
  RefreshCw,
  Settings,
  TriangleAlert,
} from 'lucide-react';
import {
  getNotificationAreaLabel,
  getNotificationSeverityLabel,
  type AppNotificationDto,
  type NotificationStatus,
} from '@barberos/shared';
import { api } from '../lib/api';
import { useNotifications } from '../lib/notifications';

type FilterStatus = 'all' | NotificationStatus;

function severityMeta(severity: AppNotificationDto['severity']) {
  switch (severity) {
    case 'success':
      return {
        icon: <BadgeCheck size={16} aria-hidden="true" />,
        cardClassName: 'border-emerald-200 bg-emerald-50 text-emerald-950',
        pillClassName: 'bg-emerald-100 text-emerald-900',
      };
    case 'action_required':
      return {
        icon: <BellRing size={16} aria-hidden="true" />,
        cardClassName: 'border-orange-200 bg-orange-50 text-orange-950',
        pillClassName: 'bg-orange-100 text-orange-900',
      };
    case 'warning':
      return {
        icon: <TriangleAlert size={16} aria-hidden="true" />,
        cardClassName: 'border-amber-200 bg-amber-50 text-amber-950',
        pillClassName: 'bg-amber-100 text-amber-900',
      };
    case 'error':
      return {
        icon: <CircleAlert size={16} aria-hidden="true" />,
        cardClassName: 'border-red-200 bg-red-50 text-red-950',
        pillClassName: 'bg-red-100 text-red-900',
      };
    case 'critical':
      return {
        icon: <OctagonAlert size={16} aria-hidden="true" />,
        cardClassName: 'border-red-300 bg-red-100 text-red-950',
        pillClassName: 'bg-red-200 text-red-950',
      };
    case 'info':
    default:
      return {
        icon: <Info size={16} aria-hidden="true" />,
        cardClassName: 'border-sky-200 bg-sky-50 text-sky-950',
        pillClassName: 'bg-sky-100 text-sky-900',
      };
  }
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function resolveNotificationActionLabel(notification: AppNotificationDto) {
  if (notification.type === 'REFERRAL_ACCOUNT_CONVERTED') {
    return 'Ver referido';
  }

  return 'Abrir';
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const { markNotificationAsRead, refreshNotifications, preferences } = useNotifications();
  const [items, setItems] = useState<AppNotificationDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadNotifications(filter: FilterStatus) {
    setLoading(true);
    setError(null);

    try {
      const response = await api.get<AppNotificationDto[]>('/notifications', {
        params: {
          limit: 50,
          ...(filter === 'all' ? {} : { status: filter }),
        },
      });
      setItems(response.data ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar las notificaciones.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadNotifications(statusFilter);
  }, [statusFilter]);

  const unreadItems = useMemo(() => items.filter((item) => item.status === 'unread').length, [items]);

  async function handleMarkAsRead(notification: AppNotificationDto) {
    if (notification.status !== 'unread') {
      return;
    }

    await markNotificationAsRead(notification.id);
    setItems((current) => current.map((item) => (
      item.id === notification.id
        ? { ...item, status: 'read', readAt: new Date().toISOString() }
        : item
    )));
  }

  async function handleOpen(notification: AppNotificationDto) {
    await handleMarkAsRead(notification);
    if (notification.targetUrl) {
      navigate(notification.targetUrl);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-[2rem] border border-stone-200 bg-white/90 p-6 shadow-[0_20px_60px_rgba(28,20,12,0.06)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.24em] text-copper">Bandeja</p>
            <h1 className="mt-2 font-display text-3xl font-semibold text-ink">Notificaciones</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-stone-600">
              La bandeja conserva las notificaciones aunque un toast se cierre o no se muestre. Tu configuracion actual permite {preferences.maxVisibleToasts} toast{preferences.maxVisibleToasts === 1 ? '' : 's'} visibles y sonido {preferences.soundEnabled ? 'activo' : 'desactivado'}.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                void refreshNotifications();
                void loadNotifications(statusFilter);
              }}
              className="inline-flex items-center gap-2 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-100"
            >
              <RefreshCw size={16} aria-hidden="true" />
              Actualizar
            </button>
            <Link
              to="/app/configuracion/preferencias"
              className="inline-flex items-center gap-2 rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-black"
            >
              <Settings size={16} aria-hidden="true" />
              Preferencias
            </Link>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          {[
            { key: 'all' as const, label: `Todas (${items.length})` },
            { key: 'unread' as const, label: `No leidas (${unreadItems})` },
            { key: 'read' as const, label: 'Leidas' },
          ].map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => setStatusFilter(option.key)}
              className={statusFilter === option.key
                ? 'rounded-full bg-stone-950 px-4 py-2 text-sm font-semibold text-white'
                : 'rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-100'}
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>

      {loading ? (
        <div className="rounded-[2rem] border border-stone-200 bg-white/80 p-10 text-center text-sm text-stone-500">
          Cargando notificaciones...
        </div>
      ) : null}

      {!loading && error ? (
        <div className="rounded-[2rem] border border-red-200 bg-red-50 p-6 text-sm text-red-900">
          {error}
        </div>
      ) : null}

      {!loading && !error && items.length === 0 ? (
        <div className="rounded-[2rem] border border-stone-200 bg-white/80 p-10 text-center">
          <p className="text-sm uppercase tracking-[0.2em] text-stone-500">Sin novedades</p>
          <p className="mt-2 text-sm text-stone-600">No hay notificaciones para el filtro seleccionado.</p>
        </div>
      ) : null}

      {!loading && !error ? (
        <div className="space-y-4">
          {items.map((notification) => {
            const tone = severityMeta(notification.severity);

            return (
              <article key={notification.id} className={`rounded-[1.75rem] border p-5 shadow-[0_18px_40px_rgba(28,20,12,0.06)] ${tone.cardClassName}`}>
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] ${tone.pillClassName}`}>
                        {tone.icon}
                        <span>{getNotificationSeverityLabel(notification.severity)}</span>
                      </span>
                      <span className="rounded-full bg-white/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-stone-700">
                        {getNotificationAreaLabel(notification.area)}
                      </span>
                      <span className="text-xs font-medium text-current/70">{formatTimestamp(notification.createdAt)}</span>
                    </div>

                    <h2 className="mt-4 text-lg font-semibold text-current">{notification.title}</h2>
                    <p className="mt-2 max-w-3xl text-sm leading-6 text-current/85">{notification.message}</p>
                  </div>

                  <div className="flex flex-wrap gap-2 lg:justify-end">
                    {notification.status === 'unread' ? (
                      <button
                        type="button"
                        onClick={() => void handleMarkAsRead(notification)}
                        className="rounded-2xl border border-current/20 bg-white/70 px-4 py-2 text-sm font-semibold text-current transition hover:bg-white"
                      >
                        Marcar leida
                      </button>
                    ) : (
                      <span className="rounded-2xl border border-current/15 bg-white/60 px-4 py-2 text-sm font-semibold text-current/80">
                        Leida
                      </span>
                    )}
                    {notification.targetUrl ? (
                      <button
                        type="button"
                        onClick={() => void handleOpen(notification)}
                        className="rounded-2xl bg-stone-950 px-4 py-2 text-sm font-semibold text-white transition hover:bg-black"
                      >
                        {resolveNotificationActionLabel(notification)}
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}