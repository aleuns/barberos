import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveProductProfile } from './product-profile.service';

test('resolveProductProfile devuelve un perfil general sin especialidad', () => {
  assert.deepEqual(resolveProductProfile({ primarySpecialty: null }), {
    specialty: null,
    terminology: {
      customer: { singular: 'Cliente', plural: 'Clientes' },
      professional: { singular: 'Profesional', plural: 'Profesionales' },
      appointment: { singular: 'Turno', plural: 'Turnos' },
      service: { singular: 'Servicio', plural: 'Servicios' },
      sale: { singular: 'Venta', plural: 'Ventas' },
      cash: { singular: 'Caja', plural: 'Caja' },
      bookingRequest: { singular: 'Solicitud de turno', plural: 'Solicitudes de turno' },
      agenda: { label: 'Agenda' },
    },
    navigation: {
      primaryModules: ['dashboard', 'appointments', 'customers', 'barbers', 'services', 'sales', 'cash', 'inventory', 'reports'],
      quickActions: ['agenda', 'quick-sale'],
      quickActionLabels: {
        agenda: { label: 'Agenda', subtitle: 'Ver turnos del día' },
        'quick-sale': { label: 'Nueva venta', subtitle: 'Cobrar sin turno' },
      },
    },
  });
  assert.deepEqual(resolveProductProfile({}), resolveProductProfile({ primarySpecialty: null }));
});

test('resolveProductProfile proyecta especialidad y área al contrato compartido', () => {
  assert.deepEqual(resolveProductProfile({
    primarySpecialty: {
      id: 'specialty-1',
      slug: 'psicologia',
      name: 'Psicología',
      area: {
        id: 'area-1',
        slug: 'salud-mental',
        name: 'Salud mental',
      },
    },
  }), {
    specialty: {
      id: 'specialty-1',
      slug: 'psicologia',
      name: 'Psicología',
      area: {
        id: 'area-1',
        slug: 'salud-mental',
        name: 'Salud mental',
      },
    },
    terminology: {
      customer: { singular: 'Paciente', plural: 'Pacientes' },
      professional: { singular: 'Profesional', plural: 'Profesionales' },
      appointment: { singular: 'Consulta', plural: 'Consultas' },
      service: { singular: 'Prestación', plural: 'Prestaciones' },
      sale: { singular: 'Cobro', plural: 'Cobros' },
      cash: { singular: 'Caja', plural: 'Caja' },
      bookingRequest: { singular: 'Solicitud de consulta', plural: 'Solicitudes de consulta' },
      agenda: { label: 'Agenda' },
    },
    navigation: {
      primaryModules: ['dashboard', 'appointments', 'customers', 'barbers', 'services', 'sales', 'reports'],
      quickActions: ['agenda'],
      quickActionLabels: {
        agenda: { label: 'Agenda', subtitle: 'Ver consultas del día' },
        'quick-sale': { label: 'Nuevo cobro', subtitle: 'Cobrar consulta' },
      },
    },
  });
});

test('resolveProductProfile aplica overrides acotados sin cambiar permisos', () => {
  const barberProfile = resolveProductProfile({
    primarySpecialty: {
      id: 'specialty-barber',
      slug: 'barberia',
      name: 'Barbería',
      area: {
        id: 'area-beauty',
        slug: 'estetica-y-bienestar',
        name: 'Estética y bienestar',
      },
    },
  });
  assert.equal(barberProfile.terminology.professional.singular, 'Barbero');
  assert.equal(barberProfile.navigation.quickActionLabels['quick-sale']?.label, 'Nueva venta');
  assert.deepEqual(barberProfile.navigation.quickActions, ['agenda', 'quick-sale']);

  const veterinarianProfile = resolveProductProfile({
    primarySpecialty: {
      id: 'specialty-vet',
      slug: 'veterinaria',
      name: 'Veterinaria',
      area: {
        id: 'area-health',
        slug: 'salud',
        name: 'Salud',
      },
    },
  });
  assert.equal(veterinarianProfile.terminology.customer.plural, 'Mascotas');
  assert.equal(veterinarianProfile.terminology.sale.singular, 'Cobro');
  assert.equal(veterinarianProfile.navigation.quickActionLabels['quick-sale']?.label, 'Nuevo cobro');
  assert.deepEqual(veterinarianProfile.navigation.quickActions, ['agenda']);
});
