import type { PublicSpecialtyArea } from '@barberos/api-client';
import type { PublicMarketingSiteId } from '@barberos/shared';

const prioritySlugs = [
  'barberia',
  'peluqueria',
  'manicuria-y-unas',
  'pedicuria',
  'pestanas-y-cejas',
  'depilacion-con-cera',
  'estetica',
  'cosmetologia',
  'kinesiologia',
  'psicologia',
  'nutricion',
  'fonoaudiologia',
  'terapia-ocupacional',
] as const;

const priority = new Map<string, number>(prioritySlugs.map((slug, index) => [slug, index]));

export const minimumSpecialtyFallback: PublicSpecialtyArea[] = [
  {
    id: 'fallback-salon',
    slug: 'estetica-y-bienestar',
    name: 'Salón',
    description: 'Belleza y cuidado personal',
    displayOrder: 10,
    specialties: [{ id: 'fallback-barberia', areaId: 'fallback-salon', slug: 'barberia', name: 'Barbería', pluralName: null, summary: null, displayOrder: 10 }],
  },
  {
    id: 'fallback-consulta',
    slug: 'salud',
    name: 'Consulta',
    description: 'Profesionales de salud',
    displayOrder: 20,
    specialties: [{ id: 'fallback-kinesiologia', areaId: 'fallback-consulta', slug: 'kinesiologia', name: 'Kinesiología', pluralName: null, summary: null, displayOrder: 10 }],
  },
];

export function prioritizeSpecialtyAreas(areas: readonly PublicSpecialtyArea[]) {
  return areas
    .map((area) => ({
      ...area,
      specialties: [...area.specialties].sort((left, right) => {
        const leftPriority = priority.get(left.slug) ?? Number.MAX_SAFE_INTEGER;
        const rightPriority = priority.get(right.slug) ?? Number.MAX_SAFE_INTEGER;
        return leftPriority - rightPriority || left.displayOrder - right.displayOrder || left.name.localeCompare(right.name, 'es');
      }),
    }))
    .sort((left, right) => left.displayOrder - right.displayOrder || left.name.localeCompare(right.name, 'es'));
}

export function resolveAcquisitionSiteId(areaSlug: string): PublicMarketingSiteId {
  return areaSlug === 'estetica-y-bienestar' ? 'salon' : 'consulta';
}