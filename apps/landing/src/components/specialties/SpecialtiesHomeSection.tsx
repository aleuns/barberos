import { useEffect, useState } from 'react';
import { fetchPublicSpecialtyAreas, pickFeaturedSpecialties, type PublicSpecialtyArea, type PublicSpecialtyCard } from '../../data/specialties';
import { SectionHeading } from '../SectionHeading';
import { SpecialtyCard } from './SpecialtyCard';
import { currentMarketingSite, productName } from '../../data/config';

export function SpecialtiesHomeSection() {
  const [items, setItems] = useState<PublicSpecialtyCard[]>([]);
  const isSalon = currentMarketingSite.id === 'salon';
  const isLightMarketing = true;

  useEffect(() => {
    let cancelled = false;

    void fetchPublicSpecialtyAreas()
      .then((areas: PublicSpecialtyArea[]) => {
        if (!cancelled) {
          setItems(pickFeaturedSpecialties(areas));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setItems([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (items.length === 0) {
    return null;
  }

  return (
    <section className={`py-14 sm:py-20 ${isLightMarketing ? 'bg-[rgb(var(--landing-background))]' : ''}`}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Especialidades"
          title="Soluciones por especialidad"
          description={`Elegí tu actividad y mirá cómo ${productName} adapta agenda, profesionales, clientes, operaciones y reservas online a tu forma de trabajar.`}
          align="center"
          tone={isLightMarketing ? 'light' : 'dark'}
        />
        <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {items.map((item) => (
            <SpecialtyCard key={item.id} specialty={item} linkLabel="Ver solución" />
          ))}
        </div>
      </div>
    </section>
  );
}
