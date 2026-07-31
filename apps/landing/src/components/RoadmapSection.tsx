import { roadmapItems } from '../data/roadmap';
import { currentMarketingSite } from '../data/config';
import { SectionHeading } from './SectionHeading';

export function RoadmapSection() {
  const isSalon = currentMarketingSite.id === 'salon';
  const isLightMarketing = true;

  return (
    <section className={`py-8 sm:py-10 ${isLightMarketing ? 'bg-[rgb(var(--landing-background))]' : ''}`}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className={`rounded-[1.5rem] border px-5 py-4 sm:px-6 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))]' : 'border-white/8 bg-white/[0.03]'}`}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.26em] text-gold">
                Siempre actualizado
              </p>
              <h2 className={`mt-1 font-display text-xl sm:text-2xl ${isLightMarketing ? 'text-obsidian' : 'text-ivory'}`}>
                Una plataforma online que mejora sin que tengas que instalar nada
              </h2>
            </div>

            <p className="max-w-2xl text-sm leading-6 text-mist">
              Tu actividad trabaja con la última versión disponible, con mejoras de agenda,
              profesionales, cobros y operación que se incorporan progresivamente sin servidor
              propio ni actualizaciones manuales.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}