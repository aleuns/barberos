import type { PublicSpecialtyCard } from '../../data/specialties';
import { currentMarketingSite } from '../../data/config';
import { sanitizeVisibleBrandCopy } from '../../lib/brandingCopy';

type SpecialtyCardProps = {
  specialty: PublicSpecialtyCard;
  linkLabel?: string;
};

export function SpecialtyCard({ specialty, linkLabel = 'Ver especialidad' }: SpecialtyCardProps) {
  const isSalon = currentMarketingSite.id === 'salon';
  const isLightMarketing = true;
  const summary = sanitizeVisibleBrandCopy(
    specialty.summary ?? specialty.heroTitle ?? 'Agenda, clientes, ventas, caja, stock y reservas adaptadas a esta especialidad.',
    currentMarketingSite,
  );

  return (
    <article className={`rounded-[1.6rem] border p-5 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))] shadow-[0_10px_24px_rgb(var(--landing-primary)/0.06)]' : 'border-white/10 bg-white/[0.04] shadow-panel'}`}>
      <p className={`text-xs font-semibold uppercase tracking-[0.22em] ${isLightMarketing ? 'text-copper' : 'text-gold/75'}`}>Especialidad</p>
      <h3 className={`mt-3 font-display text-3xl ${isLightMarketing ? 'text-obsidian' : 'text-ivory'}`}>{specialty.name}</h3>
      <p className="mt-3 text-sm leading-6 text-mist">{summary}</p>
      <a href={`/especialidades/${specialty.slug}`} className={`mt-5 inline-flex items-center rounded-full border px-4 py-2 text-sm font-semibold transition ${isLightMarketing ? 'border-[rgb(var(--landing-primary)/0.35)] text-[rgb(var(--landing-primary))] hover:bg-[rgb(var(--landing-primary)/0.08)]' : 'border-gold/35 text-ivory hover:bg-gold/10'}`}>
        {linkLabel}
      </a>
    </article>
  );
}