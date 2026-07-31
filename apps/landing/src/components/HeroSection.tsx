import { ArrowRight, Clock3 } from 'lucide-react';
import { currentMarketingBrand, currentMarketingSite } from '../data/config';
import { buildCommercialRegisterHref } from '../data/register';
import { MobileAutoCarousel } from './MobileAutoCarousel';

const timeSlots = ['09:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00'] as const;

const agendaColumns = [
  {
    barber: 'Tomas Herrera',
    phone: '3432456767',
    photoUrl: '/barbers/barbero-seed.svg',
    appointments: [
      { client: 'Lucas Benitez', service: 'Corte clásico', time: '09:00 - 09:45', state: 'enAtencion' as const },
      { client: 'Martin Cabrera', service: 'Fade + barba', time: '10:00 - 10:45', state: 'pendiente' as const },
    ],
  },
  {
    barber: 'Melina Lucio',
    phone: '456123424',
    photoUrl: '/barbers/melina-lucio.svg',
    appointments: [
      { client: 'Diego Ferreyra', service: 'Corte + secado', time: '09:15 - 10:00', state: 'pendiente' as const },
      { client: 'Nicolas Rivas', service: 'Afeitado tradicional', time: '10:00 - 10:30', state: 'atendidoPendiente' as const },
    ],
  },
  {
    barber: 'Rafael Bertini',
    phone: '342124122',
    photoUrl: '/barbers/rafael-bertini.svg',
    appointments: [
      { client: 'Franco Molina', service: 'Perfilado premium', time: '09:00 - 09:30', state: 'confirmado' as const },
      { client: 'Lucas Benitez', service: 'Corte y cejas', time: '09:45 - 10:30', state: 'ausente' as const },
    ],
  },
] as const;

const salonAgendaColumns = [
  {
    barber: 'Camila Rios',
    phone: '11 4567 3221',
    photoUrl: '/barbers/melina-lucio.svg',
    appointments: [
      { client: 'Julieta Sosa', service: 'Coloración y brushing', time: '09:00 - 10:30', state: 'enAtencion' as const },
      { client: 'Andrea Paz', service: 'Perfilado de cejas', time: '11:00 - 11:30', state: 'confirmado' as const },
    ],
  },
  {
    barber: 'Martina Vega',
    phone: '11 4456 8890',
    photoUrl: '/barbers/rafael-bertini.svg',
    appointments: [
      { client: 'Sofia Mendez', service: 'Manicura semipermanente', time: '09:15 - 10:15', state: 'pendiente' as const },
      { client: 'Valentina Rey', service: 'Limpieza facial', time: '10:30 - 11:30', state: 'atendidoPendiente' as const },
    ],
  },
] as const;

const statusStyles = {
  pendiente: 'border-sky-400/35 bg-sky-500/12 text-sky-100',
  confirmado: 'border-emerald-400/35 bg-emerald-500/12 text-emerald-100',
  enAtencion: 'border-amber-400/35 bg-amber-500/14 text-amber-100',
  atendidoPendiente: 'border-orange-400/35 bg-orange-500/14 text-orange-100',
  ausente: 'border-rose-400/35 bg-rose-500/14 text-rose-100',
} as const;

const salonStatusStyles = {
  pendiente: 'border-[#8AB9D5] bg-[#E8F4FB] text-[#174A63]',
  confirmado: 'border-[#84B9A6] bg-[#E9F5EF] text-[#225C48]',
  enAtencion: 'border-[#D4AA73] bg-[#FBF1DE] text-[#6A4720]',
  atendidoPendiente: 'border-[#D98A72] bg-[#FBE9E3] text-[#7B3F31]',
  ausente: 'border-[#D7A0A0] bg-[#F9EAEA] text-[#743B3B]',
} as const;

const lightStatusStyles = {
  pendiente: 'border-[#79B6D2] bg-[#E8F4FB] text-[#174A63]',
  confirmado: 'border-[#84B9A6] bg-[#E9F5EF] text-[#225C48]',
  enAtencion: 'border-[#D4AA73] bg-[#FBF1DE] text-[#6A4720]',
  atendidoPendiente: 'border-[#D98A72] bg-[#FBE9E3] text-[#7B3F31]',
  ausente: 'border-[#D7A0A0] bg-[#F9EAEA] text-[#743B3B]',
} as const;

