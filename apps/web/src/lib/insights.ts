import type { UserRole } from '@barberos/shared';
import { getActiveBarberiaRole, type BarberiaMembership } from './permissions';

export type InsightsViewerRole = UserRole | 'SUPERADMIN';
export type MetricTone = 'default' | 'accent' | 'success' | 'warning' | 'danger';
export type AlertSeverity = 'info' | 'warning' | 'critical';
export type ReportAvailability = 'available' | 'preview' | 'planned';
export type ReportModuleKey = 'ventas' | 'caja' | 'barberos' | 'clientes' | 'stock' | 'sucursales' | 'assistant';

export type LandingAssistantMetricsSnapshot = {
  range: 'today' | '7d' | '30d';
  conversationsStarted: number;
  bookingRequestsCreated: number;
  appointmentsConfirmed: number;
  handoffsRequested: number;
  noAvailabilityCount: number;
  botResolvedCount: number;
  lastActivityAt: string | null;
  dailySeries: Array<{
    date: string;
    conversationsStarted: number;
    bookingRequestsCreated: number;
    appointmentsConfirmed: number;
    handoffsRequested: number;
    noAvailabilityCount: number;
  }>;
};

export type DashboardApiSnapshot = {
  ingresosDia: number;
  egresosDia: number;
  ventasHoy: number;
  cajaDelDia: number;
  ventasMes: number;
  ingresosMes: number;
  egresosMes: number;
  saldoMensual: number;
  turnosHoy: number;
  turnosPendientes: number;
  turnosAtendidosHoy: number;
  turnosAtendidosMes: number;
  turnosSinFacturarHoy: number;
  ventasPendientesCobro: number;
  ticketPromedio: number;
  clientesNuevosMes: number;
  barberosActivos: number;
  serviciosMasVendidos: Array<{ servicioId: string; nombre: string; cantidad: number }>;
  productosMasVendidos: Array<{ productoId: string | null; nombre: string; cantidad: number; total: number }>;
  productosStockBajo: Array<{ id: string; nombre: string; stockActual: number; stockMinimo?: number | null }>;
  productosSinStock: number;
  rankingBarberos: Array<{ id: string | null; nombre: string; total: number }>;
  barberoMayorFacturacion: { id: string; nombre: string; total: number } | null;
  movimientosInventarioRecientes: Array<{ id: string; tipoMovimiento: string; cantidad: number; createdAt: string; productoNombre: string; usuarioNombre: string | null }>;
  comprasPendientes: Array<{ id: string; fecha: string; estado: string; total: number; saldoPendiente: number; proveedorNombre: string }>;
  mediosPago: Array<{ medioPago: string; total: number }>;
  clientesFrecuentes: Array<{ id: string; nombre: string; visitas: number }>;
  proximoTurno: { fecha: string; horaInicio: string; clienteNombre: string; servicioNombre: string } | null;
  comisionEstimada: number | null;
  proveedoresConSaldo: Array<{ id: string; nombre: string; saldoCuentaCorriente: number }>;
};

export type DashboardMetricView = {
  id: string;
  title: string;
  value: string;
  helper?: string;
  tone?: MetricTone;
  mock?: boolean;
};

export type DashboardAlertView = {
  id: string;
  title: string;
  description: string;
  severity: AlertSeverity;
  actionLabel?: string;
  href?: string;
};

export type DashboardPanelView = {
  id: string;
  title: string;
  description: string;
  items: Array<{
    label: string;
    value: string;
    helper?: string;
  }>;
};

export type QuickActionView = {
  id: string;
  title: string;
  description: string;
  href: string;
};

export type DashboardViewModel = {
  role: InsightsViewerRole;
  roleLabel: string;
  title: string;
  subtitle: string;
  note?: string;
  metrics: DashboardMetricView[];
  alerts: DashboardAlertView[];
  panels: DashboardPanelView[];
  quickActions: QuickActionView[];
};

export type InsightsTerminology = {
  professionalSingular: string;
  professionalPlural: string;
  businessSingular: string;
};

const defaultInsightsTerminology: InsightsTerminology = {
  professionalSingular: 'Barbero',
  professionalPlural: 'Barberos',
  businessSingular: 'negocio',
};

export type ReportDefinition = {
  id: string;
  title: string;
  description: string;
  availability: ReportAvailability;
  roles: InsightsViewerRole[];
  bullets: string[];
};

export type ReportModuleDefinition = {
  key: ReportModuleKey;
  title: string;
  description: string;
  roles: InsightsViewerRole[];
  reports: ReportDefinition[];
};

