import { benefitCards } from '../data/features';
import { SectionHeading } from './SectionHeading';

export function BenefitsSection() {
  return (
    <section className="py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Beneficios"
          title="Controla turnos, caja e inventario desde un solo lugar"
          description="Un lenguaje simple para el salon, con herramientas que ayudan a trabajar mejor y a ver la barberia con mas claridad."
          align="center"
        />

        <div className="mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {benefitCards.map((benefit, index) => (
            <article
              key={benefit.title}
              className={`rounded-[1.8rem] border border-white/8 p-5 ${index % 3 === 1 ? 'bg-gold/10' : 'bg-white/[0.03]'}`}
            >
              <p className="text-xs uppercase tracking-[0.28em] text-gold/75">Beneficio</p>
              <h3 className="mt-4 font-display text-2xl text-ivory">{benefit.title}</h3>
              <p className="mt-3 text-sm leading-7 text-mist">{benefit.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}