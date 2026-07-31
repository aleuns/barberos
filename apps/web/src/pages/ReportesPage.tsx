import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState } from '../components/EmptyState';
import { MetricCard } from '../components/MetricCard';
import { PermissionGate } from '../components/PermissionGate';
import { ReportCard } from '../components/ReportCard';
import { ReportFilters } from '../components/ReportFilters';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { canUseLiveReportsPreview, getVisibleReportModules, resolveInsightsRole, type LandingAssistantMetricsSnapshot, type ReportModuleKey, type ReportPreviewSnapshot } from '../lib/insights';
import { humanizeApiError } from '../lib/humanizeApiError';
import { resolveProductTerminology } from '../lib/productTerminology';

function currency(value: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(value);
}

function resolveAssistantRange(period: string): 'today' | '7d' | '30d' {
  if (period === 'today') {
    return 'today';
  }

  if (period === 'week') {
    return '7d';
  }

  return '30d';
}

function percentage(value: number | null) {
  if (value === null || !Number.isFinite(value)) {
    return 'Sin datos';
  }

  return `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(value)}%`;
}

export function ReportesPage() {
  const { account, barberias, activeBarberiaId, sucursales, activeSucursalId, user, allSucursales, isPlatformSuperadmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const role = useMemo(() => resolveInsightsRole({ platformRole: isPlatformSuperadmin ? user?.platformRole : 'USER', barberias, activeBarberiaId }), [activeBarberiaId, barberias, isPlatformSuperadmin, user?.platformRole]);
  const terminology = resolveProductTerminology(account?.productProfile);
  const modules = useMemo(
    () => getVisibleReportModules(role).map((module) => module.key === 'barberos'
      ? { ...module, title: terminology.professionalPlural }
      : module),
    [role, terminology.professionalPlural],
  );
  const activeBranch = useMemo(
    () => allSucursales ? { id: '__all__', nombre: 'Todas las sucursales', activa: true } : sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null,
    [activeSucursalId, allSucursales, sucursales],
  );
  const [activeModule, setActiveModule] = useState<ReportModuleKey | null>(modules[0]?.key ?? null);
  const [filters, setFilters] = useState({ period: 'month', scope: 'active', entity: role === 'BARBERO' ? 'mine' : 'all' });
  const [loading, setLoading] = useState(true);
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assistantMetrics, setAssistantMetrics] = useState<LandingAssistantMetricsSnapshot | null>(null);
  const [preview, setPreview] = useState<ReportPreviewSnapshot>({
    ingresosPorDia: [],
    ingresosPorBarbero: [],
    serviciosMasVendidos: [],
    productosMasVendidos: [],
    stockBajo: [],
    ticketPromedio: { promedio: 0, cantidadVentas: 0, totalVentas: 0 },
    mediosPago: [],
    cuentaCorriente: { ventasPendientes: 0, montoPendiente: 0, clientesConSaldo: 0, saldoClientes: 0 },
    caja: { ingresosDia: 0, egresosDia: 0, cajaDelDia: 0, ingresosMes: 0, egresosMes: 0, saldoMensual: 0 },
    egresosPorCategoria: [],
    turnosAtendidosPorBarbero: [],
    clientesNuevosPorDia: [],
    clientesFrecuentes: [],
    movimientosInventario: [],
    comprasPendientes: [],
    proveedores: [],
    cierresOperativos: [],
    diferenciasOperativas: [],
    sucursalesComparativo: [],
  });

  useEffect(() => {
    const requestedModule = searchParams.get('module');
    const nextModule = modules.find((module) => module.key === requestedModule)?.key ?? modules[0]?.key ?? null;
    setActiveModule(nextModule);
  }, [modules, searchParams]);

  useEffect(() => {
    if (!role || !canUseLiveReportsPreview(role)) {
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    void api.get('/reportes/resumen')
      .then((response) => {
        if (!active) {
          return;
        }

        setPreview(response.data);
      })
      .catch((loadError) => {
        if (!active) {
          return;
        }

        setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar la vista previa de reportes. La estructura modular sigue disponible.' }));
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [activeSucursalId, role]);

  const selectedModule = modules.find((module) => module.key === activeModule) ?? null;

  useEffect(() => {
    if (!selectedModule || selectedModule.key !== 'assistant' || !role || !canUseLiveReportsPreview(role)) {
      return;
    }

    let active = true;
    setAssistantLoading(true);

    void api.get('/landing/assistant/metrics', {
      params: { range: resolveAssistantRange(filters.period) },
    })
      .then((response) => {
        if (active) {
          setAssistantMetrics(response.data);
        }
      })
      .catch((loadError) => {
        if (active) {
          setAssistantMetrics(null);
          setError(humanizeApiError(loadError, { fallback: 'No pudimos cargar la actividad del asistente de landing.' }));
        }
      })
      .finally(() => {
        if (active) {
          setAssistantLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [activeSucursalId, filters.period, role, selectedModule]);

  function renderPreview() {
    if (!selectedModule) {
      return <EmptyState title="Sin módulo disponible" description="No hay módulos de reportes habilitados para este perfil." />;
    }

    if (!canUseLiveReportsPreview(role)) {
      return <EmptyState title="Vista inicial por perfil" description="La estructura ya está lista para este perfil. Los gráficos y tablas se conectarán con endpoints específicos y acotados por rol." />;
    }

    if (loading && selectedModule.key !== 'assistant') {
      return (
        <div className="grid gap-4 md:grid-cols-3">
          <MetricCard title="Vista previa" value="..." helper="Cargando datos" loading />
          <MetricCard title="Vista previa" value="..." helper="Cargando datos" loading />
          <MetricCard title="Vista previa" value="..." helper="Cargando datos" loading />
        </div>
      );
    }

    switch (selectedModule.key) {
      case 'ventas':
        return (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-4">
              <MetricCard title="Ventas del período" value={currency(preview.ticketPromedio.totalVentas)} helper={`${preview.ticketPromedio.cantidadVentas} ventas`} tone="accent" />
              <MetricCard title="Ticket promedio" value={currency(preview.ticketPromedio.promedio)} helper="Promedio real del período" />
              <MetricCard title="Pendientes" value={String(preview.cuentaCorriente.ventasPendientes)} helper={currency(preview.cuentaCorriente.montoPendiente)} tone="warning" />
              <MetricCard title="Medio principal" value={preview.mediosPago[0]?.medioPago.replaceAll('_', ' ') ?? 'Sin datos'} helper={preview.mediosPago[0] ? currency(preview.mediosPago[0].total) : 'Sin cobros'} />
            </div>
            {preview.ingresosPorDia.length > 0 ? (
              <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                <h3 className="font-display text-3xl text-ink">Vista previa de ventas</h3>
                <p className="mt-2 text-sm leading-6 text-stone-600">Ingresos diarios, ticket promedio y cobros por medio de pago.</p>
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={preview.ingresosPorDia.slice(-10)}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="fecha" />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="total" fill="#a95d2d" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : <EmptyState title="Sin ventas para mostrar" description="Cuando haya ingresos confirmados, esta vista previa mostrará el comportamiento por período." />}
          </div>
        );
      case 'caja':
        return (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-4">
              <MetricCard title="Ingresos hoy" value={currency(preview.caja.ingresosDia)} helper="Cobros confirmados" />
              <MetricCard title="Egresos hoy" value={currency(preview.caja.egresosDia)} helper="Salidas confirmadas" />
              <MetricCard title="Saldo del día" value={currency(preview.caja.cajaDelDia)} helper="Caja operativa" tone="accent" />
              <MetricCard title="Saldo mensual" value={currency(preview.caja.saldoMensual)} helper="Acumulado del mes" />
            </div>
            {preview.cierresOperativos.length > 0 ? (
              <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                <h3 className="font-display text-3xl text-ink">Cierres operativos por jornada</h3>
                <p className="mt-2 text-sm leading-6 text-stone-600">Saldo diario consolidado a partir de ingresos y egresos confirmados.</p>
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={preview.cierresOperativos.slice(-10)}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="fecha" />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="saldo" fill="#161616" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                {preview.diferenciasOperativas.length > 0 ? (
                  <div className="mt-4 grid gap-3 md:grid-cols-3">
                    {preview.diferenciasOperativas.slice(-3).map((item) => (
                      <div key={item.fecha} className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        <p className="font-semibold">{item.fecha}</p>
                        <p className="mt-1">Desvío operativo: {currency(item.desvio)}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : <EmptyState title="Sin jornadas para mostrar" description="Cuando existan movimientos confirmados, se verán los cierres operativos por día." />}
          </div>
        );
      case 'barberos':
        return preview.ingresosPorBarbero.length > 0 || preview.turnosAtendidosPorBarbero.length > 0 ? (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <MetricCard title="Top facturación" value={preview.ingresosPorBarbero[0]?.nombre ?? 'Sin datos'} helper={preview.ingresosPorBarbero[0] ? currency(preview.ingresosPorBarbero[0].total) : 'Sin ventas'} />
              <MetricCard title="Más atenciones" value={preview.turnosAtendidosPorBarbero[0]?.nombre ?? 'Sin datos'} helper={preview.turnosAtendidosPorBarbero[0] ? `${preview.turnosAtendidosPorBarbero[0].cantidad} turnos atendidos` : 'Sin datos'} tone="accent" />
              <MetricCard title="Servicio líder" value={preview.serviciosMasVendidos[0]?.nombre ?? 'Sin datos'} helper={preview.serviciosMasVendidos[0] ? `${preview.serviciosMasVendidos[0].cantidad} atenciones` : 'Sin datos'} />
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h3 className="font-display text-3xl text-ink">Vista previa por {terminology.professionalSingular.toLocaleLowerCase('es-AR')}</h3>
              <p className="mt-2 text-sm leading-6 text-stone-600">Facturación y productividad por profesional con datos actuales.</p>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={preview.ingresosPorBarbero.length > 0 ? preview.ingresosPorBarbero : preview.turnosAtendidosPorBarbero}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="nombre" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey={preview.ingresosPorBarbero.length > 0 ? 'total' : 'cantidad'} fill="#161616" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        ) : <EmptyState title="Sin ranking disponible" description="Esta vista se completa cuando el período ya tiene ventas o atenciones por profesional." />;
      case 'clientes':
        return (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-4">
              <MetricCard title="Clientes nuevos" value={String(preview.clientesNuevosPorDia.reduce((total, item) => total + item.total, 0))} helper="Altas del mes" tone="accent" />
              <MetricCard title="Clientes frecuentes" value={String(preview.clientesFrecuentes.length)} helper="Con recurrencia en el período" />
              <MetricCard title="Clientes con saldo" value={String(preview.cuentaCorriente.clientesConSaldo)} helper={currency(preview.cuentaCorriente.saldoClientes)} tone="warning" />
              <MetricCard title="Top cliente" value={preview.clientesFrecuentes[0]?.nombre ?? 'Sin datos'} helper={preview.clientesFrecuentes[0] ? `${preview.clientesFrecuentes[0].visitas} visitas` : 'Sin recurrencia suficiente'} />
            </div>
            {preview.clientesNuevosPorDia.length > 0 ? (
              <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                <h3 className="font-display text-3xl text-ink">Clientes nuevos y frecuentes</h3>
                <p className="mt-2 text-sm leading-6 text-stone-600">Altas del mes y clientes con más recurrencia en el período.</p>
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={preview.clientesNuevosPorDia}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="fecha" />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="total" fill="#a95d2d" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : <EmptyState title="Sin clientes nuevos" description="Cuando haya altas en el período, aparecerán en esta vista." />}
          </div>
        );
      case 'stock':
        return (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-4">
              <MetricCard title="Stock bajo" value={String(preview.stockBajo.length)} helper="Productos críticos" tone="warning" />
              <MetricCard title="Compras pendientes" value={String(preview.comprasPendientes.length)} helper="Reposiciones abiertas" />
              <MetricCard title="Proveedor principal" value={preview.proveedores[0]?.nombre ?? 'Sin datos'} helper={preview.proveedores[0] ? currency(preview.proveedores[0].saldoCuentaCorriente) : 'Sin saldo'} />
              <MetricCard title="Producto líder" value={preview.productosMasVendidos[0]?.nombre ?? 'Sin datos'} helper={preview.productosMasVendidos[0] ? `${preview.productosMasVendidos[0].cantidad} unidades` : 'Sin rotación suficiente'} tone="accent" />
            </div>
            {preview.stockBajo.length > 0 ? (
              <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
                <h3 className="font-display text-3xl text-ink">Vista previa de stock</h3>
                <p className="mt-2 text-sm leading-6 text-stone-600">Productos críticos, últimos movimientos y compras abiertas.</p>
                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {preview.stockBajo.slice(0, 6).map((item) => (
                    <div key={item.id} className="rounded-2xl bg-sand p-4">
                      <p className="font-semibold text-ink">{item.nombre}</p>
                      <p className="mt-1 text-sm text-stone-600">Stock actual: {item.stockActual}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : <EmptyState title="Sin alertas de stock" description="Cuando existan productos bajo mínimo, aparecerán en esta vista previa." />}
          </div>
        );
      case 'sucursales':
        return preview.sucursalesComparativo.length > 0 ? (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-4">
              <MetricCard title="Sucursal líder" value={preview.sucursalesComparativo[0]?.nombre ?? 'Sin datos'} helper={preview.sucursalesComparativo[0] ? currency(preview.sucursalesComparativo[0].ventas) : 'Sin ventas'} tone="accent" />
              <MetricCard title="Caja líder" value={preview.sucursalesComparativo[0]?.nombre ?? 'Sin datos'} helper={preview.sucursalesComparativo[0] ? currency(preview.sucursalesComparativo[0].caja) : 'Sin caja'} />
              <MetricCard title="Sucursales activas" value={String(preview.sucursalesComparativo.length)} helper="Con movimientos o ventas en el período" />
              <MetricCard title="Turnos totales" value={String(preview.sucursalesComparativo.reduce((total, item) => total + item.turnos, 0))} helper="Actividad consolidada del mes" />
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
              <h3 className="font-display text-3xl text-ink">Comparativo por sucursal</h3>
              <p className="mt-2 text-sm leading-6 text-stone-600">Ventas y caja del período para cuentas con más de una sucursal.</p>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={preview.sucursalesComparativo}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="nombre" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="ventas" fill="#a95d2d" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {preview.sucursalesComparativo.map((item) => (
                  <div key={item.sucursalId} className="rounded-2xl bg-sand p-4">
                    <p className="font-semibold text-ink">{item.nombre}</p>
                    <p className="mt-1 text-sm text-stone-600">Ventas: {currency(item.ventas)}</p>
                    <p className="text-sm text-stone-600">Caja: {currency(item.caja)}</p>
                    <p className="text-sm text-stone-600">Turnos: {item.turnos}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : <EmptyState title="Sin comparativo multi sucursal" description="Cuando existan movimientos o ventas por más de una sucursal, aparecerán en este módulo." />;
      case 'assistant': {
        const conversion = assistantMetrics && assistantMetrics.conversationsStarted > 0
          ? Math.round(((assistantMetrics.bookingRequestsCreated + assistantMetrics.appointmentsConfirmed) / assistantMetrics.conversationsStarted) * 100)
          : null;

        if (assistantLoading) {
          return (
            <div className="grid gap-4 md:grid-cols-3">
              <MetricCard title="Asistente" value="..." helper="Cargando actividad" loading />
              <MetricCard title="Asistente" value="..." helper="Cargando actividad" loading />
              <MetricCard title="Asistente" value="..." helper="Cargando actividad" loading />
            </div>
          );
        }

        return (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
              <MetricCard title="Conversaciones" value={String(assistantMetrics?.conversationsStarted ?? 0)} helper="Iniciadas en el período" tone="accent" />
              <MetricCard title="Solicitudes" value={String(assistantMetrics?.bookingRequestsCreated ?? 0)} helper="Creadas por el asistente" />
              <MetricCard title="Turnos" value={String(assistantMetrics?.appointmentsConfirmed ?? 0)} helper="Confirmados automáticamente" />
              <MetricCard title="Derivadas al negocio" value={String(assistantMetrics?.handoffsRequested ?? 0)} helper="Requieren atención humana" tone={(assistantMetrics?.handoffsRequested ?? 0) > 0 ? 'warning' : 'success'} />
              <MetricCard title="Sin disponibilidad" value={String(assistantMetrics?.noAvailabilityCount ?? 0)} helper="Fechas sin horario disponible" />
              <MetricCard title="Conversión" value={percentage(conversion)} helper={assistantMetrics?.conversationsStarted ? 'Solicitudes + turnos sobre conversaciones' : 'Sin datos'} />
            </div>
            <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
              <p className="text-sm font-semibold text-ink">Actividad y conversión del asistente de landing.</p>
              <p className="mt-2 text-sm text-stone-600">
                {assistantMetrics && (assistantMetrics.conversationsStarted || assistantMetrics.bookingRequestsCreated || assistantMetrics.appointmentsConfirmed || assistantMetrics.handoffsRequested || assistantMetrics.noAvailabilityCount)
                  ? `Última actividad registrada: ${assistantMetrics.lastActivityAt ? new Date(assistantMetrics.lastActivityAt).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'sin registro reciente'}.`
                  : 'Sin datos del asistente para el período seleccionado.'}
              </p>
            </div>
          </div>
        );
      }
      default:
        return <EmptyState title="Módulo preparado" description="Este módulo ya está organizado por perfil y listo para incorporar filtros, tablas y exportación futura." />;
    }
  }

  return (
    <PermissionGate
      allowed={modules.length > 0}
      fallback={<EmptyState title="Reportes no disponibles" description="Este perfil todavía no tiene acceso a la estructura de reportes inicial." />}
    >
      <div className="space-y-6">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Analítica por perfil</p>
          <h1 className="mt-2 font-display text-4xl text-ink">Reportes</h1>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-stone-600">
            {activeBranch
              ? `Módulos de análisis organizados por perfil, recargados para ${activeBranch.nombre}. Mostramos lo que cada rol necesita ver y dejamos lista la base para filtros, tablas y exportación futura.`
              : 'Módulos de análisis organizados por perfil. Mostramos lo que cada rol necesita ver y dejamos lista la base para filtros, tablas y exportación futura.'}
          </p>
          {error ? <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{error}</p> : null}
        </div>

        <ReportFilters value={filters} onChange={setFilters} disableEntity={role === 'BARBERO'} />

        <div className="flex flex-wrap gap-2">
          {modules.map((module) => (
            <button
              key={module.key}
              type="button"
              onClick={() => {
                setActiveModule(module.key);
                const nextParams = new URLSearchParams(searchParams);
                nextParams.set('module', module.key);
                setSearchParams(nextParams, { replace: true });
              }}
              className={module.key === activeModule
                ? 'rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white'
                : 'rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700'}
            >
              {module.title}
            </button>
          ))}
        </div>

        {selectedModule ? (
          <div className="grid gap-4 md:grid-cols-3">
            <MetricCard title="Módulo activo" value={selectedModule.title} helper={selectedModule.description} tone="accent" />
            <MetricCard title="Reportes habilitados" value={String(selectedModule.reports.length)} helper={`Perfil: ${role ?? 'sin rol'}`} />
            <MetricCard title="Filtro actual" value={filters.period === 'today' ? 'Hoy' : filters.period === 'week' ? '7 días' : filters.period === 'month' ? 'Mes' : 'Trimestre'} helper={`Ámbito: ${filters.scope === 'active' ? 'Sucursal activa' : 'Toda la cuenta'}`} />
          </div>
        ) : null}

        {renderPreview()}

        {selectedModule ? (
          <div className="space-y-4">
            <div>
              <p className="text-sm uppercase tracking-[0.2em] text-copper">Módulo {selectedModule.title}</p>
              <h2 className="font-display text-3xl text-ink">Reportes disponibles para este perfil</h2>
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {selectedModule.reports.map((report) => (
                <ReportCard key={report.id} title={report.title} description={report.description} availability={report.availability} bullets={report.bullets} />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </PermissionGate>
  );
}
