import { currentMarketingSite } from '../data/config';
import { featureGroups } from '../data/features';
import { SectionHeading } from './SectionHeading';

export function FeaturesSection() {
  const isSalon = currentMarketingSite.id === 'salon';
  const isLightMarketing = true;
  const headingBySite = {
    main: {
      title: 'Gestión simple para negocios con turnos',
      description: 'TurnoGestor organiza agenda, clientes o pacientes, servicios, cobros y operación diaria desde un solo sistema.',
    },
    salon: {
      title: 'Gestión para belleza, bienestar y cada estilo de salón',
      description: 'TurnoSalón organiza reservas, agenda, clientes, servicios, caja e inventario para peluquerías, barberías, uñas, cejas, pestañas, depilación, cosmetología y estética.',
    },
    consulta: {
      title: 'Agenda y gestión para profesionales',
      description: 'TurnoConsulta organiza turnos, pacientes o clientes, servicios, recordatorios y seguimiento en una sola plataforma.',
    },
  } as const;

  const copy = headingBySite[currentMarketingSite.id];

  return (
    <section id="funciones" className={`border-t py-20 sm:py-24 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))]' : 'border-white/5 bg-charcoal'}`}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Funciones actuales"
          title={copy.title}
          description={copy.description}
          tone={isLightMarketing ? 'light' : 'dark'}
        />
        <p className={`mt-4 max-w-3xl text-sm leading-7 sm:text-base ${isLightMarketing ? 'text-mist' : 'text-mist/80'}`}>
          No todos los planes incluyen todas las funciones. Consulta la comparativa mas abajo para ver que incluye cada opcion.
        </p>

        <div className="mt-12 grid gap-5 lg:grid-cols-2 xl:grid-cols-4">
          {featureGroups.map((group) => (
            <article key={group.title} className={`rounded-[1.8rem] border p-6 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-background))] shadow-[0_14px_28px_rgb(var(--landing-primary)/0.08)]' : 'border-white/8 bg-white/[0.03]'}`}>
              <h3 className={`font-display text-3xl ${isLightMarketing ? 'text-obsidian' : 'text-ivory'}`}>{group.title}</h3>
              <ul className="mt-5 space-y-3 text-sm leading-7 text-mist">
                {group.items.map((item) => (
                  <li key={item} className="flex gap-3">
                    <span className={`mt-2 h-2.5 w-2.5 rounded-full ${isLightMarketing ? 'bg-copper' : 'bg-gold/80'}`} />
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