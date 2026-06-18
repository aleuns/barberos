import assert from 'node:assert/strict';
import test from 'node:test';
import { renderMarketingOutreachQueueItem, resolveMarketingOutreachTemplate } from './marketing-outreach-render.service';

test('renderMarketingOutreachQueueItem arma shareLink con code/campaign/prospect/utm y renderiza mensaje desde template', () => {
  const rendered = renderMarketingOutreachQueueItem({
    item: {
      id: 'queue_1',
      channel: 'WHATSAPP',
      status: 'PENDING',
      priority: 100,
      contactValue: '5491122334455',
      queuedAt: new Date('2026-06-18T10:00:00.000Z'),
      processingAt: null,
      sentAt: null,
      failedAt: null,
      cancelledAt: null,
      errorMessage: null,
      messageTemplateId: 'tpl_1',
      city: {
        id: 'city_1',
        name: 'Bahia Blanca',
        province: {
          id: 'prov_1',
          name: 'Buenos Aires',
          slug: 'buenos-aires',
        },
      },
      prospect: {
        id: 'prospect_1',
        fullName: 'Barberos Fashion Bahia',
        businessName: 'Barberos Fashion Bahia',
        city: 'Bahia Blanca',
        province: 'Buenos Aires',
        source: 'GOOGLE_PLACES',
        status: 'NEW',
        whatsapp: '5491122334455',
        phone: '5491122334455',
        instagram: '@barberosbahia',
        email: 'hola@barberosbahia.test',
      },
      campaign: {
        id: 'campaign_1',
        code: 'BF-LAUNCH',
        name: 'Launch',
        status: 'ACTIVE',
        landingPath: '/landing/barberias',
        utmSource: 'sales_team',
        utmMedium: 'WhatsApp',
      },
      benefitCode: {
        id: 'benefit_1',
        code: 'PROMO60',
      },
    },
    template: {
      id: 'tpl_1',
      code: 'OUTREACH_WHATSAPP_BAHIA',
      name: 'WhatsApp Launch',
      subjectTemplate: null,
      bodyTemplate: 'Hola {{businessName}} en {{city}}, te comparto {{shareLink}} con codigo {{benefitCode}}.',
    },
  });

  assert.equal(rendered.queueItemId, 'queue_1');
  assert.equal(rendered.prospectId, 'prospect_1');
  assert.equal(rendered.businessName, 'Barberos Fashion Bahia');
  assert.equal(rendered.channel, 'WHATSAPP');
  assert.equal(rendered.campaignCode, 'BF-LAUNCH');
  assert.equal(rendered.benefitCode, 'PROMO60');
  assert.match(rendered.shareLink, /^https:\/\/barberos\.fashion\/landing\/barberias\?/);
  assert.match(rendered.shareLink, /code=PROMO60/);
  assert.match(rendered.shareLink, /campaign=BF-LAUNCH/);
  assert.match(rendered.shareLink, /prospect=prospect_1/);
  assert.match(rendered.shareLink, /utm_source=sales_team/);
  assert.match(rendered.shareLink, /utm_medium=whatsapp/);
  assert.match(rendered.shareLink, /utm_campaign=BF-LAUNCH/);
  assert.match(rendered.renderedMessage, /Hola Barberos Fashion Bahia en Bahia Blanca/);
  assert.match(rendered.renderedMessage, /https:\/\/barberos\.fashion\/landing\/barberias/);
  assert.match(rendered.renderedMessage, /codigo PROMO60/);
});

test('resolveMarketingOutreachTemplate prioriza template explícito y luego default activo', () => {
  const defaultTemplate = {
    id: 'tpl_default',
    code: 'OUTREACH_WHATSAPP_DEFAULT',
    name: 'Default',
    subjectTemplate: null,
    bodyTemplate: 'Hola {{businessName}} {{shareLink}}',
  };
  const explicitTemplate = {
    id: 'tpl_explicit',
    code: 'OUTREACH_WHATSAPP_CUSTOM',
    name: 'Custom',
    subjectTemplate: null,
    bodyTemplate: 'Custom {{shareLink}}',
  };

  assert.deepEqual(resolveMarketingOutreachTemplate({ explicitTemplate, defaultTemplate }), explicitTemplate);
  assert.deepEqual(resolveMarketingOutreachTemplate({ explicitTemplate: null, defaultTemplate }), defaultTemplate);
  assert.throws(() => resolveMarketingOutreachTemplate({ explicitTemplate: null, defaultTemplate: null }), /TEMPLATE_NOT_FOUND/);
});
