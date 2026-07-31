import { normalizeReferralCode, type AccountPlan } from '@barberos/shared';
import { useEffect, useMemo, useState } from 'react';
import {
  buildLandingPlans,
  fallbackLandingPlanPriceCatalog,
  formatPlanCurrency,
  getPlanCycleTotal,
  getPlanMonthlyDisplay,
  getPlanSavingsPercentage,
  resolveLandingPlanPriceCatalog,
  type LandingBillingCycle,
  type LandingApiPlanItem,
  type LandingPlan,
  type LandingPlanId,
} from '../data/plans';
import { landingApiUrl } from '../data/config';
import { buildCommercialRegisterHref } from '../data/register';
import { currentMarketingSite } from '../data/config';

const landingPlanIdToAccountPlan: Record<LandingPlanId, AccountPlan> = {
  initial: 'INITIAL',
  professional: 'PROFESSIONAL',
  multi_branch: 'MULTI_BRANCH',
};

function planPillClass(plan: LandingPlan, isLightMarketing: boolean) {
  if (isLightMarketing) {
    return plan.featured
      ? 'border-[rgb(var(--landing-primary))] bg-[rgb(var(--landing-primary-soft))] shadow-[0_18px_36px_rgb(var(--landing-primary)/0.16)]'
      : 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))] shadow-[0_12px_28px_rgb(var(--landing-primary)/0.08)]';
  }

  return plan.featured
    ? 'border-gold/35 bg-[linear-gradient(180deg,rgba(39,31,24,0.98)_0%,rgba(18,18,18,0.98)_100%)] shadow-[0_18px_44px_rgba(176,122,70,0.18)]'
    : 'border-white/10 bg-[linear-gradient(180deg,rgba(28,24,22,0.96)_0%,rgba(12,12,12,0.98)_100%)] shadow-[0_18px_44px_rgba(0,0,0,0.22)]';
}

function renderPriceBlock(
  pricingCatalog: typeof fallbackLandingPlanPriceCatalog,
  plan: LandingPlan,
  billingCycle: LandingBillingCycle,
  compact = false,
) {
  if (plan.id === 'initial') {
    return {
      monthlyDisplay: 0,
      cycleTotal: 0,
      savings: 0,
      monthlyReferenceTotal: 0,
      isFreePlan: true,
      priceSize: compact ? 'text-[2.55rem]' : 'text-5xl',
      cycleText: 'Professional por 30 días',
    };
  }

  const monthlyDisplay = getPlanMonthlyDisplay(pricingCatalog, plan.id, billingCycle);
  const cycleTotal = getPlanCycleTotal(pricingCatalog, plan.id, billingCycle);
  const savings = getPlanSavingsPercentage(pricingCatalog, plan.id);
  const monthlyReferenceTotal = getPlanCycleTotal(pricingCatalog, plan.id, 'monthly') * 12;
  const isFreePlan = cycleTotal === 0;

  return {
    monthlyDisplay,
    cycleTotal,
    savings,
    monthlyReferenceTotal,
    isFreePlan,
    priceSize: compact ? 'text-[2.55rem]' : 'text-5xl',
    cycleText: isFreePlan
      ? billingCycle === 'annual'
        ? 'Sin costo también en anual'
        : 'Sin costo para empezar'
      : billingCycle === 'annual'
        ? `${formatPlanCurrency(cycleTotal)} por año`
        : `mensual de ${formatPlanCurrency(cycleTotal)}`,
  };
}

