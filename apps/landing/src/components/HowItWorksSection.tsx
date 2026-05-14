import { howItWorksSteps } from '../data/features';
import { SectionHeading } from './SectionHeading';

export function HowItWorksSection() {
  return (
    <section className="border-t border-white/5 bg-charcoal py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Como funciona"
          title="Un recorrido simple para ordenar la barberia"
          description="Empezas rapido, sin instalar nada y sin depender de un servidor propio."
        />

        <div className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {howItWorksSteps.map((step, index) => (
            <article key={step.title} className="rounded-[1.8rem] border border-white/8 bg-white/[0.03] p-6">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gold/15 font-display text-2xl text-gold">
                {index + 1}
              </div>
              <h3 className="mt-5 font-display text-3xl text-ivory">{step.title}</h3>
              <p className="mt-3 text-sm leading-7 text-mist">{step.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}