export type ReportPreviewSnapshot = {
  ingresosPorDia: Array<{ fecha: string; total: number }>;
  ingresosPorBarbero: Array<{ nombre: string; total: number }>;
  serviciosMasVendidos: Array<{ nombre: string; cantidad: number }>;
  productosMasVendidos: Array<{ nombre: string; cantidad: number; total: number }>;
  stockBajo: Array<{ id: string; nombre: string; stockActual: number }>;
  ticketPromedio: { promedio: number; cantidadVentas: number; totalVentas: number };
  mediosPago: Array<{ medioPago: string; total: number }>;
  cuentaCorriente: { ventasPendientes: number; montoPendiente: number; clientesConSaldo: number; saldoClientes: number };
  caja: { ingresosDia: number; egresosDia: number; cajaDelDia: number; ingresosMes: number; egresosMes: number; saldoMensual: number };
  egresosPorCategoria: Array<{ categoria: string; total: number }>;
  turnosAtendidosPorBarbero: Array<{ nombre: string; cantidad: number }>;
  clientesNuevosPorDia: Array<{ fecha: string; total: number }>;
  clientesFrecuentes: Array<{ nombre: string; visitas: number }>;
  movimientosInventario: Array<{ id: string; createdAt: string; tipoMovimiento: string; cantidad: number; productoNombre: string; usuarioNombre: string | null }>;
  comprasPendientes: Array<{ id: string; fecha: string; estado: string; total: number; saldoPendiente: number; proveedorNombre: string }>;
  proveedores: Array<{ id: string; nombre: string; saldoCuentaCorriente: number }>;
  cierresOperativos: Array<{ fecha: string; ingresos: number; egresos: number; saldo: number }>;
  diferenciasOperativas: Array<{ fecha: string; ingresos: number; egresos: number; saldo: number; desvio: number }>;
  sucursalesComparativo: Array<{ sucursalId: string; nombre: string; ventas: number; caja: number; ingresos: number; egresos: number; turnos: number; operaciones: number }>;
};

