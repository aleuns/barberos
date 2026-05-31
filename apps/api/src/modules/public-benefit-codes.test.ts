import assert from 'node:assert/strict';
import test from 'node:test';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type PreviewFixture = {
  creatorUserId: string;
  templateId: string;
  codeId: string;
};

async function createPreviewFixture(input?: { status?: 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'REVOKED'; expiresAt?: Date | null }) {
  const suffix = `preview-code-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const creator = await prisma.usuario.create({
    data: {
      nombre: 'Preview',
      apellido: 'Creator',
      email: `${suffix}@example.com`,
      passwordHash: 'secret',
    },
  });

  const template = await prisma.benefitTemplate.create({
    data: {
      code: `PREVIEW_${suffix}`.toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
      name: 'Promo preview',
      description: 'Acceso promocional para preview público.',
      kind: 'ACCESS_OVERLAY',
      active: true,
      accessStatus: 'ACTIVE',
      effectivePlan: 'PROFESSIONAL',
      allowsPermanent: false,
      defaultDurationDays: 30,
      createdByUserId: creator.id,
    },
  });

  const code = await prisma.benefitCode.create({
    data: {
      code: `PUBLIC_${Math.random().toString(36).slice(2, 8)}`.toUpperCase(),
      scope: 'CAMPAIGN',
      status: input?.status ?? 'ACTIVE',
      maxUses: 10,
      benefitTemplateId: template.id,
      expiresAt: input?.expiresAt ?? null,
      createdByUserId: creator.id,
    },
  });

  return {
    creatorUserId: creator.id,
    templateId: template.id,
    codeId: code.id,
  } satisfies PreviewFixture;
}

async function cleanupPreviewFixture(fixture: PreviewFixture) {
  await prisma.benefitCode.deleteMany({ where: { id: fixture.codeId } });
  await prisma.benefitTemplate.deleteMany({ where: { id: fixture.templateId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.creatorUserId } });
}

test('public preview returns benefit details for a valid code', async () => {
  const app = await buildServer();
  const fixture = await createPreviewFixture();

  try {
    const code = await prisma.benefitCode.findUniqueOrThrow({ where: { id: fixture.codeId }, select: { code: true } });
    const response = await app.inject({
      method: 'GET',
      url: `/api/public/benefit-codes/${encodeURIComponent(code.code)}/preview`,
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      valid: boolean;
      code: string;
      message: string;
      benefit: { name: string; durationDays: number | null; plan: string | null };
    };
    assert.equal(body.valid, true);
    assert.equal(body.code, code.code);
    assert.equal(body.message, 'Código válido');
    assert.equal(body.benefit.name, 'Promo preview');
    assert.equal(body.benefit.durationDays, 30);
    assert.equal(body.benefit.plan, 'PROFESSIONAL');
  } finally {
    await cleanupPreviewFixture(fixture);
    await app.close();
  }
});

test('public preview returns invalid reason for expired and malformed codes', async () => {
  const app = await buildServer();
  const fixture = await createPreviewFixture({ expiresAt: new Date(Date.now() - (24 * 60 * 60 * 1000)) });

  try {
    const code = await prisma.benefitCode.findUniqueOrThrow({ where: { id: fixture.codeId }, select: { code: true } });
    const expiredResponse = await app.inject({
      method: 'GET',
      url: `/api/public/benefit-codes/${encodeURIComponent(code.code)}/preview`,
    });
    assert.equal(expiredResponse.statusCode, 200);
    assert.deepEqual(expiredResponse.json(), {
      valid: false,
      reason: 'EXPIRED',
      message: 'Este código no está disponible.',
    });

    const malformedResponse = await app.inject({
      method: 'GET',
      url: '/api/public/benefit-codes/abc/preview',
    });
    assert.equal(malformedResponse.statusCode, 200);
    assert.deepEqual(malformedResponse.json(), {
      valid: false,
      reason: 'INVALID_FORMAT',
      message: 'Este código no está disponible.',
    });
  } finally {
    await cleanupPreviewFixture(fixture);
    await app.close();
  }
});