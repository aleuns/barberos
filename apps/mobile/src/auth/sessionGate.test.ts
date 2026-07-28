import assert from 'node:assert/strict';
import test from 'node:test';
import type { SessionPayload } from '@barberos/api-client';
import { resolveSessionGate } from './sessionGate';

function session(patch: Partial<SessionPayload> = {}): SessionPayload {
  return {
    token: 'token',
    user: { id: 'user-1', nombre: 'Ada', apellido: 'Owner', email: 'ada@example.com' },
    barberias: [{ id: 'barberia-1', nombre: 'Negocio', rol: 'OWNER', activa: true }],
    activeBarberiaId: 'barberia-1',
    sucursales: [{ id: 'sucursal-1', nombre: 'Sucursal Principal', activa: true }],
    activeSucursalId: 'sucursal-1',
    account: { id: 'account-1', plan: 'INITIAL', businessName: 'Negocio', phone: null, countryCode: 'AR', slug: 'negocio' },
    accessDecision: { canAccessDashboard: true, status: 'TRIAL', reason: 'ACTIVE', redirectTo: '/app' },
    ...patch,
  };
}

test('habilita Home sólo con cuenta, membresía OWNER y Sucursal activa', () => {
  assert.equal(resolveSessionGate(session()), 'home');
});

test('intercepta cuenta registrada sin contexto operativo', () => {
  assert.equal(resolveSessionGate(session({ barberias: [], sucursales: [], activeBarberiaId: null, activeSucursalId: null })), 'incomplete-setup');
});

test('intercepta membresía sin Sucursal activa', () => {
  assert.equal(resolveSessionGate(session({ sucursales: [], activeSucursalId: null })), 'incomplete-setup');
});

test('permite vista consolidada de Owner con Sucursales disponibles', () => {
  assert.equal(resolveSessionGate(session({ activeSucursalId: null, allSucursales: true })), 'home');
});

test('prioriza bloqueo comercial antes del contexto operativo', () => {
  assert.equal(resolveSessionGate(session({
    barberias: [],
    sucursales: [],
    activeBarberiaId: null,
    activeSucursalId: null,
    accessDecision: { canAccessDashboard: false, status: 'SUSPENDED', reason: 'SUSPENDED', redirectTo: '/payment/suspended' },
  })), 'access-blocked');
});