const reportModules: ReportModuleDefinition[] = [
  {
    key: 'ventas',
    title: 'Ventas',
    description: 'Ingresos, ticket promedio, servicios y productos para entender qué sostiene la facturación.',
    roles: ['OWNER', 'ADMIN', 'BARBERO', 'CAJERO', 'STOCK'],
    reports: [
      { id: 'ventas-periodo', title: 'Ventas por período', description: 'Resumen por día, semana o mes para seguir evolución comercial.', availability: 'available', roles: ['OWNER', 'ADMIN', 'CAJERO'], bullets: ['Rango de fechas', 'Vista por día', 'Preparado para exportación'] },
      { id: 'ticket-promedio', title: 'Ticket promedio', description: 'Valor medio de las ventas para seguir calidad de facturación.', availability: 'available', roles: ['OWNER', 'ADMIN', 'BARBERO', 'CAJERO'], bullets: ['Promedio por rango', 'Comparativo simple', 'Seguimiento comercial'] },
      { id: 'servicios-vendidos', title: 'Servicios más vendidos', description: 'Servicios con más demanda y tracción comercial.', availability: 'available', roles: ['OWNER', 'ADMIN', 'BARBERO'], bullets: ['Top del período', 'Cantidad total', 'Base para promociones'] },
      { id: 'productos-vendidos', title: 'Productos más vendidos', description: 'Productos con mejor rotación para ventas y reposición.', availability: 'available', roles: ['OWNER', 'ADMIN', 'CAJERO', 'STOCK'], bullets: ['Cantidad y total', 'Base para reposición', 'Cruce con stock'] },
      { id: 'medios-pago', title: 'Medios de pago', description: 'Distribución de cobros por efectivo, transferencia y otros medios.', availability: 'available', roles: ['OWNER', 'ADMIN', 'CAJERO'], bullets: ['Cobros del día', 'Cierre por medio', 'Conciliación rápida'] },
      { id: 'cta-ventas', title: 'Cuenta corriente', description: 'Seguimiento de ventas pendientes y cobros a clientes.', availability: 'available', roles: ['OWNER', 'ADMIN', 'CAJERO'], bullets: ['Pendientes', 'Monto acumulado', 'Clientes con saldo'] },
    ],
  },
  {
    key: 'caja',
    title: 'Caja',
    description: 'Caja diaria, mensual y diferencias operativas para controlar cobros y cierres.',
    roles: ['OWNER', 'ADMIN', 'CAJERO'],
    reports: [
      { id: 'caja-diaria', title: 'Caja diaria', description: 'Ingresos y egresos del día con vista resumida de saldo.', availability: 'available', roles: ['OWNER', 'ADMIN', 'CAJERO'], bullets: ['Saldo del día', 'Cobros y egresos', 'Acceso al cierre'] },
      { id: 'caja-mensual', title: 'Caja mensual', description: 'Seguimiento acumulado del mes para orden financiero operativo.', availability: 'available', roles: ['OWNER', 'ADMIN'], bullets: ['Mes en curso', 'Saldo neto', 'Comparación futura'] },
      { id: 'egresos', title: 'Egresos', description: 'Registro y análisis de egresos operativos.', availability: 'available', roles: ['OWNER', 'ADMIN', 'CAJERO'], bullets: ['Tipos de egreso', 'Monto total', 'Base para control'] },
      { id: 'cierres', title: 'Cierres operativos', description: 'Saldo diario consolidado según ingresos y egresos confirmados.', availability: 'available', roles: ['OWNER', 'ADMIN', 'CAJERO'], bullets: ['Saldo por jornada', 'Ingresos y egresos', 'Base para revisión'] },
      { id: 'diferencias', title: 'Desvíos operativos', description: 'Jornadas con saldo negativo o desequilibrio operativo detectado.', availability: 'available', roles: ['OWNER', 'ADMIN'], bullets: ['Alertas de saldo', 'Desvíos detectados', 'Seguimiento responsable'] },
    ],
  },
  {
    key: 'barberos',
    title: 'Barberos',
    description: 'Producción, atención, ranking y comisiones por profesional.',
    roles: ['OWNER', 'ADMIN', 'BARBERO'],
    reports: [
      { id: 'facturacion-profesional', title: 'Facturación por profesional', description: 'Comparativo de ventas y rendimiento entre barberos.', availability: 'available', roles: ['OWNER', 'ADMIN'], bullets: ['Ranking actual', 'Totales por barbero', 'Base para incentivos'] },
      { id: 'turnos-atendidos', title: 'Turnos atendidos', description: 'Cantidad de atenciones realizadas por profesional.', availability: 'available', roles: ['OWNER', 'ADMIN', 'BARBERO'], bullets: ['Vista por rango', 'Desglose propio', 'Seguimiento del equipo'] },
      { id: 'ranking-mensual', title: 'Ranking mensual', description: 'Top de facturación y actividad del equipo.', availability: 'available', roles: ['OWNER', 'ADMIN'], bullets: ['Top mensual', 'Futuro comparativo', 'Soporte para seguimiento'] },
      { id: 'comisiones', title: 'Comisiones', description: 'Vista de comisiones estimadas o futuras liquidaciones.', availability: 'available', roles: ['OWNER', 'ADMIN', 'BARBERO'], bullets: ['Vista propia', 'Estimación actual', 'Base para liquidación'] },
      { id: 'ausencias', title: 'Ausencias y cancelaciones', description: 'Seguimiento de ausencias, cancelaciones y huecos operativos.', availability: 'planned', roles: ['OWNER', 'ADMIN'], bullets: ['Tasa de cancelación', 'Ausencias', 'Impacto operativo'] },
    ],
  },
  {
    key: 'clientes',
    title: 'Clientes',
    description: 'Captación, recurrencia e inactividad para mejorar seguimiento comercial.',
    roles: ['OWNER', 'ADMIN', 'BARBERO', 'CAJERO'],
    reports: [
      { id: 'clientes-nuevos', title: 'Clientes nuevos', description: 'Nuevos clientes captados en el período.', availability: 'available', roles: ['OWNER', 'ADMIN', 'CAJERO'], bullets: ['Altas recientes', 'Tendencia', 'Seguimiento del mes'] },
      { id: 'clientes-frecuentes', title: 'Clientes frecuentes', description: 'Clientes con mayor recurrencia y valor comercial.', availability: 'available', roles: ['OWNER', 'ADMIN', 'BARBERO'], bullets: ['Top recurrencia', 'Visión propia', 'Base para fidelización'] },
      { id: 'clientes-inactivos', title: 'Clientes inactivos', description: 'Clientes que dejaron de volver y requieren seguimiento.', availability: 'planned', roles: ['OWNER', 'ADMIN'], bullets: ['Última visita', 'Recuperación', 'Campañas futuras'] },
      { id: 'recompra', title: 'Recompra', description: 'Patrones de recompra para servicios y productos.', availability: 'planned', roles: ['OWNER', 'ADMIN'], bullets: ['Frecuencia', 'Valor', 'Futuras campañas'] },
      { id: 'cta-clientes', title: 'Cuenta corriente', description: 'Pendientes y cobros vinculados a clientes.', availability: 'available', roles: ['OWNER', 'ADMIN', 'CAJERO'], bullets: ['Pendientes', 'Movimientos', 'Seguimiento'] },
    ],
  },
  {
    key: 'stock',
    title: 'Stock',
    description: 'Inventario, rotación, movimientos y compras para evitar quiebres.',
    roles: ['OWNER', 'ADMIN', 'CAJERO', 'STOCK'],
    reports: [
      { id: 'stock-bajo', title: 'Stock bajo', description: 'Productos críticos para reponer antes del quiebre.', availability: 'available', roles: ['OWNER', 'ADMIN', 'CAJERO', 'STOCK'], bullets: ['Listado crítico', 'Cantidad actual', 'Prioridad de reposición'] },
      { id: 'productos-vendidos-stock', title: 'Productos más vendidos', description: 'Rotación de productos para compras y reposición.', availability: 'available', roles: ['OWNER', 'ADMIN', 'STOCK'], bullets: ['Cantidad y total', 'Top del período', 'Base para compras'] },
      { id: 'movimientos-inventario', title: 'Movimientos de inventario', description: 'Entradas, salidas y ajustes del inventario.', availability: 'available', roles: ['OWNER', 'ADMIN', 'STOCK'], bullets: ['Historial', 'Responsable', 'Últimos movimientos'] },
      { id: 'compras-pendientes', title: 'Compras pendientes', description: 'Compras y reposiciones en seguimiento.', availability: 'available', roles: ['OWNER', 'ADMIN', 'STOCK'], bullets: ['Estado pendiente', 'Proveedor', 'Próxima acción'] },
      { id: 'proveedores', title: 'Proveedores', description: 'Vista rápida de proveedores y abastecimiento.', availability: 'available', roles: ['OWNER', 'ADMIN', 'STOCK'], bullets: ['Cuenta corriente', 'Compras', 'Base para negociación'] },
    ],
  },
  {
    key: 'sucursales',
    title: 'Sucursales',
    description: 'Comparativo entre sucursales para cuentas multi sede.',
    roles: ['OWNER', 'ADMIN'],
    reports: [
      { id: 'ventas-sucursal', title: 'Ventas por sucursal', description: 'Comparativo comercial entre sucursales.', availability: 'available', roles: ['OWNER', 'ADMIN'], bullets: ['Comparativo', 'Ranking', 'Totales del mes'] },
      { id: 'caja-sucursal', title: 'Caja por sucursal', description: 'Caja y saldo operativo por sucursal.', availability: 'available', roles: ['OWNER', 'ADMIN'], bullets: ['Saldo', 'Ingresos y egresos', 'Comparación'] },
      { id: 'comparativo-sucursal', title: 'Comparativo entre sucursales', description: 'Vista integral de performance multi sucursal.', availability: 'available', roles: ['OWNER', 'ADMIN'], bullets: ['Ventas', 'Caja', 'Actividad'] },
    ],
  },
  {
    key: 'assistant',
    title: 'Asistente',
    description: 'Actividad y conversión del asistente de landing.',
    roles: ['OWNER', 'ADMIN'],
    reports: [
      { id: 'assistant-activity', title: 'Actividad del asistente', description: 'Conversaciones iniciadas, derivaciones y actividad reciente.', availability: 'available', roles: ['OWNER', 'ADMIN'], bullets: ['Conversaciones', 'Derivaciones', 'Actividad reciente'] },
      { id: 'assistant-conversion', title: 'Conversión a reservas', description: 'Solicitudes y turnos confirmados generados por el asistente.', availability: 'available', roles: ['OWNER', 'ADMIN'], bullets: ['Solicitudes', 'Turnos', 'Conversión simple'] },
      { id: 'assistant-availability', title: 'Disponibilidad detectada', description: 'Veces en que el asistente no encontró horarios en el período.', availability: 'available', roles: ['OWNER', 'ADMIN'], bullets: ['Sin disponibilidad', 'Seguimiento operativo', 'Base para ajuste'] },
    ],
  },
];

function currency(value: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(value);
}

function integer(value: number) {
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(value);
}

function ratio(value: number) {
  return `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(value)}%`;
}

function safeRound(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.round(value));
}

function estimateTicket(api: DashboardApiSnapshot | null) {
  if (!api) {
    return 14800;
  }

  const divisor = Math.max(api.turnosHoy * 16, 12);
  return safeRound(api.ingresosMes / divisor);
}

function roleLabel(role: InsightsViewerRole) {
  switch (role) {
    case 'OWNER':
      return 'Dueño';
    case 'ADMIN':
      return 'Encargado';
    case 'BARBERO':
      return 'Barbero';
    case 'CAJERO':
      return 'Caja / Recepción';
    case 'STOCK':
      return 'Stock / Compras';
    case 'SUPERADMIN':
      return 'Superadmin';
    default:
      return role;
  }
}

export function resolveInsightsRole(input: {
  platformRole?: 'USER' | 'SUPERADMIN';
  barberias: BarberiaMembership[];
  activeBarberiaId: string | null;
}): InsightsViewerRole | null {
  if (input.platformRole === 'SUPERADMIN') {
    return 'SUPERADMIN';
  }

  return getActiveBarberiaRole(input.barberias, input.activeBarberiaId);
}

export function canAccessReportsCenter(role: InsightsViewerRole | null) {
  return role === 'OWNER' || role === 'ADMIN' || role === 'BARBERO' || role === 'CAJERO' || role === 'STOCK';
}

export function canUseLiveReportsPreview(role: InsightsViewerRole | null) {
  return role !== null && role !== 'SUPERADMIN';
}

export function getVisibleReportModules(role: InsightsViewerRole | null) {
  if (!role) {
    return [];
  }

  return reportModules
    .filter((module) => module.roles.includes(role))
    .map((module) => ({
      ...module,
      reports: module.reports.filter((report) => report.roles.includes(role)),
    }))
    .filter((module) => module.reports.length > 0);
}

