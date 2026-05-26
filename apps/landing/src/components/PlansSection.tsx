import { normalizeReferralCode, type AccountPlan } from '@barberos/shared';
import { useEffect, useMemo, useState } from 'react';
import {
  fallbackLandingPlanPriceCatalog,
  formatPlanCurrency,
  getPlanCycleTotal,
  getPlanMonthlyDisplay,
  getPlanSavingsPercentage,
  plans,
  resolveLandingPlanPriceCatalog,
  type LandingBillingCycle,
  type LandingApiPlanItem,
  type LandingPlan,
  type LandingPlanId,
} from '../data/plans';
import { landingApiUrl } from '../data/config';

const landingPlanIdToAccountPlan: Record<LandingPlanId, AccountPlan> = {
  initial: 'INITIAL',
  professional: 'PROFESSIONAL',
  multi_branch: 'MULTI_BRANCH',
};

function planPillClass(plan: LandingPlan) {
  return plan.featured
    ? 'border-[#7f83ff] bg-[linear-gradient(180deg,#ffffff_0%,#f4f2ff_100%)] shadow-[0_18px_44px_rgba(94,92,240,0.14)]'
    : 'border-[#dce8fb] bg-white shadow-[0_18px_44px_rgba(77,124,255,0.08)]';
}

function renderPriceBlock(
  pricingCatalog: typeof fallbackLandingPlanPriceCatalog,
  plan: LandingPlan,
  billingCycle: LandingBillingCycle,
  compact = false,
) {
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

export function PlansSection({ referralCode = '' }: { referralCode?: string }) {
  const [billingCycle, setBillingCycle] = useState<LandingBillingCycle>('monthly');
  const [expandedPlanId, setExpandedPlanId] = useState<LandingPlanId | null>(null);
  const [pricingCatalog, setPricingCatalog] = useState(fallbackLandingPlanPriceCatalog);
  const [pricingSource, setPricingSource] = useState<'api' | 'fallback'>('fallback');
  const maxSavings = useMemo(() => Math.max(...plans.map((plan) => getPlanSavingsPercentage(pricingCatalog, plan.id))), [pricingCatalog]);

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
        setPricingSource('api');
      } catch {
        if (!cancelled) {
          setPricingCatalog(fallbackLandingPlanPriceCatalog);
          setPricingSource('fallback');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section id="planes" className="py-7 sm:py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-[linear-gradient(180deg,#f9fcff_0%,#eef5ff_100%)] px-2 py-4 text-slate-900 shadow-[0_40px_120px_rgba(18,37,74,0.3)] sm:rounded-[2.75rem] sm:px-5 sm:py-6 lg:px-6">
          <div className="absolute inset-x-0 top-0 h-40 bg-[radial-gradient(circle_at_top,_rgba(71,145,255,0.18),_transparent_58%)]" />

          <div className="relative">
            <div className="mx-auto max-w-3xl text-center">
              <h2 className="mt-1 text-[1.78rem] font-semibold leading-[1.02] text-slate-900 sm:mt-4 sm:text-5xl">
                <span className="sm:hidden">Elegí el plan para tu barbería</span>
                <span className="hidden sm:inline">Elegí el plan comercial que acompaña la etapa de tu barbería</span>
              </h2>
              <p className="mx-auto mt-2 max-w-2xl text-[13px] leading-5 text-slate-600 sm:mt-4 sm:text-base sm:leading-7">
                <span>Compará precio, alcance y beneficios clave de cada plan.</span>
              </p>
            </div>

            <div className="mt-5 flex flex-col items-center gap-3 sm:mt-10">
              <div className="relative inline-flex w-full max-w-[21rem] rounded-[1.3rem] bg-white p-1.5 shadow-[0_16px_40px_rgba(64,123,255,0.18)] ring-1 ring-[#d9e6ff] sm:w-auto sm:max-w-none sm:rounded-full">
                <div className="absolute -top-3 right-3 rounded-md bg-[#ff6b2c] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-white shadow-lg sm:-top-4 sm:right-4 sm:px-3 sm:text-[11px]">
                  Ahorra hasta {maxSavings}%
                </div>
                <div
                  className={`absolute bottom-1.5 top-1.5 w-[calc(50%-0.375rem)] rounded-full bg-[linear-gradient(135deg,#5b5df0,#6f47e6)] shadow-[0_16px_36px_rgba(92,93,240,0.34)] transition-transform duration-300 ${billingCycle === 'monthly' ? 'translate-x-0' : 'translate-x-full'}`}
                />
                <button
                  type="button"
                  className={`relative min-w-0 flex-1 rounded-full px-4 py-3 text-sm font-semibold transition sm:min-w-[160px] sm:px-6 ${billingCycle === 'monthly' ? 'text-white' : 'text-slate-600'}`}
                  onClick={() => setBillingCycle('monthly')}
                >
                  Pago mensual
                </button>
                <button
                  type="button"
                  className={`relative min-w-0 flex-1 rounded-full px-4 py-3 text-sm font-semibold transition sm:min-w-[160px] sm:px-6 ${billingCycle === 'annual' ? 'text-white' : 'text-slate-600'}`}
                  onClick={() => setBillingCycle('annual')}
                >
                  Pago anual
                </button>
              </div>
            </div>

            <div className="mt-6 grid gap-4 lg:grid-cols-3">
              {plans.map((plan) => {
                const pricing = renderPriceBlock(pricingCatalog, plan, billingCycle, true);
                const isExpanded = expandedPlanId === plan.id;
                const normalizedReferralCode = normalizeReferralCode(referralCode);
                const registerUrl = new URL(plan.href);

                if (normalizedReferralCode) {
                  registerUrl.searchParams.set('ref', normalizedReferralCode);
                }

                const registerHref = registerUrl.toString();

                return (
                  <article
                    key={plan.id}
                    className={`relative overflow-hidden rounded-[1.7rem] border p-4 sm:p-5 ${planPillClass(plan)}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">{plan.eyebrow}</p>
                        <h3 className="mt-1 text-[2rem] font-semibold leading-none tracking-tight text-slate-900 sm:text-[2.35rem]">{plan.name}</h3>
                      </div>
                      {plan.badge ? (
                        <span className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] ${plan.featured ? 'bg-[#4739d1] text-white' : 'bg-[#edf3ff] text-slate-700'}`}>
                          {plan.badge}
                        </span>
                      ) : null}
                    </div>

                    <p className="mt-3 text-sm leading-6 text-slate-600 sm:min-h-[3rem]">{plan.compactDescription}</p>

                    <div className="mt-4 rounded-[1.25rem] bg-[#f8fbff] px-4 py-4 ring-1 ring-[#e5eefc] sm:min-h-[10.5rem] sm:px-5">
                      {billingCycle === 'annual' && !pricing.isFreePlan ? (
                        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                          <span className="line-through">{formatPlanCurrency(pricing.monthlyReferenceTotal)}</span>
                          <span className="rounded-sm bg-[#eef2f8] px-2 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-700">
                            Ahorra {pricing.savings}%
                          </span>
                        </div>
                      ) : null}

                      <div className="mt-2 flex items-end gap-1 text-slate-900">
                        <span className={`${pricing.priceSize} font-semibold leading-none tracking-tight`}>
                          {pricing.isFreePlan ? 'Gratis' : formatPlanCurrency(pricing.monthlyDisplay)}
                        </span>
                        {!pricing.isFreePlan ? <span className="pb-1 text-xl text-slate-700">/mes</span> : null}
                      </div>

                      <p className="mt-2 text-sm font-semibold text-slate-800">{pricing.cycleText}</p>
                    </div>

                    <a
                      href={registerHref}
                      className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-[#36a700] px-5 py-3.5 text-sm font-semibold uppercase tracking-[0.05em] text-white transition hover:bg-[#309300] sm:text-base"
                    >
                      {plan.cta}
                    </a>

                    <ul className="mt-4 space-y-2.5 text-sm leading-6 text-slate-700 sm:min-h-[10rem]">
                      {plan.compactHighlights.map((item) => (
                        <li key={item} className="flex gap-2.5">
                          <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${plan.featured ? 'bg-[#4739d1]' : 'bg-[#4d7cff]'}`} />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      className="mt-4 inline-flex items-center justify-between rounded-xl border border-[#d7e2f7] bg-white/70 px-4 py-3 text-sm font-semibold text-slate-700"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedPlanId(isExpanded ? null : plan.id)}
                    >
                      <span>Ver todo lo incluido</span>
                      <span className={`text-lg transition-transform ${isExpanded ? 'rotate-45' : ''}`}>+</span>
                    </button>

                    {isExpanded ? (
                      <div className="mt-4 space-y-4 border-t border-[#dde7f9] pt-4">
                        <section>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">Límites sugeridos</p>
                          <ul className="mt-3 space-y-2.5 text-sm leading-6 text-slate-700">
                            {plan.limits.map((item) => (
                              <li key={item} className="flex gap-2.5">
                                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#4d7cff]" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                        <section>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">Incluye</p>
                          <ul className="mt-3 space-y-2.5 text-sm leading-6 text-slate-700">
                            {plan.includes.map((item) => (
                              <li key={item} className="flex gap-2.5">
                                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#6f47e6]" />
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