import type { ProductProfileQuickActionId, ResolvedProductProfile } from '@barberos/shared';

const fallbackTerminology = {
  customer: { singular: 'Cliente', plural: 'Clientes' },
  professional: { singular: 'Profesional', plural: 'Profesionales' },
  appointment: { singular: 'Turno', plural: 'Turnos' },
  service: { singular: 'Servicio', plural: 'Servicios' },
  sale: { singular: 'Venta', plural: 'Ventas' },
  cash: { singular: 'Caja', plural: 'Caja' },
  bookingRequest: { singular: 'Solicitud de turno', plural: 'Solicitudes de turno' },
  agenda: { label: 'Agenda' },
} as const;

const fallbackQuickActionLabels = {
  agenda: { label: 'Agenda', subtitle: 'Ver turnos del día' },
  'quick-sale': { label: 'Nueva venta', subtitle: 'Cobrar sin turno' },
} as const;

export type MobileQuickActionId = ProductProfileQuickActionId;

export type MobileTerminology = ReturnType<typeof getMobileTerminology>;

export function getMobileTerminology(profile: ResolvedProductProfile | null | undefined) {
  const terminology = profile?.terminology;
  const quickActionLabels = profile?.navigation?.quickActionLabels;

  return {
    customerSingular: terminology?.customer?.singular ?? fallbackTerminology.customer.singular,
    customerPlural: terminology?.customer?.plural ?? fallbackTerminology.customer.plural,
    professionalSingular: terminology?.professional?.singular ?? fallbackTerminology.professional.singular,
    professionalPlural: terminology?.professional?.plural ?? fallbackTerminology.professional.plural,
    appointmentSingular: terminology?.appointment?.singular ?? fallbackTerminology.appointment.singular,
    appointmentPlural: terminology?.appointment?.plural ?? fallbackTerminology.appointment.plural,
    serviceSingular: terminology?.service?.singular ?? fallbackTerminology.service.singular,
    servicePlural: terminology?.service?.plural ?? fallbackTerminology.service.plural,
    saleSingular: terminology?.sale?.singular ?? fallbackTerminology.sale.singular,
    salePlural: terminology?.sale?.plural ?? fallbackTerminology.sale.plural,
    cashSingular: terminology?.cash?.singular ?? fallbackTerminology.cash.singular,
    cashPlural: terminology?.cash?.plural ?? fallbackTerminology.cash.plural,
    bookingRequestSingular: terminology?.bookingRequest?.singular ?? fallbackTerminology.bookingRequest.singular,
    bookingRequestPlural: terminology?.bookingRequest?.plural ?? fallbackTerminology.bookingRequest.plural,
    agendaLabel: terminology?.agenda?.label ?? fallbackTerminology.agenda.label,
    quickActionLabel: (id: MobileQuickActionId) => quickActionLabels?.[id]?.label ?? fallbackQuickActionLabels[id].label,
    quickActionSubtitle: (id: MobileQuickActionId) => quickActionLabels?.[id]?.subtitle ?? fallbackQuickActionLabels[id].subtitle,
  };
}

type MobileQuickActionPermissions = {
  agenda: boolean;
  quickSale: boolean;
};

export function resolveMobileQuickActions(
  profile: ResolvedProductProfile | null | undefined,
  permissions: MobileQuickActionPermissions,
) {
  const terminology = getMobileTerminology(profile);
  const fallbackIds: MobileQuickActionId[] = [
    ...(permissions.agenda ? ['agenda' as const] : []),
    ...(permissions.quickSale ? ['quick-sale' as const] : []),
  ];
  const recommendedIds = Array.isArray(profile?.navigation?.quickActions)
    ? profile.navigation.quickActions
    : fallbackIds;

  return recommendedIds
    .filter((id) => (id === 'agenda' ? permissions.agenda : permissions.quickSale))
    .map((id) => ({
      id,
      label: terminology.quickActionLabel(id),
      subtitle: terminology.quickActionSubtitle(id),
    }));
}