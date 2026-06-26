import dotenv from 'dotenv';
import path from 'node:path';
import process from 'node:process';
import { prisma } from '../lib/prisma';
import { runAppointmentReminder24hSweep } from '../services/appointment-whatsapp-notifications.service';

function loadEnv() {
  const cwd = process.cwd();
  const envCandidates = [
    path.resolve(cwd, '.env'),
    path.resolve(cwd, 'apps/api/.env'),
    path.resolve(cwd, '../../.env'),
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../../../../.env'),
  ];

  for (const envPath of envCandidates) {
    dotenv.config({ path: envPath, override: false });
  }
}

function parseArgs(argv: string[]) {
  const result: Record<string, string> = {};

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) {
      continue;
    }

    result[token.slice(2)] = argv[index + 1] ?? '';
    index += 1;
  }

  return result;
}

function printUsage() {
  console.log([
    'Uso: tsx src/scripts/run-appointment-reminder-24h.ts [--now 2026-08-20T14:30:00.000Z] [--limit 200]',
    '',
    'Opciones:',
    '  --now    Ejecuta el barrido usando una fecha/hora ISO específica.',
    '  --limit  Máximo de turnos a examinar en la corrida (1-500, default 200).',
  ].join('\n'));
}

function parseOptionalDate(value: string | undefined) {
  if (!value) {
    return undefined;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('El valor de --now debe ser una fecha ISO válida.');
  }

  return parsed;
}

function parseOptionalLimit(value: string | undefined) {
  if (!value) {
    return undefined;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
    throw new Error('El valor de --limit debe ser un entero entre 1 y 500.');
  }

  return parsed;
}

async function main() {
  loadEnv();

  const args = parseArgs(process.argv.slice(2));
  if (args.help !== undefined) {
    printUsage();
    return;
  }

  const now = parseOptionalDate(args.now);
  const limit = parseOptionalLimit(args.limit);
  const startedAt = new Date();

  console.info(JSON.stringify({
    event: 'appointment_reminder_24h.started',
    startedAt: startedAt.toISOString(),
    now: now?.toISOString() ?? null,
    limit: limit ?? null,
  }));

  const summary = await runAppointmentReminder24hSweep({
    now,
    limit,
    requestedByUserId: null,
  });

  console.info(JSON.stringify({
    event: 'appointment_reminder_24h.completed',
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    now: summary.now,
    windowStart: summary.windowStart,
    windowEnd: summary.windowEnd,
    examined: summary.examined,
    candidates: summary.candidates,
    processed: summary.results.length,
    sent: summary.sent,
    skipped: summary.skipped,
    failed: summary.failed,
  }));

  if (summary.failed > 0) {
    console.error(JSON.stringify({
      event: 'appointment_reminder_24h.failed_items',
      failed: summary.failed,
      items: summary.results.filter((item) => !item.sent && !item.skipped),
    }));
    process.exitCode = 1;
  }
}

void main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos ejecutar el reminder 24h.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });