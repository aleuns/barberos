export const problemPoints = [
  'Se mezclan mensajes, turnos y cambios de horario entre WhatsApp, papel y memoria.',
  'La caja del dia no cierra facil y cuesta saber que se cobro en efectivo, transferencia o cuenta corriente.',
  'No hay una vista clara de clientes frecuentes, ausencias y barberos con mejor rendimiento.',
  'El stock se controla tarde y recien notas faltantes cuando el producto ya no esta.',
] as const;

export const benefitCards = [
  {
    title: 'Menos desorden operativo',
    description: 'Agenda, clientes y cobros quedan registrados en un mismo flujo para evitar doble trabajo.',
  },
  {
    title: 'Caja mas clara',
    description: 'Ves ingresos, egresos y ventas del dia sin depender de cuentas manuales al cierre.',
  },
  {
    title: 'Mejor seguimiento comercial',
    description: 'Sabes quien vuelve, cuanto compra y que servicios sostienen mejor la facturacion.',
  },
  {
    title: 'Stock bajo control',
    description: 'Detectas productos criticos antes de quedarte sin insumos o mercaderia para vender.',
  },
  {
    title: 'Acceso desde cualquier lugar',
    description: 'Al ser online, puedes revisar la barberia sin instalar nada y sin servidor propio.',
  },
] as const;

export const featureGroups = [
  {
    title: 'Agenda',
    items: ['Turnos por dia y por barbero', 'Estados de asistencia y pago', 'Apertura de venta desde turno atendido'],
  },
  {
    title: 'Ventas y caja',
    items: ['Ventas con servicios y productos', 'Cobros mixtos y cuenta corriente', 'Caja diaria y mensual'],
  },
  {
    title: 'Clientes y equipo',
    items: ['Historial de clientes', 'Barberos con foto y perfil', 'Seguimiento basico de atenciones'],
  },
  {
    title: 'Inventario',
    items: ['Productos con stock', 'Compras a proveedores', 'Ajustes y movimientos de inventario'],
  },
] as const;

export const reportCards = [
  {
    title: 'Ventas por periodo',
    chart: [25, 40, 52, 48, 67, 82] as const,
    stats: ['Comparativo semanal', 'Ticket promedio', 'Servicios vs productos'],
  },
  {
    title: 'Rendimiento por barbero',
    chart: [18, 30, 45, 58, 61, 74] as const,
    stats: ['Facturacion por profesional', 'Cantidad de turnos atendidos', 'Ranking del mes'],
  },
  {
    title: 'Stock e insumos',
    chart: [70, 66, 60, 54, 48, 36] as const,
    stats: ['Alertas de stock bajo', 'Productos mas vendidos', 'Compras pendientes'],
  },
] as const;

export const howItWorksSteps = [
  {
    title: 'Creas tu barberia',
    description: 'Configuras el negocio, usuarios y datos basicos sin instalar software adicional.',
  },
  {
    title: 'Cargas clientes y equipo',
    description: 'Registras barberos, servicios, productos y proveedores para operar con orden.',
  },
  {
    title: 'Tomas turnos y cobras',
    description: 'Gestionas la agenda diaria, conviertes atenciones en ventas y registras los cobros.',
  },
  {
    title: 'Revisas indicadores',
    description: 'Controlas caja, inventario y rendimiento comercial para decidir con mas claridad.',
  },
] as const;
