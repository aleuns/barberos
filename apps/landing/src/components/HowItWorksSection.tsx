import { howItWorksSteps } from '../data/features';
import { currentMarketingSite } from '../data/config';
import { SectionHeading } from './SectionHeading';

export function HowItWorksSection() {
  const isSalon = currentMarketingSite.id === 'salon';
  const isLightMarketing = true;

  return (
    <section className={`border-t py-20 sm:py-24 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))]' : 'border-white/5 bg-charcoal'}`}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Como funciona"
          title="Un recorrido simple"
          description="Empezas rapido, sin instalar nada y sin depender de un servidor propio."
          tone={isLightMarketing ? 'light' : 'dark'}
        />

        <div className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {howItWorksSteps.map((step, index) => (
            <article key={step.title} className={`rounded-[1.8rem] border p-6 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-background))]' : 'border-white/8 bg-white/[0.03]'}`}>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gold/15 font-display text-2xl text-gold">
                {index + 1}
              </div>
              <h3 className={`mt-5 font-display text-3xl ${isLightMarketing ? 'text-obsidian' : 'text-ivory'}`}>{step.title}</h3>
              <p className="mt-3 text-sm leading-7 text-mist">{step.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}