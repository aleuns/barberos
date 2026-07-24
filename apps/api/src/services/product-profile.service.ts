import type { Prisma } from '@prisma/client';
import {
  resolveProductProfileConfiguration,
  resolvedProductProfileSchema,
  type ResolvedProductProfile,
} from '@barberos/shared';

export const productProfileAccountInclude = {
  primarySpecialty: {
    include: { area: true },
  },
} satisfies Prisma.CuentaInclude;

type ProductProfileSource = {
  primarySpecialty?: {
    id: string;
    slug: string;
    name: string;
    area: {
      id: string;
      slug: string;
      name: string;
    };
  } | null;
};

export function resolveProductProfile(source: ProductProfileSource): ResolvedProductProfile {
  const specialty = source.primarySpecialty
    ? {
        id: source.primarySpecialty.id,
        slug: source.primarySpecialty.slug,
        name: source.primarySpecialty.name,
        area: {
          id: source.primarySpecialty.area.id,
          slug: source.primarySpecialty.area.slug,
          name: source.primarySpecialty.area.name,
        },
      }
    : null;

  return resolvedProductProfileSchema.parse({
    specialty,
    ...resolveProductProfileConfiguration({ specialty }),
  });
}
