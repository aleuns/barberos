import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveBrandForMarketingSite,
  resolveBrandForProductProfile,
  resolveBrandTheme,
  resolveProductProfileConfiguration,
  resolveProfilePrimaryModules,
  resolvedProductProfileSchema,
} from './index';

test('perfil general conserva terminología y navegación fallback', () => {
  assert.deepEqual(resolveProductProfileConfiguration({ specialty: null }), {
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
});

test('áreas de consulta priorizan consultas y omiten venta rápida', () => {
  const configuration = resolveProductProfileConfiguration({
    specialty: {
      slug: 'psicologia',
      area: { slug: 'salud-mental' },
    },
  });

  assert.equal(configuration.terminology.customer.plural, 'Pacientes');
  assert.equal(configuration.terminology.appointment.singular, 'Consulta');
  assert.equal(configuration.terminology.sale.singular, 'Cobro');
  assert.equal(configuration.navigation.quickActionLabels['quick-sale']?.label, 'Nuevo cobro');
  assert.deepEqual(configuration.navigation.quickActions, ['agenda']);
});

test('legal define honorarios y copy de cobro sin recomendar venta rápida', () => {
  const configuration = resolveProductProfileConfiguration({
    specialty: {
      slug: 'abogacia',
      area: { slug: 'legal' },
    },
  });

  assert.equal(configuration.terminology.sale.singular, 'Honorario');
  assert.equal(configuration.terminology.cash.singular, 'Cobros');
  assert.equal(configuration.navigation.quickActionLabels['quick-sale']?.label, 'Registrar honorario');
  assert.deepEqual(configuration.navigation.quickActions, ['agenda']);
});

test('el contrato resuelto exige identidad, terminología y navegación', () => {
  const result = resolvedProductProfileSchema.safeParse({
    specialty: null,
    ...resolveProductProfileConfiguration({ specialty: null }),
  });

  assert.equal(result.success, true);
  assert.equal(resolvedProductProfileSchema.safeParse({ specialty: null }).success, false);
});

test('módulos primarios siempre se intersectan con permisos del rol', () => {
  const configuration = resolveProductProfileConfiguration({ specialty: null });
  const profile = resolvedProductProfileSchema.parse({
    specialty: null,
    ...configuration,
  });

  assert.deepEqual(resolveProfilePrimaryModules(profile, 'STOCK'), [
    'dashboard',
    'inventory',
    'reports',
  ]);
  assert.deepEqual(resolveProfilePrimaryModules(profile, null), []);
});

test('la marca madre es el fallback para una cuenta sin especialidad', () => {
  const brand = resolveBrandForProductProfile();

  assert.equal(brand.brandKey, 'turnogestor');
  assert.equal(brand.name, 'TurnoGestor');
  assert.equal(brand.favicon, '/brand/turnogestor/favicon.png');
});

test('los perfiles de belleza resuelven TurnoSalón', () => {
  const brand = resolveBrandForProductProfile({
    specialty: {
      slug: 'depilacion-con-cera',
      area: { slug: 'estetica-y-bienestar' },
    },
  });

  assert.equal(brand.brandKey, 'turnosalon');
  assert.equal(brand.primaryColor, '#0A5963');
});

test('los perfiles de consulta resuelven TurnoConsulta', () => {
  const brand = resolveBrandForProductProfile({
    specialty: {
      slug: 'kinesiologia',
      area: { slug: 'rehabilitacion' },
    },
  });

  assert.equal(brand.brandKey, 'turnoconsulta');
  assert.equal(brand.logoHorizontal, '/brand/turnoconsulta/logo-horizontal.png');
});

test('el tema de marca mantiene las paletas aprobadas y el contraste de consulta', () => {
  const salonTheme = resolveBrandTheme({
    specialty: { slug: 'barberia', area: { slug: 'estetica-y-bienestar' } },
  });
  const consultationTheme = resolveBrandTheme({
    specialty: { slug: 'veterinaria', area: { slug: 'veterinaria' } },
  });

  assert.deepEqual(salonTheme, {
    brandKey: 'turnosalon',
    name: 'TurnoSalón',
    primary: '#0A5963',
    onPrimary: '#FFFFFF',
    primarySoft: '#DDF0EF',
    accent: '#D4AA73',
    secondaryAccent: '#D98A72',
    background: '#FAF3EA',
    surface: '#FFFFFF',
    text: '#102A32',
    muted: '#66777C',
    border: '#E8DED1',
  });
  assert.equal(consultationTheme.brandKey, 'turnoconsulta');
  assert.equal(consultationTheme.onPrimary, '#102A32');
  assert.equal(consultationTheme.accent, '#0E4652');
});

test('los sitios comerciales resuelven su identidad visual', () => {
  assert.equal(resolveBrandForMarketingSite('main').brandKey, 'turnogestor');
  assert.equal(resolveBrandForMarketingSite('salon').brandKey, 'turnosalon');
  assert.equal(resolveBrandForMarketingSite('consulta').brandKey, 'turnoconsulta');
});
