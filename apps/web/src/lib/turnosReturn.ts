export type TurnosReturnContext = {
  fecha?: string | null;
  horaInicio?: string | null;
  horaFin?: string | null;
  barberoId?: string | null;
  selectedClientId?: string | null;
  selectedServiceId?: string | null;
};

export function buildTurnosReturnSearch(params: {
  createdClientId?: string | null;
  createdServiceId?: string | null;
  context?: TurnosReturnContext;
}) {
  const searchParams = new URLSearchParams();
  searchParams.set('openNewAppointment', '1');

  if (params.createdClientId) {
    searchParams.set('createdClientId', params.createdClientId);
  }

  if (params.createdServiceId) {
    searchParams.set('createdServiceId', params.createdServiceId);
  }

  if (params.context?.fecha) {
    searchParams.set('appointmentDate', params.context.fecha);
  }

  if (params.context?.horaInicio) {
    searchParams.set('appointmentStart', params.context.horaInicio);
  }

  if (params.context?.horaFin) {
    searchParams.set('appointmentEnd', params.context.horaFin);
  }

  if (params.context?.barberoId) {
    searchParams.set('appointmentBarberId', params.context.barberoId);
  }

  if (params.context?.selectedClientId) {
    searchParams.set('selectedClientId', params.context.selectedClientId);
  }

  if (params.context?.selectedServiceId) {
    searchParams.set('selectedServiceId', params.context.selectedServiceId);
  }

  return searchParams.toString();
}

export function buildTurnosReturnUrl(params: {
  createdClientId?: string | null;
  createdServiceId?: string | null;
  context?: TurnosReturnContext;
}) {
  return `/app/turnos?${buildTurnosReturnSearch(params)}`;
}

export function buildTurnosCreateResourceUrl(resourcePath: '/app/clientes' | '/app/servicios', context?: TurnosReturnContext) {
  const searchParams = new URLSearchParams();
  searchParams.set('returnTo', 'turnos');
  searchParams.set('openForm', '1');

  if (context?.fecha) {
    searchParams.set('appointmentDate', context.fecha);
  }

  if (context?.horaInicio) {
    searchParams.set('appointmentStart', context.horaInicio);
  }

  if (context?.horaFin) {
    searchParams.set('appointmentEnd', context.horaFin);
  }

  if (context?.barberoId) {
    searchParams.set('appointmentBarberId', context.barberoId);
  }

  if (context?.selectedClientId) {
    searchParams.set('selectedClientId', context.selectedClientId);
  }

  if (context?.selectedServiceId) {
    searchParams.set('selectedServiceId', context.selectedServiceId);
  }

  return `${resourcePath}?${searchParams.toString()}`;
}
