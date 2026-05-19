import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReferralInvitationPath,
  buildReferralPlanSelectionPath,
  buildRegisterPath,
  resolveRegisterEntry,
  resolveRegisterPlanParam,
} from './index';

test('resolveRegisterEntry no preselecciona plan cuando solo llega ref', () => {
  const entry = resolveRegisterEntry('?ref=ATLASBARBE');

  assert.equal(entry.plan, null);
  assert.equal(entry.referralCode, 'ATLASBARBE');
  assert.equal(entry.redirectTo, '/?ref=ATLASBARBE#planes');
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

test('buildReferralInvitationPath apunta a la landing y no directo al registro', () => {
  assert.equal(buildReferralInvitationPath('ATLASBARBE'), '/?ref=ATLASBARBE');
  assert.equal(buildReferralPlanSelectionPath('ATLASBARBE'), '/?ref=ATLASBARBE#planes');
});