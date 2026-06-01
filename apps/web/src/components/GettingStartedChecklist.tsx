import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DashboardApiSnapshot } from '../lib/insights';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useOnboarding, type OnboardingChecklistItemId } from '../lib/onboarding';

type GettingStartedChecklistProps = {
  dashboard: DashboardApiSnapshot | null;
};

type ChecklistSignals = {
  productsCount: number;
  usersCount: number;
  landingConfigured: boolean;
  publicBookingConfigured: boolean;
  openingCashConfigured: boolean;
};

type ChecklistItem = {
  id: OnboardingChecklistItemId;
  title: string;
  description: string;
  href: string;
};

const defaultSignals: ChecklistSignals = {
  productsCount: 0,
  usersCount: 1,
  landingConfigured: false,
  publicBookingConfigured: false,
  openingCashConfigured: false,
};

const checklistItems: ChecklistItem[] = [
  {
    id: 'first-turno',
    title: 'Crear primer turno',
    description: 'Usá la agenda diaria para registrar la primera atención.',
    href: '/app/turnos',
  },
  {
    id: 'first-sale',
    title: 'Abrir facturador',
    description: 'Facturá una venta o cobrá un turno atendido desde Ventas.',
    href: '/app/ventas',
  },
  {
    id: 'opening-cash',
    title: 'Configurar caja inicial',
    description: 'Registrá el saldo inicial cuando te resulte útil. No bloquea la operación.',
    href: '/app/caja-diaria',
  },
  {
    id: 'products',
    title: 'Cargar productos',
    description: 'Sumá productos si también querés vender o controlar inventario.',
    href: '/app/productos',
  },
  {
    id: 'public-booking',
    title: 'Configurar reservas públicas',
    description: 'Definí cómo querés que los clientes pidan turnos desde afuera.',
    href: '/app/configuracion/reservas-publicas',
  },
  {
    id: 'landing',
    title: 'Personalizar landing',
    description: 'Ajustá la presencia pública de tu cuenta cuando quieras.',
    href: '/app/configuracion/landing',
  },
  {
    id: 'users',
    title: 'Invitar usuarios',
    description: 'Sumá más personas a la operación con su rol correspondiente.',
    href: '/app/usuarios',
  },
];

type LandingConfigPayload = {
  config?: Record<string, unknown> | null;
  branches?: Array<Record<string, unknown>>;
};

type PublicBookingSettingsPayload = Record<string, unknown> | null;

type CashDailyPayload = {
  movimientos?: Array<{ descripcion?: string | null }>;
};

export function isLandingConfigured(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return false;
  }

  const landingPayload = payload as LandingConfigPayload;
  const config = landingPayload.config && typeof landingPayload.config === 'object'
    ? landingPayload.config
    : payload as Record<string, unknown>;
  const hasPublicBranch = Array.isArray(landingPayload.branches)
    && landingPayload.branches.some((branch) => Boolean(branch.isPublicVisible));

  const hasCoreLandingIdentity = Boolean(
    config.landingEnabled
    && typeof config.landingSlug === 'string'
    && config.landingSlug.trim().length > 0
    && typeof config.landingTitle === 'string'
    && config.landingTitle.trim().length > 0,
  );

  const hasMeaningfulContent = Boolean(
    typeof config.landingSubtitle === 'string' && config.landingSubtitle.trim().length > 0
    || typeof config.landingBannerPhrase === 'string' && config.landingBannerPhrase.trim().length > 0
    || typeof config.landingAboutText === 'string' && config.landingAboutText.trim().length > 0,
  );

  return hasCoreLandingIdentity && (hasPublicBranch || hasMeaningfulContent || Boolean(config.showBookingButton));
}

export function isPublicBookingConfigured(params: {
  landingPayload: unknown;
  publicBookingPayload: unknown;
}) {
  const { landingPayload, publicBookingPayload } = params;
  if (!landingPayload || typeof landingPayload !== 'object') {
    return false;
  }

  const landingData = landingPayload as LandingConfigPayload;
  const config = landingData.config && typeof landingData.config === 'object'
    ? landingData.config
    : {};
  const settings = publicBookingPayload && typeof publicBookingPayload === 'object'
    ? publicBookingPayload as PublicBookingSettingsPayload
    : null;
  const hasActivePublicBranch = Array.isArray(landingData.branches)
    && landingData.branches.some((branch) => Boolean(branch.acceptsPublicBookings));
  const bookingMode = typeof config.bookingMode === 'string' ? config.bookingMode : null;

  return Boolean(
    config.landingEnabled
    && config.bookingEnabled
    && (bookingMode === 'CALENDAR_REQUEST' || bookingMode === 'CALENDAR_AUTO' || hasActivePublicBranch)
    && settings,
  );
}

