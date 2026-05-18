import dotenv from 'dotenv';
import path from 'node:path';
import process from 'node:process';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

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
  let email: string | null = null;
  let confirm: string | null = null;
  let actor: string | null = null;

  for (let index = 0; index < argv.length; index += 1) {
    const part = argv[index];

    if (part === '--confirm') {
      confirm = argv[index + 1] ?? null;
      index += 1;
      continue;
    }

    if (part === '--actor') {
      actor = argv[index + 1] ?? null;
      index += 1;
      continue;
    }

    if (!part.startsWith('--') && !email) {
      email = part;
    }
  }

  return { email, confirm, actor };
}

async function main() {
  loadEnv();

  const { email, confirm, actor } = parseArgs(process.argv.slice(2));

  if (!email) {
    throw new Error('Uso: npm run superadmin:promote -- usuario@dominio.com --confirm "PROMOTE usuario@dominio.com TO SUPERADMIN"');
  }

  const expectedSecret = process.env.SUPERADMIN_BOOTSTRAP_SECRET;
  const providedSecret = process.env.SUPERADMIN_BOOTSTRAP_INPUT;

  if (!expectedSecret) {
    throw new Error('Falta SUPERADMIN_BOOTSTRAP_SECRET en el entorno del API.');
  }

  if (!providedSecret || providedSecret !== expectedSecret) {
    throw new Error('El secreto de bootstrap es invalido o no fue provisto en SUPERADMIN_BOOTSTRAP_INPUT.');
  }

  const expectedConfirmation = `PROMOTE ${email} TO SUPERADMIN`;
  if (confirm !== expectedConfirmation) {
    throw new Error(`Confirmacion invalida. Debe ser exactamente: ${expectedConfirmation}`);
  }

  const user = await prisma.usuario.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      activo: true,
      platformRole: true,
    },
  });

  if (!user) {
    throw new Error(`No existe un usuario con email ${email}.`);
  }

  if (!user.activo) {
    throw new Error(`El usuario ${email} esta inactivo.`);
  }

  if (user.platformRole === 'SUPERADMIN') {
    console.log(JSON.stringify({
      ok: true,
      promoted: false,
      message: 'El usuario ya tiene platformRole SUPERADMIN.',
      userId: user.id,
      email: user.email,
    }, null, 2));
    return;
  }

  const actorLabel = actor ?? process.env.SUPERADMIN_BOOTSTRAP_ACTOR ?? process.env.USER ?? 'manual-bootstrap';

  const updated = await prisma.$transaction(async (tx) => {
    const promotedUser = await tx.usuario.update({
      where: { id: user.id },
      data: { platformRole: 'SUPERADMIN' },
      select: {
        id: true,
        email: true,
        platformRole: true,
      },
    });

    await tx.technicalAuditLog.create({
      data: {
        actorUserId: null,
        action: 'PLATFORM_ROLE_PROMOTED_TO_SUPERADMIN',
        entityType: 'Usuario',
        entityId: promotedUser.id,
        metadataJson: {
          targetEmail: promotedUser.email,
          previousPlatformRole: user.platformRole,
          newPlatformRole: promotedUser.platformRole,
          actorLabel,
          executedByOsUser: process.env.USER ?? null,
          mode: 'bootstrap-script',
        },
      },
    });

    return promotedUser;
  });

  console.log(JSON.stringify({
    ok: true,
    promoted: true,
    userId: updated.id,
    email: updated.email,
    platformRole: updated.platformRole,
    actor: actorLabel,
  }, null, 2));
}

void main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos promover el usuario a SUPERADMIN.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });