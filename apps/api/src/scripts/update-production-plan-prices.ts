import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import dotenv from 'dotenv';

type CliArgs = Record<string, string>;

type PriceInput = {
  professionalMonthly: number;
  professionalAnnual: number;
  multiBranchMonthly: number;
  multiBranchAnnual: number;
};

const envCandidates = [
  '.env',
  'apps/api/.env',
  '../../.env',
];

function loadEnv() {
  const cwd = process.cwd();
  for (const candidate of envCandidates) {
    dotenv.config({ path: path.resolve(cwd, candidate), override: false });
  }
}

function parseArgs(argv: string[]) {
  const args: CliArgs = {};

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) {
      continue;
    }

    args[token.slice(2)] = argv[index + 1] ?? '';
    index += 1;
  }

  return args;
}

function printUsage() {
  console.log([
    'Uso:',
    'npm run plan-prices:update -w @barberos/api -- \\',
    '  --professional-monthly 52000 \\',
    '  --professional-annual 520000 \\',
    '  --multi-branch-monthly 78000 \\',
    '  --multi-branch-annual 780000 \\',
    '  [--target-env-file /home/ubuntu/barber-manager/.env.production]',
    '',
    'Por defecto intenta usar, en este orden:',
    '1. --target-env-file',
    '2. PLAN_PRICE_ENV_FILE',
    '3. BACKUP_ENV_FILE',
    '4. .env.production en el cwd',
    '5. apps/api/.env.production en el cwd',
    '',
    'Nota: no uses --env-file porque en Node 20 es un flag reservado del runtime.',
  ].join('\n'));
}

function parseRequiredPrice(args: CliArgs, key: string) {
  const rawValue = args[key];
  if (!rawValue) {
    throw new Error(`Falta --${key}`);
  }

  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`--${key} debe ser un entero mayor o igual a 0`);
  }

  return parsed;
}

function resolveTargetEnvFile(args: CliArgs) {
  const explicit = args['target-env-file'] || process.env.PLAN_PRICE_ENV_FILE || process.env.BACKUP_ENV_FILE;
  if (explicit) {
    return path.resolve(explicit);
  }

  const cwd = process.cwd();
  const fallbacks = [
    path.resolve(cwd, '.env.production'),
    path.resolve(cwd, 'apps/api/.env.production'),
  ];

  const found = fallbacks.find((candidate) => fs.existsSync(candidate));
  if (found) {
    return found;
  }

  throw new Error('No pudimos resolver el archivo de entorno de producción. Pasá --target-env-file /ruta/.env.production');
}

function upsertEnvVar(content: string, key: string, value: string) {
  const line = `${key}="${value}"`;
  const pattern = new RegExp(`^${key}=.*$`, 'm');

  if (pattern.test(content)) {
    return content.replace(pattern, line);
  }

  const trimmed = content.replace(/\s*$/, '');
  return `${trimmed}\n${line}\n`;
}

function buildBackupPath(filePath: string) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  return `${filePath}.bak.${timestamp}`;
}

function syncPrices(content: string, prices: PriceInput) {
  let next = content;
  next = upsertEnvVar(next, 'PLAN_PROFESSIONAL_MONTHLY', String(prices.professionalMonthly));
  next = upsertEnvVar(next, 'PLAN_PROFESSIONAL_ANNUAL', String(prices.professionalAnnual));
  next = upsertEnvVar(next, 'PLAN_MULTI_BRANCH_MONTHLY', String(prices.multiBranchMonthly));
  next = upsertEnvVar(next, 'PLAN_MULTI_BRANCH_ANNUAL', String(prices.multiBranchAnnual));

  // Mantiene alineados los aliases mensuales históricos usados para Mercado Pago si existen o si querés dejar coherencia explícita.
  next = upsertEnvVar(next, 'MERCADOPAGO_PROFESSIONAL_PRICE', String(prices.professionalMonthly));
  next = upsertEnvVar(next, 'MERCADOPAGO_MULTI_BRANCH_PRICE', String(prices.multiBranchMonthly));

  if (/^MERCADO_PAGO_PROFESSIONAL_PRICE=/m.test(next)) {
    next = upsertEnvVar(next, 'MERCADO_PAGO_PROFESSIONAL_PRICE', String(prices.professionalMonthly));
  }

  if (/^MERCADO_PAGO_MULTI_BRANCH_PRICE=/m.test(next)) {
    next = upsertEnvVar(next, 'MERCADO_PAGO_MULTI_BRANCH_PRICE', String(prices.multiBranchMonthly));
  }

  return next;
}

function readPrices(args: CliArgs): PriceInput {
  return {
    professionalMonthly: parseRequiredPrice(args, 'professional-monthly'),
    professionalAnnual: parseRequiredPrice(args, 'professional-annual'),
    multiBranchMonthly: parseRequiredPrice(args, 'multi-branch-monthly'),
    multiBranchAnnual: parseRequiredPrice(args, 'multi-branch-annual'),
  };
}

async function main() {
  loadEnv();

  const args = parseArgs(process.argv.slice(2));
  if (args.help === 'true' || args.help === '' || args.h === '') {
    printUsage();
    return;
  }

  const envFilePath = resolveTargetEnvFile(args);
  if (!fs.existsSync(envFilePath)) {
    throw new Error(`No existe el archivo indicado: ${envFilePath}`);
  }

  const prices = readPrices(args);
  const currentContent = fs.readFileSync(envFilePath, 'utf8');
  const nextContent = syncPrices(currentContent, prices);

  if (nextContent === currentContent) {
    console.log(JSON.stringify({ ok: true, changed: false, envFilePath, prices }, null, 2));
    return;
  }

  const backupPath = buildBackupPath(envFilePath);
  fs.copyFileSync(envFilePath, backupPath);
  fs.writeFileSync(envFilePath, nextContent, 'utf8');

  console.log(JSON.stringify({
    ok: true,
    changed: true,
    envFilePath,
    backupPath,
    prices,
    note: 'Rebuild y redeploy de web/landing si esos precios se consumen en build-time.',
  }, null, 2));
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'No pudimos actualizar los precios de producción.');
  printUsage();
  process.exitCode = 1;
});