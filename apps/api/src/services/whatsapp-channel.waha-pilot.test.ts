import assert from 'node:assert/strict';
import test from 'node:test';
import { prisma } from '../lib/prisma';
import { createWahaChannel } from './whatsapp-channel.service';

const originalWhatsAppChannelDelegate = (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel;
const originalTechnicalAuditLogDelegate = (prisma as unknown as { technicalAuditLog: unknown }).technicalAuditLog;
const originalSystemSecretDelegate = (prisma as unknown as { systemSecret: unknown }).systemSecret;

let capturedCreateData: Record<string, unknown> | null = null;
let capturedAudit: Record<string, unknown> | null = null;

function buildChannelRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ch-waha-pilot-1',
    ownerType: 'ACCOUNT',
    useCase: 'TENANT_BOOKING',
    provider: 'WAHA',
    status: 'NO_CONECTADO',
    accountId: null,
    barberiaId: null,
    wabaId: null,
    phoneNumberId: null,
    displayPhoneNumber: null,
    verifiedName: null,
    connectedAt: null,
    disconnectedAt: null,
    webhookSubscribedAt: null,
    lastError: null,
    wahaSessionId: 'sesion-piloto',
    wahaInstanceId: null,
    wahaSessionState: null,
    metadataJson: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function mockPrisma({ existing }: { existing?: Record<string, unknown> | null } = {}) {
  (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel = {
    findFirst: async () => existing ?? null,
    create: async ({ data }: { data: Record<string, unknown> }) => {
      capturedCreateData = data;
      return { ...buildChannelRecord(), ...data, id: 'ch-waha-pilot-1' };
    },
  };
  (prisma as unknown as { technicalAuditLog: unknown }).technicalAuditLog = {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      capturedAudit = data;
      return { id: 'audit-1' };
    },
  };
  (prisma as unknown as { systemSecret: unknown }).systemSecret = {
    findUnique: async () => null,
  };
}

function resetCaptures() {
  capturedCreateData = null;
  capturedAudit = null;
}

test.after(() => {
  (prisma as unknown as { whatsAppChannel: unknown }).whatsAppChannel = originalWhatsAppChannelDelegate;
  (prisma as unknown as { technicalAuditLog: unknown }).technicalAuditLog = originalTechnicalAuditLogDelegate;
  (prisma as unknown as { systemSecret: unknown }).systemSecret = originalSystemSecretDelegate;
});

test('createWahaChannel: crea canal provider WAHA con wahaSessionId, status NO_CONECTADO y sin phoneNumberId', async () => {
  resetCaptures();
  mockPrisma();

  const channel = await createWahaChannel({
    wahaSessionId: 'sesion-piloto',
    requestedByUserId: 'user-1',
  });

  assert.equal(capturedCreateData?.provider, 'WAHA');
  assert.equal(capturedCreateData?.wahaSessionId, 'sesion-piloto');
  assert.equal(capturedCreateData?.status, 'NO_CONECTADO');
  assert.equal(capturedCreateData?.phoneNumberId, null);
  assert.equal(capturedCreateData?.wabaId, null);
  assert.equal(capturedCreateData?.ownerType, 'ACCOUNT');
  assert.equal(capturedCreateData?.useCase, 'TENANT_BOOKING');
  assert.equal(capturedCreateData?.accountId, null);
  assert.equal(capturedCreateData?.barberiaId, null);
  assert.equal(capturedCreateData?.wahaSessionState, null);

  assert.equal(channel.id, 'ch-waha-pilot-1');
  assert.equal(channel.provider, 'WAHA');
  assert.equal(channel.status, 'NO_CONECTADO');
  assert.equal(channel.ownerType, 'ACCOUNT');
  assert.equal(channel.phoneNumberIdMasked, null);

  assert.equal(capturedAudit?.action, 'WAHA_CHANNEL_CREATED');
  assert.equal(capturedAudit?.entityType, 'WhatsAppChannel');
  assert.equal(capturedAudit?.entityId, 'ch-waha-pilot-1');
  assert.equal(capturedAudit?.actorUserId, 'user-1');
});

test('createWahaChannel: ownerType PLATFORM usa useCase PLATFORM_COMMERCIAL y recibe displayPhoneNumber', async () => {
  resetCaptures();
  mockPrisma();

  const channel = await createWahaChannel({
    wahaSessionId: 'sesion-piloto-institucional',
    ownerType: 'PLATFORM',
    displayPhoneNumber: '+54 9 291 4444509',
    requestedByUserId: 'user-1',
  });

  assert.equal(capturedCreateData?.ownerType, 'PLATFORM');
  assert.equal(capturedCreateData?.useCase, 'PLATFORM_COMMERCIAL');
  assert.equal(capturedCreateData?.displayPhoneNumber, '+54 9 291 4444509');
  assert.equal(channel.ownerType, 'PLATFORM');
  assert.equal(channel.displayPhoneNumber, '+54 9 291 4444509');
});

test('createWahaChannel: rechaza wahaSessionId vacío con WAHA_CHANNEL_SESSION_ID_REQUIRED', async () => {
  resetCaptures();
  mockPrisma();

  await assert.rejects(
    createWahaChannel({ wahaSessionId: '   ', requestedByUserId: 'user-1' }),
    (error: unknown) => error instanceof Error && error.name === 'WAHA_CHANNEL_SESSION_ID_REQUIRED',
  );

  assert.equal(capturedCreateData, null, 'no debe intentar crear el canal');
  assert.equal(capturedAudit, null, 'no debe auditar un canal que no se creó');
});

test('createWahaChannel: rechaza wahaSessionId duplicado con WAHA_CHANNEL_DUPLICATE_SESSION_ID', async () => {
  resetCaptures();
  mockPrisma({ existing: buildChannelRecord() });

  await assert.rejects(
    createWahaChannel({ wahaSessionId: 'sesion-piloto', requestedByUserId: 'user-1' }),
    (error: unknown) => error instanceof Error && error.name === 'WAHA_CHANNEL_DUPLICATE_SESSION_ID',
  );

  assert.equal(capturedCreateData, null, 'no debe crear un canal duplicado');
  assert.equal(capturedAudit, null, 'no debe auditar un canal duplicado');
});
