// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { PublicLandingSettings } from './PublicLandingSettings';

vi.mock('../../components/ImageUploadCard', () => ({
  ImageUploadCard: () => <div>Image upload</div>,
}));

vi.mock('../../lib/api', () => ({
  resolveAssetUrl: (value: string | null | undefined) => value ?? '',
}));

function buildProps(overrides?: Partial<ComponentProps<typeof PublicLandingSettings>>): ComponentProps<typeof PublicLandingSettings> {
  return {
    canConfigureLanding: true,
    canConfigurePublicBooking: true,
    accessSource: null,
    activeOverlayDisplayName: null,
    landingBlockedDescription: 'La landing pública depende de las features efectivas de la cuenta.',
    canSeedLandingDemo: false,
    loadingLanding: false,
    savingLanding: false,
    seedingLandingDemo: false,
    savingBannerImage: false,
    savingGalleryImageIndex: null,
    canPreviewLanding: false,
    landingPreviewUrl: null,
    landingLinkMessage: null,
    landingSlugValidation: { ok: true },
    landingForm: {
      landingEnabled: true,
      bookingEnabled: true,
      bookingMode: 'CALENDAR_REQUEST',
      bookingConfirmationMode: 'CALENDAR_REQUEST',
      bookingWhatsappDestination: 'BUSINESS',
      bookingWhatsapp: '',
      bookingWhatsappText: '',
      whatsappAssistantEnabled: false,
      landingAssistantEnabled: false,
      showAboutSection: true,
      showPrices: true,
      showBarbers: true,
      showServices: true,
      showGallery: true,
      showAddress: true,
      showBookingButton: true,
      showWhatsappButton: true,
      landingSlug: 'moreno',
      landingTitle: 'Moreno',
      landingSubtitle: '',
      landingBannerImageUrl: '',
      landingBannerPhrase: '',
      landingAboutEyebrow: 'Sobre la barbería',
      landingAboutTitle: 'Una presencia pública pensada para vender la experiencia',
      landingAboutText: '',
      landingAboutMarca: '',
      landingAboutEquipo: '',
      landingAboutTurnos: '',
      landingPrimaryColor: '#9a5a2b',
      landingWhatsapp: '',
      landingInstagram: '',
      landingFacebook: '',
      landingTiktok: '',
      landingWebsite: '',
      landingEmail: '',
      landingPhone: '',
      landingAddress: '',
      landingCity: '',
      landingProvince: '',
      galleryItems: [
        { imageUrl: '', title: '', subtitle: '' },
        { imageUrl: '', title: '', subtitle: '' },
        { imageUrl: '', title: '', subtitle: '' },
      ],
    },
    landingAssistantMetrics: {
      range: 'today',
      conversationsStarted: 2,
      bookingRequestsCreated: 1,
      appointmentsConfirmed: 0,
      handoffsRequested: 0,
      noAvailabilityCount: 0,
      botResolvedCount: 1,
      lastActivityAt: '2026-07-03T10:42:00.000Z',
      dailySeries: [],
    },
    bookingManagementChannel: 'ACCOUNT_WHATSAPP',
    ownerWhatsAppChannelStatus: {
      connected: true,
      statusLabel: 'Conectado',
      displayPhoneNumber: '+54 9 11 5555-4444',
    },
    bannerPreviewUrl: null,
    galleryPreviewUrls: ['', '', ''],
    setLandingForm: vi.fn(),
    setBookingManagementChannel: vi.fn(),
    onSaveLanding: vi.fn(async () => {}),
    onSeedLandingDemo: vi.fn(async () => {}),
    onCopyLandingLink: vi.fn(async () => {}),
    onUploadBannerImage: vi.fn(async () => {}),
    onRemoveBannerImage: vi.fn(async () => {}),
    onUploadGalleryImage: vi.fn(async () => {}),
    onRemoveGalleryImage: vi.fn(async () => {}),
    ...overrides,
  };
}

