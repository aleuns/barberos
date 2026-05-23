import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Prisma } from '@prisma/client';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';

type PackageInfo = {
  name: string;
  version: string;
};

function workspaceRoot() {
  return path.resolve(__dirname, '../../../..');
}

async function readJsonFile<T>(filePath: string) {
  const raw = await readFile(filePath, 'utf8');
  return JSON.parse(raw) as T;
}

async function readPackageInfo(filePath: string) {
  return readJsonFile<PackageInfo>(filePath);
}

async function readVersionFile() {
  const versionPath = path.resolve(workspaceRoot(), 'VERSION');
  const raw = await readFile(versionPath, 'utf8');
  return raw.trim();
}

async function resolveProductVersion(rootPackageVersion: string) {
  if (env.APP_VERSION?.trim()) {
    return env.APP_VERSION.trim();
  }

  try {
    const version = await readVersionFile();
    if (version) {
      return version;
    }
  } catch {
    // Fallback handled below.
  }

  return rootPackageVersion;
}

async function resolveLatestPrismaMigration() {
  try {
    const result = await prisma.$queryRaw<Array<{ migration_name: string; finished_at: Date | null }>>`
      SELECT migration_name, finished_at
      FROM _prisma_migrations
      ORDER BY finished_at DESC NULLS LAST, migration_name DESC
      LIMIT 1
    `;

    const latest = result[0] ?? null;
    return {
      latestMigration: latest?.migration_name ?? null,
      latestMigrationFinishedAt: latest?.finished_at?.toISOString() ?? null,
      warning: null as string | null,
    };
  } catch (error) {
    return {
      latestMigration: null,
      latestMigrationFinishedAt: null,
      warning: error instanceof Error
        ? 'No se pudo consultar _prisma_migrations.'
        : 'No se pudo consultar _prisma_migrations.',
    };
  }
}

export async function getSystemVersionSnapshot() {
  const rootDir = workspaceRoot();
  const [rootPackage, apiPackage, webPackage, landingPackage, prismaMigration] = await Promise.all([
    readPackageInfo(path.resolve(rootDir, 'package.json')),
    readPackageInfo(path.resolve(rootDir, 'apps/api/package.json')),
    readPackageInfo(path.resolve(rootDir, 'apps/web/package.json')),
    readPackageInfo(path.resolve(rootDir, 'apps/landing/package.json')),
    resolveLatestPrismaMigration(),
  ]);

  const productVersion = await resolveProductVersion(rootPackage.version);
  const gitSha = env.GIT_SHA?.trim() ? env.GIT_SHA.trim().slice(0, 7) : 'local/dev';
  const buildDate = env.BUILD_DATE?.trim() ? env.BUILD_DATE.trim() : new Date().toISOString();

  return {
    product: 'Barber Manager',
    environment: env.APP_ENV,
    version: productVersion,
    commitSha: gitSha,
    buildDate,
    nodeVersion: process.version,
    prismaClientVersion: Prisma.prismaVersion.client,
    latestPrismaMigration: prismaMigration.latestMigration,
    latestPrismaMigrationFinishedAt: prismaMigration.latestMigrationFinishedAt,
    warnings: prismaMigration.warning ? [prismaMigration.warning] : [],
    components: {
      root: {
        name: rootPackage.name,
        version: rootPackage.version,
      },
      api: {
        name: apiPackage.name,
        version: apiPackage.version,
      },
      web: {
        name: webPackage.name,
        version: webPackage.version,
      },
      landing: {
        name: landingPackage.name,
        version: landingPackage.version,
      },
    },
  };
}