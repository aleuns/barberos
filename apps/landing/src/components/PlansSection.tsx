import { plans, plansFootnote } from '../data/plans';
import { SectionHeading } from './SectionHeading';

export function PlansSection() {
  return (
    <section id="planes" className="py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Planes"
          title="Empeza gratis y escala con el ritmo de tu barberia"
          description="Cada plan busca acompañar una etapa distinta del negocio. Podes empezar simple y crecer sin cambiar de sistema."
          align="center"
        />

        <div className="mt-12 grid gap-6 lg:grid-cols-3">
          {plans.map((plan) => (
            <article
              key={plan.name}
              className={`rounded-[2rem] border p-7 ${plan.featured ? 'border-gold/40 bg-gradient-to-b from-gold/14 to-copper/8 shadow-glow' : 'border-white/8 bg-white/[0.03]'}`}
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.28em] text-gold/75">{plan.badge}</p>
                  <h3 className="mt-2 font-display text-4xl text-ivory">{plan.name}</h3>
                </div>
                {plan.featured ? <span className="rounded-full bg-gold px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-obsidian">Popular</span> : null}
              </div>
              <p className="mt-4 text-sm leading-7 text-mist">{plan.description}</p>
              <p className="mt-6 font-display text-3xl text-sand">{plan.price}</p>

              <ul className="mt-6 space-y-3 text-sm leading-7 text-mist">
                {plan.items.map((item) => (
                  <li key={item} className="flex gap-3">
                    <span className="mt-2 h-2.5 w-2.5 rounded-full bg-gold/80" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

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