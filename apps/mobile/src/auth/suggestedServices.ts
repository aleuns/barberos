import {
  resolveServicePreset,
  type ServicePreset,
} from '@barberos/shared';
import type { SessionPayload } from '@barberos/api-client';
import { getMobileTerminology } from '../lib/mobileTerminology';

export function resolvePendingServicePreset(
  session: SessionPayload,
  pendingAccountId: string | null,
): ServicePreset | null {
  if (!pendingAccountId || session.account?.id !== pendingAccountId) {
    return null;
  }

  const specialty = session.account.productProfile?.specialty;
  if (!specialty) {
    return null;
  }

  const preset = resolveServicePreset({
    areaSlug: specialty.area.slug,
    specialtySlug: specialty.slug,
  });
  return preset.services.length > 0 ? preset : null;
}

export function getSuggestedServicesCopy(session: SessionPayload) {
  const terminology = getMobileTerminology(session.account?.productProfile);
  const servicePlural = terminology.servicePlural.toLocaleLowerCase('es-AR');
  const isFeminine = servicePlural === 'prestaciones';
  const suggestedPlural = isFeminine ? 'sugeridas' : 'sugeridos';

  return {
    title: `${terminology.servicePlural} ${suggestedPlural}`,
    subtitle: `Agregá una base de ${servicePlural} para empezar más rápido. Después podés editarl${isFeminine ? 'as' : 'os'}.`,
    applyLabel: `Agregar ${servicePlural} ${suggestedPlural}`,
    fallbackCategory: terminology.servicePlural,
  };
}