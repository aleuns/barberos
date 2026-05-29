import { readdirSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { applyTestEnvOverrides } from './test-env';

applyTestEnvOverrides();

function collectTestFiles(directory: string): string[] {
  const entries = readdirSync(directory, { withFileTypes: true });

  return entries.flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return collectTestFiles(fullPath);
    }

    return entry.isFile() && entry.name.endsWith('.test.ts') ? [fullPath] : [];
  });
}

const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const args = process.argv.slice(2);
const testTargets = args.length > 0 ? args : collectTestFiles('src');
const testConcurrency = process.env.API_TEST_CONCURRENCY?.trim() || '1';

const result = spawnSync(command, ['tsx', '--test', `--test-concurrency=${testConcurrency}`, ...testTargets], {
  stdio: 'inherit',
  env: process.env,
});

if (typeof result.status === 'number') {
  process.exit(result.status);
}

process.exit(1);
