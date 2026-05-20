import { describe, expect, it } from 'vitest';
import { resolveHostLandingSlug, resolvePublicLandingSlug } from './publicLandingRouting';

describe('public landing routing helpers', () => {
  it('resolveHostLandingSlug resuelve subdominios publicos validos', () => {
    expect(resolveHostLandingSlug('barberiademo.barberos.fashion')).toBe('barberiademo');
  });

  it('resolveHostLandingSlug ignora hosts reservados o raiz', () => {
    expect(resolveHostLandingSlug('app.barberos.fashion')).toBeNull();
    expect(resolveHostLandingSlug('api.barberos.fashion')).toBeNull();
    expect(resolveHostLandingSlug('www.barberos.fashion')).toBeNull();
    expect(resolveHostLandingSlug('barberos.fashion')).toBeNull();
  });

  it('resolvePublicLandingSlug prioriza prop sobre ruta y host', () => {
    expect(resolvePublicLandingSlug({
      propPublicSlug: 'desde-prop',
      routePublicSlug: 'desde-ruta',
      hostname: 'barberiademo.barberos.fashion',
    })).toBe('desde-prop');
  });

  it('resolvePublicLandingSlug usa fallback por ruta cuando no hay prop ni host publico', () => {
    expect(resolvePublicLandingSlug({
      routePublicSlug: 'barberiademo',
      hostname: 'barberos.fashion',
    })).toBe('barberiademo');
  });

  it('resolvePublicLandingSlug usa host publico cuando no hay prop ni ruta', () => {
    expect(resolvePublicLandingSlug({
      hostname: 'barberiademo.barberos.fashion',
    })).toBe('barberiademo');
  });
});