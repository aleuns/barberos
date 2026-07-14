import { useEffect, useMemo, useState } from 'react';
import { fetchPublicSpecialtyAreas, type PublicSpecialtyArea } from '../../data/specialties';
import { clearSpecialtyJsonLd, setLandingSeoMetadata } from '../../lib/landingSeo';
import { SectionHeading } from '../SectionHeading';
import { SpecialtyAreaTabs } from './SpecialtyAreaTabs';
import { SpecialtyCard } from './SpecialtyCard';

export function SpecialtiesIndexPage() {
  const [areas, setAreas] = useState<PublicSpecialtyArea[]>([]);
  const [activeAreaSlug, setActiveAreaSlug] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLandingSeoMetadata({
      title: 'Especialidades | Barberos.Fashion',
      description: 'Soluciones para peluquerías, barberías, uñas, estética, depilación, masajes, spa y otros negocios de atención por turno.',
      canonical: 'https://barberos.fashion/especialidades',
    });
    clearSpecialtyJsonLd();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    void fetchPublicSpecialtyAreas()
      .then((nextAreas) => {
        if (cancelled) {
          return;
        }

        setAreas(nextAreas);
        const defaultArea = nextAreas.find((item) => item.slug === 'estetica-y-bienestar') ?? nextAreas[0];
        setActiveAreaSlug(defaultArea?.slug ?? '');
      })
      .catch(() => {
        if (!cancelled) {
          setError('No pudimos cargar las especialidades públicas. Intentá nuevamente en unos minutos.');
          setAreas([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const activeArea = useMemo(() => areas.find((item) => item.slug === activeAreaSlug) ?? null, [areas, activeAreaSlug]);

  return (
    <div className="min-h-screen bg-obsidian text-ivory">
      <section className="border-b border-white/10 bg-[radial-gradient(circle_at_top,_rgba(251,191,36,0.18),_transparent_30%),linear-gradient(180deg,#161616_0%,#090909_100%)] pb-12 pt-28 sm:pb-16 sm:pt-36">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Especialidades"
            title="Encontrá tu especialidad"
            description="Barberos.Fashion se adapta a peluquerías, barberías, estudios de uñas, estética, depilación, masajes, spa y otros negocios de atención por turno."
          />
        </div>
      </section>

      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {loading ? <p className="text-sm text-mist">Cargando especialidades públicas...</p> : null}
          {!loading && error ? <p className="rounded-[1.4rem] border border-amber-300/30 bg-amber-300/10 px-5 py-4 text-sm text-amber-100">{error}</p> : null}
          {!loading && !error && areas.length === 0 ? <p className="rounded-[1.4rem] border border-white/10 bg-white/[0.04] px-5 py-4 text-sm text-mist">Todavía no hay especialidades públicas activas.</p> : null}
          {!loading && !error && areas.length > 0 ? (
            <>
              <SpecialtyAreaTabs areas={areas} activeAreaSlug={activeAreaSlug} onChange={setActiveAreaSlug} />
              {activeArea?.description ? <p className="mt-4 text-sm text-mist">{activeArea.description}</p> : null}
              <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {(activeArea?.specialties ?? []).map((specialty) => (
                  <SpecialtyCard key={specialty.id} specialty={specialty} linkLabel="Ver solución" />
                ))}
              </div>
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
}