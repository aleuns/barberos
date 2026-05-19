import { roadmapItems } from '../data/roadmap';
import { SectionHeading } from './SectionHeading';

export function RoadmapSection() {
  return (
    <section className="py-14 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Lo que viene"
          title="Proximas mejoras para seguir ordenando la operacion"
          description="Una vista corta de lo que estamos preparando para sumar mas control, mas automatizacion y menos trabajo manual."
        />

        <div className="mt-8 rounded-[1.8rem] border border-white/8 bg-white/[0.03] p-5 sm:p-6">
          <p className="max-w-3xl text-sm leading-6 text-mist">
            Proximamente vamos a sumar funciones para impulsar seguimiento comercial, cierres mas claros y una operacion mas simple para equipos y sucursales.
          </p>

          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {roadmapItems.map((item) => (
            <article key={item} className="rounded-[1.35rem] border border-white/8 bg-gradient-to-br from-white/[0.04] to-copper/10 p-4">
              <span className="inline-flex rounded-full border border-gold/30 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.26em] text-gold">
                Proximamente
              </span>
              <h3 className="mt-3 font-display text-xl leading-7 text-ivory">{item}</h3>
            </article>
          ))}
          </div>
        </div>
      </div>
    </section>
  );
}