import { describe, expect, it } from 'vitest';
import { describeApiError } from './humanizeApiError';

describe('describeApiError', () => {
  it('devuelve mensaje y link al login precargado para cuentas con pago pendiente existente', () => {
    const error = {
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          code: 'EXISTING_PENDING_PAYMENT_ACCOUNT',
          message: 'Ya tenés una cuenta creada con este email. Ingresá para continuar con el pago.',
          loginUrl: '/login',
          loginEmail: 'owner@example.com',
        },
      },
    };

    expect(describeApiError(error)).toEqual({
      message: 'Ya tenés una cuenta creada con este email. Ingresá para continuar con el pago.',
      action: {
        type: 'link',
        to: '/login?email=owner%40example.com',
        labelKey: 'auth.login.submit',
      },
    });
  });
});