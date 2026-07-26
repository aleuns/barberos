import type { PublicSpecialtyCard } from '../../data/specialties';
import { currentMarketingSite } from '../../data/config';
import { sanitizeVisibleBrandCopy } from '../../lib/brandingCopy';

type SpecialtyCardProps = {
  specialty: PublicSpecialtyCard;
  linkLabel?: string;
};

export function SpecialtyCard({ specialty, linkLabel = 'Ver especialidad' }: SpecialtyCardProps) {
  const summary = sanitizeVisibleBrandCopy(
    specialty.summary ?? specialty.heroTitle ?? 'Agenda, clientes, ventas, caja, stock y reservas adaptadas a esta especialidad.',
    currentMarketingSite,
  );

  return (
    <article className="rounded-[1.6rem] border border-white/10 bg-white/[0.04] p-5 shadow-panel">
      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-gold/75">Especialidad</p>
      <h3 className="mt-3 font-display text-3xl text-ivory">{specialty.name}</h3>
      <p className="mt-3 text-sm leading-6 text-mist">{summary}</p>
      <a href={`/especialidades/${specialty.slug}`} className="mt-5 inline-flex items-center rounded-full border border-gold/35 px-4 py-2 text-sm font-semibold text-ivory transition hover:bg-gold/10">
        {linkLabel}
      </a>
    </article>
  );
}