import dotenv from 'dotenv';
import path from 'node:path';
import process from 'node:process';
import { prisma } from '../lib/prisma';
import { resolveRebillRuntimeConfig } from '../services/rebill-config.service';
import { reconcilePendingRebillSubscriptions } from '../services/rebill-subscriptions.service';

type CliArgs = {
  dryRun: boolean;
  limit: number;
  accountId: string | null;
  verboseSafe: boolean;
};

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

function parseArgs(argv: string[]): CliArgs {
  let dryRun = false;
  let verboseSafe = false;
  let limit = 50;
  let accountId: string | null = null;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--dry-run') {
      dryRun = true;
      continue;
    }

    if (token === '--verbose-safe') {
      verboseSafe = true;
      continue;
    }

    if (token === '--limit') {
      const raw = argv[index + 1] ?? '';
      const parsed = Number.parseInt(raw, 10);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error('El flag --limit debe ser un entero positivo.');
      }
      limit = parsed;
      index += 1;
      continue;
    }

    if (token === '--account-id') {
      accountId = (argv[index + 1] ?? '').trim() || null;
      if (!accountId) {
        throw new Error('El flag --account-id requiere un valor.');
      }
      index += 1;
    }
  }

  return { dryRun, limit, accountId, verboseSafe };
}

async function main() {
  loadEnv();
  const args = parseArgs(process.argv.slice(2));
  const runtime = await resolveRebillRuntimeConfig();

  if (!runtime.enabled) {
    throw new Error('Rebill está deshabilitado. Activá REBILL_ENABLED antes de ejecutar la reconciliación.');
  }

  if (!runtime.operational) {
    throw new Error(runtime.errorMessage ?? 'Rebill no está operativo. Revisá la configuración antes de ejecutar la reconciliación.');
  }

  const result = await reconcilePendingRebillSubscriptions({
    dryRun: args.dryRun,
    limit: args.limit,
    accountId: args.accountId ?? undefined,
  });

  const summary = {
    ok: true,
    mode: args.dryRun ? 'dry-run' : 'apply',
    environment: runtime.environment,
    scanned: result.scanned,
    candidates: result.candidates,
    changed: result.changed,
    unchanged: result.unchanged,
    issues: result.issues,
    failed: result.failed,
    durationMs: result.durationMs,
  };

  if (args.verboseSafe) {
    console.log(JSON.stringify({
      ...summary,
      results: result.results.map((entry) => ({
        subscriptionId: entry.subscriptionId,
        accountId: entry.accountId,
        status: entry.status,
        changed: entry.changed,
        issue: entry.issue,
        error: entry.error ?? null,
        remoteStatus: entry.normalized?.remoteStatus ?? null,
        remotePlanId: entry.normalized?.remotePlanId ?? null,
      })),
    }, null, 2));
    return;
  }

  console.log(JSON.stringify(summary, null, 2));
}

void main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos ejecutar la reconciliación Rebill.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });