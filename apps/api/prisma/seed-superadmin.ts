import process from 'node:process';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import {
  assertStrongSuperadminPassword,
  assertSuperadminSeedAllowed,
  describeSeedMode,
  parseBooleanEnv,
  resolveSuperadminEmail,
  resolveSuperadminPassword,
  resolveSeedEnvironment,
  splitDisplayName,
} from '../src/lib/seed-policy';
import { loadSeedEnv, recordSeedAudit } from './seed-support';

const prisma = new PrismaClient();

async function main() {
  loadSeedEnv();

  const environment = resolveSeedEnvironment();
  const allowProduction = parseBooleanEnv(process.env.ALLOW_PRODUCTION_SUPERADMIN_SEED);
  const resetPassword = parseBooleanEnv(process.env.SUPERADMIN_RESET_PASSWORD);

  assertSuperadminSeedAllowed(environment, { allowProduction });

  const email = resolveSuperadminEmail();
  const displayName = process.env.SUPERADMIN_NAME?.trim() || 'Administrador Sistema';
  const password = resolveSuperadminPassword();
  const parsedName = splitDisplayName(displayName);

  const existing = await prisma.usuario.findUnique({
    where: { email },
    select: {
      id: true,
      nombre: true,
      apellido: true,
      activo: true,
      platformRole: true,
    },
  });

  const needsPassword = !existing || resetPassword;
  if (needsPassword) {
    if (!password) {
      throw new Error('SUPERADMIN_PASSWORD es obligatoria para crear el superadmin o resetear su password.');
    }

    assertStrongSuperadminPassword(password);
  }

  const passwordHash = needsPassword ? await bcrypt.hash(password, 10) : undefined;

  let created = false;
  let passwordUpdated = false;
  created = !existing;
  passwordUpdated = Boolean(passwordHash);

  const user = await prisma.usuario.upsert({
    where: { email },
    create: {
      nombre: parsedName.nombre,
      apellido: parsedName.apellido,
      email,
      passwordHash: passwordHash!,
      activo: true,
      platformRole: 'SUPERADMIN',
    },
    update: {
      nombre: parsedName.nombre,
      apellido: parsedName.apellido,
      activo: true,
      platformRole: 'SUPERADMIN',
      ...(passwordHash ? { passwordHash } : {}),
    },
    select: { id: true },
  });

  const action = created
    ? 'SUPERADMIN_BOOTSTRAP_CREATED'
    : passwordUpdated
      ? 'SUPERADMIN_BOOTSTRAP_PASSWORD_RESET'
      : 'SUPERADMIN_BOOTSTRAP_UPDATED';

  await recordSeedAudit(prisma, action, {
    email,
    environment,
    script: 'seed:superadmin',
    created,
    passwordReset: passwordUpdated,
    timestamp: new Date().toISOString(),
  });

  console.log('✅ Superadmin asegurado correctamente');
  console.log(`Email: ${email}`);
  console.log('Platform role: SUPERADMIN');
  console.log('Activo: true');
  console.log(`Usuario creado: ${created ? 'sí' : 'no'}`);
  console.log(`Password actualizada: ${passwordUpdated ? 'sí' : 'no'}`);
  console.log(`Modo: ${describeSeedMode(environment)}`);
  console.log(`User ID: ${user.id}`);
}

void main()
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos asegurar el superadmin.');
    process.exitCode = 1;
    try {
      await recordSeedAudit(prisma, 'SUPERADMIN_BOOTSTRAP_ABORTED', {
        script: 'seed:superadmin',
        error: error instanceof Error ? error.message : 'unknown-error',
        timestamp: new Date().toISOString(),
      });
    } catch {
      // ignore audit failure on abort
    }
  })
  .finally(async () => {
    await prisma.$disconnect();
  });