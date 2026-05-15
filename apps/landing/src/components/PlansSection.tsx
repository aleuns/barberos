import { plans, plansFootnote } from '../data/plans';
import { SectionHeading } from './SectionHeading';

export function PlansSection() {
  return (
    <section id="planes" className="py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Planes"
          title="Tres planes comerciales para cada etapa de tu Cuenta"
          description="Empezá con una operación mínima, pasá al plan profesional recomendado o escalar a múltiples sucursales sin cambiar de sistema."
          align="center"
        />

        <div className="mt-12 grid gap-6 lg:grid-cols-3">
          {plans.map((plan) => (
            <article
              key={plan.id}
              className={`flex h-full flex-col rounded-[2rem] border p-7 ${plan.featured ? 'relative border-gold/50 bg-gradient-to-b from-gold/14 to-copper/8 shadow-glow ring-1 ring-gold/35' : 'border-white/8 bg-white/[0.03]'}`}
            >
              {plan.featured && plan.featuredLabel ? (
                <span className="absolute right-6 top-6 rounded-full bg-gold px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-obsidian">
                  {plan.featuredLabel}
                </span>
              ) : null}
              <div className="flex flex-1 flex-col">
                <div className="flex min-h-[6.5rem] items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.28em] text-gold/75">{plan.badge}</p>
                    <h3 className="mt-2 font-display text-4xl text-ivory">{plan.name}</h3>
                  </div>
                  <span className="pt-1 text-right text-xs uppercase tracking-[0.25em] text-mist">{plan.eyebrow}</span>
                </div>

                <div className="mt-4 min-h-[8rem]">
                  <p className="text-sm leading-7 text-mist">{plan.description}</p>
                  <p className="mt-6 font-display text-3xl text-sand">{plan.price}</p>
                </div>

                <div className="mt-6 flex-1 space-y-6">
                  <section>
                    <p className="text-xs uppercase tracking-[0.22em] text-gold/70">Límites sugeridos</p>
                    <ul className="mt-4 space-y-3 text-sm leading-7 text-mist">
                      {plan.limits.map((item) => (
                        <li key={item} className="flex gap-3">
                          <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-gold/80" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </section>

                  <section>
                    <p className="text-xs uppercase tracking-[0.22em] text-gold/70">Incluye</p>
                    <ul className="mt-4 space-y-3 text-sm leading-7 text-mist">
                      {plan.includes.map((item) => (
                        <li key={item} className="flex gap-3">
                          <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-white/70" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                </div>
              </div>

              <a href={plan.href} className={`mt-8 inline-flex w-full justify-center rounded-full px-6 py-4 text-sm font-semibold transition ${plan.featured ? 'bg-gold text-obsidian hover:bg-sand' : 'border border-white/12 text-ivory hover:border-gold/40 hover:bg-white/5'}`}>
                {plan.cta}
              </a>
            </article>
          ))}
        </div>

        <p className="mx-auto mt-8 max-w-4xl text-center text-sm leading-7 text-mist">{plansFootnote}</p>
      </div>
    </section>
  );
}