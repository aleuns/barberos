import { ArrowRight, CalendarCheck2, CircleDollarSign, Clock3, PackageSearch, Search, Settings2, TrendingUp } from 'lucide-react';
import { appLoginUrl } from '../data/config';

const metrics = [
  { icon: CalendarCheck2, label: 'Turnos de hoy', value: '42', hint: '4 barberos con agenda completa' },
  { icon: CircleDollarSign, label: 'Caja del dia', value: '$286.400', hint: 'Ingresos y egresos claros' },
  { icon: PackageSearch, label: 'Stock bajo', value: '7', hint: 'Alertas antes de quedarte sin producto' },
  { icon: TrendingUp, label: 'Ventas del mes', value: '$3.8M', hint: 'Ticket promedio y medios de cobro' },
] as const;

const timeSlots = ['09:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00'] as const;

const agendaColumns = [
  {
    barber: 'Barbero Seed',
    phone: '3432456767',
    photoUrl: '/barbers/barbero-seed.svg',
    appointments: [
      { client: 'Cliente Seed Multi Active', service: 'Corte clásico', time: '09:00 - 09:45', state: 'enAtencion' as const },
      { client: 'Cliente Seed Multi Active', service: 'Fade + barba', time: '10:00 - 10:45', state: 'pendiente' as const },
    ],
  },
  {
    barber: 'Melina Lucio',
    phone: '456123424',
    photoUrl: '/barbers/melina-lucio.svg',
    appointments: [
      { client: 'Cliente Seed Multi Active', service: 'Corte + secado', time: '09:15 - 10:00', state: 'pendiente' as const },
      { client: 'Cliente Seed Multi Active', service: 'Afeitado tradicional', time: '10:00 - 10:30', state: 'atendidoPendiente' as const },
    ],
  },
  {
    barber: 'Rafael Bertini',
    phone: '342124122',
    photoUrl: '/barbers/rafael-bertini.svg',
    appointments: [
      { client: 'Cliente Seed Multi Active', service: 'Perfilado premium', time: '09:00 - 09:30', state: 'confirmado' as const },
      { client: 'Cliente Seed Multi Active', service: 'Corte y cejas', time: '09:45 - 10:30', state: 'ausente' as const },
    ],
  },
] as const;

const statusStyles = {
  pendiente: 'border-sky-200 bg-sky-50 text-sky-950',
  confirmado: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  enAtencion: 'border-amber-200 bg-amber-50 text-amber-950',
  atendidoPendiente: 'border-orange-200 bg-orange-50 text-orange-950',
  ausente: 'border-rose-200 bg-rose-50 text-rose-950',
} as const;

