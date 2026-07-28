import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveProductProfileConfiguration, type ResolvedProductProfile } from '@barberos/shared';
import { resolveHomeQuickActions } from './homeQuickActions';

function profile(slug: string, areaSlug: string): ResolvedProductProfile {
  return {
    specialty: { id: `specialty-${slug}`, slug, name: slug, area: { id: `area-${areaSlug}`, slug: areaSlug, name: areaSlug } },
    ...resolveProductProfileConfiguration({ specialty: { slug, area: { slug: areaSlug } } }),
  };
}

test('Owner de salón recibe acciones primarias recomendadas y destinos secundarios reales', () => {
  const actions = resolveHomeQuickActions({ profile: profile('peluqueria', 'estetica-y-bienestar'), role: 'OWNER' });

  assert.deepEqual(actions.map((action) => action.id), ['agenda', 'quick-sale', 'create-appointment', 'customers', 'summary']);
  assert.deepEqual(actions.filter((action) => action.tone === 'primary').map((action) => action.id), ['agenda', 'quick-sale']);
  assert.equal(actions[1]?.label, 'Nueva venta');
});

test('Owner de consulta no recibe venta y usa términos Consulta y Pacientes', () => {
  const actions = resolveHomeQuickActions({ profile: profile('kinesiologia', 'salud'), role: 'OWNER' });

  assert.deepEqual(actions.map((action) => action.id), ['agenda', 'create-appointment', 'customers', 'summary']);
  assert.equal(actions.some((action) => action.id === 'quick-sale'), false);
  assert.equal(actions.find((action) => action.id === 'create-appointment')?.label, 'Nueva consulta');
  assert.equal(actions.find((action) => action.id === 'customers')?.label, 'Pacientes');
});

test('Barbero sólo recibe su agenda y el próximo turno real', () => {
  const actions = resolveHomeQuickActions({
    nextAppointment: { customerName: 'Ana Pérez', time: '15:30' },
    profile: profile('barberia', 'estetica-y-bienestar'),
    role: 'BARBERO',
  });

  assert.deepEqual(actions.map((action) => action.id), ['agenda', 'next-appointment']);
  assert.equal(actions[0]?.label, 'Mi agenda');
  assert.equal(actions.some((action) => action.id === 'quick-sale'), false);
});

test('Cajero prioriza venta y caja; Stock sólo obtiene Resumen', () => {
  const salon = profile('peluqueria', 'estetica-y-bienestar');
  const cashier = resolveHomeQuickActions({ profile: salon, role: 'CAJERO' });
  const stock = resolveHomeQuickActions({ profile: salon, role: 'STOCK' });

  assert.deepEqual(cashier.map((action) => action.id), ['quick-sale', 'summary', 'agenda']);
  assert.equal(cashier.find((action) => action.id === 'summary')?.label, 'Caja');
  assert.deepEqual(stock.map((action) => action.id), ['summary']);
});