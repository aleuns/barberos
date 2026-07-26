import { resolvePublicMarketingSiteForArea } from '@barberos/shared';
import { useEffect, useMemo, useState } from 'react';
import { buildCanonicalUrl, currentMarketingSite } from '../../data/config';
import { fetchPublicSpecialtyBySlug, type PublicSpecialtyDetail } from '../../data/specialties';
import { sanitizeVisibleBrandCopy } from '../../lib/brandingCopy';
import { clearSpecialtyJsonLd, setLandingSeoMetadata, setSpecialtyFaqJsonLd } from '../../lib/landingSeo';
import { SpecialtyAdaptedFeatures } from './SpecialtyAdaptedFeatures';
import { SpecialtyCtaBand } from './SpecialtyCtaBand';
import { SpecialtyFaq } from './SpecialtyFaq';
import { SpecialtyHero } from './SpecialtyHero';
import { SpecialtyPainPoints } from './SpecialtyPainPoints';
import { SpecialtyServicesPreview } from './SpecialtyServicesPreview';

type SpecialtyLandingPageProps = {
  slug: string;
};

function HowItWorksBlock() {
  const steps = [
    'Cargás servicios, duración y precios.',
    'Definís profesionales, horarios y sucursal.',
    'Compartís tu link de reserva.',
    'Recibís solicitudes o reservas.',
    'Controlás clientes, caja, ventas, stock y reportes.',
  ];

  return (
    <section className="py-14 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <h2 className="font-display text-4xl text-ivory sm:text-5xl">Cómo funciona</h2>
        <div className="mt-8 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {steps.map((item, index) => (
            <article key={item} className="rounded-[1.5rem] border border-white/10 bg-white/[0.04] p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-gold/75">Paso {index + 1}</p>
              <p className="mt-3 text-sm leading-7 text-mist">{item}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SpecialtyLandingPage({ slug }: SpecialtyLandingPageProps) {
  const [specialty, setSpecialty] = useState<PublicSpecialtyDetail | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSpecialty(undefined);
    setError(null);

    void fetchPublicSpecialtyBySlug(slug)
      .then((nextSpecialty) => {
        if (!cancelled) {
          setSpecialty(nextSpecialty);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('No pudimos cargar esta especialidad pública.');
          setSpecialty(null);
        }
      });

    return () => {
      cancelled = true;
      clearSpecialtyJsonLd();
    };
  }, [slug]);

  useEffect(() => {
    if (specialty === undefined) {
      return;
    }

    if (!specialty) {
      setLandingSeoMetadata({
        title: `Especialidad no encontrada | ${currentMarketingSite.productName}`,
        description: 'La especialidad pública solicitada no está disponible.',
        canonical: buildCanonicalUrl(`/especialidades/${slug}`),
        siteName: currentMarketingSite.productName,
      });
      clearSpecialtyJsonLd();
      return;
    }

    const canonicalSite = resolvePublicMarketingSiteForArea(specialty.area.slug);
    const defaultTitle = `${specialty.name} | ${canonicalSite.productName}`;
    const title = specialty.seoTitle
      ? sanitizeVisibleBrandCopy(specialty.seoTitle, canonicalSite) || defaultTitle
      : defaultTitle;
    const description = specialty.seoDescription
      ? sanitizeVisibleBrandCopy(specialty.seoDescription, canonicalSite) || `Conocé cómo ${canonicalSite.productName} se adapta a ${specialty.pluralName || specialty.name}.`
      : sanitizeVisibleBrandCopy(specialty.positioning, canonicalSite) || `Conocé cómo ${canonicalSite.productName} se adapta a ${specialty.pluralName || specialty.name}.`;

    setLandingSeoMetadata({
      title,
      description,
      canonical: buildCanonicalUrl(specialty.canonicalPath || `/especialidades/${specialty.slug}`, canonicalSite),
      siteName: canonicalSite.productName,
    });
    setSpecialtyFaqJsonLd(specialty);
  }, [slug, specialty]);

  const painPointsTitle = useMemo(() => `Problemas comunes en ${specialty?.pluralName || specialty?.name || 'tu especialidad'}`,[specialty]);

  if (specialty === undefined) {
    return <div className="min-h-screen bg-obsidian px-4 py-32 text-sm text-mist sm:px-6 lg:px-8">Cargando especialidad pública...</div>;
  }

  if (!specialty) {
    return (
      <div className="min-h-screen bg-obsidian px-4 py-32 text-ivory sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl rounded-[1.8rem] border border-white/10 bg-white/[0.04] p-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-gold/80">No encontrado</p>
          <h1 className="mt-4 font-display text-4xl text-ivory">Esta especialidad no está disponible.</h1>
          <p className="mt-4 text-sm leading-7 text-mist">{error || 'La especialidad puede no existir, estar inactiva o corresponder a un área sin landing propia.'}</p>
          <a href="/especialidades" className="mt-6 inline-flex rounded-full border border-gold/35 px-5 py-3 text-sm font-semibold text-ivory transition hover:bg-gold/10">Volver a especialidades</a>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-obsidian text-ivory">
      <SpecialtyHero specialty={specialty} />
      <SpecialtyPainPoints title={painPointsTitle} items={specialty.painPoints} />
      <SpecialtyAdaptedFeatures items={specialty.adaptedFeatures} />
      <SpecialtyServicesPreview exampleServices={specialty.exampleServices} serviceCategories={specialty.serviceCategories} />
      <HowItWorksBlock />
      <SpecialtyFaq items={specialty.faq} />
      <SpecialtyCtaBand specialty={specialty} />
    </div>
  );
}