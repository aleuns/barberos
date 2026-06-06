import { describe, expect, it } from 'vitest';
import { resolvePublicLandingBadge } from './PublicLandingPage';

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
});