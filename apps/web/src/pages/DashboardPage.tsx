import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCard } from '../components/AlertCard';
import { EmptyState } from '../components/EmptyState';
import { GettingStartedChecklist } from '../components/GettingStartedChecklist';
import { MetricCard } from '../components/MetricCard';
import { PermissionGate } from '../components/PermissionGate';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { buildDashboardViewModel, resolveInsightsRole, type DashboardApiSnapshot, type LandingAssistantMetricsSnapshot } from '../lib/insights';
import { humanizeApiError } from '../lib/humanizeApiError';
import { resolveProductTerminology } from '../lib/productTerminology';

function formatAssistantActivity(value: string | null) {
  if (!value) {
    return 'Todavía no hubo actividad.';
  }

  return `Última actividad: ${new Date(value).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`;
}

export function DashboardPage() {
  const { account, barberias, activeBarberiaId, sucursales, activeSucursalId, user, allSucursales, isPlatformSuperadmin, impersonation } = useAuth();
  const role = useMemo(() => resolveInsightsRole({ platformRole: isPlatformSuperadmin ? user?.platformRole : 'USER', barberias, activeBarberiaId }), [activeBarberiaId, barberias, isPlatformSuperadmin, user?.platformRole]);
  const activeBranch = useMemo(
    () => allSucursales ? { id: '__all__', nombre: 'Todas las sucursales', activa: true } : sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null,
    [activeSucursalId, allSucursales, sucursales],
  );
  const [dashboard, setDashboard] = useState<DashboardApiSnapshot | null>(null);
  const [assistantMetrics, setAssistantMetrics] = useState<LandingAssistantMetricsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const showAssistantSummary = role === 'OWNER' || role === 'ADMIN';
  const terminology = resolveProductTerminology(account?.productProfile);

  useEffect(() => {
    if (!role || role === 'SUPERADMIN') {
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    void Promise.allSettled([
      api.get('/dashboard'),
      showAssistantSummary
        ? api.get('/landing/assistant/metrics', { params: { range: 'today' } })
        : Promise.resolve(null),
    ])
      .then(([dashboardResponse, assistantResponse]) => {
        if (!active) {
          return;
        }

        if (dashboardResponse.status === 'fulfilled') {
          setDashboard(dashboardResponse.value.data);
        } else {
          setError(humanizeApiError(dashboardResponse.reason, { fallback: 'No pudimos cargar el resumen del dashboard. Mostramos la estructura inicial disponible.' }));
        }

        if (!showAssistantSummary) {
          setAssistantMetrics(null);
          return;
        }

        if (assistantResponse.status === 'fulfilled' && assistantResponse.value?.data) {
          setAssistantMetrics(assistantResponse.value.data as LandingAssistantMetricsSnapshot);
        } else {
          setAssistantMetrics(null);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [activeSucursalId, role, showAssistantSummary]);

  const viewModel = role ? buildDashboardViewModel(role, dashboard, terminology) : null;
  const compactDashboardChrome = isPlatformSuperadmin || Boolean(impersonation?.active);
  const assistantNeedsAttention = (assistantMetrics?.handoffsRequested ?? 0) > 0;
  const assistantHasActivity = Boolean(
    (assistantMetrics?.conversationsStarted ?? 0)
    || (assistantMetrics?.bookingRequestsCreated ?? 0)
    || (assistantMetrics?.appointmentsConfirmed ?? 0)
    || (assistantMetrics?.handoffsRequested ?? 0),
  );
  const assistantConversationsHref = assistantNeedsAttention
    ? '/app/conversaciones?channel=LANDING_ASSISTANT&tab=ATENCION'
    : '/app/conversaciones?channel=LANDING_ASSISTANT';

  if (!role) {
    return <EmptyState title="Sin perfil operativo activo" description="Seleccioná un negocio activo para ver indicadores y accesos rápidos del dashboard." />;
  }

  return (
    <PermissionGate
      allowed={Boolean(viewModel)}
      fallback={<EmptyState title="Sin dashboard disponible" description="Este perfil todavía no tiene una vista inicial configurada." />}
    >
      <div className={compactDashboardChrome ? 'space-y-4' : 'space-y-6'}>
        {account?.subscription?.status === 'GRACE_PERIOD' ? (
          <div className="rounded-3xl border border-amber-300 bg-amber-50 px-6 py-5 text-sm text-amber-900 shadow-sm">
            <p className="font-semibold uppercase tracking-[0.2em] text-amber-800">Periodo de gracia</p>
            <p className="mt-2 leading-7">La cuenta sigue operativa por ahora, pero la suscripción necesita regularización para evitar una suspensión del acceso.</p>
          </div>
        ) : null}

        <div className={`rounded-3xl border border-stone-200 bg-white shadow-sm ${compactDashboardChrome ? 'p-4' : 'p-6'}`}>
          <div className={`flex flex-col ${compactDashboardChrome ? 'gap-2 md:flex-row md:items-center md:justify-between' : ''}`}>
            <div>
              <p className="text-sm uppercase tracking-[0.2em] text-copper">Dashboard {viewModel?.roleLabel}</p>
              <h1 className={`mt-1 font-display text-ink ${compactDashboardChrome ? 'text-3xl' : 'text-4xl'}`}>{viewModel?.title}</h1>
            </div>
            {activeBranch ? (
              <div className="rounded-2xl bg-sand px-3 py-2 text-xs font-medium text-stone-700 md:text-sm">
                Contexto activo: {activeBranch.nombre}
              </div>
            ) : null}
          </div>
          {!compactDashboardChrome ? <p className="mt-3 max-w-3xl text-sm leading-7 text-stone-600">{viewModel?.subtitle}</p> : null}
          {!compactDashboardChrome && viewModel?.note ? <p className="mt-4 rounded-2xl bg-sand px-4 py-3 text-sm text-stone-700">{viewModel.note}</p> : null}
          {error ? <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{error}</p> : null}
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {viewModel?.metrics.map((metric) => (
            <MetricCard key={metric.id} title={metric.title} value={metric.value} helper={metric.helper} tone={metric.tone} loading={loading} badge={metric.mock ? 'Inicial' : undefined} />
          ))}
        </div>

        <GettingStartedChecklist dashboard={dashboard} />

        {(viewModel?.alerts.length || showAssistantSummary) ? (
          <div className={compactDashboardChrome ? 'space-y-3' : 'space-y-4'}>
            <div>
              <p className="text-sm uppercase tracking-[0.2em] text-copper">Alertas</p>
              <h2 className={`font-display text-ink ${compactDashboardChrome ? 'text-2xl' : 'text-3xl'}`}>Seguimiento inmediato</h2>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              {viewModel?.alerts.map((alert) => (
                <AlertCard key={alert.id} title={alert.title} description={alert.description} severity={alert.severity} actionLabel={alert.actionLabel} href={alert.href} />
              ))}
              {showAssistantSummary ? (
                <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-copper">Asistente de landing</p>
                  <p className="mt-1 text-sm font-medium text-stone-500">Hoy</p>
                  {assistantHasActivity ? (
                    <>
                      <p className="mt-4 text-base font-semibold text-ink">
                        {assistantMetrics?.conversationsStarted ?? 0} conversaciones · {assistantMetrics?.bookingRequestsCreated ?? 0} solicitud{(assistantMetrics?.bookingRequestsCreated ?? 0) === 1 ? '' : 'es'} · {assistantMetrics?.appointmentsConfirmed ?? 0} turno{(assistantMetrics?.appointmentsConfirmed ?? 0) === 1 ? '' : 's'}
                      </p>
                      <p className={`mt-2 text-sm ${assistantNeedsAttention ? 'text-amber-700' : 'text-stone-600'}`}>
                        {assistantNeedsAttention
                          ? `${assistantMetrics?.handoffsRequested ?? 0} requiere${(assistantMetrics?.handoffsRequested ?? 0) === 1 ? '' : 'n'} atención`
                          : formatAssistantActivity(assistantMetrics?.lastActivityAt ?? null)}
                      </p>
                    </>
                  ) : (
                    <p className="mt-4 text-sm text-stone-600">Sin actividad del asistente hoy.</p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-3 text-sm font-semibold">
                    <Link to={assistantConversationsHref} className="text-copper underline underline-offset-4">Ver conversaciones</Link>
                    <Link to="/app/reportes?module=assistant" className="text-stone-700 underline underline-offset-4">Ver reportes</Link>
                  </div>
                </section>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className={`grid ${compactDashboardChrome ? 'gap-4' : 'gap-6'} xl:grid-cols-[1.3fr,1fr]`}>
          <div className={`rounded-3xl border border-stone-200 bg-white shadow-sm ${compactDashboardChrome ? 'p-4' : 'p-6'}`}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm uppercase tracking-[0.2em] text-copper">Detalle</p>
                <h2 className={`font-display text-ink ${compactDashboardChrome ? 'text-2xl' : 'text-3xl'}`}>Lecturas clave del perfil</h2>
              </div>
            </div>
            <div className={`grid gap-4 lg:grid-cols-2 ${compactDashboardChrome ? 'mt-4' : 'mt-5'}`}>
              {viewModel?.panels.map((panel) => (
                <section key={panel.id} className={`rounded-3xl border border-stone-200 bg-stone-50 ${compactDashboardChrome ? 'p-4' : 'p-5'}`}>
                  <h3 className={`font-display text-ink ${compactDashboardChrome ? 'text-xl' : 'text-2xl'}`}>{panel.title}</h3>
                  {!compactDashboardChrome ? <p className="mt-2 text-sm leading-6 text-stone-600">{panel.description}</p> : null}
                  <div className="mt-4 space-y-3">
                    {panel.items.map((item) => (
                      <div key={`${panel.id}-${item.label}`} className="rounded-2xl bg-white px-4 py-3 shadow-sm">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <p className="text-sm font-semibold text-ink">{item.label}</p>
                            {item.helper ? <p className="mt-1 text-xs leading-5 text-stone-500">{item.helper}</p> : null}
                          </div>
                          <p className="text-sm font-semibold text-copper">{item.value}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
            {!viewModel?.panels.length ? <EmptyState title="Sin detalle adicional" description="Este perfil tendrá paneles complementarios cuando se conecten más endpoints específicos." /> : null}
          </div>

          <div className={`rounded-3xl border border-stone-200 bg-white shadow-sm ${compactDashboardChrome ? 'p-4' : 'p-6'}`}>
            <p className="text-sm uppercase tracking-[0.2em] text-copper">Accesos rápidos</p>
            <h2 className={`font-display text-ink ${compactDashboardChrome ? 'text-2xl' : 'text-3xl'}`}>Qué hacer ahora</h2>
            <div className={`space-y-3 ${compactDashboardChrome ? 'mt-4' : 'mt-5'}`}>
              {viewModel?.quickActions.map((action) => (
                <Link key={action.id} to={action.href} className={`block rounded-2xl border border-stone-200 bg-stone-50 px-4 transition hover:border-copper hover:bg-white ${compactDashboardChrome ? 'py-3' : 'py-4'}`}>
                  <p className="font-semibold text-ink">{action.title}</p>
                  {!compactDashboardChrome ? <p className="mt-1 text-sm leading-6 text-stone-600">{action.description}</p> : null}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </PermissionGate>
  );
}
