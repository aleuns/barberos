import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyServicePresetInputSchema,
  getServicePresetApplicationKey,
  resolveServicePreset,
  servicePresets,
  servicePresetSchema,
} from './service-presets';

test('resolver prioriza especialidad sobre área y conserva fallback general', () => {
  assert.equal(resolveServicePreset({ areaSlug: 'estetica-y-bienestar', specialtySlug: 'barberia' }).id, 'barberia-v1');
  assert.equal(resolveServicePreset({ areaSlug: 'salud', specialtySlug: 'cardiologia' }).id, 'consulta-v1');
  assert.equal(resolveServicePreset({ areaSlug: 'desconocida', specialtySlug: 'otra' }).id, 'general-v1');
});

test('resolver selecciona presets específicos para las especialidades prioritarias de TurnoSalón', () => {
  const expectedPresets = {
    barberia: 'barberia-v1',
    peluqueria: 'peluqueria-v1',
    'manicuria-y-unas': 'manicuria-y-unas-v1',
    pedicuria: 'pedicuria-v1',
    'pestanas-y-cejas': 'pestanas-y-cejas-v1',
    'depilacion-con-cera': 'depilacion-con-cera-v1',
    estetica: 'estetica-v1',
    cosmetologia: 'cosmetologia-v1',
  } as const;

  for (const [specialtySlug, presetId] of Object.entries(expectedPresets)) {
    const preset = resolveServicePreset({ areaSlug: 'estetica-y-bienestar', specialtySlug });
    assert.equal(preset.id, presetId);
    assert.equal(preset.version, 1);
    assert.equal(preset.services.every((service) => Boolean(service.category)), true);
  }
});

test('mantiene un único preset vigente por especialidad', () => {
  const specialtySlugs = servicePresets
    .map((preset) => preset.specialtySlug)
    .filter((specialtySlug): specialtySlug is string => Boolean(specialtySlug));

  assert.equal(new Set(specialtySlugs).size, specialtySlugs.length);
});

test('sólo los presets legacy pueden omitir categoría', () => {
  const turnoSalonPresetIds = new Set([
    'barberia-v1',
    'peluqueria-v1',
    'manicuria-y-unas-v1',
    'pedicuria-v1',
    'pestanas-y-cejas-v1',
    'depilacion-con-cera-v1',
    'estetica-v1',
    'cosmetologia-v1',
  ]);

  assert.equal(servicePresetSchema.safeParse({
    id: 'legacy-v1',
    version: 1,
    areaSlug: null,
    specialtySlug: null,
    services: [{ key: 'legacy', name: 'Servicio legacy', durationMinutes: 30 }],
  }).success, true);
  assert.equal(servicePresets
    .filter((preset) => turnoSalonPresetIds.has(preset.id))
    .every((preset) => preset.services.every((service) => Boolean(service.category))), true);
});

test('keys de aplicación son deterministas e independientes del nombre visible', () => {
  assert.equal(getServicePresetApplicationKey('barberia-v1', 'corte-clasico'), 'barberia-v1:corte-clasico');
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
