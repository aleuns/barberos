import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { applyTestEnvOverrides, assertTestDatabaseUrl } from './test-env';
import { ensureDatabaseExists } from './test-db';

// Deliberately limited to local disposable databases. Never accepts a target URL.
const { databaseUrl } = applyTestEnvOverrides();
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const scratch = mkdtempSync(path.join(os.tmpdir(), 'conversation-migrations-'));
const base = 'b514395';
const beforeHardening = '6591b53';
const runId = `${Date.now().toString(36)}_${process.pid}`;
function snapshot(ref: string) {
  const directory = path.join(scratch, ref);
  const files = execFileSync('git', ['ls-tree', '-r', '--name-only', ref, 'apps/api/prisma/migrations', 'apps/api/prisma/schema.prisma'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
  for (const file of files) {
    const target = path.join(directory, file.replace('apps/api/prisma/', ''));
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, execFileSync('git', ['show', `${ref}:${file}`], { cwd: root }));
  }
  return path.join(directory, 'schema.prisma');
}
const baseSchema = snapshot(base);
const previousSchema = snapshot(beforeHardening);
const currentDir = path.join(scratch, 'current');
cpSync(path.join(root, 'apps/api/prisma'), currentDir, { recursive: true });
const currentSchema = path.join(currentDir, 'schema.prisma');

function runPrisma(url: string, args: string[], expectedExitCode = 0) {
  const result = spawnSync(path.join(root, 'node_modules/.bin/prisma'), args, {
    cwd: scratch, encoding: 'utf8', env: { ...process.env, DATABASE_URL: url }, maxBuffer: 10 * 1024 * 1024,
  });
  if (result.status !== expectedExitCode) throw new Error(`Prisma exit ${result.status}; expected ${expectedExitCode}: ${(result.stderr || result.stdout).replaceAll(url, '[local test DB]')}`);
  return result.stdout;
}
function prepare(name: string) {
  const url = new URL(databaseUrl);
  url.pathname = `/${name.replace(/_test$/, '')}_${runId}_test`;
  assertTestDatabaseUrl(url.toString());
  ensureDatabaseExists(url.toString());
  console.log(`Created local disposable database ${url.pathname.slice(1)}`);
  return url.toString();
}

function assertSchemaMatches(url: string, name: string) {
  const diff = runPrisma(url, ['migrate', 'diff', '--from-url', url, '--to-schema-datamodel', currentSchema, '--script', '--exit-code']);
  writeFileSync(path.join(scratch, `${name}-schema-diff.sql`), diff);
  console.log(`PASS: ${name} schema equals schema.prisma (migrate diff exit 0)`);
}

async function main() {
  const emptyUrl = prepare('barberia_manager_conversation_empty_test');
  runPrisma(emptyUrl, ['migrate', 'deploy', '--schema', currentSchema]);
  assertSchemaMatches(emptyUrl, 'fresh');
  console.log('PASS: complete migration history from empty local test database');
  const upgradeUrl = prepare('barberia_manager_conversation_upgrade_test');
  runPrisma(upgradeUrl, ['migrate', 'deploy', '--schema', baseSchema]);
  const db = new PrismaClient({ datasources: { db: { url: upgradeUrl } } });
  try {
    await db.planCatalog.create({ data: { code: 'INITIAL', name: 'Fixture plan' } });
    const owner = await db.usuario.create({ data: { nombre: 'Migration', apellido: 'Fixture', email: 'migration-fixture@example.test', passwordHash: 'not-a-password' } });
    const account = await db.cuenta.create({ data: { ownerId: owner.id, businessName: 'Upgrade fixture', slug: 'upgrade-fixture' } });
    const shop = await db.barberia.create({ data: { cuentaId: account.id, nombre: 'Upgrade fixture', pais: 'Argentina', sucursales: { create: { nombre: 'Principal' } } }, include: { sucursales: true } });
    const branch = shop.sucursales[0]!;
    const professional = await db.barbero.create({ data: { barberiaId: shop.id, sucursalId: branch.id, nombre: 'Fixture', apellido: 'Professional', telefono: '5491111111111' } });
    const client = await db.cliente.create({ data: { barberiaId: shop.id, sucursalId: branch.id, nombre: 'Fixture', apellido: 'Client', telefono: '5491122222222' } });
    const service = await db.servicio.create({ data: { barberiaId: shop.id, nombre: 'Fixture service', categoria: 'Test', duracionMinutos: 30, precio: 1000 } });
    const turno = await db.turno.create({ data: { barberiaId: shop.id, sucursalId: branch.id, clienteId: client.id, barberoId: professional.id, servicioId: service.id, fecha: new Date('2026-10-01'), horaInicio: '12:00', horaFin: '12:30', estado: 'CONFIRMADO' } });
    const channel = await db.whatsAppChannel.create({ data: { ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', provider: 'WAHA', accountId: account.id, barberiaId: shop.id, wahaSessionId: 'migration-session' } });
    const thread = await db.conversationThread.create({ data: { channel: 'WHATSAPP', provider: 'WAHA', externalContactKey: 'migration-thread', whatsappChannelId: channel.id, cuentaId: account.id, barberiaId: shop.id, mode: 'HUMAN_ACTIVE' } });
    const session = await db.whatsAppBookingSession.create({ data: { threadId: thread.id, whatsappChannelId: channel.id, accountId: account.id, barberiaId: shop.id, state: 'BOOKING_CREATED', createdTurnoId: turno.id } });
    const message = await db.conversationMessage.create({ data: { threadId: thread.id, channel: 'WHATSAPP', provider: 'WAHA', direction: 'INBOUND', textBody: 'Legacy history' } });
    await db.$executeRaw`INSERT INTO "CommunicationWebhookEvent" ("id", "channel", "provider", "eventType", "dedupeKey", "processingStatus", "updatedAt") VALUES ('legacy-webhook','WHATSAPP','WAHA','MESSAGE_TEXT','legacy-webhook','PROCESSED',NOW())`;
    runPrisma(upgradeUrl, ['migrate', 'deploy', '--schema', previousSchema]);
    // Create the prior intent format without asking the current client for its new column.
    await db.$executeRaw`INSERT INTO "AppointmentNotificationIntent" ("id","turnoId","barberiaId","cuentaId","eventType","eventKey","status","updatedAt") VALUES ('legacy-intent',${turno.id},${shop.id},${account.id},'CONFIRMED','legacy-intent-key','PROCESSING',NOW())`;
    const outgoing = await db.conversationMessage.create({ data: { threadId: thread.id, channel: 'WHATSAPP', provider: 'WAHA', direction: 'OUTBOUND', cuentaId: account.id, barberiaId: shop.id, textBody: 'Legacy confirmation', payloadJson: { metadata: { appointmentNotificationIntentId: 'legacy-intent' } } } });
    runPrisma(upgradeUrl, ['migrate', 'deploy', '--schema', currentSchema]);
    assert.deepEqual(await db.turno.findUnique({ where: { id: turno.id } }), turno);
    assert.deepEqual(await db.whatsAppBookingSession.findUnique({ where: { id: session.id } }), session);
    assert.deepEqual(await db.conversationThread.findUnique({ where: { id: thread.id } }), thread);
    assert.deepEqual(await db.conversationMessage.findUnique({ where: { id: message.id } }), message);
    const preservedWebhook = await db.communicationWebhookEvent.findUniqueOrThrow({ where: { id: 'legacy-webhook' } });
    assert.equal(preservedWebhook.processingStatus, 'PROCESSED');
    assert.equal(preservedWebhook.leaseOwner, null);
    assert.equal(preservedWebhook.attemptCount, 0);
    const legacyIntent = await db.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: 'legacy-intent' } });
    assert.equal(legacyIntent.conversationMessageId, outgoing.id);
    assert.equal(legacyIntent.status, 'UNKNOWN');
    assert.equal(legacyIntent.nextAttemptAt, null);
    assert.equal(await db.bookingOperation.count(), 0);
    console.log('PASS: upgrade from b514395 preserves account, booking, conversation, session, message and processed webhook; legacy uncertain intent is quarantined and linked');
    assertSchemaMatches(upgradeUrl, 'upgrade');
    const duplicate = { turnoId: turno.id, barberiaId: shop.id, cuentaId: account.id, eventType: 'BOOKING_CONFIRMED', eventKey: 'duplicate-message', conversationMessageId: outgoing.id };
    await assert.rejects(db.appointmentNotificationIntent.create({ data: duplicate }), (error: unknown) => (error as { code?: string }).code === 'P2002');
    await assert.rejects(db.appointmentNotificationIntent.create({ data: { ...duplicate, eventKey: 'invalid-message', conversationMessageId: 'missing-message' } }), (error: unknown) => (error as { code?: string }).code === 'P2003');
    await db.appointmentNotificationIntent.createMany({ data: ['null-one', 'null-two'].map((eventKey) => ({ ...duplicate, eventKey, conversationMessageId: null })) });
    await db.conversationMessage.delete({ where: { id: outgoing.id } });
    const afterDeletion = await db.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: legacyIntent.id } });
    assert.equal(afterDeletion.conversationMessageId, null);
    assert.equal(afterDeletion.status, 'UNKNOWN');
    console.log('PASS: unique message link, foreign key, nullable pre-delivery intents and SET NULL without retrying terminal intent');
    // Negative control: compare to the older schema; drift must return 2, never a false green.
    runPrisma(upgradeUrl, ['migrate', 'diff', '--from-url', upgradeUrl, '--to-schema-datamodel', previousSchema, '--exit-code'], 2);
    console.log('PASS: negative control detects schema drift (migrate diff exit 2)');
    console.log('AUDIT PASSED: fresh install, upgrade, data preservation, constraints and schema parity');
  } finally { await db.$disconnect(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
