// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicLandingPage, resolvePublicBookingHeader, resolvePublicLandingBadge } from './PublicLandingPage';

const { apiGetMock, apiPostMock, openMock } = vi.hoisted(() => ({
  apiGetMock: vi.fn(),
  apiPostMock: vi.fn(),
  openMock: vi.fn(),
}));

vi.mock('../lib/api', () => ({
  api: {
    get: apiGetMock,
    post: apiPostMock,
  },
  resolveAssetUrl: (value: string | null | undefined) => value ?? '',
}));

function buildPublicLandingResponse(overrides?: Partial<Record<string, unknown>>) {
  return {
    account: {
      id: 'account_1',
      name: 'Rulos Josefina',
      slug: 'rulos-josefina',
      publicSlug: 'josefina',
      plan: 'MULTI_BRANCH',
      realPlan: 'MULTI_BRANCH',
      effectivePlan: 'MULTI_BRANCH',
      features: {
        multiBranch: true,
      },
      publicBookingEnabled: true,
      bookingPath: '/turnos/josefina',
    },
    landing: {
      title: 'Rulos Josefina',
      subtitle: 'Reserva online con agenda real',
      slug: 'josefina',
      bannerImageUrl: null,
      bannerPhrase: null,
      aboutEyebrow: 'Sobre la barbería',
      aboutTitle: 'Una presencia pública pensada para vender la experiencia',
      aboutText: 'Texto de prueba',
      aboutMarca: '',
      aboutEquipo: '',
      aboutTurnos: '',
      primaryColor: '#9a5a2b',
      socialLinks: {
        instagram: null,
        facebook: null,
        tiktok: null,
        website: null,
        whatsapp: '+54 9 11 5555-4444',
      },
      contact: {
        email: 'turnos@josefina.test',
        phone: '+54 9 1142 4239603',
        address: 'Villarino 96',
        city: 'Buenos Aires',
        province: 'Buenos Aires',
        branchName: 'Sucursal Principal',
      },
      booking: {
        enabled: true,
        mode: 'CALENDAR_REQUEST',
        confirmationMode: 'CALENDAR_REQUEST',
        opensWhatsappAtEnd: false,
        assistantEnabled: false,
        assistantEntryUrl: null,
        whatsappDestination: 'BUSINESS',
        whatsapp: '+54 9 11 5555-4444',
        whatsappText: 'Quiero reservar un turno.',
        showAboutSection: true,
        showPrices: true,
        showBarbers: true,
        showServices: true,
        showGallery: false,
        showAddress: true,
        showBookingButton: true,
        showWhatsappButton: true,
        settings: {
          appointmentOverlapPolicy: 'BLOCK',
          appointmentGridIntervalMinutes: 15,
          appointmentDefaultStatus: 'PENDIENTE',
          createDraftSaleFromAppointment: false,
          publicBookingHoldMinutes: 10,
          publicBookingDefaultAppointmentStatus: 'PENDIENTE',
          publicBookingCreateDraftSale: false,
          publicBookingAllowChooseBranch: true,
          publicBookingAllowChooseBarber: true,
          publicBookingAllowAnyBarber: false,
          publicBookingBranchMode: 'CHOOSE_BRANCH',
          defaultSucursalId: null,
          publicBookingRequirePhone: true,
          publicBookingRequireEmail: false,
          publicBookingRequireTransactionalConsent: true,
          publicBookingAskMarketingConsent: true,
        },
      },
      galleryItems: [],
    },
    branches: [
      {
        sucursalId: 'branch_1',
        name: 'Sucursal Principal',
        address: 'Villarino 96',
        phone: '+54 9 1142 4239603',
        active: true,
        bookingMode: 'CALENDAR_REQUEST',
      },
    ],
    categories: ['Cortes'],
    services: [
      {
        serviceId: 'service_1',
        name: 'Corte y lavado',
        category: 'Cortes',
        description: 'Servicio principal',
        durationMinutes: 30,
        publicPrice: 20000,
        imageUrl: null,
        active: true,
        isPublicVisible: true,
        isPublicBookable: true,
        requiresApproval: false,
        showPricePublicly: true,
      },
    ],
    professionals: [
      {
        professionalId: 'professional_1',
        sucursalId: 'branch_1',
        sucursalName: 'Sucursal Principal',
        displayName: 'Lucia Gomez',
        publicRole: 'Barbera',
        bioShort: 'Especialista en color',
        photoUrl: null,
        activeForPublicBooking: true,
        acceptsPublicBookings: true,
        publicCanChoose: true,
        maxSimultaneousAppointments: 1,
        serviceIds: ['service_1'],
      },
    ],
    ...overrides,
  };
}

