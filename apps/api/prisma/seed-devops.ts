import process from 'node:process';
import { PrismaClient } from '@prisma/client';
import { assertDevSeedAllowed, resolveSeedEnvironment } from '../src/lib/seed-policy';

const prisma = new PrismaClient();

async function main() {
  const environment = resolveSeedEnvironment();
  assertDevSeedAllowed(environment);

  await prisma.devOpsAuthorizedSender.upsert({
    where: { phoneE164: '+5492915044843' },
    update: {
      displayName: 'Alejandro DevOps',
      role: 'OWNER',
      active: true,
    },
    create: {
      phoneE164: '+5492915044843',
      displayName: 'Alejandro DevOps',
      role: 'OWNER',
      active: true,
    },
  });

  await prisma.devOpsWorker.upsert({
    where: { slug: 'barberos' },
    update: {
      displayName: 'Barberos Local Worker',
      machineName: 'local-barberos',
      repoPath: '/home/alejandro/dev/barberos',
      canDeploy: false,
      active: true,
      capabilitiesJson: {
        localCopilotCli: true,
        repoKind: 'barberos',
      },
    },
    create: {
      slug: 'barberos',
      displayName: 'Barberos Local Worker',
      machineName: 'local-barberos',
      repoPath: '/home/alejandro/dev/barberos',
      canDeploy: false,
      active: true,
      capabilitiesJson: {
        localCopilotCli: true,
        repoKind: 'barberos',
      },
    },
  });

  await prisma.devOpsWorker.upsert({
    where: { slug: 'barber' },
    update: {
      displayName: 'Barber Local Worker',
      machineName: 'local-barber',
      repoPath: '/home/alejandro/dev/barber',
      canDeploy: false,
      active: true,
      capabilitiesJson: {
        localCopilotCli: true,
        repoKind: 'barber',
      },
    },
    create: {
      slug: 'barber',
      displayName: 'Barber Local Worker',
      machineName: 'local-barber',
      repoPath: '/home/alejandro/dev/barber',
      canDeploy: false,
      active: true,
      capabilitiesJson: {
        localCopilotCli: true,
        repoKind: 'barber',
      },
    },
  });

  console.log('✅ Seed DevOps local aplicada');
}

void main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
