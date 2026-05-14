import { ArrowRight, CalendarCheck2, CircleDollarSign, PackageSearch, TrendingUp } from 'lucide-react';
import { appLoginUrl } from '../data/config';

const metrics = [
  { icon: CalendarCheck2, label: 'Turnos de hoy', value: '42', hint: '4 barberos con agenda completa' },
  { icon: CircleDollarSign, label: 'Caja del dia', value: '$286.400', hint: 'Ingresos y egresos claros' },
  { icon: PackageSearch, label: 'Stock bajo', value: '7', hint: 'Alertas antes de quedarte sin producto' },
  { icon: TrendingUp, label: 'Ventas del mes', value: '$3.8M', hint: 'Ticket promedio y medios de cobro' },
] as const;

export function HeroSection() {
  return (
    <section id="inicio" className="relative overflow-hidden pb-20 pt-28 sm:pb-28 sm:pt-36">
      <div className="absolute inset-0 bg-grain opacity-80" />
      <div className="absolute left-1/2 top-20 h-[34rem] w-[34rem] -translate-x-1/2 rounded-full bg-gold/10 blur-3xl" />
      <div className="mx-auto grid max-w-7xl gap-14 px-4 sm:px-6 lg:grid-cols-[1.08fr,0.92fr] lg:px-8">
        <div className="relative z-10">
          <span className="inline-flex items-center rounded-full border border-gold/30 bg-gold/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.35em] text-gold">
            Sistema online para barberias
          </span>
          <h1 className="mt-8 max-w-3xl font-display text-5xl leading-[0.96] text-ivory sm:text-6xl lg:text-7xl">
            Tu barberia ordenada, rentable y siempre bajo control
          </h1>
          <p className="mt-7 max-w-2xl text-lg leading-8 text-mist sm:text-xl">
            Turnos, barberos, clientes, ventas, caja, inventario y reportes en un solo sistema online. Sin servidores, sin instalaciones complicadas y con nuevas funciones todos los meses.
          </p>

          <div className="mt-10 flex flex-col gap-4 sm:flex-row">
            <a href="#planes" className="inline-flex items-center justify-center gap-2 rounded-full bg-gold px-7 py-4 text-sm font-semibold text-obsidian transition hover:bg-sand">
              Probar gratis <ArrowRight size={18} />
            </a>
            <a href="#planes" className="inline-flex items-center justify-center rounded-full border border-white/15 px-7 py-4 text-sm font-semibold text-ivory transition hover:border-gold/40 hover:bg-white/5">
              Ver planes
            </a>
            <a href="#contacto" className="inline-flex items-center justify-center rounded-full border border-copper/50 bg-copper/10 px-7 py-4 text-sm font-semibold text-sand transition hover:bg-copper/20">
              Pedir contacto
            </a>
          </div>

          <div className="mt-12 flex flex-wrap items-center gap-3 text-sm text-mist">
            <span className="rounded-full border border-white/10 px-4 py-2">Sin infraestructura</span>
            <span className="rounded-full border border-white/10 px-4 py-2">No necesitas servidor propio</span>
            <span className="rounded-full border border-white/10 px-4 py-2">Abono mensual</span>
          </div>
        </div>

        <div className="relative z-10">
          <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.03] p-4 shadow-glow backdrop-blur sm:p-6">
            <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-r from-gold/20 via-copper/12 to-transparent" />
            <div className="relative rounded-[1.7rem] border border-white/10 bg-obsidian/90 p-5 shadow-panel">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.3em] text-gold/80">Agenda del dia</p>
                  <h3 className="mt-2 font-display text-3xl text-ivory">Salon Central</h3>
                </div>
                <a href={appLoginUrl} className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.25em] text-mist transition hover:text-ivory">
                  Ingresar
                </a>
              </div>

              <div className="mt-5 grid grid-cols-[72px,1fr] gap-4">
                <div className="space-y-3 text-xs text-mist/70">
                  {['09:00', '10:30', '12:00', '14:00', '16:00', '18:00'].map((slot) => (
                    <div key={slot} className="rounded-full border border-white/5 bg-white/[0.02] px-3 py-2 text-center">
                      {slot}
                    </div>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    { barber: 'Facu', jobs: ['Fade + barba', 'Corte clasico', 'Color + barba'] },
                    { barber: 'Mati', jobs: ['Afeitado', 'Corte premium', 'Cejas + barba'] },
                    { barber: 'Dylan', jobs: ['Turnos del barrio', 'Perfilado', 'Corte express'] },
                  ].map((column) => (
                    <div key={column.barber} className="rounded-3xl border border-white/10 bg-white/[0.03] p-3">
                      <div className="mb-3 flex items-center justify-between">
                        <p className="font-semibold text-ivory">{column.barber}</p>
                        <span className="rounded-full bg-gold/10 px-2.5 py-1 text-[10px] uppercase tracking-[0.22em] text-gold">Agenda</span>
                      </div>
                      <div className="space-y-3">
                        {column.jobs.map((job, index) => (
                          <div key={job} className={`rounded-2xl p-3 text-xs ${index === 1 ? 'bg-gold/15 text-sand' : 'bg-white/[0.04] text-mist'}`}>
                            <p className="font-semibold">{job}</p>
                            <p className="mt-1 text-[11px] uppercase tracking-[0.22em] text-mist/60">Cliente confirmado</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {metrics.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 shadow-panel backdrop-blur">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-[0.26em] text-mist/70">{item.label}</p>
                      <p className="mt-2 font-display text-3xl text-ivory">{item.value}</p>
                      <p className="mt-2 text-sm text-mist">{item.hint}</p>
                    </div>
                    <span className="rounded-2xl border border-gold/20 bg-gold/10 p-3 text-gold">
                      <Icon size={20} />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}