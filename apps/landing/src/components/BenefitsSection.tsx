import { benefitCards } from '../data/features';
import { currentMarketingSite } from '../data/config';
import { SectionHeading } from './SectionHeading';

export function BenefitsSection() {
  const isSalon = currentMarketingSite.id === 'salon';
  const isLightMarketing = true;

  return (
    <section className={`py-14 sm:py-20 ${isLightMarketing ? 'bg-[rgb(var(--landing-background))]' : ''}`}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Beneficios"
          title="Toda tu operación en un solo lugar"
          description="Menos doble carga, más orden y mejor visibilidad para tomar decisiones desde cualquier lugar."
          align="center"
          tone={isLightMarketing ? 'light' : 'dark'}
        />

        <div className="mt-8 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {benefitCards.map((benefit, index) => (
            <article
              key={benefit.title}
              className={`rounded-[1.55rem] border p-4 sm:p-5 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))] shadow-[0_10px_24px_rgb(var(--landing-primary)/0.06)]' : index % 3 === 1 ? 'border-white/8 bg-gold/10' : 'border-white/8 bg-white/[0.03]'}`}
            >
              <h3 className={`font-display text-[1.65rem] leading-tight sm:text-2xl ${isLightMarketing ? 'text-obsidian' : 'text-ivory'}`}>{benefit.title}</h3>
              <p className="mt-2 text-sm leading-6 text-mist">{benefit.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}