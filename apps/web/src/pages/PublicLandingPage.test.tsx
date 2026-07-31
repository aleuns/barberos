// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicLandingPage, resolvePublicBookingHeader, resolvePublicLandingBadge, resolvePublicLandingTheme } from './PublicLandingPage';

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
      assistant: {
        enabled: false,
        assistantName: 'Brisa',
        welcomeMessage: 'Hola, soy Brisa. ¿En qué te puedo ayudar?',
        collapsedHelpText: '¿Necesitás ayuda?',
        handoffEnabled: true,
        askPhoneBeforeHandoff: true,
        defaultPrimaryOptions: [
          'Reservar turno',
          'Modificar reserva',
          'Cancelar reserva',
          'Hablar con el salón',
        ],
        accentColor: '#9a5a2b',
        assets: {
          GREETING: null,
          RESTING: null,
          WAITING: null,
          ALERT: null,
          RESPONDING: null,
          SCARED: null,
          PROBLEM: null,
          SUCCESS: null,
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

describe('resolvePublicLandingTheme', () => {
  it('uses the consultation palette from the minimal public product profile', () => {
    const theme = resolvePublicLandingTheme({
      productProfile: {
        specialty: {
          slug: 'kinesiologia',
          area: { slug: 'rehabilitacion' },
        },
      },
    });

    expect(theme.brandKey).toBe('turnoconsulta');
    expect(theme.primary).toBe('#5CA69D');
    expect(theme.onPrimary).toBe('#102A32');
  });
});

function buildAssistantConversationPayload(
  response: ReturnType<typeof buildPublicLandingResponse>,
  overrides?: {
    conversation?: Record<string, unknown>;
    messages?: Array<Record<string, unknown>>;
  },
) {
  return {
    conversation: {
      id: 'conversation-1',
      channel: 'LANDING_ASSISTANT',
      mode: 'BOT_ACTIVE',
      visitorDisplayName: 'Visitante landing',
      visitorPhone: null,
      sessionToken: 'session-token-1',
      assistantName: response.landing.assistant.assistantName,
      welcomeMessage: response.landing.assistant.welcomeMessage,
      collapsedHelpText: response.landing.assistant.collapsedHelpText,
      accentColor: response.landing.assistant.accentColor,
      visualAssets: response.landing.assistant.assets,
      metadata: {
        state: 'IDLE',
        visitorName: null,
        visitorPhone: null,
        lastIntent: null,
      },
      ...overrides?.conversation,
    },
    messages: [
      {
        id: 'assistant-msg-1',
        direction: 'OUTBOUND',
        senderType: 'BOT',
        textBody: response.landing.assistant.welcomeMessage,
        visualState: 'GREETING',
        quickActions: response.landing.assistant.defaultPrimaryOptions.map((label: string, index: number) => ({ id: `DEFAULT_${index + 1}`, label })),
        createdAt: '2026-07-03T10:00:00.000Z',
      },
      ...((overrides?.messages as Array<Record<string, unknown>> | undefined) ?? []),
    ],
  };
}

function renderPublicLanding(
  response: ReturnType<typeof buildPublicLandingResponse>,
  options?: {
    onGet?: (url: string) => Promise<{ data: unknown }> | undefined;
    onPost?: (url: string, body: unknown) => Promise<{ data: unknown }> | undefined;
  },
) {
  apiGetMock.mockImplementation((url: string) => {
    if (url === '/public/landing/by-slug/josefina') {
      return Promise.resolve({ data: response });
    }

    const customResponse = options?.onGet?.(url);
    if (customResponse) {
      return customResponse;
    }

    if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1') {
      return Promise.resolve({ data: buildAssistantConversationPayload(response) });
    }

    if (url.startsWith('/public/landing/by-slug/josefina/availability?')) {
      return Promise.resolve({ data: buildAvailabilityResponse({ mode: response.landing.booking.mode }) });
    }

    throw new Error(`Unexpected GET ${url}`);
  });

  if (!apiPostMock.getMockImplementation()) {
    apiPostMock.mockImplementation((url: string, body: unknown) => {
      const customResponse = options?.onPost?.(url, body);
      if (customResponse) {
        return customResponse;
      }

      if (url === '/public/landing/by-slug/josefina/assistant/conversations') {
        return Promise.resolve({
          data: buildAssistantConversationPayload(response),
        });
      }

      throw new Error(`Unexpected POST ${url}`);
    });
  }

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

async function openAssistantWidget() {
  fireEvent.click(await screen.findByRole('button', { name: 'Abrir asistente de landing' }));
  await screen.findByText('Brisa');
  return screen.getByTestId('landing-assistant-widget');
}

function expectAssistantVisualState(state: string) {
  expect(screen.getByTestId('landing-assistant-widget').getAttribute('data-visual-state')).toBe(state);
  expect(screen.getByTestId('landing-assistant-toggle').getAttribute('data-visual-state')).toBe(state);
  const avatar = screen.queryByTestId('landing-assistant-avatar');
  if (avatar) {
    expect(avatar.getAttribute('data-visual-state')).toBe(state);
  }
}

describe('PublicLandingPage', () => {
  beforeEach(() => {
    cleanup();
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    window.localStorage.clear();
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

  it('no muestra el widget si la configuración global del asistente está deshabilitada', async () => {
    renderPublicLanding(buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: false,
        },
      },
    }));

    await screen.findByRole('heading', { name: 'Rulos Josefina' });
    expect(screen.queryByTestId('landing-assistant-widget')).toBeNull();
  });

  it('muestra el widget colapsado si global + toggle están activos', async () => {
    renderPublicLanding(buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    }));

    expect(await screen.findByTestId('landing-assistant-widget')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Abrir asistente de landing' })).toBeTruthy();
    expectAssistantVisualState('RESTING');
  });

  it('expande el chat al hacer click y muestra nombre, salón, mensaje inicial y opciones globales', async () => {
    renderPublicLanding(buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    }));

    fireEvent.click(await screen.findByRole('button', { name: 'Abrir asistente de landing' }));

    const widget = await screen.findByTestId('landing-assistant-widget');
    expect(await screen.findByText('Brisa')).toBeTruthy();
    expect(screen.getByText(/Rulos Josefina · asistente del salón/i)).toBeTruthy();
    expect(screen.getAllByText('Hola, soy Brisa. ¿En qué te puedo ayudar?').length).toBeGreaterThan(0);
    expect(within(widget).getByRole('button', { name: 'Reservar turno' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Modificar reserva' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Cancelar reserva' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Hablar con el salón' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Reservar turno' }).className).toContain('rounded-full');
    expectAssistantVisualState('GREETING');
  });

  it('hace scroll al final cuando una quick action renderiza el siguiente bloque de opciones', async () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          if (payload.text === 'Reservar turno') {
            return Promise.resolve({
              data: buildAssistantConversationPayload(response, {
                messages: [{
                  id: 'assistant-booking-step-1',
                  direction: 'OUTBOUND',
                  senderType: 'BOT',
                  textBody: 'Elegí una sucursal para seguir.',
                  visualState: 'WAITING',
                  quickActions: [
                    { id: 'branch-1', label: 'Sucursal Principal', actionKind: 'generic' },
                    { id: 'OTHER_DATE', label: 'Otra fecha', actionGroup: 'secondary', actionKind: 'navigation' },
                  ],
                  createdAt: '2026-07-03T10:00:02.000Z',
                }],
              }),
            });
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    scrollIntoViewMock.mockClear();
    fireEvent.click(within(widget).getByRole('button', { name: 'Reservar turno' }));

    expect(await within(widget).findByText('Elegí una sucursal para seguir.')).toBeTruthy();
    await waitFor(() => expect(scrollIntoViewMock).toHaveBeenCalled());
    expect(within(widget).getByRole('button', { name: 'Sucursal Principal' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Otra fecha' })).toBeTruthy();
  });

  it('no fuerza focus del input al abrir el widget en mobile', async () => {
    stubMatchMedia(true);
    const focusSpy = vi.spyOn(HTMLTextAreaElement.prototype, 'focus');

    renderPublicLanding(buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    }));

    await openAssistantWidget();

    expect(focusSpy).not.toHaveBeenCalled();
  });

  it('abre Brisa en mobile como bottom sheet con bienvenida visible y bloquea el scroll del body', async () => {
    stubMatchMedia(true);

    renderPublicLanding(buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    }));

    const widget = await openAssistantWidget();
    expect(widget.getAttribute('data-mobile-sheet')).toBe('true');
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('dialog', { name: 'Brisa' })).toBeTruthy();
    expect(within(widget).getByTestId('landing-assistant-initial-context')).toBeTruthy();
    expect(within(widget).getByText('Hola, soy tu asistente del salón. ¿En qué te puedo ayudar?')).toBeTruthy();
    expect(within(widget).getByText(/Rulos Josefina · asistente del salón/i)).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Reservar turno' })).toBeTruthy();
    expect(within(widget).queryByTestId('landing-assistant-toggle')).toBeNull();

    fireEvent.click(within(widget).getByRole('button', { name: /cerrar/i }));
    await waitFor(() => expect(document.body.style.overflow).toBe(''));
  });

  it('en el estado inicial mobile no autoscrollea ocultando la bienvenida', async () => {
    stubMatchMedia(true);
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    renderPublicLanding(buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    }));

    const widget = await openAssistantWidget();
    const scrollArea = within(widget).getByTestId('landing-assistant-scroll-area');

    await waitFor(() => expect(scrollArea.scrollTop).toBe(0));
    expect(within(widget).getByTestId('landing-assistant-initial-context')).toBeTruthy();
    expect(scrollIntoViewMock).not.toHaveBeenCalled();
  });

  it('click en modificar reserva pide WhatsApp antes de buscar reservas', async () => {
    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          if (payload.text === 'Modificar reserva') {
            return Promise.resolve({
              data: buildAssistantConversationPayload(response, {
                conversation: {
                  metadata: {
                    state: 'IDLE',
                    lastIntent: 'MODIFY_BOOKING',
                  },
                },
                messages: [{
                  id: 'assistant-modify-phone',
                  direction: 'OUTBOUND',
                  senderType: 'BOT',
                  textBody: 'Decime tu WhatsApp para buscar tus reservas.',
                  visualState: 'ALERT',
                  quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
                  createdAt: '2026-07-03T10:00:02.000Z',
                }],
              }),
            });
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    fireEvent.click(within(widget).getByRole('button', { name: 'Modificar reserva' }));
    expect(await within(widget).findByText('Decime tu WhatsApp para buscar tus reservas.')).toBeTruthy();
  });

  it('click en cancelar reserva pide WhatsApp antes de continuar', async () => {
    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          if (payload.text === 'Cancelar reserva') {
            return Promise.resolve({
              data: buildAssistantConversationPayload(response, {
                conversation: {
                  metadata: {
                    state: 'IDLE',
                    lastIntent: 'CANCEL_EXISTING_BOOKING',
                  },
                },
                messages: [{
                  id: 'assistant-cancel-phone',
                  direction: 'OUTBOUND',
                  senderType: 'BOT',
                  textBody: 'Decime tu WhatsApp para buscar tus reservas.',
                  visualState: 'ALERT',
                  quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
                  createdAt: '2026-07-03T10:00:02.000Z',
                }],
              }),
            });
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    fireEvent.click(within(widget).getByRole('button', { name: 'Cancelar reserva' }));
    expect(await within(widget).findByText('Decime tu WhatsApp para buscar tus reservas.')).toBeTruthy();
  });

  it('si hay una reserva cancelable muestra resumen y opción de confirmar cancelación', async () => {
    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          if (payload.text === 'Cancelar reserva') {
            return Promise.resolve({
              data: buildAssistantConversationPayload(response, {
                messages: [{
                  id: 'assistant-cancel-phone',
                  direction: 'OUTBOUND',
                  senderType: 'BOT',
                  textBody: 'Decime tu WhatsApp para buscar tus reservas.',
                  visualState: 'ALERT',
                  quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
                  createdAt: '2026-07-03T10:00:02.000Z',
                }],
              }),
            });
          }

          if (payload.text === '+54 9 291 123 4567') {
            return Promise.resolve({
              data: buildAssistantConversationPayload(response, {
                messages: [{
                  id: 'assistant-cancel-confirm',
                  direction: 'OUTBOUND',
                  senderType: 'BOT',
                  textBody: 'Encontré esta reserva:\nCorte y lavado\nmartes 8 de julio 10:00\nSucursal Principal\nProfesional: Lucia Gomez\n\n¿Querés cancelarla?',
                  visualState: 'WAITING',
                  quickActions: [
                    { id: 'CONFIRM_CANCELLATION', label: 'Sí, cancelar reserva' },
                    { id: 'KEEP_RESERVATION', label: 'No, mantener reserva' },
                    { id: 'HUMAN', label: 'Hablar con el salón' },
                  ],
                  createdAt: '2026-07-03T10:00:03.000Z',
                }],
              }),
            });
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    fireEvent.click(within(widget).getByRole('button', { name: 'Cancelar reserva' }));
    await within(widget).findByText('Decime tu WhatsApp para buscar tus reservas.');
    fireEvent.change(within(widget).getByPlaceholderText('Escribí tu mensaje...'), { target: { value: '+54 9 291 123 4567' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));

    expect(await within(widget).findByText(/Encontré esta reserva:/i)).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Sí, cancelar reserva' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'No, mantener reserva' })).toBeTruthy();
  });

  it('tras cancelación exitosa muestra éxito y no inicia handoff automático', async () => {
    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          if (payload.text === 'Cancelar reserva') {
            return Promise.resolve({ data: buildAssistantConversationPayload(response, { messages: [{ id: 'assistant-cancel-phone', direction: 'OUTBOUND', senderType: 'BOT', textBody: 'Decime tu WhatsApp para buscar tus reservas.', visualState: 'ALERT', quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }], createdAt: '2026-07-03T10:00:02.000Z' }] }) });
          }
          if (payload.text === '+54 9 291 123 4567') {
            return Promise.resolve({ data: buildAssistantConversationPayload(response, { messages: [{ id: 'assistant-cancel-confirm', direction: 'OUTBOUND', senderType: 'BOT', textBody: 'Encontré esta reserva:\nCorte y lavado\nmartes 8 de julio 10:00\nSucursal Principal\nProfesional: Lucia Gomez\n\n¿Querés cancelarla?', visualState: 'WAITING', quickActions: [{ id: 'CONFIRM_CANCELLATION', label: 'Sí, cancelar reserva' }, { id: 'KEEP_RESERVATION', label: 'No, mantener reserva' }, { id: 'HUMAN', label: 'Hablar con el salón' }], createdAt: '2026-07-03T10:00:03.000Z' }] }) });
          }
          if (payload.text === 'Sí, cancelar reserva') {
            return Promise.resolve({ data: buildAssistantConversationPayload(response, { conversation: { mode: 'BOT_ACTIVE' }, messages: [{ id: 'assistant-cancel-success', direction: 'OUTBOUND', senderType: 'BOT', textBody: 'Listo, cancelé tu turno del martes 8 de julio a las 10:00.', visualState: 'SUCCESS', quickActions: [{ id: 'BOOK_ANOTHER', label: 'Reservar nuevo turno' }, { id: 'HUMAN', label: 'Hablar con el salón' }], createdAt: '2026-07-03T10:00:04.000Z' }] }) });
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    fireEvent.click(within(widget).getByRole('button', { name: 'Cancelar reserva' }));
    await within(widget).findByText('Decime tu WhatsApp para buscar tus reservas.');
    fireEvent.change(within(widget).getByPlaceholderText('Escribí tu mensaje...'), { target: { value: '+54 9 291 123 4567' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));
    fireEvent.click(await within(widget).findByRole('button', { name: 'Sí, cancelar reserva' }));

    expect(await within(widget).findByText(/Listo, cancelé tu turno/i)).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Reservar nuevo turno' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Hablar con el salón' })).toBeTruthy();
    expect(within(widget).queryByText(/te derivo con el salón/i)).toBeNull();
  });

  it('si no hay reservas cancelables informa el vacío y ofrece reservar nuevo turno o hablar con el salón', async () => {
    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          if (payload.text === 'Cancelar reserva') {
            return Promise.resolve({ data: buildAssistantConversationPayload(response, { messages: [{ id: 'assistant-cancel-phone', direction: 'OUTBOUND', senderType: 'BOT', textBody: 'Decime tu WhatsApp para buscar tus reservas.', visualState: 'ALERT', quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }], createdAt: '2026-07-03T10:00:02.000Z' }] }) });
          }
          if (payload.text === '+54 9 291 123 4567') {
            return Promise.resolve({ data: buildAssistantConversationPayload(response, { messages: [{ id: 'assistant-cancel-empty', direction: 'OUTBOUND', senderType: 'BOT', textBody: 'No encontré reservas activas para cancelar con ese WhatsApp.', visualState: 'PROBLEM', quickActions: [{ id: 'BOOK_ANOTHER', label: 'Reservar nuevo turno' }, { id: 'HUMAN', label: 'Hablar con el salón' }], createdAt: '2026-07-03T10:00:03.000Z' }] }) });
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    fireEvent.click(within(widget).getByRole('button', { name: 'Cancelar reserva' }));
    await within(widget).findByText('Decime tu WhatsApp para buscar tus reservas.');
    fireEvent.change(within(widget).getByPlaceholderText('Escribí tu mensaje...'), { target: { value: '+54 9 291 123 4567' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));

    expect(await within(widget).findByText('No encontré reservas activas para cancelar con ese WhatsApp.')).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Reservar nuevo turno' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Hablar con el salón' })).toBeTruthy();
  });

  it('si no hay GIF neutral muestra fallback sin romper', async () => {
    renderPublicLanding(buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
          assets: {
            GREETING: null,
            RESTING: null,
            WAITING: null,
            ALERT: null,
            RESPONDING: null,
            SCARED: null,
            PROBLEM: null,
            SUCCESS: null,
          },
        },
      },
    }));

    expect(await screen.findByRole('button', { name: 'Abrir asistente de landing' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de landing' }));
    expect(await screen.findByText('Brisa')).toBeTruthy();
    expect(screen.queryByAltText('Brisa')).toBeNull();
    expectAssistantVisualState('GREETING');
  });

  it('usa el asset global subido cuando la config pública trae una ruta local de uploads', async () => {
    renderPublicLanding(buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
          assets: {
            ...buildPublicLandingResponse().landing.assistant.assets,
            GREETING: '/uploads/system/landing-assistant/GREETING-uploaded.gif',
            RESTING: '/uploads/system/landing-assistant/RESTING-uploaded.gif',
          },
        },
      },
    }));

    const widgetImage = await screen.findByAltText('Brisa');
    expect(widgetImage.getAttribute('src')).toBe('/uploads/system/landing-assistant/RESTING-uploaded.gif');
  });

  it('click en hablar con el salón pide nombre y luego teléfono antes del handoff real', async () => {
    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          if (payload.text === 'Hablar con el salón') {
            return Promise.resolve({
              data: buildAssistantConversationPayload(response, {
                conversation: {
                  metadata: {
                    state: 'AWAITING_NAME',
                    visitorName: null,
                    visitorPhone: null,
                    lastIntent: 'HUMAN',
                  },
                },
                messages: [
                  {
                    id: 'assistant-msg-2',
                    direction: 'INBOUND',
                    senderType: 'CUSTOMER',
                    textBody: 'Hablar con el salón',
                    visualState: 'WAITING',
                    quickActions: [],
                    createdAt: '2026-07-03T10:00:01.000Z',
                  },
                  {
                    id: 'assistant-msg-3',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Perfecto, te derivo con el salón. Antes decime tu nombre para que puedan responderte por acá.',
                    visualState: 'ALERT',
                    quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
                    createdAt: '2026-07-03T10:00:02.000Z',
                  },
                ],
              }),
            });
          }

          if (payload.text === 'Josefina Cliente') {
            return Promise.resolve({
              data: buildAssistantConversationPayload(response, {
                conversation: {
                  metadata: {
                    state: 'AWAITING_PHONE',
                    visitorName: 'Josefina Cliente',
                    visitorPhone: null,
                    lastIntent: 'HUMAN',
                  },
                },
                messages: [
                  {
                    id: 'assistant-msg-2',
                    direction: 'INBOUND',
                    senderType: 'CUSTOMER',
                    textBody: 'Hablar con el salón',
                    visualState: 'WAITING',
                    quickActions: [],
                    createdAt: '2026-07-03T10:00:01.000Z',
                  },
                  {
                    id: 'assistant-msg-3',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Perfecto, te derivo con el salón. Antes decime tu nombre para que puedan responderte por acá.',
                    visualState: 'ALERT',
                    quickActions: [],
                    createdAt: '2026-07-03T10:00:02.000Z',
                  },
                  {
                    id: 'assistant-msg-4',
                    direction: 'INBOUND',
                    senderType: 'CUSTOMER',
                    textBody: 'Josefina Cliente',
                    visualState: 'WAITING',
                    quickActions: [],
                    createdAt: '2026-07-03T10:00:03.000Z',
                  },
                  {
                    id: 'assistant-msg-5',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Gracias. ¿Cuál es tu WhatsApp o teléfono?',
                    visualState: 'ALERT',
                    quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
                    createdAt: '2026-07-03T10:00:04.000Z',
                  },
                ],
              }),
            });
          }
        }

        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/handoff') {
          return Promise.resolve({
            data: buildAssistantConversationPayload(response, {
              conversation: {
                mode: 'HANDOFF_REQUESTED',
                visitorDisplayName: 'Josefina Cliente',
                visitorPhone: '+54 9 11 5555 1111',
                metadata: {
                  state: 'HANDED_OFF',
                  visitorName: 'Josefina Cliente',
                  visitorPhone: '+54 9 11 5555 1111',
                  lastIntent: 'HUMAN',
                },
              },
              messages: [
                {
                  id: 'assistant-msg-6',
                  direction: 'OUTBOUND',
                  senderType: 'BOT',
                  textBody: 'Perfecto. Te derivé con el salón. En cuanto alguien esté disponible, te responderán por acá.',
                  visualState: 'WAITING',
                  quickActions: [],
                  createdAt: '2026-07-03T10:00:05.000Z',
                },
              ],
            }),
          });
        }

        return undefined;
      },
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Abrir asistente de landing' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Hablar con el salón' }));

    expect(await screen.findByText('Perfecto, te derivo con el salón. Antes decime tu nombre para que puedan responderte por acá.')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Escribí tu mensaje...'), { target: { value: 'Josefina Cliente' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje al asistente' }));

    expect(await screen.findByText('Gracias. ¿Cuál es tu WhatsApp o teléfono?')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Escribí tu mensaje...'), { target: { value: '+54 9 11 5555 1111' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensaje al asistente' }));

    await waitFor(() => expect(apiPostMock).toHaveBeenCalledWith('/public/landing/by-slug/josefina/assistant/conversations/conversation-1/handoff', {
      sessionToken: 'session-token-1',
      visitorName: 'Josefina Cliente',
      visitorPhone: '+54 9 11 5555 1111',
      reason: 'Hablar con el salón',
    }));
    expect(await screen.findByText('Perfecto. Te derivé con el salón. En cuanto alguien esté disponible, te responderán por acá.')).toBeTruthy();
  });

  it('oculta quick actions globales cuando hay una reserva activa y el mensaje actual no trae acciones', async () => {
    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          if (payload.text === 'Reservar turno') {
            return Promise.resolve({
              data: buildAssistantConversationPayload(response, {
                conversation: {
                  metadata: {
                    state: 'IDLE',
                    lastIntent: 'BOOK',
                    booking: {
                      step: 'AWAITING_DATE',
                      branchId: 'branch_1',
                      serviceId: 'service_1',
                      barberId: 'professional_1',
                    },
                  },
                },
                messages: [
                  {
                    id: 'assistant-booking-active',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                      textBody: 'Elegí una fecha:\n\nServicio: Corte y lavado\nSucursal: Sucursal Principal\nProfesional: Lucia Gomez.',
                    visualState: 'WAITING',
                    quickActions: [],
                    createdAt: '2026-07-03T10:00:02.000Z',
                  },
                ],
              }),
            });
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    fireEvent.click(within(widget).getByRole('button', { name: 'Reservar turno' }));

    expect(await within(widget).findByText(/Elegí una fecha:/i)).toBeTruthy();
    expect(within(widget).queryByRole('button', { name: 'Reservar turno' })).toBeNull();
    expect(within(widget).queryByRole('button', { name: 'Modificar reserva' })).toBeNull();
    expect(within(widget).queryByRole('button', { name: 'Cancelar reserva' })).toBeNull();
  });

  it('hace polling y muestra la respuesta del staff cuando el salón toma la conversación', async () => {
    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });
    let pollCount = 0;
    vi.spyOn(window, 'setInterval').mockImplementation(((callback: TimerHandler) => {
      if (typeof callback === 'function') {
        callback();
      }
      return 1 as unknown as number;
    }) as typeof window.setInterval);
    vi.spyOn(window, 'clearInterval').mockImplementation(() => undefined);

    renderPublicLanding(response, {
      onGet: (url) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1') {
          pollCount += 1;
          return Promise.resolve({
            data: buildAssistantConversationPayload(response, {
              conversation: {
                mode: pollCount > 1 ? 'HUMAN_ACTIVE' : 'HANDOFF_REQUESTED',
                visitorDisplayName: 'Josefina Cliente',
                visitorPhone: '+54 9 11 5555 1111',
                metadata: {
                  state: 'HANDED_OFF',
                  visitorName: 'Josefina Cliente',
                  visitorPhone: '+54 9 11 5555 1111',
                  lastIntent: 'HUMAN',
                },
              },
              messages: [
                {
                  id: 'assistant-msg-6',
                  direction: 'OUTBOUND',
                  senderType: 'SYSTEM',
                  textBody: 'Ahora te responde el salón.',
                  visualState: 'SUCCESS',
                  quickActions: [],
                  createdAt: '2026-07-03T10:00:06.000Z',
                },
                ...(pollCount > 1
                  ? [{
                    id: 'assistant-msg-7',
                    direction: 'OUTBOUND',
                    senderType: 'STAFF',
                    textBody: 'Hola, soy Carla del salón. Ya te ayudamos por acá.',
                    visualState: 'RESPONDING',
                    quickActions: [],
                    createdAt: '2026-07-03T10:00:07.000Z',
                  }]
                  : []),
              ],
            }),
          });
        }

        return undefined;
      },
      onPost: (url) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations') {
          return Promise.resolve({
            data: buildAssistantConversationPayload(response, {
              conversation: {
                mode: 'HANDOFF_REQUESTED',
                visitorDisplayName: 'Josefina Cliente',
                visitorPhone: '+54 9 11 5555 1111',
                metadata: {
                  state: 'HANDED_OFF',
                  visitorName: 'Josefina Cliente',
                  visitorPhone: '+54 9 11 5555 1111',
                  lastIntent: 'HUMAN',
                },
              },
              messages: [
                {
                  id: 'assistant-msg-5',
                  direction: 'OUTBOUND',
                  senderType: 'BOT',
                  textBody: 'Perfecto. Te derivé con el salón. En cuanto alguien esté disponible, te responderán por acá.',
                  visualState: 'WAITING',
                  quickActions: [],
                  createdAt: '2026-07-03T10:00:05.000Z',
                },
              ],
            }),
          });
        }

        return undefined;
      },
    });

    const openButton = await screen.findByRole('button', { name: 'Abrir asistente de landing' });
    fireEvent.click(openButton);

    await waitFor(() => expect(screen.getByText('Ahora te responde el salón.')).toBeTruthy());
    await waitFor(() => expect(screen.getByText('Hola, soy Carla del salón. Ya te ayudamos por acá.')).toBeTruthy());
  });

  it('muestra aviso de cierre por inactividad y permite seguir conversando', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          if (payload.text === '__KEEPALIVE__') {
            return Promise.resolve({ data: buildAssistantConversationPayload(response) });
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    await vi.advanceTimersByTimeAsync(4 * 60 * 1000);

    expect(within(widget).getByText('Por seguridad y para mantener ordenado el chat, voy a cerrar esta sesión en unos segundos. Si querés seguir, escribime o tocá una opción.')).toBeTruthy();
    fireEvent.click(within(widget).getByRole('button', { name: 'Seguir conversando' }));
    await waitFor(() => expect(apiPostMock).toHaveBeenCalledWith('/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages', {
      sessionToken: 'session-token-1',
      text: '__KEEPALIVE__',
    }));
    expect(within(widget).queryByText(/voy a cerrar esta sesión/i)).toBeNull();
  });

  it('cierra la sesión por inactividad, limpia el chat y al reabrir crea una conversación nueva', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });
    let createCount = 0;

    renderPublicLanding(response, {
      onPost: (url) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations') {
          createCount += 1;
          return Promise.resolve({
            data: buildAssistantConversationPayload(response, {
              conversation: {
                id: `conversation-${createCount}`,
                sessionToken: `session-token-${createCount}`,
              },
            }),
          });
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    await vi.advanceTimersByTimeAsync((4 * 60 * 1000) + (30 * 1000));

    expect(within(widget).getByText('Sesión finalizada por inactividad. Abrí Brisa cuando quieras y empezamos de nuevo.')).toBeTruthy();
    expect(window.localStorage.getItem('landing-assistant-session:josefina')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Minimizar asistente de landing' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir asistente de landing' }));

    await waitFor(() => expect(createCount).toBe(2));
    expect(await within(screen.getByTestId('landing-assistant-widget')).findByText('Hola, soy Brisa. ¿En qué te puedo ayudar?')).toBeTruthy();
  });

  it('recorre el camino feliz de Reservar turno en LANDING_ASSISTANT sin login ni pago', async () => {
    const baseResponse = buildPublicLandingResponse();
    const response = buildPublicLandingResponse({
      services: [
        baseResponse.services[0],
        {
          ...baseResponse.services[0],
          serviceId: 'service_2',
          name: 'Barba prolija',
          category: 'Barba',
        },
      ],
      landing: {
        ...baseResponse.landing,
        booking: {
          ...baseResponse.landing.booking,
          mode: 'CALENDAR_REQUEST',
          confirmationMode: 'CALENDAR_REQUEST',
          assistantEnabled: true,
          assistantEntryUrl: 'https://wa.me/5491155554444?text=Hola%0AOrigen%3A%20LANDING_WHATSAPP',
          settings: {
            ...baseResponse.landing.booking.settings,
            publicBookingAllowAnyBarber: true,
          },
        },
        assistant: {
          ...baseResponse.landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          switch (payload.text) {
            case 'Reservar turno':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'IDLE',
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [
                    {
                      id: 'assistant-book-1',
                      direction: 'INBOUND',
                      senderType: 'CUSTOMER',
                      textBody: 'Reservar turno',
                      visualState: 'WAITING',
                      quickActions: [],
                      createdAt: '2026-07-03T10:00:01.000Z',
                    },
                    {
                      id: 'assistant-book-2',
                      direction: 'OUTBOUND',
                      senderType: 'BOT',
                      textBody: 'Perfecto, te ayudo a reservar.\n\n¿Qué servicio querés?',
                      visualState: 'RESPONDING',
                      quickActions: [
                        { id: 'service_1', label: 'Corte y lavado' },
                        { id: 'service_2', label: 'Barba prolija' },
                      ],
                      createdAt: '2026-07-03T10:00:02.000Z',
                    },
                  ],
                }),
              });
            case 'Corte y lavado':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'IDLE',
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [
                    {
                      id: 'assistant-service-1',
                      direction: 'OUTBOUND',
                      senderType: 'BOT',
                      textBody: 'Perfecto. ¿Con quién te querés atender?',
                      visualState: 'WAITING',
                      quickActions: [
                        { id: 'professional_1', label: 'Lucia Gomez', actionGroup: 'primary', actionKind: 'professional' },
                        { id: 'professional_2', label: 'Mateo Caballito', actionGroup: 'primary', actionKind: 'professional' },
                        { id: 'ANY_BARBER', label: 'Cualquier profesional', actionGroup: 'primary', actionKind: 'professional' },
                        { id: 'CHANGE_BRANCH', label: 'Cambiar sucursal', actionGroup: 'secondary', actionKind: 'navigation' },
                        { id: 'CHANGE_SERVICE', label: 'Cambiar servicio', actionGroup: 'secondary', actionKind: 'navigation' },
                        { id: 'HUMAN', label: 'Hablar con el salón', actionGroup: 'secondary', actionKind: 'handoff' },
                      ],
                      createdAt: '2026-07-03T10:00:03.000Z',
                    },
                  ],
                }),
              });
            case 'Cualquier profesional':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'IDLE',
                      lastIntent: 'BOOK',
                      booking: {
                        step: 'AWAITING_DATE',
                        branchId: 'branch_1',
                        serviceId: 'service_1',
                        anyBarber: true,
                      },
                    },
                  },
                  messages: [
                    {
                      id: 'assistant-date-1',
                      direction: 'OUTBOUND',
                      senderType: 'BOT',
                      textBody: 'Perfecto, voy a buscar el primer profesional disponible para ese servicio.\n\nElegí una fecha:\n\nServicio: Corte y lavado\nSucursal: Sucursal Principal\nProfesional: el primer profesional disponible.',
                      visualState: 'WAITING',
                      quickActions: [
                        { id: 'DATE_OPTION:2026-07-10', label: 'Hoy · jue 10 jul' },
                        { id: 'DATE_OPTION:2026-07-11', label: 'Mañana · vie 11 jul' },
                        { id: 'DATE_OPTION:2026-07-12', label: 'Pasado mañana · sáb 12 jul' },
                        { id: 'OTHER_DATE', label: 'Otra fecha' },
                        { id: 'CHANGE_SERVICE', label: 'Cambiar servicio' },
                        { id: 'CANCEL_BOOKING', label: 'Cancelar reserva' },
                        { id: 'HUMAN', label: 'Hablar con el salón' },
                      ],
                      createdAt: '2026-07-03T10:00:04.000Z',
                    },
                  ],
                }),
              });
            case 'Hoy · jue 10 jul':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'IDLE',
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [
                    {
                      id: 'assistant-slot-1',
                      direction: 'OUTBOUND',
                      senderType: 'BOT',
                      textBody: 'Estos son algunos horarios disponibles para jueves, 10 de julio:',
                      visualState: 'WAITING',
                      quickActions: [
                        { id: '2026-07-10:professional_1:10:00', label: '10:00 · Lucia Gomez' },
                        { id: '2026-07-10:professional_1:10:30', label: '10:30 · Lucia Gomez' },
                        { id: 'MORE_SLOTS', label: 'Ver más horarios' },
                        { id: 'CHANGE_DATE', label: 'Cambiar fecha' },
                        { id: 'CHANGE_SERVICE', label: 'Cambiar servicio' },
                        { id: 'HUMAN', label: 'Hablar con el salón' },
                      ],
                      createdAt: '2026-07-03T10:00:05.000Z',
                    },
                  ],
                }),
              });
            case '10:00 · Lucia Gomez':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'IDLE',
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [
                    {
                      id: 'assistant-name-1',
                      direction: 'OUTBOUND',
                      senderType: 'BOT',
                      textBody: '¿A nombre de quién dejamos la solicitud?',
                      visualState: 'ALERT',
                      quickActions: [],
                      createdAt: '2026-07-03T10:00:06.000Z',
                    },
                  ],
                }),
              });
            case 'Camila Torres':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'IDLE',
                      visitorName: 'Camila Torres',
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [
                    {
                      id: 'assistant-phone-1',
                      direction: 'OUTBOUND',
                      senderType: 'BOT',
                      textBody: 'Pasame tu WhatsApp con característica. Ej: 291 504 4843 o +54 9 291 504 4843.',
                      visualState: 'ALERT',
                      quickActions: [],
                      createdAt: '2026-07-03T10:00:07.000Z',
                    },
                  ],
                }),
              });
            case '2915044843':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'IDLE',
                      visitorName: 'Camila Torres',
                      visitorPhone: '+542915044843',
                      publicBookingRequestId: 'request_1',
                      bookingFlow: {
                        completed: true,
                        result: 'REQUEST',
                      },
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [
                    {
                      id: 'assistant-success-1',
                      direction: 'OUTBOUND',
                      senderType: 'BOT',
                      textBody: '¡Listo! Tu solicitud fue enviada al salón. Te avisarán cuando la confirmen.',
                      visualState: 'SUCCESS',
                      quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
                      createdAt: '2026-07-03T10:00:08.000Z',
                    },
                  ],
                }),
              });
            case 'hola':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'IDLE',
                      visitorName: 'Camila Torres',
                      visitorPhone: '+542915044843',
                      publicBookingRequestId: 'request_1',
                      bookingFlow: {
                        completed: true,
                        result: 'REQUEST',
                      },
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [
                    {
                      id: 'assistant-success-repeat-1',
                      direction: 'OUTBOUND',
                      senderType: 'SYSTEM',
                      textBody: 'Tu solicitud ya fue enviada al salón.',
                      visualState: 'SUCCESS',
                      quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
                      createdAt: '2026-07-03T10:00:09.000Z',
                    },
                  ],
                }),
              });
            default:
              return undefined;
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    expect(within(widget).getAllByText('Hola, soy Brisa. ¿En qué te puedo ayudar?').length).toBeGreaterThan(0);
    expect(within(widget).getByRole('button', { name: 'Reservar turno' })).toBeTruthy();

    fireEvent.click(within(widget).getByRole('button', { name: 'Reservar turno' }));
    expect(await within(widget).findByText(/Perfecto, te ayudo a reservar/i)).toBeTruthy();
    expectAssistantVisualState('RESPONDING');
    fireEvent.click(within(widget).getByRole('button', { name: 'Corte y lavado' }));
    expect(await within(widget).findByText('Perfecto. ¿Con quién te querés atender?')).toBeTruthy();
    const professionalButton = within(widget).getByRole('button', { name: 'Lucia Gomez' });
    const anyProfessionalButton = within(widget).getByRole('button', { name: 'Cualquier profesional' });
    const changeBranchButton = within(widget).getByRole('button', { name: 'Cambiar sucursal' });
    const changeServiceButton = within(widget).getByRole('button', { name: 'Cambiar servicio' });
    const handoffButton = within(widget).getByRole('button', { name: 'Hablar con el salón' });
    expect(professionalButton.getAttribute('data-action-group')).toBe('primary');
    expect(professionalButton.getAttribute('data-action-kind')).toBe('professional');
    expect(anyProfessionalButton.getAttribute('data-action-group')).toBe('primary');
    expect(changeBranchButton.getAttribute('data-action-group')).toBe('secondary');
    expect(changeServiceButton.getAttribute('data-action-group')).toBe('secondary');
    expect(handoffButton.getAttribute('data-action-group')).toBe('secondary');
    expect(within(widget).queryByRole('button', { name: 'Cancelar reserva' })).toBeNull();
    expectAssistantVisualState('WAITING');
    fireEvent.click(anyProfessionalButton);
    expect(await within(widget).findByText(/Perfecto, voy a buscar el primer profesional disponible para ese servicio\./i)).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Hoy · jue 10 jul' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Mañana · vie 11 jul' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Pasado mañana · sáb 12 jul' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Otra fecha' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Cambiar servicio' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Cancelar reserva' })).toBeTruthy();
    expect(within(widget).queryByRole('button', { name: 'Reservar turno' })).toBeNull();
    expectAssistantVisualState('WAITING');

    fireEvent.click(within(widget).getByRole('button', { name: 'Hoy · jue 10 jul' }));
    expect(await within(widget).findByText(/Estos son algunos horarios disponibles para/i)).toBeTruthy();
    expect(within(widget).getByRole('button', { name: '10:00 · Lucia Gomez' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: '10:30 · Lucia Gomez' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Ver más horarios' })).toBeTruthy();
    expect(within(widget).queryByRole('button', { name: 'Reservar turno' })).toBeNull();
    expectAssistantVisualState('WAITING');

    fireEvent.click(within(widget).getByRole('button', { name: '10:00 · Lucia Gomez' }));
    expect(await within(widget).findByText('¿A nombre de quién dejamos la solicitud?')).toBeTruthy();

    fireEvent.change(within(widget).getByPlaceholderText('Escribí tu mensaje...'), { target: { value: 'Camila Torres' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));
    expect(await within(widget).findByText('Pasame tu WhatsApp con característica. Ej: 291 504 4843 o +54 9 291 504 4843.')).toBeTruthy();

    fireEvent.change(within(widget).getByPlaceholderText('Escribí tu mensaje...'), { target: { value: '2915044843' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));

    expect(await within(widget).findByText('¡Listo! Tu solicitud fue enviada al salón. Te avisarán cuando la confirmen.')).toBeTruthy();
    expectAssistantVisualState('SUCCESS');
    expect(apiPostMock).toHaveBeenCalledWith('/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages', {
      sessionToken: 'session-token-1',
      text: '2915044843',
    });
    fireEvent.change(within(widget).getByPlaceholderText('Escribí tu mensaje...'), { target: { value: 'hola' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));
    expect(await within(widget).findByText('Tu solicitud ya fue enviada al salón.')).toBeTruthy();
    expect(within(widget).queryByText(/¿Qué servicio querés\?/i)).toBeNull();
    expectAssistantVisualState('SUCCESS');
    expect(apiPostMock.mock.calls.some(([url]) => String(url).includes('booking-requests'))).toBe(false);
    expect(openMock).not.toHaveBeenCalled();
    expect(screen.queryByText(/Mercado Pago/i)).toBeNull();
    expect(screen.queryByText(/pagar/i)).toBeNull();
    expect(screen.queryByText(/turno confirmado/i)).toBeNull();
    expect(screen.queryByRole('link', { name: /iniciar sesión/i })).toBeNull();
  });

  it('muestra el mensaje funcional del backend si el teléfono es inválido y mantiene el input activo', async () => {
    const baseResponse = buildPublicLandingResponse();
    const response = buildPublicLandingResponse({
      services: [
        {
          id: 'service_1',
          name: 'Corte y lavado',
          category: 'Cabello',
        },
      ],
      landing: {
        ...baseResponse.landing,
        booking: {
          ...baseResponse.landing.booking,
          mode: 'CALENDAR_REQUEST',
          confirmationMode: 'CALENDAR_REQUEST',
          assistantEnabled: true,
          settings: {
            ...baseResponse.landing.booking.settings,
            publicBookingAllowAnyBarber: true,
          },
        },
        assistant: {
          ...baseResponse.landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          switch (payload.text) {
            case 'Reservar turno':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-booking-start',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Perfecto, te ayudo a reservar.\n\n¿Qué servicio querés?',
                    visualState: 'RESPONDING',
                    quickActions: [{ id: 'service_1', label: 'Corte y lavado' }],
                    createdAt: '2026-07-03T10:20:00.000Z',
                  }],
                }),
              });
            case 'Corte y lavado':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-booking-professional',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Perfecto. ¿Con quién te querés atender?',
                    visualState: 'WAITING',
                    quickActions: [
                      { id: 'ANY_BARBER', label: 'Cualquier profesional', actionGroup: 'primary', actionKind: 'professional' },
                    ],
                    createdAt: '2026-07-03T10:20:01.000Z',
                  }],
                }),
              });
            case 'Cualquier profesional':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-booking-date',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Elegí una fecha:',
                    visualState: 'WAITING',
                    quickActions: [
                      { id: 'DATE_OPTION:2026-07-10', label: 'Hoy · jue 10 jul' },
                    ],
                    createdAt: '2026-07-03T10:20:02.000Z',
                  }],
                }),
              });
            case 'Hoy · jue 10 jul':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-booking-slot',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Estos son algunos horarios disponibles para jueves, 10 de julio:',
                    visualState: 'WAITING',
                    quickActions: [{ id: '2026-07-10:professional_1:10:00', label: '10:00 · Lucia Gomez' }],
                    createdAt: '2026-07-03T10:20:03.000Z',
                  }],
                }),
              });
            case '10:00 · Lucia Gomez':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-booking-name',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: '¿A nombre de quién dejamos la solicitud?',
                    visualState: 'ALERT',
                    quickActions: [],
                    createdAt: '2026-07-03T10:20:04.000Z',
                  }],
                }),
              });
            case '123':
              return Promise.reject({
                response: {
                  status: 400,
                  data: {
                    message: 'No pude reconocer ese teléfono. Probá con característica, por ejemplo: 291 504 4843.',
                  },
                },
              });
            default:
              return undefined;
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    fireEvent.click(within(widget).getByRole('button', { name: 'Reservar turno' }));
    fireEvent.click(await within(widget).findByRole('button', { name: 'Corte y lavado' }));
    fireEvent.click(await within(widget).findByRole('button', { name: 'Cualquier profesional' }));
    fireEvent.click(await within(widget).findByRole('button', { name: 'Hoy · jue 10 jul' }));
    fireEvent.click(await within(widget).findByRole('button', { name: '10:00 · Lucia Gomez' }));
    expect(await within(widget).findByText('¿A nombre de quién dejamos la solicitud?')).toBeTruthy();

    const input = within(widget).getByPlaceholderText('Escribí tu mensaje...') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '123' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));

    expect(await within(widget).findByText('No pude reconocer ese teléfono. Probá con característica, por ejemplo: 291 504 4843.')).toBeTruthy();
    expect(within(widget).queryByText('No pudimos enviar tu mensaje. Intentá nuevamente.')).toBeNull();
    expect((within(widget).getByPlaceholderText('Escribí tu mensaje...') as HTMLTextAreaElement).value).toBe('123');
  });

  it('confirma un turno en LANDING_ASSISTANT cuando la landing usa CALENDAR_AUTO', async () => {
    const baseResponse = buildPublicLandingResponse();
    const response = buildPublicLandingResponse({
      landing: {
        ...baseResponse.landing,
        booking: {
          ...baseResponse.landing.booking,
          mode: 'CALENDAR_AUTO',
          confirmationMode: 'CALENDAR_AUTO',
          assistantEnabled: true,
        },
        assistant: {
          ...baseResponse.landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          switch (payload.text) {
            case 'Reservar turno':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-auto-book-1',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Perfecto, te ayudo a reservar.\n\n¿Qué servicio querés?',
                    visualState: 'RESPONDING',
                    quickActions: [{ id: 'service_1', label: 'Corte y lavado' }],
                    createdAt: '2026-07-03T10:20:00.000Z',
                  }],
                }),
              });
            case 'Corte y lavado':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-auto-book-2',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Perfecto. ¿Con quién te querés atender?',
                    visualState: 'WAITING',
                    quickActions: [
                      { id: 'ANY_BARBER', label: 'Cualquier profesional', actionGroup: 'primary', actionKind: 'professional' },
                      { id: 'professional_1', label: 'Lucia Gomez' },
                    ],
                    createdAt: '2026-07-03T10:20:01.000Z',
                  }],
                }),
              });
            case 'Cualquier profesional':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-auto-book-3',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Elegí una fecha:',
                    visualState: 'WAITING',
                    quickActions: [
                      { id: 'DATE_OPTION:2026-07-10', label: 'Hoy · jue 10 jul' },
                      { id: 'DATE_OPTION:2026-07-11', label: 'Mañana · vie 11 jul' },
                      { id: 'DATE_OPTION:2026-07-12', label: 'Pasado mañana · sáb 12 jul' },
                      { id: 'OTHER_DATE', label: 'Otra fecha' },
                    ],
                    createdAt: '2026-07-03T10:20:02.000Z',
                  }],
                }),
              });
            case 'Hoy · jue 10 jul':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-auto-book-4',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Estos son algunos horarios disponibles para jueves, 10 de julio:',
                    visualState: 'WAITING',
                    quickActions: [{ id: '2026-07-10:professional_1:10:00', label: '10:00 · Lucia Gomez' }],
                    createdAt: '2026-07-03T10:20:03.000Z',
                  }],
                }),
              });
            case '10:00 · Lucia Gomez':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-auto-book-5',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: '¿A nombre de quién dejamos el turno?',
                    visualState: 'ALERT',
                    quickActions: [],
                    createdAt: '2026-07-03T10:20:04.000Z',
                  }],
                }),
              });
            case 'Camila Torres':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'IDLE',
                      visitorName: 'Camila Torres',
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [{
                    id: 'assistant-auto-book-6',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Pasame tu WhatsApp con característica. Ej: 291 504 4843 o +54 9 291 504 4843.',
                    visualState: 'ALERT',
                    quickActions: [],
                    createdAt: '2026-07-03T10:20:05.000Z',
                  }],
                }),
              });
            case '291 504 4843':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'IDLE',
                      visitorName: 'Camila Torres',
                      visitorPhone: '+542915044843',
                      publicTurnoId: 'turno_1',
                      bookingFlow: {
                        completed: true,
                        result: 'BOOKING',
                      },
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [{
                    id: 'assistant-auto-book-7',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: '¡Listo! Tu turno quedó confirmado.',
                    visualState: 'SUCCESS',
                    quickActions: [],
                    createdAt: '2026-07-03T10:20:06.000Z',
                  }],
                }),
              });
            case 'hola':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'IDLE',
                      visitorName: 'Camila Torres',
                      visitorPhone: '+542915044843',
                      publicTurnoId: 'turno_1',
                      bookingFlow: {
                        completed: true,
                        result: 'BOOKING',
                      },
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [{
                    id: 'assistant-auto-book-8',
                    direction: 'OUTBOUND',
                    senderType: 'SYSTEM',
                    textBody: 'Tu turno ya está confirmado.',
                    visualState: 'SUCCESS',
                    quickActions: [{ id: 'OPEN_BOOKING_PATH', label: 'Ver opciones de cambio' }],
                    createdAt: '2026-07-03T10:20:07.000Z',
                  }],
                }),
              });
            default:
              return undefined;
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    fireEvent.click(within(widget).getByRole('button', { name: 'Reservar turno' }));
    expect(await within(widget).findByText(/Perfecto, te ayudo a reservar/i)).toBeTruthy();
    fireEvent.click(within(widget).getByRole('button', { name: 'Corte y lavado' }));
    expect(await within(widget).findByText('Perfecto. ¿Con quién te querés atender?')).toBeTruthy();
    fireEvent.click(within(widget).getByRole('button', { name: 'Cualquier profesional' }));
    expect(await within(widget).findByText('Elegí una fecha:')).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Hoy · jue 10 jul' })).toBeTruthy();
    fireEvent.click(within(widget).getByRole('button', { name: 'Hoy · jue 10 jul' }));
    expect(await within(widget).findByText(/Estos son algunos horarios disponibles para/i)).toBeTruthy();
    fireEvent.click(within(widget).getByRole('button', { name: '10:00 · Lucia Gomez' }));
    expect(await within(widget).findByText('¿A nombre de quién dejamos el turno?')).toBeTruthy();
    fireEvent.change(within(widget).getByPlaceholderText('Escribí tu mensaje...'), { target: { value: 'Camila Torres' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));
    expect(await within(widget).findByText('Pasame tu WhatsApp con característica. Ej: 291 504 4843 o +54 9 291 504 4843.')).toBeTruthy();
    fireEvent.change(within(widget).getByPlaceholderText('Escribí tu mensaje...'), { target: { value: '291 504 4843' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));
    expect(await within(widget).findByText('¡Listo! Tu turno quedó confirmado.')).toBeTruthy();
    expectAssistantVisualState('SUCCESS');
    fireEvent.change(within(widget).getByPlaceholderText('Escribí tu mensaje...'), { target: { value: 'hola' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));
    expect(await within(widget).findByText('Tu turno ya está confirmado.')).toBeTruthy();
    expect(within(widget).queryByText(/¿Qué servicio querés\?/i)).toBeNull();
    expectAssistantVisualState('SUCCESS');
    expect(within(widget).queryByRole('button', { name: 'Abrir WhatsApp' })).toBeNull();
  });

  it('muestra sin disponibilidad con acciones para cambiar fecha o pedir handoff humano', async () => {
    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          switch (payload.text) {
            case 'Reservar turno':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-book-start',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                      textBody: 'Perfecto, te ayudo a reservar.\n\n¿Qué servicio querés?',
                    visualState: 'RESPONDING',
                    quickActions: [{ id: 'service_1', label: 'Corte y lavado' }],
                    createdAt: '2026-07-03T10:10:00.000Z',
                  }],
                }),
              });
            case 'Corte y lavado':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-date-start',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: '¿Qué día te gustaría?',
                    visualState: 'WAITING',
                    quickActions: [{ id: 'professional_1', label: 'Lucia Gomez' }],
                    createdAt: '2026-07-03T10:10:01.000Z',
                  }],
                }),
              });
            case 'Lucia Gomez':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [{
                    id: 'assistant-date-ask',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: '¿Qué día te gustaría?',
                    visualState: 'WAITING',
                    quickActions: [{ id: 'DATE_2026_07_11', label: '2026-07-11' }],
                    createdAt: '2026-07-03T10:10:02.000Z',
                  }],
                }),
              });
            case '2026-07-11':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [{
                    id: 'assistant-no-slots',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'No encontré horarios disponibles para esa fecha.\n\nPodés probar otra fecha o pedir hablar con el salón.',
                    visualState: 'PROBLEM',
                    quickActions: [
                      { id: 'CHANGE_DATE', label: 'Cambiar fecha' },
                      { id: 'HUMAN', label: 'Hablar con el salón' },
                    ],
                    createdAt: '2026-07-03T10:10:03.000Z',
                  }],
                }),
              });
            case 'Cambiar fecha':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      lastIntent: 'BOOK',
                    },
                  },
                  messages: [{
                    id: 'assistant-change-date',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: '¿Qué día te gustaría?',
                    visualState: 'WAITING',
                    quickActions: [
                      { id: 'DATE_2026_07_12', label: '2026-07-12' },
                      { id: 'HUMAN', label: 'Hablar con el salón' },
                    ],
                    createdAt: '2026-07-03T10:10:04.000Z',
                  }],
                }),
              });
            case 'Hablar con el salón':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  conversation: {
                    metadata: {
                      state: 'AWAITING_NAME',
                      lastIntent: 'HUMAN',
                    },
                  },
                  messages: [{
                    id: 'assistant-human-prompt',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Perfecto, te derivo con el salón. Antes decime tu nombre para que puedan responderte por acá.',
                    visualState: 'ALERT',
                    quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
                    createdAt: '2026-07-03T10:10:05.000Z',
                  }],
                }),
              });
            default:
              return undefined;
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    fireEvent.click(within(widget).getByRole('button', { name: 'Reservar turno' }));
    fireEvent.click(await within(widget).findByRole('button', { name: 'Corte y lavado' }));
    fireEvent.click(await within(widget).findByRole('button', { name: 'Lucia Gomez' }));
    fireEvent.click(await within(widget).findByRole('button', { name: '2026-07-11' }));

    expect(await within(widget).findByText(/No encontré horarios disponibles para esa fecha/i)).toBeTruthy();
    expect(within(widget).getByText(/Podés probar otra fecha o pedir hablar con el salón/i)).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Cambiar fecha' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Hablar con el salón' })).toBeTruthy();
    expectAssistantVisualState('PROBLEM');

    fireEvent.click(within(widget).getByRole('button', { name: 'Cambiar fecha' }));
    expect(await within(widget).findByText('¿Qué día te gustaría?')).toBeTruthy();
    expectAssistantVisualState('WAITING');

    fireEvent.click(within(widget).getByRole('button', { name: 'Hablar con el salón' }));
    expect(await within(widget).findByText('Perfecto, te derivo con el salón. Antes decime tu nombre para que puedan responderte por acá.')).toBeTruthy();
  });

  it('permite cambiar fecha sin reiniciar servicio ni profesional y vuelve a consultar disponibilidad', async () => {
    const response = buildPublicLandingResponse({
      landing: {
        ...buildPublicLandingResponse().landing,
        assistant: {
          ...buildPublicLandingResponse().landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          switch (payload.text) {
            case 'Reservar turno':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-booking-start',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                      textBody: 'Perfecto, te ayudo a reservar.\n\n¿Qué servicio querés?',
                    visualState: 'RESPONDING',
                    quickActions: [{ id: 'service_1', label: 'Corte y lavado' }],
                    createdAt: '2026-07-03T10:20:00.000Z',
                  }],
                }),
              });
            case 'Corte y lavado':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-date-select',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Perfecto, ese servicio lo atiende Lucia Gomez.\n\n¿Qué día te gustaría?\n\nServicio: Corte y lavado\nSucursal: Sucursal Principal\nProfesional: Lucia Gomez.',
                    visualState: 'WAITING',
                    quickActions: [],
                    createdAt: '2026-07-03T10:20:01.000Z',
                  }],
                }),
              });
            case '2026-07-12':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-slot-select',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Estos horarios están disponibles:',
                    visualState: 'WAITING',
                    quickActions: [
                      { id: '2026-07-12:professional_1:10:00', label: '10:00 con Lucia Gomez' },
                      { id: 'CHANGE_DATE', label: 'Cambiar fecha' },
                    ],
                    createdAt: '2026-07-03T10:20:03.000Z',
                  }],
                }),
              });
            case 'Cambiar fecha':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-date-reset',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: '¿Qué día te gustaría?',
                    visualState: 'WAITING',
                    quickActions: [],
                    createdAt: '2026-07-03T10:20:04.000Z',
                  }],
                }),
              });
            case '2026-07-13':
              return Promise.resolve({
                data: buildAssistantConversationPayload(response, {
                  messages: [{
                    id: 'assistant-slot-select-2',
                    direction: 'OUTBOUND',
                    senderType: 'BOT',
                    textBody: 'Estos horarios están disponibles:',
                    visualState: 'WAITING',
                    quickActions: [
                      { id: '2026-07-13:professional_1:11:00', label: '11:00 con Lucia Gomez' },
                      { id: 'CHANGE_DATE', label: 'Cambiar fecha' },
                    ],
                    createdAt: '2026-07-03T10:20:05.000Z',
                  }],
                }),
              });
            default:
              return undefined;
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    fireEvent.click(within(widget).getByRole('button', { name: 'Reservar turno' }));
    fireEvent.click(await within(widget).findByRole('button', { name: 'Corte y lavado' }));
    expect(await within(widget).findByText(/Perfecto, ese servicio lo atiende Lucia Gomez\./i)).toBeTruthy();
    expect(await within(widget).findByText(/Servicio: Corte y lavado/i)).toBeTruthy();
    expect(within(widget).getByText(/Profesional: Lucia Gomez/i)).toBeTruthy();

    fireEvent.change(within(widget).getByPlaceholderText('Escribí tu mensaje...'), { target: { value: '2026-07-12' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));
    expect(await within(widget).findByRole('button', { name: 'Cambiar fecha' })).toBeTruthy();

    fireEvent.click(within(widget).getByRole('button', { name: 'Cambiar fecha' }));
    expect(await within(widget).findByText('¿Qué día te gustaría?')).toBeTruthy();
    expect(within(widget).queryByText('¡Listo! Tu solicitud fue enviada al salón. Te avisarán cuando la confirmen.')).toBeNull();

    fireEvent.change(within(widget).getByPlaceholderText('Escribí tu mensaje...'), { target: { value: '2026-07-13' } });
    fireEvent.click(within(widget).getByRole('button', { name: 'Enviar mensaje al asistente' }));
    expect(await within(widget).findByRole('button', { name: '11:00 con Lucia Gomez' })).toBeTruthy();

    const sentTexts = apiPostMock.mock.calls
      .filter(([url]) => url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages')
      .map(([, payload]) => (payload as { text: string }).text);
    expect(sentTexts).toContain('2026-07-12');
    expect(sentTexts).toContain('2026-07-13');
    expect(sentTexts).not.toContain('10:00 con Lucia Gomez');
  });

  it('en bookingMode WHATSAPP no crea solicitud y ofrece hablar con el salón o abrir WhatsApp', async () => {
    const baseResponse = buildPublicLandingResponse();
    const response = buildPublicLandingResponse({
      landing: {
        ...baseResponse.landing,
        booking: {
          ...baseResponse.landing.booking,
          mode: 'WHATSAPP',
          confirmationMode: 'CALENDAR_REQUEST',
          assistantEnabled: true,
          assistantEntryUrl: 'https://wa.me/5491155554444?text=Hola%0AOrigen%3A%20LANDING_WHATSAPP',
          whatsapp: '+54 9 11 5555-4444',
        },
        assistant: {
          ...baseResponse.landing.assistant,
          enabled: true,
        },
      },
    });

    renderPublicLanding(response, {
      onPost: (url, body) => {
        if (url === '/public/landing/by-slug/josefina/assistant/conversations/conversation-1/messages') {
          const payload = body as { text?: string };
          if (payload.text === 'Reservar turno') {
            return Promise.resolve({
              data: buildAssistantConversationPayload(response, {
                messages: [{
                  id: 'assistant-whatsapp-mode',
                  direction: 'OUTBOUND',
                  senderType: 'BOT',
                  textBody: 'Este salón gestiona los turnos por WhatsApp o atención directa.',
                  visualState: 'RESPONDING',
                  quickActions: [
                    { id: 'OPEN_WHATSAPP', label: 'Abrir WhatsApp' },
                    { id: 'HUMAN', label: 'Hablar con el salón' },
                  ],
                  createdAt: '2026-07-03T10:30:00.000Z',
                }],
              }),
            });
          }

          if (payload.text === 'Hablar con el salón') {
            return Promise.resolve({
              data: buildAssistantConversationPayload(response, {
                conversation: {
                  metadata: {
                    state: 'AWAITING_NAME',
                    lastIntent: 'HUMAN',
                  },
                },
                messages: [{
                  id: 'assistant-human-handoff',
                  direction: 'OUTBOUND',
                  senderType: 'BOT',
                  textBody: 'Perfecto, te derivo con el salón. Antes decime tu nombre para que puedan responderte por acá.',
                  visualState: 'ALERT',
                  quickActions: [{ id: 'HUMAN', label: 'Hablar con el salón' }],
                  createdAt: '2026-07-03T10:30:01.000Z',
                }],
              }),
            });
          }
        }

        return undefined;
      },
    });

    const widget = await openAssistantWidget();
    fireEvent.click(within(widget).getByRole('button', { name: 'Reservar turno' }));

    expect(await within(widget).findByText('Este salón gestiona los turnos por WhatsApp o atención directa.')).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Abrir WhatsApp' })).toBeTruthy();
    expect(within(widget).getByRole('button', { name: 'Hablar con el salón' })).toBeTruthy();
    expect(apiPostMock.mock.calls.some(([url]) => String(url).includes('booking-requests'))).toBe(false);

    fireEvent.click(within(widget).getByRole('button', { name: 'Abrir WhatsApp' }));
    expect(openMock).toHaveBeenCalledTimes(1);

    fireEvent.click(within(widget).getByRole('button', { name: 'Hablar con el salón' }));
    expect(await within(widget).findByText('Perfecto, te derivo con el salón. Antes decime tu nombre para que puedan responderte por acá.')).toBeTruthy();
    expect(apiPostMock.mock.calls.some(([url]) => String(url).includes('booking-requests'))).toBe(false);
    expect(within(widget).queryByText('¡Listo! Tu solicitud fue enviada al salón. Te avisarán cuando la confirmen.')).toBeNull();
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