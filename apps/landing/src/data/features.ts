export const problemPoints = [
  'Se mezclan mensajes, turnos y cambios de horario entre WhatsApp, papel y memoria.',
  'La caja del dia no cierra facil y cuesta saber que se cobro en efectivo, transferencia o cuenta corriente.',
  'No hay una vista clara de clientes frecuentes, ausencias y barberos con mejor rendimiento.',
  'El stock se controla tarde y recien notas faltantes cuando el producto ya no esta.',
] as const;

export const benefitCards = [
  {
    title: 'Agenda clara por profesional',
    description: 'Organizá los turnos por profesional, horario y estado de atención para que el día fluya sin depender de mensajes cruzados, papeles o recordatorios sueltos.',
  },
  {
    title: 'Sin doble carga',
    description: 'Conectá cliente, servicio, profesional, venta y caja en un mismo flujo. Así evitás cargar la misma información más de una vez.',
  },
  {
    title: 'Caja más ordenada por sucursal',
    description: 'Consultá ingresos, egresos, ventas cobradas y movimientos del día con mayor claridad, sin depender de cuentas manuales al cierre.',
  },
  {
    title: 'Mejor seguimiento comercial',
    description: 'Conocé qué clientes vuelven, cuánto consumen y qué servicios o productos sostienen mejor la facturación de tu negocio.',
  },
  {
    title: 'Inventario bajo control',
    description: 'Detectá productos con stock bajo, insumos críticos y mercadería disponible para vender antes de quedarte sin lo necesario para trabajar.',
  },
  {
    title: 'Acceso desde cualquier lugar',
    description: 'Revisá tu negocio desde la compu, tablet o celular, sin instalar programas, sin servidor propio y con la información disponible cuando la necesitás.',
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
    title: 'Ventas',
    chart: [25, 40, 52, 48, 67, 82] as const,
    stats: ['Ingresos por periodo', 'Ticket promedio', 'Servicios mas vendidos'],
  },
  {
    title: 'Barberos',
    chart: [18, 30, 45, 58, 61, 74] as const,
    stats: ['Facturacion por profesional', 'Turnos atendidos', 'Ranking mensual'],
  },
  {
    title: 'Stock',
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
