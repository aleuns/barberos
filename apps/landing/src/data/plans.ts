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
export type LandingPlanId = keyof typeof landingPlanAccountMap;

export type LandingPlan = {
  id: LandingPlanId;
  eyebrow: string;
  badge: string;
  featuredLabel?: string;
  name: string;
  description: string;
  compactDescription: string;
  limits: string[];
  includes: string[];
  compactHighlights: string[];
  href: string;
  cta: string;
  featured: boolean;
};

export type PlanComparisonGroup = {
  title: string;
  rows: Array<{
    label: string;
    values: Record<LandingPlanId, string>;
  }>;
};

const landingPlanAccountMap = {
  initial: 'INITIAL',
  professional: 'PROFESSIONAL',
  multi_branch: 'MULTI_BRANCH',
} as const satisfies Record<string, AccountPlan>;

export const landingPlanPriceCatalog = readPlanPriceCatalogFromEnv(import.meta.env as Record<string, string | number | undefined>);

export const plans: LandingPlan[] = [
  {
    id: 'initial',
    eyebrow: 'Inicial',
    badge: 'Entrada',
    name: 'Inicial',
    description: 'Para probar el sistema con una operación mínima y validar el flujo base de una Cuenta.',
    compactDescription: 'Para empezar con una barbería y un barbero.',
    limits: ['1 Cuenta y 1 Owner', '1 Sucursal y 1 barbero', 'Hasta 100 clientes y 100 turnos mensuales', 'Sin usuarios adicionales ni turnos online'],
    includes: ['Dashboard básico', 'Agenda básica', 'Clientes', 'Servicios', 'Ventas simples', 'Reportes básicos'],
    compactHighlights: ['1 barbería', '1 barbero', 'Agenda básica', 'Clientes y servicios'],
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
    description: 'El plan recomendado para una sucursal y hasta 5 barberos, facturación operativa y turnos online.',
    compactDescription: 'Para barberías que ya trabajan con equipo.',
    limits: ['1 Cuenta y 1 Owner', '1 Sucursal', 'Hasta 5 barberos', 'Hasta 5 usuarios adicionales', 'Clientes y turnos mensuales ilimitados razonables'],
    includes: ['Dashboard Owner y Barbero', 'Agenda completa y calendario por barbero', 'Productos, inventario, facturador y ventas', 'Caja diaria/mensual y cuentas corrientes', 'Compras, proveedores y notas de venta', 'Logo propio, color principal y link público de turnos'],
    compactHighlights: ['1 barbería', 'Hasta 3 barberos', 'Ventas y caja', 'Reportes', 'Soporte prioritario'],
    href: `${appRegisterUrl}?plan=professional`,
    cta: 'Contratar',
    featured: true,
  },
  {
    id: 'multi_branch',
    eyebrow: 'Multi Sucursal',
    badge: 'Escala',
    name: 'Multi Sucursal',
    description: 'Para negocios con más de un local, operación consolidada y configuración avanzada por Sucursal.',
    compactDescription: 'Para negocios con varias sedes.',
    limits: ['1 Cuenta y 1 Owner', 'Hasta 3 o 5 Sucursales', 'Hasta 15 barberos', 'Hasta 20 usuarios adicionales', 'Clientes y turnos mensuales ilimitados'],
    includes: ['Todo Profesional', 'Agenda, caja e inventario por sucursal', 'Dashboard consolidado y por sucursal', 'Barberos habilitados en una o más sucursales', 'Reportes comparativos entre sucursales', 'Permisos avanzados y turnos online con selección de sucursal'],
    compactHighlights: ['Hasta 3 sucursales', 'Hasta 10 barberos', 'Reportes por sucursal', 'Control centralizado', 'Soporte prioritario'],
    href: `${appRegisterUrl}?plan=multi_branch`,
    cta: 'Contratar',
    featured: false,
  },
];

export const planComparisonGroups: PlanComparisonGroup[] = [
  {
    title: 'Estructura',
    rows: [
      {
        label: 'Barberías o sucursales',
        values: {
          initial: '1 barbería',
          professional: '1 barbería',
          multi_branch: 'Hasta 3 sucursales',
        },
      },
      {
        label: 'Barberos incluidos',
        values: {
          initial: '1 barbero',
          professional: 'Hasta 3 barberos',
          multi_branch: 'Hasta 10 barberos',
        },
      },
      {
        label: 'Usuarios adicionales',
        values: {
          initial: 'No incluidos',
          professional: 'Hasta 5',
          multi_branch: 'Hasta 20',
        },
      },
    ],
  },
  {
    title: 'Operación',
    rows: [
      {
        label: 'Agenda',
        values: {
          initial: 'Básica',
          professional: 'Completa por barbero',
          multi_branch: 'Completa por sucursal',
        },
      },
      {
        label: 'Ventas y caja',
        values: {
          initial: 'Ventas simples',
          professional: 'Incluidas',
          multi_branch: 'Incluidas por sucursal',
        },
      },
      {
        label: 'Inventario y compras',
        values: {
          initial: 'No incluido',
          professional: 'Incluido',
          multi_branch: 'Incluido por sucursal',
        },
      },
    ],
  },
  {
    title: 'Gestión y crecimiento',
    rows: [
      {
        label: 'Reportes',
        values: {
          initial: 'Básicos',
          professional: 'Operativos',
          multi_branch: 'Por sucursal y consolidados',
        },
      },
      {
        label: 'Turnos online',
        values: {
          initial: 'No incluido',
          professional: 'Incluido',
          multi_branch: 'Incluido con selección de sucursal',
        },
      },
      {
        label: 'Soporte',
        values: {
          initial: 'Estándar',
          professional: 'Prioritario',
          multi_branch: 'Prioritario',
        },
      },
    ],
  },
];

export function formatPlanCurrency(amount: number) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function getPlanMonthlyDisplay(planId: LandingPlanId, cycle: LandingBillingCycle) {
  return getPlanMonthlyEquivalentPrice(landingPlanPriceCatalog, landingPlanAccountMap[planId], cycle);
}

export function getPlanCycleTotal(planId: LandingPlanId, cycle: LandingBillingCycle) {
  return getPlanCyclePrice(landingPlanPriceCatalog, landingPlanAccountMap[planId], cycle);
}

export function getPlanSavingsPercentage(planId: LandingPlanId) {
  return getPlanAnnualSavingsPercentage(landingPlanPriceCatalog, landingPlanAccountMap[planId]);
}
