import assert from 'node:assert/strict';
import test from 'node:test';
import type { PublicSpecialtyArea } from '@barberos/api-client';
import { minimumSpecialtyFallback, prioritizeSpecialtyAreas, resolveAcquisitionSiteId } from './onboardingSpecialties';

const areas: PublicSpecialtyArea[] = [{
  id: 'salud',
  slug: 'salud',
  name: 'Salud',
  description: null,
  displayOrder: 20,
  specialties: [
    { id: 'otra', areaId: 'salud', slug: 'cardiologia', name: 'Cardiología', pluralName: null, summary: null, displayOrder: 1 },
    { id: 'kine', areaId: 'salud', slug: 'kinesiologia', name: 'Kinesiología', pluralName: null, summary: null, displayOrder: 70 },
    { id: 'nutri', areaId: 'salud', slug: 'nutricion', name: 'Nutrición', pluralName: null, summary: null, displayOrder: 50 },
  ],
}];

test('prioriza especialidades V1 sin descartar el catálogo activo', () => {
  assert.deepEqual(prioritizeSpecialtyAreas(areas)[0]?.specialties.map((item) => item.slug), ['kinesiologia', 'nutricion', 'cardiologia']);
});

test('resuelve sitio comercial desde el área seleccionada', () => {
  assert.equal(resolveAcquisitionSiteId('estetica-y-bienestar'), 'salon');
  assert.equal(resolveAcquisitionSiteId('salud'), 'consulta');
  assert.equal(resolveAcquisitionSiteId('rehabilitacion'), 'consulta');
});

test('fallback mínimo sólo incluye Barbería y Kinesiología', () => {
  assert.deepEqual(minimumSpecialtyFallback.flatMap((area) => area.specialties.map((item) => item.slug)), ['barberia', 'kinesiologia']);
});