export function isOpeningCashConfigured(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return false;
  }

  const data = payload as CashDailyPayload;
  if (!Array.isArray(data.movimientos)) {
    return false;
  }

  // There is no dedicated onboarding/cash-init signal in the current web API surface.
  // Keep auto-completion strict to explicit opening-balance style movements and leave the item manual otherwise.
  return data.movimientos.some((movement) => {
    const description = movement.descripcion?.trim().toLowerCase() ?? '';
    return description.includes('saldo inicial') || description.includes('apertura de caja');
  });
}

export function GettingStartedChecklist({ dashboard }: GettingStartedChecklistProps) {
  const { effectiveRole } = useAuth();
  const {
    completed,
    skipped,
    checklistHidden,
    manualCompletedChecklistIds,
    setChecklistHidden,
    toggleChecklistItemCompleted,
  } = useOnboarding();
  const [signals, setSignals] = useState<ChecklistSignals>(defaultSignals);

  const allowed = effectiveRole === 'OWNER' || effectiveRole === 'ADMIN';
  const shouldRender = allowed && (completed || skipped);

  useEffect(() => {
    if (!shouldRender) {
      return;
    }

    let cancelled = false;

    void Promise.allSettled([
      api.get('/productos'),
      api.get('/landing-config'),
      api.get('/public-booking-settings'),
      api.get('/account/users'),
      api.get('/caja/diaria', { params: { fecha: new Date().toISOString().slice(0, 10), scope: 'account' } }),
    ]).then((responses) => {
      if (cancelled) {
        return;
      }

      const [productsResponse, landingResponse, publicBookingResponse, usersResponse, cashResponse] = responses;

      const landingPayload = landingResponse.status === 'fulfilled' ? landingResponse.value.data : null;
      const publicBookingPayload = publicBookingResponse.status === 'fulfilled' ? publicBookingResponse.value.data : null;

      setSignals({
        productsCount: productsResponse.status === 'fulfilled' && Array.isArray(productsResponse.value.data)
          ? productsResponse.value.data.length
          : 0,
        landingConfigured: isLandingConfigured(landingPayload),
        publicBookingConfigured: isPublicBookingConfigured({ landingPayload, publicBookingPayload }),
        usersCount: usersResponse.status === 'fulfilled'
          ? Array.isArray(usersResponse.value.data?.items)
            ? usersResponse.value.data.items.length
            : 1
          : 1,
        openingCashConfigured: cashResponse.status === 'fulfilled'
          ? isOpeningCashConfigured(cashResponse.value.data)
          : false,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [shouldRender]);

  const autoCompleted = useMemo<Record<OnboardingChecklistItemId, boolean>>(() => ({
    'first-turno': Boolean((dashboard?.turnosHoy ?? 0) > 0 || (dashboard?.turnosAtendidosMes ?? 0) > 0 || (dashboard?.turnosPendientes ?? 0) > 0),
    'first-sale': Boolean((dashboard?.ventasHoy ?? 0) > 0 || (dashboard?.ventasMes ?? 0) > 0),
    'opening-cash': signals.openingCashConfigured,
    products: signals.productsCount > 0,
    'public-booking': signals.publicBookingConfigured,
    landing: signals.landingConfigured,
    users: signals.usersCount > 1,
  }), [dashboard, signals]);

  const items = useMemo(() => checklistItems.map((item) => ({
    ...item,
    completed: autoCompleted[item.id] || manualCompletedChecklistIds.includes(item.id),
  })), [autoCompleted, manualCompletedChecklistIds]);

  const completedCount = items.filter((item) => item.completed).length;

  if (!shouldRender) {
    return null;
  }

  if (checklistHidden) {
    return null;
  }

  return (
    <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Siguientes pasos</p>
          <h2 className="mt-2 font-display text-3xl text-ink">Tu cuenta ya está lista para operar</h2>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-stone-600">Podés completar estas opciones cuando quieras.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-sand px-4 py-2 text-sm font-semibold text-copper">{completedCount}/{items.length} completado</span>
          <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => setChecklistHidden(true)}>
            Ocultar
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {items.map((item) => (
          <div key={item.id} className={`rounded-3xl border p-5 ${item.completed ? 'border-emerald-200 bg-emerald-50/80' : 'border-stone-200 bg-stone-50'}`}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-semibold text-ink">{item.title}</p>
                <p className="mt-2 text-sm leading-6 text-stone-600">{item.description}</p>
              </div>
              <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] ${item.completed ? 'bg-emerald-100 text-emerald-800' : 'bg-white text-stone-500'}`}>
                {item.completed ? 'Completo' : 'Opcional'}
              </span>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link to={item.href} className="rounded-2xl bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90">
                Ir al módulo
              </Link>
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700" onClick={() => toggleChecklistItemCompleted(item.id)}>
                {item.completed && !autoCompleted[item.id] ? 'Desmarcar' : 'Marcar como completado'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}