function buildAvailabilityResponse(overrides?: Partial<Record<string, unknown>>) {
  return {
    mode: 'CALENDAR_REQUEST',
    branch: {
      sucursalId: 'branch_1',
      name: 'Sucursal Principal',
      address: 'Villarino 96',
      phone: '+54 9 1142 4239603',
      active: true,
      bookingMode: 'CALENDAR_REQUEST',
    },
    service: {
      serviceId: 'service_1',
      name: 'Corte y lavado',
      category: 'Cortes',
      description: 'Servicio principal',
      durationMinutes: 30,
      publicPrice: 20000,
      imageUrl: null,
      active: true,
      isPublicVisible: true,
      isPublicBookable: true,
      requiresApproval: false,
      showPricePublicly: true,
    },
    services: [{
      serviceId: 'service_1',
      name: 'Corte y lavado',
      category: 'Cortes',
      description: 'Servicio principal',
      durationMinutes: 30,
      publicPrice: 20000,
      imageUrl: null,
      active: true,
      isPublicVisible: true,
      isPublicBookable: true,
      requiresApproval: false,
      showPricePublicly: true,
    }],
    totalDurationMinutes: 30,
    totalEstimatedPrice: 20000,
    professionals: [{
      professionalId: 'professional_1',
      sucursalId: 'branch_1',
      sucursalName: 'Sucursal Principal',
      displayName: 'Lucia Gomez',
      publicRole: 'Barbera',
      bioShort: 'Especialista en color',
      photoUrl: null,
      activeForPublicBooking: true,
      acceptsPublicBookings: true,
      publicCanChoose: true,
      maxSimultaneousAppointments: 1,
      serviceIds: ['service_1'],
    }],
    slots: [{
      horaInicio: '10:00',
      horaFin: '10:30',
      professionalId: 'professional_1',
      professionalName: 'Lucia Gomez',
      status: 'AVAILABLE',
    }],
    settings: {
      appointmentOverlapPolicy: 'BLOCK',
      appointmentGridIntervalMinutes: 15,
      appointmentDefaultStatus: 'PENDIENTE',
      createDraftSaleFromAppointment: false,
      publicBookingHoldMinutes: 10,
      publicBookingDefaultAppointmentStatus: 'PENDIENTE',
      publicBookingCreateDraftSale: false,
      publicBookingAllowChooseBranch: true,
      publicBookingAllowChooseBarber: true,
      publicBookingAllowAnyBarber: false,
      publicBookingBranchMode: 'CHOOSE_BRANCH',
      defaultSucursalId: null,
      publicBookingRequirePhone: true,
      publicBookingRequireEmail: false,
      publicBookingRequireTransactionalConsent: true,
      publicBookingAskMarketingConsent: true,
    },
    ...overrides,
  };
}

function renderPublicLanding(response: ReturnType<typeof buildPublicLandingResponse>) {
  apiGetMock.mockImplementation((url: string) => {
    if (url === '/public/landing/by-slug/josefina') {
      return Promise.resolve({ data: response });
    }

    if (url.startsWith('/public/landing/by-slug/josefina/availability?')) {
      return Promise.resolve({ data: buildAvailabilityResponse({ mode: response.landing.booking.mode }) });
    }

    throw new Error(`Unexpected GET ${url}`);
  });

  return render(
    <MemoryRouter>
      <PublicLandingPage publicSlug="josefina" />
    </MemoryRouter>,
  );
}

function stubMatchMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation(() => ({
      matches,
      media: '(max-width: 1023px)',
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

async function openBookingFlow() {
  await screen.findAllByRole('button', { name: 'Reservar turno' });
  fireEvent.click(screen.getAllByRole('button', { name: 'Reservar turno' })[0]);
  fireEvent.click(screen.getByRole('button', { name: /Lucia Gomez/i }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Corte y lavado/i }));
  fireEvent.click(await screen.findByRole('button', { name: /10:00 - 10:30/i }));
}

describe('PublicLandingPage', () => {
  beforeEach(() => {
    cleanup();
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    openMock.mockReset();
    stubMatchMedia(false);
    openMock.mockImplementation(() => ({ closed: false } as Window));
    vi.spyOn(window, 'open').mockImplementation(((...args: Parameters<typeof window.open>) => openMock(...args)) as typeof window.open);
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('usa el plan efectivo para el badge principal de la landing publica', () => {
    expect(resolvePublicLandingBadge({
      id: 'account_1',
      name: 'Fade Studio',
      slug: 'fade-studio',
      publicSlug: 'fade-public',
      plan: 'INITIAL',
      effectivePlan: 'MULTI_BRANCH',
      features: {
        multiBranch: false,
      },
      publicBookingEnabled: true,
      bookingPath: '/turnos/fade-studio',
    })).toBe('Barbería multi sucursal');
  });

  it('presenta WhatsApp como paso posterior y no como modo que compite con el calendario', () => {
    expect(resolvePublicBookingHeader('WHATSAPP')).toEqual({
      title: 'Cargá tu reserva y seguí por WhatsApp',
      badge: 'WhatsApp al finalizar',
    });
    expect(resolvePublicBookingHeader('CALENDAR_AUTO')).toEqual({
      title: 'Reserva con confirmación automática',
      badge: 'Confirmación automática',
    });
    expect(resolvePublicBookingHeader('CALENDAR_REQUEST')).toEqual({
      title: 'Reserva para aprobar',
      badge: 'Solicitud para aprobar',
    });
  });

  it('en mobile divide la reserva en 4 pasos y no renderiza todo junto', async () => {
    stubMatchMedia(true);
    renderPublicLanding(buildPublicLandingResponse());

    await screen.findAllByRole('button', { name: 'Reservar turno' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Reservar turno' })[0]);

    expect(screen.getByText('Paso 1 de 4')).toBeTruthy();
    expect(screen.getByText('Barberos y profesionales')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Nombre y apellido')).toBeNull();
    expect(screen.queryByLabelText('WhatsApp o teléfono')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Lucia Gomez/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(screen.getByText('Paso 2 de 4')).toBeTruthy();
    const serviceCheckbox = screen.getByRole('checkbox', { name: /Corte y lavado/i }) as HTMLInputElement;
    fireEvent.click(serviceCheckbox);
    expect(serviceCheckbox.checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

    expect(screen.getByText('Paso 3 de 4')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Continuar' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: /10:00 - 10:30/i }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Continuar' }) as HTMLButtonElement).disabled).toBe(false));

    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(screen.getByText('Paso 4 de 4')).toBeTruthy());
    expect(screen.getByPlaceholderText('Nombre y apellido')).toBeTruthy();
    expect(screen.getByLabelText('WhatsApp o teléfono')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }));
    expect(screen.getByText('Paso 3 de 4')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }));
    expect(screen.getByText('Paso 2 de 4')).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: /Corte y lavado/i }) as HTMLInputElement).checked).toBe(true);
  });

  it('mantiene servicios y horarios en solicitud para aprobar con WhatsApp asistido y muestra el handoff solo después de guardar', async () => {
    const baseResponse = buildPublicLandingResponse();
    const response = buildPublicLandingResponse({
      landing: {
        ...baseResponse.landing,
        booking: {
          ...baseResponse.landing.booking,
          mode: 'CALENDAR_REQUEST',
          confirmationMode: 'CALENDAR_REQUEST',
          opensWhatsappAtEnd: true,
          whatsappDestination: 'ASSISTED',
        },
      },
    });

    apiPostMock.mockResolvedValue({
      data: {
        request: {
          id: 'request_1',
          status: 'WAITING_WHATSAPP_CONFIRMATION',
          requestedStartsAt: '2026-06-10T10:00:00.000Z',
          requestedEndsAt: '2026-06-10T10:30:00.000Z',
          publicRef: 'BF-ABC123',
          publicRefExpiresAt: '2026-06-10T11:30:00.000Z',
          whatsappHandoffStatus: 'WAITING',
        },
        branch: {
          sucursalId: 'branch_1',
          name: 'Sucursal Principal',
        },
        service: buildAvailabilityResponse().service,
        services: buildAvailabilityResponse().services,
        handoff: {
          destination: 'ASSISTED',
          publicRef: 'BF-ABC123',
          expiresAt: '2026-06-10T11:30:00.000Z',
          whatsappPhone: '5491155554444',
          whatsappMessage: 'Hola, quiero confirmar esta solicitud de turno:\n\nServicio: Corte y lavado\nCódigo: BF-ABC123',
          whatsappUrl: 'https://wa.me/5491155554444?text=Hola',
        },
      },
    });

    renderPublicLanding(response);

    await openBookingFlow();
    expect(screen.queryByRole('button', { name: 'Enviar por WhatsApp' })).toBeNull();

    fireEvent.change(screen.getByPlaceholderText('Nombre y apellido'), { target: { value: 'Camila Torres' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: +54 9 291 123 4567'), { target: { value: '+54 9 291 123 4567' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Acepto recibir avisos relacionados con esta reserva/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar resumen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Preparar WhatsApp' }));

    expect(await screen.findByText('Confirmá tu solicitud por WhatsApp')).toBeTruthy();
    const whatsappLink = screen.getByRole('link', { name: 'Enviar por WhatsApp' }) as HTMLAnchorElement;
    expect(whatsappLink.getAttribute('href')).toBe('https://wa.me/5491155554444?text=Hola');
    expect(whatsappLink.getAttribute('href')?.startsWith('https://wa.me/')).toBe(true);
    expect(whatsappLink.getAttribute('href')?.startsWith('whatsapp://send')).toBe(false);
    expect(openMock).not.toHaveBeenCalled();
    expect(screen.getByText('BF-ABC123')).toBeTruthy();
    expect(screen.getByText(/Código: BF-ABC123/)).toBeTruthy();
    expect(apiPostMock).toHaveBeenCalledTimes(1);
    expect(apiPostMock).toHaveBeenCalledWith('/public/landing/by-slug/josefina/booking-requests', expect.objectContaining({
      customerPhone: '+54 9 291 123 4567',
    }));
  });

  it('muestra CTA Reservar por WhatsApp cuando el asistente está activo en la landing', async () => {
    const baseResponse = buildPublicLandingResponse();
    renderPublicLanding(buildPublicLandingResponse({
      landing: {
        ...baseResponse.landing,
        booking: {
          ...baseResponse.landing.booking,
          assistantEnabled: true,
          assistantEntryUrl: 'https://wa.me/5491155554444?text=Hola%0AOrigen%3A%20LANDING_WHATSAPP',
          whatsappDestination: 'ASSISTED',
        },
      },
    }));

    const links = await screen.findAllByRole('link', { name: 'Reservar por WhatsApp' });
    expect(links[0]?.getAttribute('href') ?? '').toContain('LANDING_WHATSAPP');
  });

  it('en BUSINESS guarda la solicitud y abre wa.me del negocio sin depender del flujo asistido', async () => {
    const baseResponse = buildPublicLandingResponse();
    const response = buildPublicLandingResponse({
      landing: {
        ...baseResponse.landing,
        booking: {
          ...baseResponse.landing.booking,
          mode: 'CALENDAR_REQUEST',
          confirmationMode: 'CALENDAR_REQUEST',
          opensWhatsappAtEnd: true,
          whatsappDestination: 'BUSINESS',
          whatsapp: '+54 291 5044843',
          whatsappText: 'Mensaje inicial del negocio.',
        },
      },
    });

    apiPostMock.mockResolvedValue({
      data: {
        request: {
          id: 'request_business_1',
          status: 'PENDING',
          requestedStartsAt: '2026-06-10T10:00:00.000Z',
          requestedEndsAt: '2026-06-10T10:30:00.000Z',
          publicRef: 'BF-NEG123',
          publicRefExpiresAt: null,
          whatsappHandoffStatus: 'NONE',
        },
        branch: {
          sucursalId: 'branch_1',
          name: 'Sucursal Principal',
        },
        service: buildAvailabilityResponse().service,
        services: buildAvailabilityResponse().services,
        handoff: null,
      },
    });

    renderPublicLanding(response);

    await openBookingFlow();
    fireEvent.change(screen.getByPlaceholderText('Nombre y apellido'), { target: { value: 'Camila Torres' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: +54 9 291 123 4567'), { target: { value: '+54 9 291 123 4567' } });
    fireEvent.change(screen.getByPlaceholderText('Mensaje o nota'), { target: { value: 'Prefiero por la mañana.' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Acepto recibir avisos relacionados con esta reserva/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar resumen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Preparar WhatsApp' }));

    await waitFor(() => expect(apiPostMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Confirmá tu solicitud por WhatsApp')).toBeNull();
    await waitFor(() => expect(openMock).toHaveBeenCalledTimes(1));
    const openedUrl = openMock.mock.calls[0]?.[0] as string;
    expect(openedUrl.startsWith('https://wa.me/5492915044843?text=')).toBe(true);
    const decodedMessage = decodeURIComponent(openedUrl.split('?text=')[1] ?? '');
    expect(decodedMessage).toContain('Hola, acabo de solicitar un turno desde la landing.');
    expect(decodedMessage).toContain('Cliente: Camila Torres');
    expect(decodedMessage).toContain('Servicios: Corte y lavado');
    expect(decodedMessage).toContain('Profesional: Lucia Gomez');
    expect(decodedMessage).toContain('Sucursal: Sucursal Principal');
    expect(decodedMessage).toContain('Fecha:');
    expect(decodedMessage).toContain('Horario: 10:00');
    expect(decodedMessage).toContain('Referencia: BF-NEG123');
    expect(decodedMessage).toContain('Mensaje inicial del negocio.');
    expect(decodedMessage).toContain('Prefiero por la mañana.');
  });

  it('en BUSINESS muestra una validacion clara si falta el WhatsApp del negocio', async () => {
    const baseResponse = buildPublicLandingResponse();
    const response = buildPublicLandingResponse({
      landing: {
        ...baseResponse.landing,
        booking: {
          ...baseResponse.landing.booking,
          mode: 'CALENDAR_REQUEST',
          confirmationMode: 'CALENDAR_REQUEST',
          opensWhatsappAtEnd: true,
          whatsappDestination: 'BUSINESS',
          whatsapp: '',
        },
      },
    });

    renderPublicLanding(response);

    await openBookingFlow();
    fireEvent.change(screen.getByPlaceholderText('Nombre y apellido'), { target: { value: 'Camila Torres' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: +54 9 291 123 4567'), { target: { value: '+54 9 291 123 4567' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Acepto recibir avisos relacionados con esta reserva/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar resumen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Preparar WhatsApp' }));

    expect(await screen.findByText('Configurá el WhatsApp del negocio.')).toBeTruthy();
    expect(apiPostMock).not.toHaveBeenCalled();
    expect(openMock).not.toHaveBeenCalled();
  });

  it('si el backend devuelve un handoff inválido no renderiza un link roto y muestra un mensaje simple', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const baseResponse = buildPublicLandingResponse();
    const response = buildPublicLandingResponse({
      landing: {
        ...baseResponse.landing,
        booking: {
          ...baseResponse.landing.booking,
          mode: 'CALENDAR_REQUEST',
          confirmationMode: 'CALENDAR_REQUEST',
          opensWhatsappAtEnd: true,
          whatsappDestination: 'ASSISTED',
        },
      },
    });

    apiPostMock.mockResolvedValue({
      data: {
        request: {
          id: 'request_2',
          status: 'WAITING_WHATSAPP_CONFIRMATION',
          requestedStartsAt: '2026-06-10T10:00:00.000Z',
          requestedEndsAt: '2026-06-10T10:30:00.000Z',
          publicRef: 'BF-XYZ999',
          publicRefExpiresAt: '2026-06-10T11:30:00.000Z',
          whatsappHandoffStatus: 'WAITING',
        },
        branch: {
          sucursalId: 'branch_1',
          name: 'Sucursal Principal',
        },
        service: buildAvailabilityResponse().service,
        services: buildAvailabilityResponse().services,
        handoff: {
          destination: 'ASSISTED',
          publicRef: 'BF-XYZ999',
          expiresAt: '2026-06-10T11:30:00.000Z',
          whatsappPhone: '5491155554444',
          whatsappMessage: 'Hola test',
          whatsappUrl: 'whatsapp://send?phone=5491155554444&text=Hola%20test',
        },
      },
    });

    renderPublicLanding(response);

    await openBookingFlow();
    fireEvent.change(screen.getByPlaceholderText('Nombre y apellido'), { target: { value: 'Camila Torres' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: +54 9 291 123 4567'), { target: { value: '+54 9 291 123 4567' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Acepto recibir avisos relacionados con esta reserva/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar resumen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Preparar WhatsApp' }));

    expect(await screen.findByText('Confirmá tu solicitud por WhatsApp')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Enviar por WhatsApp' })).toBeNull();
    expect(screen.getByText('No pudimos preparar el enlace de WhatsApp. Probá nuevamente o contactá al negocio.')).toBeTruthy();
    expect(openMock).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();

    warnSpy.mockRestore();
  });

  it('no permite enviar solicitud con teléfono inválido como 555', async () => {
    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        booking: {
          ...buildPublicLandingResponse().landing.booking,
          mode: 'CALENDAR_REQUEST',
          confirmationMode: 'CALENDAR_REQUEST',
          opensWhatsappAtEnd: true,
          whatsappDestination: 'ASSISTED',
        },
      },
    });

    renderPublicLanding(response);

    await openBookingFlow();
    fireEvent.change(screen.getByPlaceholderText('Nombre y apellido'), { target: { value: 'Camila Torres' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: +54 9 291 123 4567'), { target: { value: '555' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Acepto recibir avisos relacionados con esta reserva/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar resumen' }));

    expect(screen.getByText('Ingresá un número válido con código de país. Ejemplo: +54 9 291 123 4567.')).toBeTruthy();
    expect(screen.queryByText('Confirmá tu solicitud por WhatsApp')).toBeNull();
    expect(apiPostMock).not.toHaveBeenCalled();
  });

  it('con teléfono válido permite continuar al resumen', async () => {
    renderPublicLanding(buildPublicLandingResponse());

    await openBookingFlow();
    fireEvent.change(screen.getByPlaceholderText('Nombre y apellido'), { target: { value: 'Camila Torres' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: +54 9 291 123 4567'), { target: { value: '+54 9 291 123 4567' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Acepto recibir avisos relacionados con esta reserva/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar resumen' }));

    expect(await screen.findByText('Resumen')).toBeTruthy();
  });

  it('mantiene el flujo base de calendar request aunque exista un botón separado de WhatsApp', async () => {
    const baseResponse = buildPublicLandingResponse();
    const requestResponse = buildPublicLandingResponse({
      landing: {
        ...baseResponse.landing,
        booking: {
          ...baseResponse.landing.booking,
          mode: 'CALENDAR_REQUEST',
          confirmationMode: 'CALENDAR_REQUEST',
          opensWhatsappAtEnd: false,
          showWhatsappButton: true,
        },
      },
    });

    renderPublicLanding(requestResponse);

    await screen.findAllByRole('button', { name: 'Reservar turno' });
    expect(screen.getAllByRole('link', { name: 'WhatsApp' }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Lucia Gomez/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Corte y lavado/i }));
    expect(await screen.findByRole('button', { name: /10:00 - 10:30/i })).toBeTruthy();
  });

  it('mantiene el flujo base de calendar auto', async () => {
    const baseResponse = buildPublicLandingResponse();
    const autoResponse = buildPublicLandingResponse({
      landing: {
        ...baseResponse.landing,
        booking: {
          ...baseResponse.landing.booking,
          mode: 'CALENDAR_AUTO',
          confirmationMode: 'CALENDAR_AUTO',
          opensWhatsappAtEnd: false,
        },
      },
    });

    renderPublicLanding(autoResponse);

    await screen.findAllByRole('button', { name: /Lucia Gomez/i });
    fireEvent.click(screen.getAllByRole('button', { name: /Lucia Gomez/i })[0]);
    fireEvent.click(screen.getByRole('checkbox', { name: /Corte y lavado/i }));
    fireEvent.click(await screen.findByRole('button', { name: /10:00 - 10:30/i }));
    fireEvent.change(screen.getByPlaceholderText('Nombre y apellido'), { target: { value: 'Valentina Rojas' } });
    fireEvent.change(screen.getByPlaceholderText('Ej: +54 9 291 123 4567'), { target: { value: '+54 9 291 123 4567' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Acepto recibir avisos relacionados con esta reserva/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Revisar resumen' }));

    expect(screen.getByRole('button', { name: 'Confirmar reserva' })).toBeTruthy();
  });

  it('usa la fecha local actual en la landing y muestra slots futuros del mismo día', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-06-08T15:57:00.000Z'));

    const response = buildPublicLandingResponse();
    apiGetMock.mockImplementation((url: string) => {
      if (url === '/public/landing/by-slug/josefina') {
        return Promise.resolve({ data: response });
      }

      if (url.startsWith('/public/landing/by-slug/josefina/availability?')) {
        expect(url).toContain('date=2026-06-08');
        return Promise.resolve({
          data: buildAvailabilityResponse({
            slots: [{
              horaInicio: '13:30',
              horaFin: '14:00',
              professionalId: 'professional_1',
              professionalName: 'Lucia Gomez',
              status: 'AVAILABLE',
            }],
          }),
        });
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter>
        <PublicLandingPage publicSlug="josefina" />
      </MemoryRouter>,
    );

    await screen.findAllByRole('button', { name: 'Reservar turno' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Reservar turno' })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Lucia Gomez/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Corte y lavado/i }));

    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-06-08');
    expect((screen.getByLabelText('Fecha') as HTMLInputElement).min).toBe('2026-06-08');
    expect(await screen.findByRole('button', { name: /13:30 - 14:00/i })).toBeTruthy();
  });

  it('mantiene hoy seleccionado aunque ya no queden horarios futuros y muestra no disponibilidad', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-06-08T23:32:00.000Z'));

    const response = buildPublicLandingResponse();
    apiGetMock.mockImplementation((url: string) => {
      if (url === '/public/landing/by-slug/josefina') {
        return Promise.resolve({ data: response });
      }

      if (url.startsWith('/public/landing/by-slug/josefina/availability?')) {
        expect(url).toContain('date=2026-06-08');
        return Promise.resolve({ data: buildAvailabilityResponse({ slots: [] }) });
      }

      throw new Error(`Unexpected GET ${url}`);
    });

    render(
      <MemoryRouter>
        <PublicLandingPage publicSlug="josefina" />
      </MemoryRouter>,
    );

    await screen.findAllByRole('button', { name: 'Reservar turno' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Reservar turno' })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Lucia Gomez/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Corte y lavado/i }));

    expect((screen.getByLabelText('Fecha') as HTMLInputElement).value).toBe('2026-06-08');
    expect(await screen.findByText('No hay horarios disponibles para esa fecha.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /10:00 - 10:30/i })).toBeNull();
  });
});