export function buildDashboardViewModel(role: InsightsViewerRole, api: DashboardApiSnapshot | null, terminology: InsightsTerminology = defaultInsightsTerminology): DashboardViewModel {
  const lowStockCount = api?.productosStockBajo.length ?? 0;
  const topService = api?.serviciosMasVendidos[0];
  const topProduct = api?.productosMasVendidos[0];
  const topBarber = api?.rankingBarberos[0] ?? api?.barberoMayorFacturacion;
  const ticketPromedio = api?.ticketPromedio ?? estimateTicket(api);
  const note = role === 'SUPERADMIN'
    ? 'Vista preparada para sumar analítica SaaS y salud transversal de la plataforma.'
    : `Datos reales del período según tu perfil operativo y el contexto actual del ${terminology.businessSingular}.`;

  switch (role) {
    case 'OWNER':
      return {
        role,
        roleLabel: roleLabel(role),
        title: 'Resumen del negocio',
        subtitle: 'Caja clara, agenda ordenada y datos para decidir sobre ventas, equipo y stock.',
        note,
        metrics: [
          { id: 'ventas-hoy', title: 'Ventas de hoy', value: currency(api?.ventasHoy ?? 0), helper: 'Ventas confirmadas del día', tone: 'accent' },
          { id: 'ventas-mes', title: 'Ventas del mes', value: currency(api?.ventasMes ?? 0), helper: 'Ventas confirmadas del período', tone: 'success' },
          { id: 'ticket', title: 'Ticket promedio', value: currency(ticketPromedio), helper: `${integer(api?.turnosAtendidosMes ?? 0)} atenciones atendidas en el mes` },
          { id: 'caja-dia', title: 'Caja del día', value: currency(api?.cajaDelDia ?? 0), helper: `Ingresos ${currency(api?.ingresosDia ?? 0)} / egresos ${currency(api?.egresosDia ?? 0)}` },
          { id: 'turnos-hoy', title: 'Turnos de hoy', value: integer(api?.turnosHoy ?? 0), helper: `${integer(api?.turnosAtendidosHoy ?? 0)} atendidos hoy` },
          { id: 'stock-bajo', title: 'Stock bajo', value: integer(lowStockCount), helper: 'Productos críticos para reponer', tone: lowStockCount > 0 ? 'warning' : 'success' },
        ],
        alerts: [
          { id: 'caja', title: 'Caja del día', description: `Saldo operativo actual: ${currency(api?.cajaDelDia ?? 0)}. Revisá ingresos y egresos antes del cierre.`, severity: (api?.egresosDia ?? 0) > (api?.ingresosDia ?? 0) ? 'critical' : 'info', actionLabel: 'Ir a caja', href: '/app/caja-diaria' },
          { id: 'cobros', title: 'Ventas sin cobrar', description: `${integer(api?.ventasPendientesCobro ?? 0)} ventas siguen pendientes de cobro o confirmación.`, severity: (api?.ventasPendientesCobro ?? 0) > 0 ? 'warning' : 'info', actionLabel: 'Revisar ventas', href: '/app/ventas' },
          { id: 'stock', title: 'Productos críticos', description: lowStockCount > 0 ? `Hay ${lowStockCount} productos por debajo del stock sugerido.` : 'No hay productos críticos en este momento.', severity: lowStockCount > 0 ? 'critical' : 'info', actionLabel: 'Ver inventario', href: '/app/inventario' },
        ],
        panels: [
          {
            id: 'ranking-barberos',
            title: `Ranking de ${terminology.professionalPlural.toLocaleLowerCase('es-AR')}`,
            description: 'Referencia rápida de producción del equipo este mes.',
            items: api?.rankingBarberos.length
              ? api.rankingBarberos.slice(0, 3).map((item) => ({ label: item.nombre, value: currency(item.total), helper: 'Facturación del mes' }))
              : [{ label: 'Sin ranking disponible', value: 'Sin datos', helper: 'Aparecerá cuando haya ventas suficientes' }],
          },
          {
            id: 'servicios-top',
            title: 'Servicios más vendidos',
            description: `Lo que más tracciona hoy en el ${terminology.businessSingular}.`,
            items: api?.serviciosMasVendidos.length
              ? api.serviciosMasVendidos.slice(0, 3).map((item) => ({ label: item.nombre, value: integer(item.cantidad), helper: 'Servicios atendidos' }))
              : [{ label: 'Servicio destacado', value: topService ? integer(topService.cantidad) : 'Sin datos', helper: topService?.nombre ?? 'Sin movimiento suficiente' }],
          },
        ],
        quickActions: [
          { id: 'turnos', title: 'Ordenar turnos', description: 'Revisá la agenda y el estado de hoy.', href: '/app/turnos' },
          { id: 'ventas', title: 'Facturar y cobrar', description: 'Abrí ventas pendientes y cobros mixtos.', href: '/app/ventas' },
          { id: 'reportes', title: 'Analizar reportes', description: 'Entrá al centro de reportes por módulo.', href: '/app/reportes' },
        ],
      };
    case 'ADMIN':
      return {
        role,
        roleLabel: roleLabel(role),
        title: 'Operación de hoy',
        subtitle: 'Lo necesario para coordinar agenda, cobros, equipo y alertas operativas sin ruido.',
        note,
        metrics: [
          { id: 'turnos-estado', title: 'Turnos de hoy', value: integer(api?.turnosHoy ?? 0), helper: `${integer(api?.turnosPendientes ?? 0)} pendientes de atención`, tone: 'accent' },
          { id: 'barberos-activos', title: `${terminology.professionalPlural} activos`, value: integer(api?.barberosActivos ?? 0), helper: 'Equipo operativo actual' },
          { id: 'caja-dia', title: 'Caja del día', value: currency(api?.cajaDelDia ?? 0), helper: 'Saldo operativo actual' },
          { id: 'ventas-pendientes', title: 'Ventas pendientes de cobro', value: integer(api?.ventasPendientesCobro ?? 0), helper: 'Revisar antes del cierre', tone: 'warning' },
          { id: 'turnos-sin-facturar', title: 'Turnos sin facturar', value: integer(api?.turnosSinFacturarHoy ?? 0), helper: 'Atendidos sin pasar por facturación', tone: 'warning' },
          { id: 'clientes-nuevos', title: 'Clientes nuevos', value: integer(api?.clientesNuevosMes ?? 0), helper: 'Altas del mes' },
          { id: 'stock-bajo', title: 'Stock bajo', value: integer(lowStockCount), helper: 'Productos a revisar', tone: lowStockCount > 0 ? 'warning' : 'success' },
        ],
        alerts: [
          { id: 'agenda', title: 'Alertas operativas', description: `Hay ${integer(api?.turnosPendientes ?? 0)} turnos pendientes y ${integer(api?.turnosSinFacturarHoy ?? 0)} atenciones sin facturar.`, severity: (api?.turnosPendientes ?? 0) > 0 || (api?.turnosSinFacturarHoy ?? 0) > 0 ? 'warning' : 'info', actionLabel: 'Abrir agenda', href: '/app/turnos' },
          { id: 'cobro', title: 'Cobros pendientes', description: `Quedan ${integer(api?.ventasPendientesCobro ?? 0)} ventas por ordenar antes del cierre.`, severity: (api?.ventasPendientesCobro ?? 0) > 0 ? 'warning' : 'info', actionLabel: 'Ir a ventas', href: '/app/ventas' },
          { id: 'stock', title: 'Reposición a seguir', description: lowStockCount > 0 ? `Inventario con ${lowStockCount} alertas activas.` : 'Sin alertas de inventario críticas.', severity: lowStockCount > 0 ? 'critical' : 'info', actionLabel: 'Ver productos', href: '/app/productos' },
        ],
        panels: [
          {
            id: 'resumen-equipo',
            title: 'Equipo y atención',
            description: 'Señales rápidas para ordenar el día.',
            items: [
              { label: 'Turnos pendientes', value: integer(api?.turnosPendientes ?? 0), helper: 'Necesitan confirmación o atención' },
              { label: `Top ${terminology.professionalSingular.toLocaleLowerCase('es-AR')} del mes`, value: topBarber?.nombre ?? 'Sin datos', helper: topBarber ? currency(topBarber.total) : 'Aparece cuando haya movimiento' },
              { label: 'Servicio más activo', value: topService?.nombre ?? 'Sin datos', helper: topService ? `${integer(topService.cantidad)} atenciones` : 'Sin movimiento suficiente' },
            ],
          },
          {
            id: 'clientes-operacion',
            title: 'Clientes y seguimiento',
            description: 'Seguimiento comercial y operativo inicial.',
            items: [
              { label: 'Clientes nuevos', value: integer(api?.clientesNuevosMes ?? 0), helper: 'Alta del período' },
              { label: 'Ventas pendientes', value: integer(api?.ventasPendientesCobro ?? 0), helper: 'Para ordenar cobros' },
              { label: 'Stock bajo', value: integer(lowStockCount), helper: 'Cruza con ventas del día' },
            ],
          },
        ],
        quickActions: [
          { id: 'agenda', title: 'Abrir agenda', description: 'Revisá estados y próximos turnos.', href: '/app/turnos' },
          { id: 'caja', title: 'Controlar caja', description: 'Chequeá cobros y saldo del día.', href: '/app/caja-diaria' },
          { id: 'clientes', title: 'Ver clientes', description: 'Seguimiento de nuevos y frecuentes.', href: '/app/clientes' },
        ],
      };
    case 'BARBERO':
      return {
        role,
        roleLabel: roleLabel(role),
        title: 'Mi jornada',
        subtitle: 'Tus turnos, tus ventas y tus clientes más frecuentes en una sola vista.',
        note,
        metrics: [
          { id: 'mis-turnos', title: 'Mis turnos de hoy', value: integer(api?.turnosHoy ?? 0), helper: 'Agenda personal del día', tone: 'accent' },
          { id: 'proximo-turno', title: 'Próximo turno', value: api?.proximoTurno?.horaInicio ?? 'Sin turno', helper: api?.proximoTurno ? `${api.proximoTurno.clienteNombre} · ${api.proximoTurno.servicioNombre}` : 'No hay próximos turnos cargados' },
          { id: 'atendidos', title: 'Mis turnos atendidos', value: integer(api?.turnosAtendidosHoy ?? 0), helper: 'Atendidos en la jornada' },
          { id: 'ventas-mes', title: 'Mis ventas del mes', value: currency(api?.ventasMes ?? 0), helper: 'Ingresos asociados a tu producción', tone: 'success' },
          { id: 'ticket', title: 'Mi ticket promedio', value: currency(ticketPromedio), helper: 'Promedio real del período' },
          { id: 'servicios', title: 'Mis servicios realizados', value: integer(api?.turnosAtendidosMes ?? 0), helper: topService?.nombre ?? 'Servicio más repetido' },
          { id: 'comision', title: 'Comisión estimada', value: currency(api?.comisionEstimada ?? 0), helper: 'Según tu porcentaje configurado' },
          { id: 'frecuentes', title: 'Mis clientes frecuentes', value: integer(api?.clientesFrecuentes.length ?? 0), helper: 'Clientes que más vuelven este mes' },
        ],
        alerts: [
          { id: 'agenda', title: 'Tu siguiente atención', description: api?.proximoTurno ? `${api.proximoTurno.horaInicio} con ${api.proximoTurno.clienteNombre} para ${api.proximoTurno.servicioNombre}.` : 'No tenés próximos turnos pendientes hoy.', severity: 'info', actionLabel: 'Ver agenda', href: '/app/turnos' },
          { id: 'ventas', title: 'Ventas por cerrar', description: `${integer(api?.turnosSinFacturarHoy ?? 0)} atenciones requieren pasar por venta o cobro.`, severity: (api?.turnosSinFacturarHoy ?? 0) > 0 ? 'warning' : 'info', actionLabel: 'Ir a ventas', href: '/app/ventas' },
        ],
        panels: [
          {
            id: 'rendimiento',
            title: 'Mi rendimiento',
            description: 'Lectura rápida de tu producción actual.',
            items: [
              { label: 'Servicio destacado', value: topService?.nombre ?? 'Sin datos', helper: topService ? `${integer(topService.cantidad)} veces` : 'Se completa con más atención' },
              { label: 'Ventas del mes', value: currency(api?.ventasMes ?? 0), helper: 'Facturación asociada a tus cobros' },
              { label: 'Turnos pendientes', value: integer(api?.turnosPendientes ?? 0), helper: 'A confirmar o cobrar' },
            ],
          },
          {
            id: 'clientes',
            title: 'Mis clientes',
            description: 'Base inicial de seguimiento personal.',
            items: api?.clientesFrecuentes.length
              ? api.clientesFrecuentes.slice(0, 3).map((item) => ({ label: item.nombre, value: integer(item.visitas), helper: 'Visitas en el mes' }))
              : [
                  { label: 'Clientes frecuentes', value: integer(0), helper: 'Todavía no hay recurrencia suficiente' },
                  { label: 'Próximo turno', value: api?.proximoTurno?.horaInicio ?? 'Sin turno', helper: 'Agenda personal' },
                  { label: 'Comisión estimada', value: currency(api?.comisionEstimada ?? 0), helper: `Si el ${terminology.businessSingular} usa comisión` },
                ],
          },
        ],
        quickActions: [
          { id: 'mis-turnos', title: 'Ver mis turnos', description: 'Abrí tu agenda y prepará la siguiente atención.', href: '/app/turnos' },
          { id: 'ventas', title: 'Cerrar ventas', description: 'Pasá atenciones por facturación y cobro.', href: '/app/ventas' },
          { id: 'clientes', title: 'Seguir clientes', description: 'Revisá historial y recurrencia cuando el módulo esté listo.', href: '/app/clientes' },
        ],
      };
    case 'CAJERO':
      return {
        role,
        roleLabel: roleLabel(role),
        title: 'Caja y cobros',
        subtitle: 'Cobros, egresos y ventas a ordenar durante la jornada.',
        note,
        metrics: [
          { id: 'caja', title: 'Saldo del día', value: currency(api?.cajaDelDia ?? 0), helper: 'Caja operativa actual' },
          { id: 'ingresos', title: 'Ingresos del día', value: currency(api?.ingresosDia ?? 0), helper: 'Cobros confirmados del día' },
          { id: 'egresos', title: 'Egresos del día', value: currency(api?.egresosDia ?? 0), helper: 'Salidas confirmadas del día' },
          { id: 'pendientes', title: 'Pendientes de cobro', value: integer(api?.ventasPendientesCobro ?? 0), helper: 'Operaciones a revisar', tone: 'warning' },
        ],
        alerts: [
          { id: 'cobros', title: 'Cobros a revisar', description: `${integer(api?.ventasPendientesCobro ?? 0)} ventas siguen con saldo pendiente.`, severity: (api?.ventasPendientesCobro ?? 0) > 0 ? 'warning' : 'info', actionLabel: 'Ir a ventas', href: '/app/ventas' },
        ],
        panels: [
          {
            id: 'medios-pago',
            title: 'Medios de pago',
            description: 'Distribución actual de cobros del período.',
            items: api?.mediosPago.length
              ? api.mediosPago.slice(0, 4).map((item) => ({ label: item.medioPago.replaceAll('_', ' '), value: currency(item.total), helper: 'Acumulado del mes' }))
              : [{ label: 'Sin cobros', value: currency(0), helper: 'Todavía no hay movimientos confirmados' }],
          },
        ],
        quickActions: [{ id: 'caja', title: 'Ir a caja', description: 'Apertura, cierre y seguimiento del día.', href: '/app/caja-diaria' }],
      };
    case 'SUPERADMIN':
      return {
        role,
        roleLabel: roleLabel(role),
        title: 'Plataforma',
        subtitle: 'Vista preparada para cuentas, pagos, uso y salud del sistema.',
        note,
        metrics: [
          { id: 'cuentas', title: 'Barberías activas', value: integer(0), helper: 'Preparado para analítica SaaS', mock: true },
          { id: 'pagos', title: 'Pagos aprobados', value: integer(0), helper: 'Preparado para integración de pagos', mock: true },
        ],
        alerts: [],
        panels: [],
        quickActions: [{ id: 'sistema', title: 'Ir a sistema', description: 'Estado, backups y alertas.', href: '/app/sistema/estado' }],
      };
    case 'STOCK':
      return {
        role,
        roleLabel: roleLabel(role),
        title: 'Inventario y compras',
        subtitle: 'Stock crítico, rotación, compras pendientes y proveedores con saldo.',
        note,
        metrics: [
          { id: 'stock-bajo', title: 'Productos con stock bajo', value: integer(lowStockCount), helper: 'Productos por debajo del mínimo' },
          { id: 'sin-stock', title: 'Productos sin stock', value: integer(api?.productosSinStock ?? 0), helper: 'Quiebres actuales de inventario' },
          { id: 'compras', title: 'Compras pendientes', value: integer(api?.comprasPendientes.length ?? 0), helper: 'Borradores o compras con saldo' },
          { id: 'rotacion', title: 'Producto más vendido', value: topProduct ? integer(topProduct.cantidad) : integer(0), helper: topProduct?.nombre ?? 'Sin rotación suficiente' },
        ],
        alerts: [
          { id: 'reposicion', title: 'Reposición a seguir', description: lowStockCount > 0 ? `Hay ${lowStockCount} productos críticos y ${integer(api?.productosSinStock ?? 0)} sin stock.` : 'No hay alertas críticas de inventario.', severity: lowStockCount > 0 || (api?.productosSinStock ?? 0) > 0 ? 'critical' : 'info', actionLabel: 'Ver inventario', href: '/app/inventario' },
        ],
        panels: [
          {
            id: 'movimientos',
            title: 'Últimos movimientos',
            description: 'Entradas, salidas y ajustes recientes.',
            items: api?.movimientosInventarioRecientes.length
              ? api.movimientosInventarioRecientes.slice(0, 3).map((item) => ({ label: item.productoNombre, value: `${item.tipoMovimiento} ${integer(item.cantidad)}`, helper: item.usuarioNombre ?? 'Sin usuario' }))
              : [{ label: 'Sin movimientos', value: '0', helper: 'Todavía no hay registros recientes' }],
          },
          {
            id: 'compras-proveedores',
            title: 'Compras y proveedores',
            description: 'Pendientes y saldos para priorizar abastecimiento.',
            items: api?.comprasPendientes.length
              ? api.comprasPendientes.slice(0, 3).map((item) => ({ label: item.proveedorNombre, value: currency(item.saldoPendiente || item.total), helper: item.estado }))
              : api?.proveedoresConSaldo.slice(0, 3).map((item) => ({ label: item.nombre, value: currency(item.saldoCuentaCorriente), helper: 'Saldo con proveedor' })) ?? [{ label: 'Sin pendientes', value: currency(0), helper: 'No hay compras o saldos abiertos' }],
          },
        ],
        quickActions: [{ id: 'inventario', title: 'Ver inventario', description: 'Entrá a ajustes y movimientos de stock.', href: '/app/inventario' }],
      };
  }
}