import { useMemo, useState } from 'react';
import {
  formatPlanCurrency,
  getPlanCycleTotal,
  getPlanMonthlyDisplay,
  getPlanSavingsPercentage,
  plans,
  type LandingBillingCycle,
} from '../data/plans';

export function PlansSection() {
  const [billingCycle, setBillingCycle] = useState<LandingBillingCycle>('annual');
  const maxSavings = useMemo(() => Math.max(...plans.map((plan) => getPlanSavingsPercentage(plan.id))), []);

  return (
    <section id="planes" className="py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-[2.75rem] border border-white/10 bg-[linear-gradient(180deg,#f9fcff_0%,#eef5ff_100%)] px-6 py-12 text-slate-900 shadow-[0_40px_120px_rgba(18,37,74,0.3)] sm:px-10 lg:px-12">
          <div className="absolute inset-x-0 top-0 h-40 bg-[radial-gradient(circle_at_top,_rgba(71,145,255,0.18),_transparent_58%)]" />

          <div className="relative">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.36em] text-[#4d7cff]">Planes</p>
              <h2 className="mt-4 text-4xl font-semibold leading-tight text-slate-900 sm:text-5xl">
                Elegí el plan comercial que acompaña la etapa de tu barbería
              </h2>
              <p className="mt-4 text-base leading-7 text-slate-600 sm:text-lg">
                Mantenemos el contenido comercial actual, pero con una lectura más clara de precios, ahorro anual y valor mensual para comparar mejor cada opción.
              </p>
            </div>

            <div className="mt-10 flex justify-center">
              <div className="relative inline-flex rounded-full bg-white p-1.5 shadow-[0_16px_40px_rgba(64,123,255,0.18)] ring-1 ring-[#d9e6ff]">
                <div className="absolute -top-4 right-4 rounded-md bg-[#ff6b2c] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-white shadow-lg">
                  Ahorra hasta {maxSavings}%
                </div>
                <div
                  className={`absolute bottom-1.5 top-1.5 w-[calc(50%-0.375rem)] rounded-full bg-[linear-gradient(135deg,#5b5df0,#6f47e6)] shadow-[0_16px_36px_rgba(92,93,240,0.34)] transition-transform duration-300 ${billingCycle === 'monthly' ? 'translate-x-0' : 'translate-x-full'}`}
                />
                <button
                  type="button"
                  className={`relative min-w-[160px] rounded-full px-6 py-3 text-sm font-semibold transition ${billingCycle === 'monthly' ? 'text-white' : 'text-slate-600'}`}
                  onClick={() => setBillingCycle('monthly')}
                >
                  Pago mensual
                </button>
                <button
                  type="button"
                  className={`relative min-w-[160px] rounded-full px-6 py-3 text-sm font-semibold transition ${billingCycle === 'annual' ? 'text-white' : 'text-slate-600'}`}
                  onClick={() => setBillingCycle('annual')}
                >
                  Pago anual
                </button>
              </div>
            </div>

            <div className="mt-12 grid gap-6 xl:grid-cols-3">
              {plans.map((plan) => {
                const monthlyDisplay = getPlanMonthlyDisplay(plan.id, billingCycle);
                const cycleTotal = getPlanCycleTotal(plan.id, billingCycle);
                const savings = getPlanSavingsPercentage(plan.id);
                const monthlyReferenceTotal = getPlanCycleTotal(plan.id, 'monthly') * 12;
                const isFreePlan = cycleTotal === 0;

                return (
                  <article
                    key={plan.id}
                    className={`relative flex h-full flex-col rounded-[2rem] border bg-white p-7 shadow-[0_22px_60px_rgba(77,124,255,0.08)] ${plan.featured ? 'border-[#7f83ff] ring-2 ring-[#7f83ff]/20' : 'border-[#dce8fb]'}`}
                  >
                    {plan.featured && plan.featuredLabel ? (
                      <div className="absolute right-5 top-5 rounded-full border border-[#ff76b4]/50 bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#ff4aa2] shadow-sm">
                        {plan.featuredLabel}
                      </div>
                    ) : null}

                    <div className="flex flex-1 flex-col">
                      <div className="min-h-[8.5rem]">
                        <p className="text-sm text-slate-500">{plan.badge}</p>
                        <h3 className="mt-2 text-5xl font-semibold tracking-tight text-slate-900">{plan.name}</h3>
                        <p className="mt-4 text-base leading-7 text-slate-600">{plan.description}</p>
                      </div>

                      <div className="mt-6 min-h-[10rem] rounded-[1.5rem] bg-[#f8fbff] px-5 py-5 ring-1 ring-[#e5eefc]">
                        {billingCycle === 'annual'  ? (
                          <div className="flex items-center gap-3 text-sm text-slate-500">
                            <span className="line-through">{formatPlanCurrency(monthlyReferenceTotal)}</span>
                            <span className="rounded-sm bg-[#eef2f8] px-2 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-700">
                              Ahorra {savings}%
                            </span>
                          </div>
                        ) : null}

                        <div className="mt-3 flex items-end gap-1 text-slate-900">
                          <span className="text-5xl font-semibold tracking-tight">
                            {isFreePlan ? 'Gratis' : formatPlanCurrency(monthlyDisplay)}
                          </span>
                          {!isFreePlan ? <span className="pb-1 text-2xl text-slate-700">/mes</span> : null}
                        </div>

                        <p className="mt-3 text-lg font-semibold text-slate-800">
                          {isFreePlan
                            ? billingCycle === 'annual'
                              ? 'Sin costo también en anual'
                              : 'Sin costo para empezar'
                            : billingCycle === 'annual'
                            ? `${formatPlanCurrency(cycleTotal)} por año`
                            : `mensual de ${formatPlanCurrency(cycleTotal)}`}
                        </p>
                      </div>

                      <a
                        href={plan.href}
                        className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-[#36a700] px-6 py-4 text-base font-semibold uppercase tracking-[0.05em] text-white transition hover:bg-[#309300]"
                      >
                        {plan.cta}
                      </a>

                      <div className="mt-8 flex-1 space-y-6">
                        <section>
                          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">Límites sugeridos</p>
                          <ul className="mt-4 space-y-3 text-sm leading-7 text-slate-700">
                            {plan.limits.map((item) => (
                              <li key={item} className="flex gap-3">
                                <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-[#4d7cff]" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </section>

                        <section>
                          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">Incluye</p>
                          <ul className="mt-4 space-y-3 text-sm leading-7 text-slate-700">
                            {plan.includes.map((item) => (
                              <li key={item} className="flex gap-3">
                                <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-[#6f47e6]" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                      </div>
                    </div>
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