describe('PublicLandingSettings', () => {
  it('no bloquea la landing cuando canConfigureLanding=true', () => {
    render(
      <MemoryRouter>
        <PublicLandingSettings {...buildProps()} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Presencia pública por cuenta' })).toBeTruthy();
    expect(screen.queryByText('Tu acceso efectivo actual no habilita una landing propia')).toBeNull();
  });

  it('muestra mensaje de beneficio activo cuando el acceso viene de ACCESS_OVERLAY', () => {
    render(
      <MemoryRouter>
        <PublicLandingSettings
          {...buildProps({
            accessSource: 'ACCESS_OVERLAY',
            activeOverlayDisplayName: 'Acceso Free a Multisucursal',
          })}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Función habilitada por beneficio activo: Acceso Free a Multisucursal.')).toBeTruthy();
    expect(screen.queryByText('Tu acceso efectivo actual no habilita una landing propia')).toBeNull();
  });

  it('bloquea la landing cuando no hay feature efectiva y evita copy contradictorio', () => {
    render(
      <MemoryRouter>
        <PublicLandingSettings
          {...buildProps({
            canConfigureLanding: false,
            landingBlockedDescription: 'La landing pública depende de las features efectivas de la cuenta. Revisá el plan y los beneficios activos para esta cuenta.',
          })}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Tu acceso efectivo actual no habilita una landing propia')).toBeTruthy();
    expect(screen.getByText('La landing pública depende de las features efectivas de la cuenta. Revisá el plan y los beneficios activos para esta cuenta.')).toBeTruthy();
    expect(screen.queryByText('Disponible en Profesional y Multi Sucursal')).toBeNull();
  });

  it('muestra el canal de gestión simple y elimina los labels viejos', () => {
    render(
      <MemoryRouter>
        <PublicLandingSettings {...buildProps()} />
      </MemoryRouter>,
    );

    expect(screen.getAllByText('¿Cómo querés confirmar los turnos?').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Reserva confirmada automáticamente').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Reserva pendiente de confirmación').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Canal de gestión de turnos').length).toBeGreaterThan(0);
    expect(screen.getAllByText('WhatsApp del salón').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Correo electrónico').length).toBeGreaterThan(0);
    expect(screen.getAllByText('BarberOS no usa su WhatsApp institucional para hablar con los clientes finales del salón.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Configurado por BarberOS.').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Última actividad:/i).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Ver reportes del asistente' })[0]?.getAttribute('href')).toContain('/app/reportes?module=assistant');
    expect(screen.queryByText('Abrir WhatsApp al finalizar')).toBeNull();
    expect(screen.queryByText('No usar WhatsApp')).toBeNull();
    expect(screen.queryByText('WhatsApp asistido por BarberOS')).toBeNull();
    expect(screen.queryByText('WhatsApp de mi negocio')).toBeNull();
    expect(screen.queryByText('Número de WhatsApp del negocio')).toBeNull();
  });

  it('deshabilita WhatsApp del salón cuando el canal ACCOUNT no está conectado', () => {
    render(
      <MemoryRouter>
        <PublicLandingSettings
          {...buildProps({
            bookingManagementChannel: 'EMAIL',
            ownerWhatsAppChannelStatus: {
              connected: false,
              statusLabel: 'No conectado',
              displayPhoneNumber: null,
            },
          })}
        />
      </MemoryRouter>,
    );

    const whatsappRadios = screen.getAllByRole('radio', { name: /WhatsApp del salón/i });
    expect(whatsappRadios.some((radio) => (radio as HTMLInputElement).disabled)).toBe(true);
    expect(screen.getByText('Conectar WhatsApp del salón')).toBeTruthy();
  });

  it('mantiene configuración simple del asistente sin campos visuales globales del owner', () => {
    render(
      <MemoryRouter>
        <PublicLandingSettings
          {...buildProps({
            landingAssistantMetrics: {
              range: 'today',
              conversationsStarted: 0,
              bookingRequestsCreated: 0,
              appointmentsConfirmed: 0,
              handoffsRequested: 0,
              noAvailabilityCount: 0,
              botResolvedCount: 0,
              lastActivityAt: null,
              dailySeries: [],
            },
          })}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Todavía no hay actividad del asistente.')).toBeTruthy();
    expect(screen.queryByText(/gif/i)).toBeNull();
    expect(screen.queryByText(/mascota/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Subir' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Quitar' })).toBeNull();
  });
});