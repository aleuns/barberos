import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMarketingLandingPath,
  buildReferralInvitationPath,
  buildReferralPlanSelectionPath,
  buildRegisterPath,
  registerSchema,
  resolveRegisterEntry,
  resolveRegisterPlanParam,
} from './index';

test('resolveRegisterEntry no preselecciona plan cuando solo llega ref', () => {
  const entry = resolveRegisterEntry('?ref=ATLASBARBE');

  assert.equal(entry.plan, null);
  assert.equal(entry.referralCode, 'ATLASBARBE');
  assert.equal(entry.redirectTo, null);
});

test('resolveRegisterEntry separa plan y ref cuando ambos llegan por URL', () => {
  const entry = resolveRegisterEntry('?plan=pro&ref=ATLASBARBE');

  assert.equal(entry.plan, 'PROFESSIONAL');
  assert.equal(entry.referralCode, 'ATLASBARBE');
  assert.equal(entry.redirectTo, null);
});

test('resolveRegisterPlanParam mantiene compatibilidad con aliases viejos y nuevos', () => {
  assert.equal(resolveRegisterPlanParam('inicial'), 'INITIAL');
  assert.equal(resolveRegisterPlanParam('professional'), 'PROFESSIONAL');
  assert.equal(resolveRegisterPlanParam('multi'), 'MULTI_BRANCH');
});

test('buildRegisterPath construye links de planes preservando ref cuando existe', () => {
  assert.equal(buildRegisterPath({ plan: 'INITIAL' }), '/register?plan=inicial');
  assert.equal(buildRegisterPath({ plan: 'PROFESSIONAL', referralCode: 'ATLASBARBE' }), '/register?plan=pro&ref=ATLASBARBE');
  assert.equal(buildRegisterPath({ plan: 'MULTI_BRANCH', referralCode: 'atlasbarbe' }), '/register?plan=multi&ref=ATLASBARBE');
});

test('buildRegisterPath agrega specialty normalizada sin romper campaign ni benefit code', () => {
  assert.equal(
    buildRegisterPath({
      plan: 'PROFESSIONAL',
      benefitCode: 'landing30',
      campaignCode: 'seo_depilacion_cera',
      specialtySlug: ' Depilación cera ',
    }),
    '/register?plan=pro&code=LANDING30&campaign=SEO_DEPILACION_CERA&specialty=depilacion-cera',
  );
});

test('buildRegisterPath preserva el sitio de adquisición validado', () => {
  assert.equal(
    buildRegisterPath({
      plan: 'PROFESSIONAL',
      specialtySlug: 'Psicología',
      acquisitionSiteId: 'consulta',
    }),
    '/register?plan=pro&specialty=psicologia&site=consulta',
  );
});

test('resolveRegisterEntry devuelve specialtySlug normalizada y descarta URLs completas', () => {
  const validEntry = resolveRegisterEntry('?plan=pro&specialty=Manicur%C3%ADa%20y%20u%C3%B1as&campaign=SEO_MANICURIA');
  assert.equal(validEntry.specialtySlug, 'manicuria-y-unas');
  assert.equal(validEntry.campaignCode, 'SEO_MANICURIA');

  const invalidEntry = resolveRegisterEntry('?specialty=https://example.com/depilacion');
  assert.equal(invalidEntry.specialtySlug, '');
});

test('resolveRegisterEntry acepta sólo sitios públicos conocidos', () => {
  assert.equal(resolveRegisterEntry('?site=salon').acquisitionSiteId, 'salon');
  assert.equal(resolveRegisterEntry('?site=desconocido').acquisitionSiteId, null);
});

test('registerSchema acepta sitios conocidos y rechaza valores fuera del registro público', () => {
  const basePayload = {
    nombre: 'Alejandro',
    apellido: 'Moreno',
    email: 'alejandro@example.com',
    telefono: '29044843',
    businessName: 'Cuenta Demo',
    countryCode: 'AR',
    plan: 'INITIAL' as const,
    password: 'secret123',
  };

  assert.equal(registerSchema.safeParse({ ...basePayload, acquisitionSiteId: 'consulta' }).success, true);
  assert.equal(registerSchema.safeParse({ ...basePayload, acquisitionSiteId: 'desconocido' }).success, false);
});

test('buildReferralInvitationPath apunta a la landing y no directo al registro', () => {
  assert.equal(buildReferralInvitationPath('ATLASBARBE'), '/?ref=ATLASBARBE');
  assert.equal(buildReferralPlanSelectionPath('ATLASBARBE'), '/?ref=ATLASBARBE#planes');
});

test('buildMarketingLandingPath arma links compartibles sobre la landing publica', () => {
  assert.equal(buildMarketingLandingPath({
    landingPath: null,
    benefitCode: 'landing30',
    campaignCode: 'bahia2026',
    prospectId: 'prospect-1',
    utmSource: 'instagram',
    utmMedium: 'dm',
    utmCampaign: 'BAHIA2026',
    utmContent: 'hero-video',
    utmTerm: 'barber software',
  }), '/?code=LANDING30&campaign=BAHIA2026&prospect=prospect-1&utm_source=instagram&utm_medium=dm&utm_campaign=BAHIA2026&utm_content=hero-video&utm_term=barber+software');
  assert.equal(buildMarketingLandingPath({ landingPath: '/register', campaignCode: 'BAHIA2026' }), '/?campaign=BAHIA2026');
  assert.equal(buildMarketingLandingPath({ landingPath: '/promo/bahia' }), '/promo/bahia');
});