export function HeroSection() {
  return (
    <section id="inicio" className="relative overflow-hidden pb-20 pt-28 sm:pb-28 sm:pt-36">
      <div className="absolute inset-0 bg-grain opacity-80" />
      <div className="absolute left-1/2 top-20 h-[34rem] w-[34rem] -translate-x-1/2 rounded-full bg-gold/10 blur-3xl" />
      <div className="mx-auto grid max-w-7xl gap-14 px-4 sm:px-6 lg:grid-cols-[0.95fr,1.05fr] lg:items-start lg:px-8">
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
          <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.03] p-4 shadow-glow backdrop-blur sm:p-5">
            <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-r from-gold/20 via-copper/12 to-transparent" />
            <div className="landing-hero-demo relative overflow-hidden rounded-[1.7rem] border border-white/10 bg-stone-100 p-3 shadow-panel sm:p-4">
              <div className="flex items-center justify-between rounded-[1.3rem] border border-stone-200 bg-white px-4 py-3 shadow-sm">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-copper">Panel administrativo</p>
                  <h3 className="mt-1 text-xl font-semibold text-stone-900 sm:text-2xl">Owner Seed</h3>
                  <p className="mt-1 text-xs text-stone-500">Operación diaria, ventas, compras y agenda desde un solo lugar.</p>
                </div>
                <div className="hidden items-center gap-2 sm:flex">
                  <div className="flex items-center gap-2 rounded-full border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-500">
                    <Search size={14} />
                    <span>Buscar</span>
                  </div>
                  <button type="button" className="rounded-full border border-stone-200 bg-stone-50 p-2 text-stone-500">
                    <Settings2 size={14} />
                  </button>
                </div>
              </div>

              <div className="mt-3 rounded-[1.4rem] border border-stone-200 bg-white p-3 shadow-sm sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-copper">Agenda diaria</p>
                    <h4 className="mt-1 text-xl font-semibold text-stone-900 sm:text-[2rem]">Turnos por barbero</h4>
                    <p className="mt-1 text-xs text-stone-500">Domingo 17 de mayo de 2026</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-medium text-stone-600 sm:text-[11px]">
                    <button type="button" className="rounded-full border border-stone-200 bg-stone-50 px-3 py-2">Dia anterior</button>
                    <button type="button" className="rounded-full border border-stone-200 bg-stone-900 px-3 py-2 text-white">Hoy</button>
                    <button type="button" className="rounded-full border border-stone-200 bg-stone-50 px-3 py-2">Dia siguiente</button>
                    <div className="flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-2">
                      <Clock3 size={13} />
                      <span>17/05/2026</span>
                    </div>
                  </div>
                </div>

                <div className="relative mt-4">
                  <div className="landing-hero-board grid grid-cols-[42px,1fr] gap-2 sm:grid-cols-[48px,1fr] sm:gap-3">
                    <div className="space-y-1 pt-[3.5rem] text-[9px] font-semibold text-stone-400 sm:text-[10px]">
                    {timeSlots.map((slot) => (
                      <div key={slot} className="h-[1.9rem] rounded-lg border border-stone-200 bg-stone-50 px-1.5 py-1.5 text-center sm:h-[2.1rem]">
                        {slot}
                      </div>
                    ))}
                    </div>

                    <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">
                      {agendaColumns.map((column) => (
                        <div key={column.barber} className="rounded-[1.2rem] border border-stone-200 bg-white shadow-[0_10px_22px_rgba(15,23,42,0.05)]">
                          <div className="flex items-center gap-2 border-b border-stone-200 px-2.5 py-2.5 sm:px-3 sm:py-3">
                            <img src={column.photoUrl} alt={column.barber} className="h-8 w-8 rounded-full border border-stone-200 object-cover sm:h-9 sm:w-9" />
                          <div className="min-w-0">
                            <p className="truncate text-[11px] font-semibold text-stone-900 sm:text-sm">{column.barber}</p>
                            <p className="text-[10px] text-stone-500">{column.phone}</p>
                          </div>
                        </div>
                          <div className="space-y-1 p-2.5 sm:p-3">
                          {column.appointments.map((appointment, index) => (
                            <div
                              key={`${column.barber}-${appointment.time}`}
                              className={`landing-hero-appointment rounded-[0.95rem] border p-2 shadow-sm ${statusStyles[appointment.state]}`}
                              style={{ animationDelay: `${index * 1.6}s` }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-[10px] font-semibold sm:text-[11px]">{appointment.client}</p>
                                  <p className="mt-0.5 text-[9px] opacity-80 sm:text-[10px]">{appointment.service}</p>
                                </div>
                                <span className="shrink-0 rounded-full bg-white/70 px-1.5 py-1 text-[8px] font-semibold uppercase tracking-[0.16em] sm:text-[9px]">
                                  {appointment.state === 'enAtencion' ? 'En curso' : appointment.state === 'atendidoPendiente' ? 'Pendiente' : appointment.state === 'confirmado' ? 'Confirmado' : appointment.state === 'ausente' ? 'Ausente' : 'Reserva'}
                                </span>
                              </div>
                              <p className="mt-1 text-[8px] font-medium uppercase tracking-[0.16em] opacity-70 sm:text-[9px]">{appointment.time}</p>
                            </div>
                          ))}
                            <div className="h-[5.4rem] rounded-[1rem] border border-dashed border-stone-200 bg-stone-50/80 sm:h-[6rem]" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="landing-hero-selection hidden lg:block" />
                  <div className="landing-hero-cursor hidden lg:block">
                    <div className="landing-hero-cursor-arrow" />
                  </div>
                  <div className="landing-hero-dialog hidden lg:block">
                    <div className="border-b border-stone-200 px-4 py-3">
                      <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-copper">Editar turno</p>
                      <h5 className="mt-1 text-base font-semibold text-stone-900">Detalle operativo del turno</h5>
                    </div>
                    <div className="grid gap-3 p-4 lg:grid-cols-[1.25fr,0.95fr]">
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2 text-[10px] text-stone-600">
                          <div>
                            <span className="mb-1 block">Fecha</span>
                            <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-medium text-stone-900">17/05/2026</div>
                          </div>
                          <div>
                            <span className="mb-1 block">Estado</span>
                            <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-medium text-stone-900">EN_ATENCION</div>
                          </div>
                          <div>
                            <span className="mb-1 block">Hora desde</span>
                            <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-medium text-stone-900">09:00</div>
                          </div>
                          <div>
                            <span className="mb-1 block">Hora hasta</span>
                            <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-medium text-stone-900">09:45</div>
                          </div>
                        </div>
                        <div>
                          <p className="mb-1.5 text-[10px] font-medium text-stone-700">Barbero</p>
                          <div className="grid grid-cols-3 gap-2">
                            {agendaColumns.map((column, index) => (
                              <div key={`dialog-${column.barber}`} className={`rounded-xl border px-2 py-2 text-[10px] ${index === 0 ? 'border-copper bg-copper/10 text-stone-900' : 'border-stone-200 bg-stone-50 text-stone-500'}`}>
                                <p className="font-semibold">{column.barber.split(' ')[0]}</p>
                                <p className="mt-1 text-[9px]">{column.phone}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-[10px] text-stone-600">
                          <div>
                            <span className="mb-1 block">Cliente</span>
                            <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-medium text-stone-900">Cliente Seed Multi Active</div>
                          </div>
                          <div>
                            <span className="mb-1 block">Servicio</span>
                            <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-medium text-stone-900">Corte clásico</div>
                          </div>
                        </div>
                        <div>
                          <span className="mb-1 block text-[10px] text-stone-600">Observación</span>
                          <div className="min-h-[3.4rem] rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-[10px] text-stone-500">Cliente prefiere laterales bajos y repasar barba.</div>
                        </div>
                      </div>
                      <div className="rounded-[1rem] border border-stone-200 bg-stone-50 p-3">
                        <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-copper">Resumen</p>
                        <h6 className="mt-1 text-sm font-semibold text-stone-900">Detalle operativo</h6>
                        <div className="mt-2 space-y-1.5 text-[10px] text-stone-600">
                          <p>Duración calculada: <span className="font-semibold text-stone-900">45 min</span></p>
                          <p>Precio sugerido: <span className="font-semibold text-stone-900">$ 25.000</span></p>
                          <p>Movimiento de caja: <span className="font-semibold text-stone-900">Sin generar</span></p>
                        </div>
                        <div className="mt-3 space-y-2 text-[10px] text-stone-600">
                          <div>
                            <span className="mb-1 block">Precio final</span>
                            <div className="rounded-xl border border-stone-200 bg-white px-3 py-2 font-medium text-stone-900">25000</div>
                          </div>
                          <div>
                            <span className="mb-1 block">Medio de pago</span>
                            <div className="rounded-xl border border-stone-200 bg-white px-3 py-2 font-medium text-stone-900">EFECTIVO</div>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <span className="rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-[9px] font-semibold text-stone-600">Cancelar</span>
                          <span className="rounded-lg bg-stone-900 px-2.5 py-2 text-[9px] font-semibold text-white">Guardar</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <a href={appLoginUrl} className="absolute right-6 top-6 rounded-full border border-white/10 bg-stone-950 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-white transition hover:bg-stone-900">
                Ingresar
              </a>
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