import assert from 'node:assert/strict';
import test from 'node:test';
import type { SessionPayload } from '@barberos/api-client';
import { resolveProductProfileConfiguration } from '@barberos/shared';
import { getSuggestedServicesCopy, resolvePendingServicePreset } from './suggestedServices';

function sessionFor(specialtySlug: 'barberia' | 'kinesiologia'): SessionPayload {
  const areaSlug = specialtySlug === 'barberia' ? 'estetica-y-bienestar' : 'salud';
  const specialty = {
    id: `specialty-${specialtySlug}`,
    slug: specialtySlug,
    name: specialtySlug === 'barberia' ? 'Barbería' : 'Kinesiología',
    area: { id: `area-${areaSlug}`, slug: areaSlug, name: areaSlug },
  };
  return {
    token: 'token',
    user: { id: 'user-1', nombre: 'Ada', apellido: 'Owner', email: 'ada@example.com' },
    account: {
      id: 'account-1',
      plan: 'INITIAL',
      businessName: 'Cuenta',
      phone: null,
      countryCode: 'AR',
      slug: 'cuenta',
      productProfile: {
        specialty,
        ...resolveProductProfileConfiguration({ specialty }),
      },
    },
    barberias: [{ id: 'barberia-1', nombre: 'Cuenta', rol: 'OWNER', activa: true }],
    activeBarberiaId: 'barberia-1',
    sucursales: [{ id: 'sucursal-1', nombre: 'Principal', activa: true }],
    activeSucursalId: 'sucursal-1',
    accessDecision: null,
  };
}

test('muestra sugerencias sólo para la cuenta recién registrada marcada', () => {
  const session = sessionFor('barberia');
  assert.equal(resolvePendingServicePreset(session, 'account-1')?.id, 'barberia-v1');
  assert.equal(resolvePendingServicePreset(session, null), null);
  assert.equal(resolvePendingServicePreset(session, 'otra-cuenta'), null);
});

test('verticaliza servicios y prestaciones desde ProductProfile', () => {
  assert.deepEqual(getSuggestedServicesCopy(sessionFor('barberia')), {
    title: 'Servicios sugeridos',
    subtitle: 'Agregá una base de servicios para empezar más rápido. Después podés editarlos.',
    applyLabel: 'Agregar servicios sugeridos',
    fallbackCategory: 'Servicios',
  });
  assert.deepEqual(getSuggestedServicesCopy(sessionFor('kinesiologia')), {
    title: 'Prestaciones sugeridas',
    subtitle: 'Agregá una base de prestaciones para empezar más rápido. Después podés editarlas.',
    applyLabel: 'Agregar prestaciones sugeridas',
    fallbackCategory: 'Prestaciones',
  });
});

test('Kinesiología resuelve Consulta inicial y Control', () => {
  const preset = resolvePendingServicePreset(sessionFor('kinesiologia'), 'account-1');
  assert.deepEqual(preset?.services.map((item) => item.name), ['Consulta inicial', 'Control']);
});