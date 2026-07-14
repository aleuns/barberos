import { useEffect, useState } from 'react';
import { fetchPublicSpecialtyAreas, pickFeaturedSpecialties, type PublicSpecialtyArea, type PublicSpecialtyCard } from '../../data/specialties';
import { SectionHeading } from '../SectionHeading';
import { SpecialtyCard } from './SpecialtyCard';

export function SpecialtiesHomeSection() {
  const [items, setItems] = useState<PublicSpecialtyCard[]>([]);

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
    <section className="py-14 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Especialidades"
          title="Soluciones por especialidad"
          description="Elegí el tipo de negocio y mirá cómo Barberos.Fashion adapta agenda, profesionales, clientes, ventas, caja, stock y reservas online a tu forma de trabajar."
          align="center"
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