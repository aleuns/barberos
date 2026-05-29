import { spawnSync } from 'node:child_process';
import { applyTestEnvOverrides } from './test-env';

const { databaseUrl } = applyTestEnvOverrides();

function runCommand(command: string, args: string[]) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    env: process.env,
  });

  if (typeof result.status === 'number' && result.status !== 0) {
    process.exit(result.status);
  }

  if (typeof result.status !== 'number') {
    process.exit(1);
  }
}

function ensureDatabaseExists(urlValue: string) {
  const parsed = new URL(urlValue);
  const databaseName = parsed.pathname.replace(/^\//, '');

  if (!databaseName) {
    throw new Error('No pudimos detectar el nombre de la base para tests.');
  }

  const adminUrl = new URL(urlValue);
  adminUrl.pathname = '/postgres';
  adminUrl.searchParams.delete('schema');
  const escapedDatabaseName = databaseName.replace(/'/g, "''");

  const lookup = spawnSync('psql', [adminUrl.toString(), '-Atqc', `SELECT 1 FROM pg_database WHERE datname = '${escapedDatabaseName}'`], {
    encoding: 'utf8',
    env: process.env,
  });

  if (lookup.error) {
    throw lookup.error;
  }

  if (lookup.status !== 0) {
    process.stderr.write(lookup.stderr ?? '');
    process.exit(lookup.status ?? 1);
  }

  if ((lookup.stdout ?? '').trim() === '1') {
    return;
  }

  runCommand('createdb', ['--maintenance-db', adminUrl.toString(), databaseName]);
}

ensureDatabaseExists(databaseUrl);

const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
runCommand(command, ['prisma', 'db', 'push', '--skip-generate', '--accept-data-loss', '--force-reset']);
