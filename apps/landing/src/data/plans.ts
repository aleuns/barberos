export const plans = [
  {
    badge: 'Entrada',
    name: 'Gratis',
    description: 'Para probar el sistema, ordenar la operacion basica y validar si encaja en tu barberia.',
    price: '$0 para empezar',
    items: ['Agenda y clientes', 'Turnos por barbero', 'Acceso inicial al sistema'],
    href: '#contacto',
    cta: 'Quiero probarlo',
    featured: false,
  },
  {
    badge: 'Recomendado',
    name: 'Mensual',
    description: 'Pensado para barberias que ya cobran todos los dias y necesitan mas control operativo.',
    price: 'Abono mensual',
    items: ['Ventas, caja e inventario', 'Compras y proveedores', 'Reportes y soporte de evolucion'],
    href: '#contacto',
    cta: 'Quiero una demo',
    featured: true,
  },
  {
    badge: 'Escala',
    name: 'Equipo',
    description: 'Para negocios con mas demanda, varias personas trabajando y necesidad de mas seguimiento.',
    price: 'A medida',
    items: ['Multiples usuarios', 'Configuracion segun operacion', 'Acompanamiento de implementacion'],
    href: '#contacto',
    cta: 'Hablar con ventas',
    featured: false,
  },
] as const;

export const plansFootnote = 'Los valores finales, alcance y tiempos de implementacion se definen segun etapa del negocio, cantidad de usuarios y flujo operativo que necesites cubrir.';
