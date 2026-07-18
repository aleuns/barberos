import type { PublicSpecialtyDetail } from '../../data/specialties';
import { buildSpecialtyRegisterHref } from '../../data/specialties';
import { productName } from '../../data/config';

type SpecialtyCtaBandProps = {
  specialty: PublicSpecialtyDetail;
};

export function SpecialtyCtaBand({ specialty }: SpecialtyCtaBandProps) {
  return (
    <section className="py-14 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-[2rem] border border-gold/20 bg-gold/10 p-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-gold/80">CTA final</p>
          <h2 className="mt-4 font-display text-4xl text-ivory sm:text-5xl">Probá {productName} en tu especialidad</h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-mist">Activá 30 días Professional gratis, sin tarjeta.</p>
          <a href={buildSpecialtyRegisterHref(specialty)} className="mt-7 inline-flex items-center justify-center rounded-full bg-gold px-7 py-4 text-sm font-semibold text-obsidian transition hover:bg-sand">
            Empezar gratis
          </a>
        </div>
      </div>
    </section>
  );
}
