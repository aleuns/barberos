import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveProductProfileConfiguration, type ResolvedProductProfile } from '@barberos/shared';
import { getMobileTerminology, resolveMobileQuickActions } from './mobileTerminology';

function profile(slug: string, areaSlug: string): ResolvedProductProfile {
  return {
    specialty: { id: `specialty-${slug}`, slug, name: slug, area: { id: `area-${areaSlug}`, slug: areaSlug, name: areaSlug } },
    ...resolveProductProfileConfiguration({ specialty: { slug, area: { slug: areaSlug } } }),
  };
}

test('fallback genérico conserva vocabulario operativo actual', () => {
  const terminology = getMobileTerminology(undefined);
  assert.equal(terminology.customerSingular, 'Cliente');
  assert.equal(terminology.appointmentSingular, 'Turno');
  assert.equal(terminology.quickActionLabel('quick-sale'), 'Nueva venta');
});

test('salón y barbería resuelven venta y profesional específicos', () => {
  assert.equal(getMobileTerminology(profile('peluqueria', 'estetica-y-bienestar')).quickActionLabel('quick-sale'), 'Nueva venta');
  assert.equal(getMobileTerminology(profile('barberia', 'estetica-y-bienestar')).professionalSingular, 'Barbero');
});

test('salud, legal y veterinaria resuelven su lenguaje comercial', () => {
  const health = getMobileTerminology(profile('psicologia', 'salud-mental'));
  const legal = getMobileTerminology(profile('abogacia', 'legal'));
  const veterinary = getMobileTerminology(profile('veterinaria', 'salud'));

  assert.equal(health.customerSingular, 'Paciente');
  assert.equal(health.appointmentSingular, 'Consulta');
  assert.equal(health.quickActionLabel('quick-sale'), 'Nuevo cobro');
  assert.equal(legal.saleSingular, 'Honorario');
  assert.equal(legal.quickActionLabel('quick-sale'), 'Registrar honorario');
  assert.equal(veterinary.customerSingular, 'Mascota');
  assert.equal(veterinary.quickActionLabel('quick-sale'), 'Nuevo cobro');
});

test('quick actions intersectan recomendaciones, permisos y rutas implementadas', () => {
  const salon = resolveMobileQuickActions(profile('peluqueria', 'estetica-y-bienestar'), { agenda: true, quickSale: true });
  const health = resolveMobileQuickActions(profile('psicologia', 'salud-mental'), { agenda: true, quickSale: true });
  const cashier = resolveMobileQuickActions(profile('peluqueria', 'estetica-y-bienestar'), { agenda: false, quickSale: true });

  assert.deepEqual(salon.map((action) => action.id), ['agenda', 'quick-sale']);
  assert.deepEqual(health.map((action) => action.id), ['agenda']);
  assert.deepEqual(cashier.map((action) => action.id), ['quick-sale']);
  assert.equal(salon[1]?.label, 'Nueva venta');
});