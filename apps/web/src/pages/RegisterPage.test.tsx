import { describe, expect, it } from 'vitest';
import { resolveRegisterEntry } from '@barberos/shared';
import { buildRegisterAttribution, resolvePostRegisterDestination } from './RegisterPage';

describe('resolvePostRegisterDestination', () => {
  it('usa accessDecision para enviar al onboarding cuando puede acceder aunque la suscripcion legacy diga lo contrario', () => {
    expect(resolvePostRegisterDestination({
      accessDecision: {
        canAccessDashboard: true,
        redirectTo: '/payment/suspended',
      },
      subscription: {
        status: 'SUSPENDED',
        provider: 'MANUAL',
      },
    })).toEqual({
      to: '/app/onboarding',
      replace: false,
    });
  });

  it('respeta redirectTo de accessDecision cuando esta presente', () => {
    expect(resolvePostRegisterDestination({
      accessDecision: {
        canAccessDashboard: false,
        redirectTo: '/payment/suspended',
      },
      subscription: {
        status: 'ACTIVE',
        provider: 'MANUAL',
      },
    })).toEqual({
      to: '/payment/suspended',
      replace: true,
    });
  });

  it('no decide por subscription.status si accessDecision existe', () => {
    expect(resolvePostRegisterDestination({
      accessDecision: {
        canAccessDashboard: false,
        redirectTo: '/payment/pending',
      },
      subscription: {
        status: 'PENDING_ACTIVATION',
        provider: 'MERCADO_PAGO',
      },
    })).toEqual({
      to: '/payment/pending?provider=mercado_pago',
      replace: true,
    });
  });

  it('usa el fallback legacy solo cuando accessDecision falta', () => {
    expect(resolvePostRegisterDestination({
      subscription: {
        status: 'PENDING_ACTIVATION',
        provider: 'MANUAL',
      },
    })).toEqual({
      to: '/payment/pending?provider=manual',
      replace: true,
    });
  });

  it('no rompe el registro exitoso cuando no hay accessDecision y la suscripcion queda operativa', () => {
    expect(resolvePostRegisterDestination({
      subscription: {
        status: 'TRIAL',
        provider: 'MERCADO_PAGO',
      },
    })).toEqual({
      to: '/app/onboarding',
      replace: false,
    });
  });
});

describe('buildRegisterAttribution', () => {
  it('preserva specialty, campaign, code, ref, utm y fbclid desde la URL de registro', () => {
    const entry = resolveRegisterEntry('?plan=pro&ref=ACTIVO60&code=LANDING30&campaign=SEO_DEPILACION_CERA&specialty=depilacion-cera&site=salon&utm_source=meta&utm_medium=paid_social&utm_campaign=winter&utm_content=hero-video&utm_term=barber-software&fbclid=fbclid-123');

    expect(buildRegisterAttribution(entry)).toEqual({
      referralCode: 'ACTIVO60',
      benefitCode: 'LANDING30',
      campaignCode: 'SEO_DEPILACION_CERA',
      specialtySlug: 'depilacion-cera',
      acquisitionSiteId: 'salon',
      prospectId: undefined,
      utmSource: 'meta',
      utmMedium: 'paid_social',
      utmCampaign: 'winter',
      utmContent: 'hero-video',
      utmTerm: 'barber-software',
      fbclid: 'fbclid-123',
    });
  });
});