export function HeroSection({ referralCode = '', benefitCode = '' }: { referralCode?: string; benefitCode?: string }) {
  const registerHref = buildCommercialRegisterHref({ referralCode, benefitCode: benefitCode || undefined });
  const isSalon = currentMarketingSite.id === 'salon';
  const isConsulta = currentMarketingSite.id === 'consulta';
  const isLightMarketing = true;
  const landingAgendaColumns = (isSalon ? salonAgendaColumns : agendaColumns).slice(0, 2);
  const dialogClient = isSalon ? 'Julieta Sosa' : 'Lucas Benitez';
  const dialogService = isSalon ? 'Coloración y brushing' : 'Corte clásico';
  const dialogObservation = isSalon
    ? 'Prefiere tonos cálidos y terminación con brushing suave.'
    : 'Cliente prefiere laterales bajos y repasar barba.';
  const appointmentStyles = isSalon ? salonStatusStyles : lightStatusStyles;

  return (
    <section id="inicio" className={`landing-hero-section relative overflow-hidden pb-12 pt-28 sm:pb-16 sm:pt-36 ${isLightMarketing ? 'landing-hero-section--light' : ''}`}>
      <div className={`absolute inset-0 bg-grain opacity-80 ${isLightMarketing ? 'hidden' : ''}`} />
      <div className={`absolute left-1/2 top-20 h-[34rem] w-[34rem] -translate-x-1/2 rounded-full bg-gold/10 blur-3xl ${isLightMarketing ? 'hidden' : ''}`} />
      <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.95fr,1.05fr] lg:items-start lg:px-8">
        <div className="landing-hero-copy relative z-10">
          {!isLightMarketing ? <img src={currentMarketingBrand.logoHorizontalDark} alt={currentMarketingBrand.name} className="h-12 w-auto max-w-full object-contain object-left" /> : null}
          <span className="landing-on-dark-accent inline-flex items-center rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[0.35em]">
            {currentMarketingSite.heroEyebrow}
          </span>
          <h1 className={`max-w-3xl font-display text-[2.9rem] leading-[0.98] sm:text-6xl sm:leading-[1.02] lg:text-7xl ${isLightMarketing ? 'mt-6 text-obsidian' : 'mt-8 text-ivory'}`}>
            {currentMarketingSite.heroTitle}
          </h1>
          <p className={`mt-7 max-w-2xl text-lg leading-8 sm:text-xl ${isLightMarketing ? 'text-[rgb(var(--landing-muted))]' : 'text-mist'}`}>
            {currentMarketingSite.heroDescription} Sin servidores, sin instalaciones complicadas y con mejoras continuas.
          </p>

          <div className="mt-10 flex flex-col gap-4 sm:flex-row">
            <a href={registerHref} data-meta-cta-location="hero_primary" data-meta-register-plan="PROFESSIONAL" className={`inline-flex items-center justify-center gap-2 rounded-full px-7 py-4 text-sm font-semibold transition ${isConsulta || !isSalon ? 'landing-solid-cta' : 'bg-gold text-obsidian hover:bg-sand'}`}>
              Probar gratis <ArrowRight size={18} />
            </a>
            <a href="#planes" className={`inline-flex items-center justify-center rounded-full border px-7 py-4 text-sm font-semibold transition ${isLightMarketing ? 'border-[rgb(var(--landing-primary))] text-[rgb(var(--landing-primary))] hover:bg-[rgb(var(--landing-primary)/0.08)]' : 'border-white/15 text-ivory hover:border-gold/40 hover:bg-white/5'}`}>
              Ver planes
            </a>
            <a href="#contacto" className={`inline-flex items-center justify-center rounded-full border px-7 py-4 text-sm font-semibold transition ${isLightMarketing ? 'border-[rgb(var(--landing-primary)/0.45)] text-[rgb(var(--landing-primary))] hover:bg-[rgb(var(--landing-primary)/0.08)]' : 'border-copper/50 bg-copper/10 text-sand hover:bg-copper/20'}`}>
              Pedir contacto
            </a>
          </div>

          <div className={`mt-12 flex flex-wrap items-center gap-3 text-sm ${isLightMarketing ? 'text-[rgb(var(--landing-primary))]' : 'text-mist'}`}>
            <span className={`rounded-full border px-4 py-2 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface)/0.7)]' : 'border-white/10'}`}>Sin infraestructura</span>
            <span className={`rounded-full border px-4 py-2 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface)/0.7)]' : 'border-white/10'}`}>No necesitas servidor propio</span>
            <span className={`rounded-full border px-4 py-2 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface)/0.7)]' : 'border-white/10'}`}>Abono mensual</span>
          </div>
        </div>

        <div className="relative z-10">
          <div className={`landing-hero-shell relative overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.03] p-4 shadow-glow backdrop-blur sm:p-5 ${isLightMarketing ? 'landing-hero-shell--light' : ''}`}>
            <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-r from-gold/20 via-copper/12 to-transparent" />
            <div className={`landing-hero-demo relative overflow-hidden rounded-[1.7rem] border border-gold/15 bg-[linear-gradient(180deg,rgba(33,28,24,0.96)_0%,rgba(15,15,15,0.98)_100%)] p-3 shadow-panel sm:p-4 ${isLightMarketing ? 'landing-hero-demo--light' : ''}`}>
              <div className={`landing-hero-panel rounded-[1.4rem] border border-gold/15 bg-[linear-gradient(180deg,rgba(30,26,23,0.96)_0%,rgba(14,14,14,0.98)] p-3 shadow-sm sm:p-4 ${isLightMarketing ? 'landing-hero-panel--light' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-copper">Agenda diaria</p>
                    <h4 className="mt-1 text-xl font-semibold text-ivory sm:text-[1.9rem]">Turnos por profesional</h4>
                    <p className="mt-1 text-xs text-mist/75">Domingo 17 de mayo de 2026</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-medium text-mist sm:text-[11px]">
                    <button type="button" className="rounded-full border border-white/10 bg-white/5 px-3 py-2">Dia anterior</button>
                    <button type="button" className="rounded-full border border-gold/30 bg-gold/15 px-3 py-2 text-ivory">Hoy</button>
                    <button type="button" className="rounded-full border border-white/10 bg-white/5 px-3 py-2">Dia siguiente</button>
                    <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2">
                      <Clock3 size={13} />
                      <span>17/05/2026</span>
                    </div>
                  </div>
                </div>

                <div className="relative mt-4">
                  <div className="landing-hero-board grid grid-cols-[42px,1fr] gap-2 sm:grid-cols-[48px,1fr] sm:gap-3">
                    <div className="space-y-1 pt-[3.5rem] text-[9px] font-semibold text-mist/50 sm:text-[10px]">
                    {timeSlots.map((slot) => (
                      <div key={slot} className="h-[1.9rem] rounded-lg border border-white/8 bg-white/[0.03] px-1.5 py-1.5 text-center sm:h-[2.1rem]">
                        {slot}
                      </div>
                    ))}
                    </div>

                    <MobileAutoCarousel
                      ariaLabel="Vista de agenda por profesional"
                      className="min-w-0"
                      desktopTrackClassName="md:grid md:grid-cols-2 md:gap-3"
                    >
                      {landingAgendaColumns.map((column) => (
                        <div key={column.barber} className="rounded-[1.2rem] border border-white/10 bg-white/[0.035] shadow-[0_10px_22px_rgba(0,0,0,0.22)]">
                          <div className="flex items-center gap-2 border-b border-white/8 px-2.5 py-2.5 sm:px-3 sm:py-3">
                            <img src={column.photoUrl} alt={column.barber} className="h-8 w-8 rounded-full border border-gold/20 object-cover sm:h-9 sm:w-9" />
                          <div className="min-w-0">
                            <p className="truncate text-[11px] font-semibold text-ivory sm:text-sm">{column.barber}</p>
                            <p className="text-[10px] text-mist/70">{column.phone}</p>
                          </div>
                        </div>
                          <div className="space-y-1 p-2.5 sm:p-3">
                          {column.appointments.map((appointment, index) => (
                            <div
                              key={`${column.barber}-${appointment.time}`}
                              className={`landing-hero-appointment rounded-[0.95rem] border p-2 shadow-sm ${appointmentStyles[appointment.state]}`}
                              style={{ animationDelay: `${index * 1.6}s` }}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-[10px] font-semibold sm:text-[11px]">{appointment.client}</p>
                                  <p className="mt-0.5 text-[9px] opacity-80 sm:text-[10px]">{appointment.service}</p>
                                </div>
                                <span className="shrink-0 rounded-full bg-black/25 px-1.5 py-1 text-[8px] font-semibold uppercase tracking-[0.16em] text-current sm:text-[9px]">
                                  {appointment.state === 'enAtencion' ? 'En curso' : appointment.state === 'atendidoPendiente' ? 'Pendiente' : appointment.state === 'confirmado' ? 'Confirmado' : appointment.state === 'ausente' ? 'Ausente' : 'Reserva'}
                                </span>
                              </div>
                              <p className="mt-1 text-[8px] font-medium uppercase tracking-[0.16em] opacity-70 sm:text-[9px]">{appointment.time}</p>
                            </div>
                          ))}
                            <div className="h-[5.4rem] rounded-[1rem] border border-dashed border-white/10 bg-white/[0.025] sm:h-[6rem]" />
                          </div>
                        </div>
                      ))}
                    </MobileAutoCarousel>
                  </div>

                  <div className="landing-hero-selection hidden lg:block" />
                  <div className="landing-hero-cursor hidden lg:block">
                    <div className="landing-hero-cursor-arrow" />
                  </div>
                  {isLightMarketing ? (
                    <div className="landing-hero-dialog landing-hero-dialog--salon hidden lg:block">
                      <div className="border-b border-[rgb(var(--landing-border))] px-4 py-3">
                        <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-copper">Editar turno</p>
                        <h5 className="mt-1 text-sm font-semibold text-obsidian">{isSalon ? 'Coloración y brushing' : 'Detalle operativo del turno'}</h5>
                      </div>
                      <div className="space-y-3 p-4 text-[10px] text-[rgb(var(--landing-muted))]">
                        <div className="rounded-xl border border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-background))] px-3 py-2.5">
                          <p className="font-semibold text-obsidian">{isSalon ? 'Julieta Sosa · Camila Rios' : 'Lucas Benitez · Tomas Herrera'}</p>
                          <p className="mt-1">{isSalon ? '09:00 a 10:30 · En curso' : '09:00 a 09:45 · En atención'}</p>
                        </div>
                        <button type="button" className={`w-full rounded-xl px-3 py-2 text-[10px] font-semibold ${isConsulta || !isSalon ? 'landing-solid-cta' : 'bg-[rgb(var(--landing-primary))] text-white'}`}>Guardar cambios</button>
                      </div>
                    </div>
                  ) : (
                    <div className="landing-hero-dialog hidden lg:block">
                    <div className="border-b border-white/8 px-4 py-3">
                      <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-copper">Editar turno</p>
                      <h5 className="mt-1 text-base font-semibold text-ivory">Detalle operativo del turno</h5>
                    </div>
                    <div className="grid gap-3 p-4 lg:grid-cols-[1.25fr,0.95fr]">
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2 text-[10px] text-mist/75">
                          <div>
                            <span className="mb-1 block">Fecha</span>
                            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-medium text-ivory">17/05/2026</div>
                          </div>
                          <div>
                            <span className="mb-1 block">Estado</span>
                            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-medium text-ivory">EN_ATENCION</div>
                          </div>
                          <div>
                            <span className="mb-1 block">Hora desde</span>
                            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-medium text-ivory">09:00</div>
                          </div>
                          <div>
                            <span className="mb-1 block">Hora hasta</span>
                            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-medium text-ivory">09:45</div>
                          </div>
                        </div>
                        <div>
                          <p className="mb-1.5 text-[10px] font-medium text-mist/80">Profesional</p>
                          <div className="grid grid-cols-2 gap-2">
                            {landingAgendaColumns.map((column, index) => (
                              <div key={`dialog-${column.barber}`} className={`rounded-xl border px-2 py-2 text-[10px] ${index === 0 ? 'border-copper/60 bg-copper/12 text-ivory' : 'border-white/10 bg-white/[0.04] text-mist/75'}`}>
                                <p className="font-semibold">{column.barber.split(' ')[0]}</p>
                                <p className="mt-1 text-[9px]">{column.phone}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-[10px] text-mist/75">
                          <div>
                            <span className="mb-1 block">Cliente</span>
                            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-medium text-ivory">{dialogClient}</div>
                          </div>
                          <div>
                            <span className="mb-1 block">Servicio</span>
                            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-medium text-ivory">{dialogService}</div>
                          </div>
                        </div>
                        <div>
                          <span className="mb-1 block text-[10px] text-mist/75">Observación</span>
                          <div className="min-h-[3.4rem] rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] text-mist/75">{dialogObservation}</div>
                        </div>
                      </div>
                      <div className="rounded-[1rem] border border-white/10 bg-black/20 p-3">
                        <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-copper">Resumen</p>
                        <h6 className="mt-1 text-sm font-semibold text-ivory">Detalle operativo</h6>
                        <div className="mt-2 space-y-1.5 text-[10px] text-mist/75">
                          <p>Duración calculada: <span className="font-semibold text-ivory">45 min</span></p>
                          <p>Precio sugerido: <span className="font-semibold text-ivory">$ 25.000</span></p>
                          <p>Movimiento de caja: <span className="font-semibold text-ivory">Sin generar</span></p>
                        </div>
                        <div className="mt-3 space-y-2 text-[10px] text-mist/75">
                          <div>
                            <span className="mb-1 block">Precio final</span>
                            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-medium text-ivory">25000</div>
                          </div>
                          <div>
                            <span className="mb-1 block">Medio de pago</span>
                            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-medium text-ivory">EFECTIVO</div>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <span className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-[9px] font-semibold text-mist">Cancelar</span>
                          <span className="rounded-lg bg-gold px-2.5 py-2 text-[9px] font-semibold text-obsidian">Guardar</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  )}
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>
    </section>
  );
}