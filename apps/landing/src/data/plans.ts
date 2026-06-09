import {
  resolvePlanPriceCatalog,
  getPlanAnnualSavingsPercentage,
  getPlanCyclePrice,
  getPlanMonthlyEquivalentPrice,
  readPlanPriceCatalogFromEnv,
  type AccountFeature,
  type AccountPlan,
  type PlanPriceCatalog,
  type PlanPriceBillingCycle,
} from '@barberos/shared';
import { appRegisterUrl } from './config';
import { buildCommercialRegisterHref } from './register';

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
  name?: string | null;
  description?: string | null;
  active?: boolean;
  publiclyAvailable?: boolean;
  sortOrder?: number;
  maxBranches?: number | null;
  maxBarbers?: number | null;
  maxUsers?: number | null;
  featuresJson?: unknown;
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

const accountPlanLandingMap = {
  INITIAL: 'initial',
  PROFESSIONAL: 'professional',
  MULTI_BRANCH: 'multi_branch',
} as const satisfies Record<AccountPlan, LandingPlanId>;

const planPresentation = {
  initial: {
    eyebrow: 'Prueba gratis',
    badge: '30 días',
    featuredLabel: undefined,
    featured: false,
    cta: 'Probar Pro gratis',
  },
  professional: {
    eyebrow: 'Profesional',
    badge: 'Más elegido',
    featuredLabel: 'Recomendado',
    featured: true,
    cta: 'Contratar PRO',
  },
  multi_branch: {
    eyebrow: 'Multi Sucursal',
    badge: 'Escala',
    featuredLabel: undefined,
    featured: false,
    cta: 'Contratar Multi Sucursal',
  },
} as const satisfies Record<LandingPlanId, Omit<LandingPlan, 'id' | 'name' | 'description' | 'compactDescription' | 'limits' | 'includes' | 'compactHighlights' | 'href'>>;

const fallbackPlanContent = {
  initial: {
    name: 'Probar gratis',
    description: 'Acceso inicial a Professional por 30 días con LANDING30, sin tarjeta para empezar y sin tocar pagos durante la prueba.',
  },
  professional: {
    name: 'Profesional',
    description: 'El plan recomendado para una sucursal y hasta 5 profesionales, facturación operativa y turnos online.',
  },
  multi_branch: {
    name: 'Multi Sucursal',
    description: 'Para negocios con más de un local, operación consolidada y configuración avanzada por Sucursal.',
  },
} as const satisfies Record<LandingPlanId, { name: string; description: string }>;

const accountFeatureLabels: Record<AccountFeature, string> = {
  ADVANCED_INVENTORY: 'Inventario avanzado',
  PURCHASING: 'Compras y proveedores',
  CUSTOM_BRANDING: 'Branding personalizado',
  PUBLIC_BOOKING: 'Reservas públicas online',
  MULTI_BRANCH: 'Operación multi sucursal',
  ACCOUNT_LANDING: 'Landing pública incluida',
  PROFESSIONAL_SERVICE_ASSIGNMENT: 'Asignación por profesional',
  MULTI_BRANCH_LANDING: 'Landing multi sucursal',
};

export const fallbackLandingPlanPriceCatalog = readPlanPriceCatalogFromEnv(import.meta.env as Record<string, string | number | undefined>);

function normalizePlanFeatures(features: unknown): AccountFeature[] {
  if (!Array.isArray(features)) {
    return [];
  }

  return features.filter((feature): feature is AccountFeature => typeof feature === 'string' && feature in accountFeatureLabels);
}

function buildPlanLimits(plan: Pick<LandingApiPlanItem, 'code' | 'maxBranches' | 'maxBarbers' | 'maxUsers'>) {
  const limits: string[] = [];

  if (plan.code === 'INITIAL') {
    limits.push('Acceso inicial a Professional por 30 días');
  }

  if (plan.maxBranches !== undefined) {
    limits.push(plan.maxBranches === null ? 'Sucursales ilimitadas' : `${plan.maxBranches} ${plan.maxBranches === 1 ? 'Sucursal' : 'Sucursales'}`);
  }

  if (plan.maxBarbers !== undefined) {
    limits.push(plan.maxBarbers === null ? 'Profesionales ilimitados' : `Hasta ${plan.maxBarbers} ${plan.maxBarbers === 1 ? 'profesional' : 'profesionales'}`);
  }

  if (plan.maxUsers !== undefined && plan.maxUsers !== null) {
    limits.push(`Hasta ${plan.maxUsers} usuarios adicionales`);
  }

  return limits;
}

function buildPlanIncludes(plan: Pick<LandingApiPlanItem, 'featuresJson'>) {
  const features = normalizePlanFeatures(plan.featuresJson);
  return features.map((feature) => accountFeatureLabels[feature]);
}

function buildPlanHighlights(plan: Pick<LandingApiPlanItem, 'maxBranches' | 'maxBarbers' | 'featuresJson'>) {
  const highlights: string[] = [];

  if (plan.maxBranches !== undefined) {
    highlights.push(plan.maxBranches === null ? 'Sucursales ilimitadas' : `${plan.maxBranches} ${plan.maxBranches === 1 ? 'salón' : 'salones'}`);
  }

  if (plan.maxBarbers !== undefined) {
    highlights.push(plan.maxBarbers === null ? 'Profesionales ilimitados' : `Hasta ${plan.maxBarbers} profesionales`);
  }

  highlights.push(...buildPlanIncludes(plan).slice(0, 3));

  return highlights.slice(0, 5);
}

function buildPlanHref(planId: LandingPlanId) {
  if (planId === 'initial') {
    return buildCommercialRegisterHref({ plan: 'PROFESSIONAL' });
  }

  if (planId === 'professional') {
    return `${appRegisterUrl}?plan=professional`;
  }

  return `${appRegisterUrl}?plan=multi`;
}

export function buildLandingPlans(items?: LandingApiPlanItem[] | null) {
  const apiPlans = (items ?? [])
    .filter((item) => item.publiclyAvailable !== false && item.active !== false)
    .sort((left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0));

  const sourcePlans = apiPlans.length
    ? apiPlans
    : (Object.entries(landingPlanAccountMap).map(([planId, code], index) => ({
        code,
        name: fallbackPlanContent[planId as LandingPlanId].name,
        description: fallbackPlanContent[planId as LandingPlanId].description,
        publiclyAvailable: true,
        active: true,
        sortOrder: index + 1,
      })) as LandingApiPlanItem[]);

  return sourcePlans.map((item) => {
    const planId = accountPlanLandingMap[item.code];
    const presentation = planPresentation[planId];
    const fallback = fallbackPlanContent[planId];
    const description = item.description?.trim() || fallback.description;
    const includes = buildPlanIncludes(item);
    const limits = buildPlanLimits(item);
    const compactHighlights = buildPlanHighlights(item);

    return {
      id: planId,
      eyebrow: presentation.eyebrow,
      badge: presentation.badge,
      featuredLabel: presentation.featuredLabel,
      name: item.name?.trim() || fallback.name,
      description,
      compactDescription: description,
      limits,
      includes,
      compactHighlights,
      href: buildPlanHref(planId),
      cta: presentation.cta,
      featured: presentation.featured,
    } satisfies LandingPlan;
  });
}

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
          professional: 'Hasta 5 profesionales',
          multi_branch: 'Hasta 20 profesionales',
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
