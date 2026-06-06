import { describe, expect, it } from 'vitest';
import { resolvePublicBookingHeader, resolvePublicLandingBadge } from './PublicLandingPage';

describe('PublicLandingPage', () => {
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
});