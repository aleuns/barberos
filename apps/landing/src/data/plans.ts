import {
  getPlanAnnualSavingsPercentage,
  getPlanCyclePrice,
  getPlanMonthlyEquivalentPrice,
  readPlanPriceCatalogFromEnv,
  type AccountPlan,
  type PlanPriceBillingCycle,
} from '@barberia/shared';
import { appRegisterUrl } from './config';

export type LandingBillingCycle = PlanPriceBillingCycle;

const landingPlanAccountMap = {
  initial: 'INITIAL',
  professional: 'PROFESSIONAL',
  multi_branch: 'MULTI_BRANCH',
} as const satisfies Record<string, AccountPlan>;

export const landingPlanPriceCatalog = readPlanPriceCatalogFromEnv(import.meta.env as Record<string, string | number | undefined>);

export const plans = [
  {
    id: 'initial',
    eyebrow: 'Inicial',
    badge: 'Entrada',
    name: 'Inicial',
    description: 'Para probar el sistema con una operación mínima y validar el flujo base de una Cuenta.',
    limits: ['1 Cuenta y 1 Owner', '1 Sucursal y 1 barbero', 'Hasta 100 clientes y 100 turnos mensuales', 'Sin usuarios adicionales ni turnos online'],
    includes: ['Dashboard básico', 'Agenda básica', 'Clientes', 'Servicios', 'Ventas simples', 'Reportes básicos'],
    href: `${appRegisterUrl}?plan=initial`,
    cta: 'Continuar',
    featured: false,
  },
  {
    id: 'professional',
    eyebrow: 'Profesional',
    badge: 'Más elegido',
    featuredLabel: 'Recomendado',
    name: 'Profesional',
    description: 'El plan recomendado para una sucursal y hasta 5 barberos, facturación operativa y turnos online.',
    limits: ['1 Cuenta y 1 Owner', '1 Sucursal', 'Hasta 5 barberos', 'Hasta 5 usuarios adicionales', 'Clientes y turnos mensuales ilimitados razonables'],
    includes: ['Dashboard Owner y Barbero', 'Agenda completa y calendario por barbero', 'Productos, inventario, facturador y ventas', 'Caja diaria/mensual y cuentas corrientes', 'Compras, proveedores y notas de venta', 'Logo propio, color principal y link público de turnos'],
    href: `${appRegisterUrl}?plan=professional`,
    cta: 'Continuar',
    featured: true,
  },
  {
    id: 'multi_branch',
    eyebrow: 'Multi Sucursal',
    badge: 'Escala',
    name: 'Multi Sucursal',
    description: 'Para negocios con más de un local, operación consolidada y configuración avanzada por Sucursal.',
    limits: ['1 Cuenta y 1 Owner', 'Hasta 3 o 5 Sucursales', 'Hasta 15 barberos', 'Hasta 20 usuarios adicionales', 'Clientes y turnos mensuales ilimitados'],
    includes: ['Todo Profesional', 'Agenda, caja e inventario por sucursal', 'Dashboard consolidado y por sucursal', 'Barberos habilitados en una o más sucursales', 'Reportes comparativos entre sucursales', 'Permisos avanzados y turnos online con selección de sucursal'],
    href: `${appRegisterUrl}?plan=multi_branch`,
    cta: 'Continuar',
    featured: false,
  },
] as const;

export function formatPlanCurrency(amount: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function getPlanMonthlyDisplay(planId: keyof typeof landingPlanAccountMap, cycle: LandingBillingCycle) {
  return getPlanMonthlyEquivalentPrice(landingPlanPriceCatalog, landingPlanAccountMap[planId], cycle);
}

export function getPlanCycleTotal(planId: keyof typeof landingPlanAccountMap, cycle: LandingBillingCycle) {
  return getPlanCyclePrice(landingPlanPriceCatalog, landingPlanAccountMap[planId], cycle);
}

export function getPlanSavingsPercentage(planId: keyof typeof landingPlanAccountMap) {
  return getPlanAnnualSavingsPercentage(landingPlanPriceCatalog, landingPlanAccountMap[planId]);
}

export const plansFootnote = 'Los precios comerciales quedaron centralizados en una sola tabla dentro de la landing para poder migrarlos luego a variables de entorno o a una tabla editable por Administrator sin rehacer la interfaz.';