export function PlansSection({ referralCode = '', benefitCode = '' }: { referralCode?: string; benefitCode?: string }) {
  const [billingCycle, setBillingCycle] = useState<LandingBillingCycle>('monthly');
  const [expandedPlanId, setExpandedPlanId] = useState<LandingPlanId | null>(null);
  const [pricingCatalog, setPricingCatalog] = useState(fallbackLandingPlanPriceCatalog);
  const [landingPlans, setLandingPlans] = useState<LandingPlan[]>(() => buildLandingPlans());
  const [pricingSource, setPricingSource] = useState<'api' | 'fallback'>('fallback');
  const isSalon = currentMarketingSite.id === 'salon';
  const isLightMarketing = true;
  const maxSavings = useMemo(() => Math.max(...landingPlans.map((plan) => getPlanSavingsPercentage(pricingCatalog, plan.id))), [landingPlans, pricingCatalog]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const response = await fetch(`${landingApiUrl}/payments/plans`);
        if (!response.ok) {
          throw new Error('No pudimos cargar los planes públicos.');
        }

        const payload = await response.json() as { plans?: LandingApiPlanItem[] };
        if (cancelled) {
          return;
        }

        setPricingCatalog(resolveLandingPlanPriceCatalog(payload.plans ?? []));
        setLandingPlans(buildLandingPlans(payload.plans ?? []));
        setPricingSource('api');
      } catch {
        if (!cancelled) {
          setPricingCatalog(fallbackLandingPlanPriceCatalog);
          setLandingPlans(buildLandingPlans());
          setPricingSource('fallback');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const headingCopy = {
    main: {
      mobile: 'Elegí el plan para tu actividad',
      desktop: 'Elegí el plan comercial que acompaña la etapa de tu actividad',
    },
    salon: {
      mobile: 'Elegí el plan para tu salón',
      desktop: 'Elegí el plan que acompaña a tu equipo y tus sucursales',
    },
    consulta: {
      mobile: 'Elegí el plan para tu consulta',
      desktop: 'Elegí el plan comercial que acompaña tu práctica profesional',
    },
  } as const;

  const planHeading = headingCopy[currentMarketingSite.id];

  return (
    <section id="planes" className={`py-7 sm:py-12 ${isLightMarketing ? 'bg-[rgb(var(--landing-surface))]' : ''}`}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className={`relative overflow-hidden rounded-[2rem] border px-2 py-4 sm:rounded-[2.75rem] sm:px-5 sm:py-6 lg:px-6 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))] text-obsidian shadow-[0_20px_56px_rgb(var(--landing-primary)/0.1)]' : 'border-white/10 bg-[linear-gradient(180deg,rgba(26,23,20,0.98)_0%,rgba(10,10,10,1)_100%)] text-ivory shadow-[0_40px_120px_rgba(0,0,0,0.38)]'}`}>
          <div className={`absolute inset-x-0 top-0 h-40 ${isLightMarketing ? 'bg-[radial-gradient(circle_at_top,_rgb(var(--landing-primary)/0.1),_transparent_58%)]' : 'bg-[radial-gradient(circle_at_top,_rgba(215,176,113,0.18),_transparent_58%)]'}`} />

          <div className="relative">
            <div className="mx-auto max-w-3xl text-center">
              <h2 className={`mt-1 text-[1.78rem] font-semibold leading-[1.02] sm:mt-4 sm:text-5xl ${isLightMarketing ? 'text-obsidian' : 'text-ivory'}`}>
                <span className="sm:hidden">{planHeading.mobile}</span>
                <span className="hidden sm:inline">{planHeading.desktop}</span>
              </h2>
              <p className={`mx-auto mt-2 max-w-2xl text-[13px] leading-5 sm:mt-4 sm:text-base sm:leading-7 ${isLightMarketing ? 'text-[rgb(var(--landing-muted))]' : 'text-mist'}`}>
                <span>{isSalon ? 'Agenda online, reservas públicas, profesionales, clientes, caja, inventario, reportes, recordatorios, sucursales y comisiones según el plan.' : 'Compará precio, alcance y beneficios clave de cada plan.'}</span>
              </p>
            </div>

            <div className="mt-5 flex flex-col items-center gap-3 sm:mt-10">
              <div className={`relative inline-flex w-full max-w-[21rem] rounded-[1.3rem] p-1.5 sm:w-auto sm:max-w-none sm:rounded-full ${isLightMarketing ? 'bg-[rgb(var(--landing-background))] shadow-[0_10px_24px_rgb(var(--landing-primary)/0.08)] ring-1 ring-[rgb(var(--landing-border))]' : 'bg-white/[0.04] shadow-[0_16px_40px_rgba(0,0,0,0.22)] ring-1 ring-white/10'}`}>
                <div className="absolute -top-3 right-3 rounded-md bg-copper px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-obsidian shadow-lg sm:-top-4 sm:right-4 sm:px-3 sm:text-[11px]">
                  Ahorra hasta {maxSavings}%
                </div>
                <div
                  className={`absolute bottom-1.5 top-1.5 w-[calc(50%-0.375rem)] rounded-full bg-[linear-gradient(135deg,#d7b071,#b07a46)] shadow-[0_16px_36px_rgba(176,122,70,0.28)] transition-transform duration-300 ${billingCycle === 'monthly' ? 'translate-x-0' : 'translate-x-full'}`}
                />
                <button
                  type="button"
                    className={`relative min-w-0 flex-1 rounded-full px-4 py-3 text-sm font-semibold transition sm:min-w-[160px] sm:px-6 ${billingCycle === 'monthly' ? 'text-obsidian' : isLightMarketing ? 'text-[rgb(var(--landing-primary))]' : 'text-mist'}`}
                  onClick={() => setBillingCycle('monthly')}
                >
                  Pago mensual
                </button>
                <button
                  type="button"
                    className={`relative min-w-0 flex-1 rounded-full px-4 py-3 text-sm font-semibold transition sm:min-w-[160px] sm:px-6 ${billingCycle === 'annual' ? 'text-obsidian' : isLightMarketing ? 'text-[rgb(var(--landing-primary))]' : 'text-mist'}`}
                  onClick={() => setBillingCycle('annual')}
                >
                  Pago anual
                </button>
              </div>
            </div>

            <div className="mt-6 grid gap-4 lg:grid-cols-3">
              {landingPlans.map((plan) => {
                const pricing = renderPriceBlock(pricingCatalog, plan, billingCycle, true);
                const isExpanded = expandedPlanId === plan.id;
                const normalizedReferralCode = normalizeReferralCode(referralCode);
                const registerHref = plan.id === 'initial'
                  ? buildCommercialRegisterHref({ referralCode: normalizedReferralCode, benefitCode: benefitCode || undefined, plan: 'PROFESSIONAL' })
                  : (() => {
                    const registerUrl = new URL(plan.href);

                    if (normalizedReferralCode) {
                      registerUrl.searchParams.set('ref', normalizedReferralCode);
                    }

                    return registerUrl.toString();
                  })();

                return (
                  <article
                    key={plan.id}
                    className={`relative overflow-hidden rounded-[1.7rem] border p-4 sm:p-5 ${planPillClass(plan, isLightMarketing)}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className={`text-[11px] font-semibold uppercase tracking-[0.16em] ${isLightMarketing ? 'text-copper' : 'text-copper/90'}`}>{plan.eyebrow}</p>
                        <h3 className={`mt-1 text-[2rem] font-semibold leading-none tracking-tight sm:text-[2.35rem] ${isLightMarketing ? 'text-obsidian' : 'text-ivory'}`}>{plan.name}</h3>
                      </div>
                      {plan.badge ? (
                        <span className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] ${plan.featured ? 'bg-gold text-obsidian' : 'bg-white/8 text-mist'}`}>
                          {plan.badge}
                        </span>
                      ) : null}
                    </div>

                    <p className={`mt-3 text-[15px] leading-6 sm:min-h-[3rem] ${isLightMarketing ? 'text-[rgb(var(--landing-muted))]' : 'text-mist'}`}>{plan.compactDescription}</p>

                    <div className={`mt-4 rounded-[1.25rem] px-4 py-4 sm:min-h-[10.5rem] sm:px-5 ${isLightMarketing ? 'bg-[rgb(var(--landing-surface)/0.72)] ring-1 ring-[rgb(var(--landing-border))]' : 'bg-white/[0.04] ring-1 ring-white/8'}`}>
                      {billingCycle === 'annual' && !pricing.isFreePlan ? (
                        <div className="flex flex-wrap items-center gap-2 text-sm text-mist/70">
                          <span className="line-through">{formatPlanCurrency(pricing.monthlyReferenceTotal)}</span>
                          <span className="rounded-sm bg-copper/15 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-gold">
                            Ahorra {pricing.savings}%
                          </span>
                        </div>
                      ) : null}

                      <div className={`mt-2 flex items-end gap-1 ${isLightMarketing ? 'text-obsidian' : 'text-ivory'}`}>
                        <span className={`${pricing.priceSize} font-semibold leading-none tracking-tight`}>
                          {pricing.isFreePlan ? 'Gratis' : formatPlanCurrency(pricing.monthlyDisplay)}
                        </span>
                        {!pricing.isFreePlan ? <span className={`pb-1 text-xl ${isLightMarketing ? 'text-[rgb(var(--landing-muted))]' : 'text-mist'}`}>/mes</span> : null}
                      </div>

                      <p className={`mt-2 text-[15px] font-semibold ${isLightMarketing ? 'text-[rgb(var(--landing-muted))]' : 'text-mist'}`}>{pricing.cycleText}</p>
                    </div>

                    <a
                      href={registerHref}
                      data-meta-cta-location={`plans_${plan.id}`}
                      data-meta-register-plan={plan.id === 'multi_branch' ? 'MULTI_BRANCH' : 'PROFESSIONAL'}
                      className={`mt-4 inline-flex w-full items-center justify-center rounded-xl px-5 py-3.5 text-sm font-semibold uppercase tracking-[0.05em] transition sm:text-base ${isLightMarketing ? 'landing-primary-cta' : 'bg-gold text-obsidian hover:bg-sand'}`}
                    >
                      {plan.cta}
                    </a>

                    <ul className={`mt-4 space-y-2.5 text-[15px] leading-6 sm:min-h-[10rem] ${isLightMarketing ? 'text-[rgb(var(--landing-text))]' : 'text-mist'}`}>
                      {plan.compactHighlights.map((item) => (
                        <li key={item} className="flex gap-2.5">
                          <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${isLightMarketing ? 'bg-copper' : plan.featured ? 'bg-gold' : 'bg-copper'}`} />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      className={`mt-4 inline-flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-semibold ${isLightMarketing ? 'border-[rgb(var(--landing-primary)/0.3)] bg-[rgb(var(--landing-surface))] text-[rgb(var(--landing-primary))]' : 'border-white/10 bg-white/[0.04] text-ivory'}`}
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedPlanId(isExpanded ? null : plan.id)}
                    >
                      <span>Ver todo lo incluido</span>
                      <span className={`text-lg transition-transform ${isExpanded ? 'rotate-45' : ''}`}>+</span>
                    </button>

                    {isExpanded ? (
                      <div className="mt-4 space-y-4 border-t border-white/10 pt-4">
                        <section>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-copper/90">Límites sugeridos</p>
                          <ul className="mt-3 space-y-2.5 text-sm leading-6 text-mist">
                            {plan.limits.map((item) => (
                              <li key={item} className="flex gap-2.5">
                                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-copper" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                        <section>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-copper/90">Incluye</p>
                          <ul className="mt-3 space-y-2.5 text-sm leading-6 text-mist">
                            {plan.includes.map((item) => (
                              <li key={item} className="flex gap-2.5">
                                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-gold" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}