import { readdirSync } from 'node:fs';
import path from 'node:path';
import { applyTestEnvOverrides, assertTestDatabaseUrl } from './test-env';
import { ensureDatabaseExists, resetTestDatabase, runCommand } from './test-db';

// Comando seguro para agentes: valida que la DB sea de test descartable,
// la resetea y corre los tests. Nunca toca dev ni producción.

const { databaseUrl } = applyTestEnvOverrides();

assertTestDatabaseUrl(databaseUrl);

const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';

// 1. cliente prisma generado (idempotente).
runCommand(command, ['prisma', 'generate']);

// 2. base de test descartable: crear si falta + reset seguro.
ensureDatabaseExists(databaseUrl);
resetTestDatabase();

// 3. correr tests (focal si se pasan archivos, suite completa si no).
function collectTestFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return collectTestFiles(fullPath);
    }

    return entry.isFile() && entry.name.endsWith('.test.ts') ? [fullPath] : [];
  });
}

const args = process.argv.slice(2);
const targets = args.length > 0 ? args : collectTestFiles('src');
const concurrency = process.env.API_TEST_CONCURRENCY?.trim() || '1';

runCommand(command, ['tsx', '--test', `--test-concurrency=${concurrency}`, ...targets]);
