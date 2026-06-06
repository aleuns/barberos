import { describe, expect, it } from 'vitest';
import { resolvePostRegisterDestination } from './RegisterPage';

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