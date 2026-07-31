import type { ResolvedProductProfile } from '@barberos/shared';

export type ProductTerminology = {
  professionalSingular: string;
  professionalPlural: string;
  businessSingular: string;
};

export function resolveProductTerminology(productProfile?: ResolvedProductProfile | null): ProductTerminology {
  return {
    professionalSingular: productProfile?.terminology.professional.singular ?? 'Barbero',
    professionalPlural: productProfile?.terminology.professional.plural ?? 'Barberos',
    businessSingular: 'negocio',
  };
}