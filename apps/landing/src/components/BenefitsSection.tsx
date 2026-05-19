import { benefitCards } from '../data/features';
import { SectionHeading } from './SectionHeading';

export function BenefitsSection() {
  return (
    <section className="py-14 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Beneficios"
          title="Controla turnos, caja e inventario desde un solo lugar"
          description="Menos doble carga, mas orden operativo y mejor visibilidad para decidir con datos desde cualquier lugar."
          align="center"
        />

        <div className="mt-8 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {benefitCards.map((benefit, index) => (
            <article
              key={benefit.title}
              className={`rounded-[1.55rem] border border-white/8 p-4 sm:p-5 ${index % 3 === 1 ? 'bg-gold/10' : 'bg-white/[0.03]'}`}
            >
              <h3 className="font-display text-[1.65rem] leading-tight text-ivory sm:text-2xl">{benefit.title}</h3>
              <p className="mt-2 text-sm leading-6 text-mist">{benefit.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}