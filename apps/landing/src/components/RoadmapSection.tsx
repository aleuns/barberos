import { roadmapItems } from '../data/roadmap';
import { SectionHeading } from './SectionHeading';

export function RoadmapSection() {
  return (
    <section className="py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Lo que viene"
          title="Todos los meses sumamos nuevas funciones para que tu barberia siga creciendo"
          description="Estas ideas estan marcadas como En desarrollo o Proximamente. No se presentan como funciones ya disponibles."
        />

        <div className="mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {roadmapItems.map((item) => (
            <article key={item} className="rounded-[1.8rem] border border-white/8 bg-gradient-to-br from-white/[0.04] to-copper/10 p-5">
              <span className="inline-flex rounded-full border border-gold/30 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.26em] text-gold">
                Proximamente
              </span>
              <h3 className="mt-4 font-display text-2xl text-ivory">{item}</h3>
              <p className="mt-3 text-sm leading-7 text-mist">En desarrollo para ampliar la experiencia comercial, el seguimiento de clientes y la gestion del salon.</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}