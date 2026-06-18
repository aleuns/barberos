import assert from 'node:assert/strict';
import test from 'node:test';
import { MarketingOutreachChannel } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { createMarketingMessageTemplate, listMarketingMessageTemplates, updateMarketingMessageTemplate, validateMarketingTemplateVariables } from './marketing-message-template.service';

const CODE_PREFIX = 'TEST_OUTREACH_TEMPLATE_';

async function cleanupTemplates() {
  await prisma.marketingMessageTemplate.deleteMany({
    where: {
      code: {
        startsWith: CODE_PREFIX,
      },
    },
  });
}

test.beforeEach(async () => {
  await cleanupTemplates();
});

test.after(async () => {
  await cleanupTemplates();
  await prisma.marketingMessageTemplate.updateMany({
    where: { code: 'OUTREACH_PHONE_DEFAULT' },
    data: { isDefault: true },
  });
});

test('validateMarketingTemplateVariables rechaza placeholders no permitidos', () => {
  const result = validateMarketingTemplateVariables({
    subjectTemplate: 'Hola {{businessName}}',
    bodyTemplate: 'Texto {{shareLink}} {{unknownVar}}',
  });

  assert.equal(result.valid, false);
  assert.deepEqual(result.invalidVariables, ['unknownVar']);
});

test('create/update/list marketing message templates cubre el CRUD mínimo', async () => {
  const created = await createMarketingMessageTemplate({
    code: `${CODE_PREFIX}CRUD`,
    name: 'Template CRUD',
    channel: MarketingOutreachChannel.WHATSAPP,
    active: true,
    isDefault: false,
    subjectTemplate: null,
    bodyTemplate: 'Hola {{businessName}} {{shareLink}}',
    notes: 'Notas iniciales',
  });

  assert.equal(created.code, `${CODE_PREFIX}CRUD`);
  assert.equal(created.bodyTemplate, 'Hola {{businessName}} {{shareLink}}');

  const updated = await updateMarketingMessageTemplate({
    templateId: created.id,
    name: 'Template CRUD actualizado',
    bodyTemplate: 'Hola {{businessName}} en {{city}} {{shareLink}}',
    active: false,
    notes: 'Notas nuevas',
  });

  assert.equal(updated.name, 'Template CRUD actualizado');
  assert.equal(updated.active, false);
  assert.equal(updated.notes, 'Notas nuevas');

  const items = await listMarketingMessageTemplates();
  const found = items.find((item) => item.id === created.id);
  assert.ok(found);
  assert.equal(found?.bodyTemplate.includes('{{city}}'), true);
});

test('isDefault mantiene default único por canal', async () => {
  await prisma.marketingMessageTemplate.updateMany({
    where: { channel: MarketingOutreachChannel.PHONE },
    data: { isDefault: false },
  });

  const first = await createMarketingMessageTemplate({
    code: `${CODE_PREFIX}PHONE_A`,
    name: 'Phone A',
    channel: MarketingOutreachChannel.PHONE,
    active: true,
    isDefault: true,
    subjectTemplate: null,
    bodyTemplate: 'Hola {{businessName}} {{shareLink}}',
    notes: null,
  });

  const second = await createMarketingMessageTemplate({
    code: `${CODE_PREFIX}PHONE_B`,
    name: 'Phone B',
    channel: MarketingOutreachChannel.PHONE,
    active: true,
    isDefault: true,
    subjectTemplate: null,
    bodyTemplate: 'Otro {{businessName}} {{shareLink}}',
    notes: null,
  });

  const reloaded = await prisma.marketingMessageTemplate.findMany({
    where: {
      id: { in: [first.id, second.id] },
    },
    orderBy: { createdAt: 'asc' },
  });

  assert.equal(reloaded.length, 2);
  assert.equal(reloaded.find((item) => item.id === first.id)?.isDefault, false);
  assert.equal(reloaded.find((item) => item.id === second.id)?.isDefault, true);

  await prisma.marketingMessageTemplate.updateMany({
    where: { code: 'OUTREACH_PHONE_DEFAULT' },
    data: { isDefault: true },
  });
});
