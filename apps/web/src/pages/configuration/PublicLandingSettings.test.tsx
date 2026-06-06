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
      bookingMode: 'WHATSAPP',
      bookingConfirmationMode: 'CALENDAR_REQUEST',
      bookingWhatsappDestination: 'ASSISTED',
      bookingWhatsapp: '',
      bookingWhatsappText: '',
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
    bannerPreviewUrl: null,
    galleryPreviewUrls: ['', '', ''],
    setLandingForm: vi.fn(),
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

  it('separa la confirmación de reserva del uso de WhatsApp y elimina los labels viejos', () => {
    render(
      <MemoryRouter>
        <PublicLandingSettings {...buildProps()} />
      </MemoryRouter>,
    );

    expect(screen.getAllByText('¿Cómo querés confirmar las reservas?').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Confirmación automática').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Solicitud para aprobar').length).toBeGreaterThan(0);
    expect(screen.getAllByText('¿Querés usar WhatsApp al finalizar?').length).toBeGreaterThan(0);
    expect(screen.getAllByText('No usar WhatsApp').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Abrir WhatsApp al finalizar').length).toBeGreaterThan(0);
    expect(screen.getAllByText('¿A qué WhatsApp escriben?').length).toBeGreaterThan(0);
    expect(screen.getAllByText('WhatsApp de mi negocio').length).toBeGreaterThan(0);
    expect(screen.getAllByText('WhatsApp asistido por BarberOS').length).toBeGreaterThan(0);
    expect(screen.queryByText('Próximamente')).toBeNull();
    expect(screen.queryByText('Calendar Auto')).toBeNull();
    expect(screen.queryByText('Calendar Request')).toBeNull();
    const assistedRadios = screen.getAllByRole('radio', { name: /WhatsApp asistido por BarberOS/i });
    expect(assistedRadios.length).toBeGreaterThan(0);
    expect(assistedRadios.some((radio) => !(radio as HTMLInputElement).disabled)).toBe(true);
  });
});