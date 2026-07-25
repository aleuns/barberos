import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyServicePresetInputSchema,
  getServicePresetApplicationKey,
  resolveServicePreset,
  servicePresetSchema,
} from './service-presets';

test('resolver prioriza especialidad sobre área y conserva fallback general', () => {
  assert.equal(resolveServicePreset({ areaSlug: 'estetica-y-bienestar', specialtySlug: 'barberia' }).id, 'barberia-v1');
  assert.equal(resolveServicePreset({ areaSlug: 'salud', specialtySlug: 'cardiologia' }).id, 'consulta-v1');
  assert.equal(resolveServicePreset({ areaSlug: 'desconocida', specialtySlug: 'otra' }).id, 'general-v1');
});

test('keys de aplicación son deterministas e independientes del nombre visible', () => {
  assert.equal(getServicePresetApplicationKey('barberia-v1', 'corte'), 'barberia-v1:corte');
});

test('contrato rechaza duraciones fuera de bloques operativos', () => {
  assert.equal(servicePresetSchema.safeParse({
    id: 'invalid-v1',
    version: 1,
    areaSlug: null,
    specialtySlug: null,
    services: [{ key: 'bad', name: 'Inválido', durationMinutes: 5 }],
  }).success, false);
});

test('aplicación exige una confirmación explícita', () => {
  assert.equal(applyServicePresetInputSchema.safeParse({
    presetId: 'barberia-v1',
    presetVersion: 1,
    confirmed: false,
  }).success, false);
  assert.equal(applyServicePresetInputSchema.safeParse({
    presetId: 'barberia-v1',
    presetVersion: 1,
    confirmed: true,
  }).success, true);
});
