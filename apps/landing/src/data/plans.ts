import { appRegisterUrl } from './config';

export const plans = [
  {
    id: 'initial',
    eyebrow: 'Inicial',
    badge: 'Entrada',
    name: 'Inicial',
    description: 'Para probar el sistema con una operación mínima y validar el flujo base de una Cuenta.',
    price: 'Empezá gratis',
    limits: ['1 Cuenta y 1 Owner', '1 Sucursal y 1 barbero', 'Hasta 100 clientes y 100 turnos mensuales', 'Sin usuarios adicionales ni turnos online'],
    includes: ['Dashboard básico', 'Agenda básica', 'Clientes', 'Servicios', 'Ventas simples', 'Reportes básicos'],
    href: `${appRegisterUrl}?plan=initial`,
    cta: 'Empezar gratis',
    featured: false,
  },
  {
    id: 'professional',
    eyebrow: 'Profesional',
    badge: 'Más elegido',
    featuredLabel: 'Recomendado',
    name: 'Profesional',
    description: 'El plan recomendado para una operación completa con branding, facturación operativa y turnos online por Cuenta.',
    price: 'Plan recomendado',
    limits: ['1 Cuenta y 1 Owner', '1 Sucursal', 'Hasta 5 barberos', 'Hasta 5 usuarios adicionales', 'Clientes y turnos mensuales ilimitados razonables'],
    includes: ['Dashboard Owner y Barbero', 'Agenda completa y calendario por barbero', 'Productos, inventario, facturador y ventas', 'Caja diaria/mensual y cuentas corrientes', 'Compras, proveedores y notas de venta', 'Logo propio, color principal y link público de turnos'],
    href: `${appRegisterUrl}?plan=professional`,
    cta: 'Contratar plan recomendado',
    featured: true,
  },
  {
    id: 'multi_branch',
    eyebrow: 'Multi Sucursal',
    badge: 'Escala',
    name: 'Multi Sucursal',
    description: 'Para negocios con más de un local, operación consolidada y configuración avanzada por Sucursal.',
    price: 'Consultivo',
    limits: ['1 Cuenta y 1 Owner', 'Hasta 3 o 5 Sucursales', 'Hasta 15 o 25 barberos', 'Hasta 20 usuarios adicionales', 'Clientes y turnos mensuales ilimitados'],
    includes: ['Todo Profesional', 'Agenda, caja e inventario por sucursal', 'Dashboard consolidado y por sucursal', 'Barberos habilitados en una o más sucursales', 'Reportes comparativos entre sucursales', 'Permisos avanzados y turnos online con selección de sucursal'],
    href: `${appRegisterUrl}?plan=multi_branch`,
    cta: 'Contratar Multi Sucursal',
    featured: false,
  },
] as const;

export const plansFootnote = 'El plan seleccionado viaja al registro como querystring y queda asociado a la Cuenta del Owner para continuar con onboarding, branding y futuras capacidades comerciales.';
