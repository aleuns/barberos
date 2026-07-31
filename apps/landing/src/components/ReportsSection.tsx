import { CalendarCheck2, CircleDollarSign, PackageSearch, TrendingUp } from 'lucide-react';
import { reportCards } from '../data/features';
import { currentMarketingSite } from '../data/config';
import { MobileAutoCarousel } from './MobileAutoCarousel';
import { SectionHeading } from './SectionHeading';

const summaryMetrics = [
  { icon: CalendarCheck2, label: 'Turnos de hoy', value: '42', hint: '4 profesionales con agenda completa' },
  { icon: CircleDollarSign, label: 'Caja del dia', value: '$286.400', hint: 'Ingresos y egresos claros' },
  { icon: PackageSearch, label: 'Stock bajo', value: '7', hint: 'Alertas antes de quedarte sin producto' },
  { icon: TrendingUp, label: 'Ventas del mes', value: '$3.8M', hint: 'Ticket promedio y medios de cobro' },
] as const;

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
  const isSalon = currentMarketingSite.id === 'salon';
  const isLightMarketing = true;

  return (
    <section id="reportes" className={`py-14 sm:py-20 ${isLightMarketing ? 'bg-[rgb(var(--landing-background))]' : ''}`}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Indicadores y reportes"
          title="Para la toma de decisiones"
          description="Una vista demostrativa de ingresos, actividad y operación sin depender de planillas paralelas."
          align="left"
          tone={isLightMarketing ? 'light' : 'dark'}
        />

        <MobileAutoCarousel
          ariaLabel="Indicadores y reportes destacados"
          className="mt-8"
          desktopTrackClassName="md:grid md:grid-cols-[minmax(0,1.08fr)_minmax(18rem,0.92fr)] md:items-start md:gap-5"
        >
          <div className="grid gap-4 xl:grid-cols-3">
            {reportCards.map((card) => (
              <article key={card.title} className={`rounded-[1.6rem] border p-4 sm:p-5 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))] shadow-[0_14px_28px_rgb(var(--landing-primary)/0.08)]' : 'border-white/8 bg-white/[0.03] shadow-panel'}`}>
                <p className={`text-xs uppercase tracking-[0.3em] ${isLightMarketing ? 'text-copper' : 'text-gold/75'}`}>KPI</p>
                <h3 className={`mt-2 font-display text-[1.8rem] sm:text-3xl ${isLightMarketing ? 'text-obsidian' : 'text-ivory'}`}>{card.title}</h3>
                <MiniChart values={card.chart} />
                <ul className="mt-4 space-y-2 text-sm leading-6 text-mist">
                  {card.stats.map((stat) => (
                    <li key={stat} className="flex items-center justify-between gap-4 border-b border-white/6 pb-2 last:border-b-0 last:pb-0">
                      <span>{stat}</span>
                      <span className={`rounded-full px-3 py-1 text-xs uppercase tracking-[0.18em] ${isLightMarketing ? 'bg-[rgb(var(--landing-primary)/0.1)] text-obsidian' : 'bg-white/[0.05] text-gold'}`}>Ver</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-2 md:auto-rows-fr">
            {summaryMetrics.map((metric) => {
              const Icon = metric.icon;

              return (
                <article key={metric.label} className={`rounded-[1.6rem] border p-4 sm:p-5 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))] shadow-[0_14px_28px_rgb(var(--landing-primary)/0.08)]' : 'border-white/8 bg-white/[0.03] shadow-panel'}`}>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-[0.26em] text-mist/70">{metric.label}</p>
                      <p className={`mt-2 font-display text-3xl sm:text-[2.3rem] ${isLightMarketing ? 'text-obsidian' : 'text-ivory'}`}>{metric.value}</p>
                      <p className="mt-2 text-sm leading-6 text-mist">{metric.hint}</p>
                    </div>
                    <span className={`rounded-2xl border p-3 ${isLightMarketing ? 'border-[rgb(var(--landing-secondary-accent)/0.35)] bg-[rgb(var(--landing-secondary-accent)/0.14)] text-copper' : 'border-gold/20 bg-gold/10 text-gold'}`}>
                      <Icon size={20} />
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </MobileAutoCarousel>
      </div>
    </section>
  );
}