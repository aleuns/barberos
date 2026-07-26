import type { PublicSpecialtyDetail } from '../../data/specialties';
import { buildSpecialtyRegisterHref } from '../../data/specialties';
import { currentMarketingSite, productName } from '../../data/config';
import { sanitizeVisibleBrandCopy } from '../../lib/brandingCopy';

type SpecialtyHeroProps = {
  specialty: PublicSpecialtyDetail;
};

export function SpecialtyHero({ specialty }: SpecialtyHeroProps) {
  const registerHref = buildSpecialtyRegisterHref(specialty);
  const heroDescription = sanitizeVisibleBrandCopy(
    specialty.heroSubtitle || specialty.positioning || specialty.seoDescription || `${productName} adapta su operación a ${specialty.pluralName || specialty.name}.`,
    currentMarketingSite,
  );

  return (
    <section className="relative overflow-hidden border-b border-white/10 bg-[radial-gradient(circle_at_top,_rgba(251,191,36,0.18),_transparent_30%),linear-gradient(180deg,#161616_0%,#090909_100%)] pb-12 pt-28 sm:pb-16 sm:pt-36">
      <div className="absolute inset-0 bg-[linear-gradient(125deg,rgba(255,255,255,0.04)_0%,transparent_35%,rgba(251,191,36,0.08)_100%)]" />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-gold/80">Solución por especialidad</p>
          <h1 className="mt-5 font-display text-5xl leading-[0.95] text-ivory sm:text-7xl">{specialty.heroTitle || specialty.name}</h1>
          <p className="mt-5 max-w-3xl text-lg leading-8 text-mist sm:text-xl">{heroDescription}</p>
          <div className="mt-8 flex flex-col gap-4 sm:flex-row">
            <a href={registerHref} className="inline-flex items-center justify-center rounded-full bg-gold px-7 py-4 text-sm font-semibold text-obsidian transition hover:bg-sand">
              {specialty.primaryCtaLabel || 'Empezar gratis'}
            </a>
            <a href="#planes" className="inline-flex items-center justify-center rounded-full border border-white/15 px-7 py-4 text-sm font-semibold text-ivory transition hover:border-gold/40 hover:bg-white/5">
              {specialty.secondaryCtaLabel || 'Ver planes'}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
