import { featureGroups } from '../data/features';
import { SectionHeading } from './SectionHeading';

export function FeaturesSection() {
  return (
    <section id="funciones" className="border-t border-white/5 bg-charcoal py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Funciones actuales"
          title="Gestion simple para barberias modernas"
          description="Barberos ya resuelve turnos, cobros, caja, inventario y seguimiento comercial con una experiencia pensada para el dia a dia del salon."
        />
        <p className="mt-4 max-w-3xl text-sm leading-7 text-mist/80 sm:text-base">
          No todos los planes incluyen todas las funciones. Consulta la comparativa mas abajo para ver que incluye cada opcion.
        </p>

        <div className="mt-12 grid gap-5 lg:grid-cols-2 xl:grid-cols-4">
          {featureGroups.map((group) => (
            <article key={group.title} className="rounded-[1.8rem] border border-white/8 bg-white/[0.03] p-6">
              <h3 className="font-display text-3xl text-ivory">{group.title}</h3>
              <ul className="mt-5 space-y-3 text-sm leading-7 text-mist">
                {group.items.map((item) => (
                  <li key={item} className="flex gap-3">
                    <span className="mt-2 h-2.5 w-2.5 rounded-full bg-gold/80" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}