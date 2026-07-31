import { AlertTriangle } from 'lucide-react';
import { problemPoints } from '../data/features';
import { currentMarketingSite } from '../data/config';
import { SectionHeading } from './SectionHeading';

export function ProblemSection() {
  const isSalon = currentMarketingSite.id === 'salon';
  const isLightMarketing = true;

  return (
    <section className={`border-t pb-20 pt-12 sm:pb-24 sm:pt-16 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))]' : 'border-white/5 bg-charcoal'}`}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[0.95fr,1.05fr] lg:items-start">
          <SectionHeading
            eyebrow="Problema actual"
            title="Cuando tu actividad crece, la libreta y el Excel fallan"
            description="La operación se vuelve más pesada, aparecen errores, se mezclan turnos y cobros, y cuesta decidir con datos confiables."
            tone={isLightMarketing ? 'light' : 'dark'}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            {problemPoints.map((problem) => (
              <div key={problem} className={`rounded-3xl border p-5 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-background))]' : 'border-white/8 bg-white/[0.03]'}`}>
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-copper/10 text-copper">
                  <AlertTriangle size={18} />
                </div>
                <p className={`text-base leading-7 ${isLightMarketing ? 'text-obsidian' : 'text-sand'}`}>{problem}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10">
          <a href="#contacto" className={`inline-flex rounded-full border px-6 py-3 text-sm font-semibold transition ${isLightMarketing ? 'border-[rgb(var(--landing-primary))] text-[rgb(var(--landing-primary))] hover:bg-[rgb(var(--landing-primary)/0.08)]' : 'border-gold/35 bg-gold/10 text-sand hover:bg-gold/20'}`}>
            Ordenalo todo desde un solo lugar
          </a>
        </div>
      </div>
    </section>
  );
}