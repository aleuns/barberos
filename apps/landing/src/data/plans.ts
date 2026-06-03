import {
  resolvePlanPriceCatalog,
  getPlanAnnualSavingsPercentage,
  getPlanCyclePrice,
  getPlanMonthlyEquivalentPrice,
  readPlanPriceCatalogFromEnv,
  type AccountPlan,
  type PlanPriceCatalog,
  type PlanPriceBillingCycle,
} from '@barberos/shared';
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

export type LandingApiPlanItem = {
  code: AccountPlan;
  amount?: number;
  monthlyAmount?: number;
  annualAmount?: number;
  currentPrices?: Array<{
    billingCycle: PlanPriceBillingCycle;
    amount: number;
  }>;
};

const landingPlanAccountMap = {
  initial: 'INITIAL',
  professional: 'PROFESSIONAL',
  multi_branch: 'MULTI_BRANCH',
} as const satisfies Record<string, AccountPlan>;

export const fallbackLandingPlanPriceCatalog = readPlanPriceCatalogFromEnv(import.meta.env as Record<string, string | number | undefined>);

export const plans: LandingPlan[] = [
  {
    id: 'initial',
    eyebrow: 'Prueba gratis',
    badge: '30 días',
    name: 'Probar gratis',
    description: 'Acceso inicial a Professional por 30 días con LANDING30, sin tarjeta para empezar y sin tocar pagos durante la prueba.',
    compactDescription: 'Professional por 30 días para probar la operación real.',
    limits: ['Acceso inicial a Professional por 30 días', '1 Cuenta y 1 Dueño', '1 Sucursal operativa', 'Hasta 5 profesionales durante la prueba'],
    includes: ['Agenda completa', 'Ventas, caja e inventario', 'Clientes y turnos online', 'Onboarding completo', 'Sin tarjeta para empezar'],
    compactHighlights: ['Professional por 30 días', 'Sin tarjeta para empezar', 'Agenda completa', 'Ventas y caja'],
    href: `${appRegisterUrl}?plan=pro&code=LANDING30`,
    cta: 'Probar Pro gratis',
    featured: false,
  },
  {
    id: 'professional',
    eyebrow: 'Profesional',
    badge: 'Más elegido',
    featuredLabel: 'Recomendado',
    name: 'Profesional',
    description: 'El plan recomendado para una sucursal y hasta 5 profesionales, facturación operativa y turnos online.',
    compactDescription: 'Para salones que ya trabajan con equipo.',
    limits: ['1 Cuenta y 1 Dueño', '1 Sucursal', 'Hasta 5 profesionales', 'Hasta 5 usuarios adicionales', 'Clientes y turnos mensuales ilimitados razonables'],
    includes: ['Dashboard Owner y Profesional', 'Agenda completa y calendario por profesional', 'Productos, inventario, facturador y ventas', 'Caja diaria/mensual y cuentas corrientes', 'Compras, proveedores y notas de venta', 'Logo propio, color principal y link público de turnos'],
    compactHighlights: ['1 salón', 'Hasta 3 profesionales', 'Ventas y caja', 'Reportes', 'Soporte prioritario'],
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
    limits: ['1 Cuenta y 1 Dueño', 'Hasta 3 o 5 Sucursales', 'Hasta 15 profesionales', 'Hasta 20 usuarios adicionales', 'Clientes y turnos mensuales ilimitados'],
    includes: ['Todo Profesional', 'Agenda, caja e inventario por sucursal', 'Dashboard consolidado y por sucursal', 'Profesionales habilitados en una o más sucursales', 'Reportes comparativos entre sucursales', 'Permisos avanzados y turnos online con selección de sucursal'],
    compactHighlights: ['Hasta 3 sucursales', 'Hasta 10 profesionales', 'Reportes por sucursal', 'Control centralizado', 'Soporte prioritario'],
    href: `${appRegisterUrl}?plan=multi`,
    cta: 'Contratar',
    featured: false,
  },
];

export const planComparisonGroups: PlanComparisonGroup[] = [
  {
    title: 'Estructura',
    rows: [
      {
        label: 'Salones o sucursales',
        values: {
          initial: '1 salón',
          professional: '1 salón',
          multi_branch: 'Hasta 3 salones',
        },
      },
      {
        label: 'Profesionales incluidos',
        values: {
          initial: '1 profesional',
          professional: 'Hasta 3 profesionales',
          multi_branch: 'Hasta 10 profesionales',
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

export function resolveLandingPlanPriceCatalog(plans?: LandingApiPlanItem[] | null): PlanPriceCatalog {
  if (!plans?.length) {
    return fallbackLandingPlanPriceCatalog;
  }

  const byCode = new Map(plans.map((plan) => [plan.code, plan]));

  return resolvePlanPriceCatalog({
    INITIAL: {
      monthly: byCode.get('INITIAL')?.currentPrices?.find((price) => price.billingCycle === 'monthly')?.amount ?? byCode.get('INITIAL')?.monthlyAmount ?? byCode.get('INITIAL')?.amount,
      annual: byCode.get('INITIAL')?.currentPrices?.find((price) => price.billingCycle === 'annual')?.amount ?? byCode.get('INITIAL')?.annualAmount,
    },
    PROFESSIONAL: {
      monthly: byCode.get('PROFESSIONAL')?.currentPrices?.find((price) => price.billingCycle === 'monthly')?.amount ?? byCode.get('PROFESSIONAL')?.monthlyAmount ?? byCode.get('PROFESSIONAL')?.amount,
      annual: byCode.get('PROFESSIONAL')?.currentPrices?.find((price) => price.billingCycle === 'annual')?.amount ?? byCode.get('PROFESSIONAL')?.annualAmount,
    },
    MULTI_BRANCH: {
      monthly: byCode.get('MULTI_BRANCH')?.currentPrices?.find((price) => price.billingCycle === 'monthly')?.amount ?? byCode.get('MULTI_BRANCH')?.monthlyAmount ?? byCode.get('MULTI_BRANCH')?.amount,
      annual: byCode.get('MULTI_BRANCH')?.currentPrices?.find((price) => price.billingCycle === 'annual')?.amount ?? byCode.get('MULTI_BRANCH')?.annualAmount,
    },
  });
}

export function getPlanMonthlyDisplay(catalog: PlanPriceCatalog, planId: LandingPlanId, cycle: LandingBillingCycle) {
  return getPlanMonthlyEquivalentPrice(catalog, landingPlanAccountMap[planId], cycle);
}

export function getPlanCycleTotal(catalog: PlanPriceCatalog, planId: LandingPlanId, cycle: LandingBillingCycle) {
  return getPlanCyclePrice(catalog, landingPlanAccountMap[planId], cycle);
}

export function getPlanSavingsPercentage(catalog: PlanPriceCatalog, planId: LandingPlanId) {
  return getPlanAnnualSavingsPercentage(catalog, landingPlanAccountMap[planId]);
}
