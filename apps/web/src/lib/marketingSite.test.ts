import { describe, expect, it } from 'vitest';
import { resolveMarketingSiteOriginFallback } from './marketingSite';

describe('resolveMarketingSiteOriginFallback', () => {
  it('usa el dominio publico cuando la app corre bajo subdominio app', () => {
    expect(resolveMarketingSiteOriginFallback('https://app.barberos.fashion')).toBe('https://barberos.fashion');
  });

  it('mantiene el origin cuando no usa subdominio app', () => {
    expect(resolveMarketingSiteOriginFallback('https://barberos.fashion')).toBe('https://barberos.fashion');
  });
});