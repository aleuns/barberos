import { AlertTriangle } from 'lucide-react';
import { problemPoints } from '../data/features';
import { SectionHeading } from './SectionHeading';

export function ProblemSection() {
  return (
    <section className="border-t border-white/5 bg-charcoal pb-20 pt-12 sm:pb-24 sm:pt-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[0.95fr,1.05fr] lg:items-start">
          <SectionHeading
            eyebrow="Problema actual"
            title="Cuando la barberia crece, la libreta y el Excel empiezan a fallar"
            description="La operacion se vuelve mas pesada, aparecen errores, se mezclan cobros y se hace dificil tomar decisiones con datos confiables."
          />

          <div className="grid gap-4 sm:grid-cols-2">
            {problemPoints.map((problem) => (
              <div key={problem} className="rounded-3xl border border-white/8 bg-white/[0.03] p-5">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-copper/10 text-copper">
                  <AlertTriangle size={18} />
                </div>
                <p className="text-base leading-7 text-sand">{problem}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10">
          <a href="#contacto" className="inline-flex rounded-full border border-gold/35 bg-gold/10 px-6 py-3 text-sm font-semibold text-sand transition hover:bg-gold/20">
            Ordenalo todo desde un solo lugar
          </a>
        </div>
      </div>
    </section>
  );
}