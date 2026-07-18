export const problemPoints = [
  'Cuando la actividad crece, WhatsApp, papel y planillas ya no alcanzan.',
  'La agenda y los cobros se complican si la información queda repartida.',
  'Sin datos, cuesta seguir personas frecuentes y rendimiento profesional.',
  'Las tareas operativas consumen tiempo cuando cada proceso vive por separado.',
] as const;

export const benefitCards = [
  {
    title: 'Agenda clara por profesional',
    description: 'Organizá turnos por profesional, horario y estado de atención sin depender de mensajes cruzados, papeles o recordatorios sueltos.',
  },
  {
    title: 'Sin doble carga',
    description: 'Conectá persona atendida, servicio, profesional, venta y cobro en un mismo flujo para evitar registrar varias veces la misma información.',
  },
  {
    title: 'Cobros ordenados por sucursal',
    description: 'Consultá ingresos, egresos, ventas cobradas y movimientos del día con mayor claridad, sin depender de cuentas manuales al cierre.',
  },
  {
    title: 'Mejor seguimiento',
    description: 'Conocé quiénes vuelven, qué servicios utilizan y cómo evoluciona la actividad de cada profesional.',
  },
  {
    title: 'Módulos según tu especialidad',
    description: 'Empezá con una base compartida y activá progresivamente servicios, recursos, inventario, registros y automatizaciones según tu forma de trabajo.',
  },
  {
    title: 'Acceso desde cualquier lugar',
    description: 'Revisá tu actividad desde la computadora, tablet o celular, sin instalar programas ni mantener un servidor propio.',
  },
] as const;

export const featureGroups = [
  {
    title: 'Agenda',
    items: ['Turnos por día y profesional', 'Estados de asistencia y cobro', 'Seguimiento desde el turno'],
  },
  {
    title: 'Ventas y cobros',
    items: ['Servicios y productos cuando corresponda', 'Cobros mixtos y cuenta corriente', 'Movimientos diarios y mensuales'],
  },
  {
    title: 'Personas y equipo',
    items: ['Historial de personas atendidas', 'Profesionales con perfil', 'Seguimiento básico de atenciones'],
  },
  {
    title: 'Operación',
    items: ['Sucursales y recursos', 'Inventario opcional', 'Reportes de actividad'],
  },
] as const;

export const reportCards = [
  {
    title: 'Ingresos',
    chart: [25, 40, 52, 48, 67, 82] as const,
    stats: ['Ingresos por período', 'Ticket promedio', 'Servicios más solicitados'],
  },
  {
    title: 'Profesionales',
    chart: [18, 30, 45, 58, 61, 74] as const,
    stats: ['Actividad por profesional', 'Turnos atendidos', 'Evolución mensual'],
  },
  {
    title: 'Operación',
    chart: [70, 66, 60, 54, 48, 36] as const,
    stats: ['Ocupación de agenda', 'Pendientes', 'Recursos e inventario'],
  },
] as const;

export const howItWorksSteps = [
  {
    title: 'Creás tu cuenta',
    description: 'Configurás actividad, especialidad, sucursales y usuarios sin instalar software adicional.',
  },
  {
    title: 'Cargás equipo y servicios',
    description: 'Registrás profesionales, servicios y datos iniciales para comenzar con una base adaptada.',
  },
  {
    title: 'Gestionás turnos y cobros',
    description: 'Organizás la agenda diaria, atendés y registrás los cobros desde un mismo flujo.',
  },
  {
    title: 'Revisás indicadores',
    description: 'Controlás actividad, ingresos y rendimiento para decidir con más claridad.',
  },
] as const;
