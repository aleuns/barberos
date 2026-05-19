import { reportCards } from '../data/features';
import { SectionHeading } from './SectionHeading';

function MiniChart({ values }: { values: readonly number[] }) {
  return (
    <div className="mt-4 flex h-20 items-end gap-2">
      {values.map((value, index) => (
        <div key={`${value}-${index}`} className="flex-1 rounded-t-2xl bg-gradient-to-t from-copper to-gold/90" style={{ height: `${value}%` }} />
      ))}
    </div>
  );
}

export function ReportsSection() {
  return (
    <section id="reportes" className="py-14 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Indicadores y reportes"
          title="Indicadores que te ayudan a ganar mas"
          description="Datos concretos para ver ingresos, rendimiento del equipo y stock sin depender de planillas paralelas."
          align="center"
        />

        <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {reportCards.map((card) => (
            <article key={card.title} className="rounded-[1.6rem] border border-white/8 bg-white/[0.03] p-4 shadow-panel sm:p-5">
              <p className="text-xs uppercase tracking-[0.3em] text-gold/75">KPI</p>
              <h3 className="mt-2 font-display text-[1.8rem] text-ivory sm:text-3xl">{card.title}</h3>
              <MiniChart values={card.chart} />
              <ul className="mt-4 space-y-2 text-sm leading-6 text-mist">
                {card.stats.map((stat) => (
                  <li key={stat} className="flex items-center justify-between gap-4 border-b border-white/6 pb-2 last:border-b-0 last:pb-0">
                    <span>{stat}</span>
                    <span className="rounded-full bg-white/[0.05] px-3 py-1 text-xs uppercase tracking-[0.18em] text-gold">Ver</span>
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