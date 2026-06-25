import { DevOpsApprovalStatus, DevOpsApprovalType, DevOpsAuthorizedSenderRole, DevOpsJobEventType, DevOpsJobRiskLevel, DevOpsJobStatus, Prisma } from '@prisma/client';
import { env } from '../lib/env';
import { normalizePhone } from '../lib/phone';
import { prisma } from '../lib/prisma';
import { sendConversationTextMessage } from './conversation-engine.service';

const deployConfirmationPhrase = 'CONFIRMO PRODUCCION';
const devopsCommandPrefixes = ['/dev', '/devs', '/estado', '/cancelar', '/deploy'] as const;

export type DevOpsWorkerHeartbeatInput = {
  machineName?: string | null;
  repoPath?: string | null;
  capabilitiesJson?: Prisma.InputJsonValue | null;
  canDeploy?: boolean | null;
};

export type DevOpsJobEventInput = {
  type: keyof typeof DevOpsJobEventType;
  message: string;
  metadataJson?: Prisma.InputJsonValue | null;
};

export type DevOpsJobReportInput = {
  status: keyof typeof DevOpsJobStatus;
  branchName?: string | null;
  stdoutSnippet?: string | null;
  stderrSnippet?: string | null;
  exitCode?: number | null;
  changedFilesJson?: Prisma.InputJsonValue | null;
  diffStat?: string | null;
  validationJson?: Prisma.InputJsonValue | null;
};

export type DevOpsDeployReportInput = {
  status: 'DEPLOYING' | 'DEPLOYED' | 'FAILED' | 'FAILED_DEPLOY_NOT_CONFIGURED';
  stdoutSnippet?: string | null;
  stderrSnippet?: string | null;
  exitCode?: number | null;
  validationJson?: Prisma.InputJsonValue | null;
};

export type DevOpsWhatsappCommandInput = {
  phoneNumber: string;
  text: string;
  sourceThreadId: string;
  sourceMessageId: string;
};

function truncateText(value: string | null | undefined, maxLength = 1200) {
  if (!value) {
    return null;
  }

  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  return normalized.length <= maxLength ? normalized : `${normalized.slice(0, maxLength - 1)}...`;
}

function normalizePrompt(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

function parseCommandPrefix(text: string) {
  const lower = text.trim().toLowerCase();
  return devopsCommandPrefixes.find((prefix) => lower === prefix || lower.startsWith(`${prefix} `)) ?? null;
}

function detectRiskLevel(prompt: string) {
  if (/(deploy|producci[oó]n|production|migrat|schema\.prisma|payment|payments|mercado|rebill|provider|secret|\.env)/i.test(prompt)) {
    return DevOpsJobRiskLevel.CRITICAL;
  }

  if (/(docker|nginx|infra|database|rollback)/i.test(prompt)) {
    return DevOpsJobRiskLevel.HIGH;
  }

  if (/(build|test|validaci[oó]n|worker|api|web|landing)/i.test(prompt)) {
    return DevOpsJobRiskLevel.MEDIUM;
  }

  return DevOpsJobRiskLevel.LOW;
}

function normalizeChangedFiles(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }

  return value.filter((item): item is string => typeof item === 'string');
}

function toNullableJsonValue(value: Prisma.InputJsonValue | null | undefined) {
  return value === undefined ? undefined : value === null ? Prisma.JsonNull : value;
}

function isTerminalCancelStatus(status: DevOpsJobStatus) {
  return status === DevOpsJobStatus.DEPLOYED || status === DevOpsJobStatus.CANCELLED;
}

function isDeployRequestableStatus(status: DevOpsJobStatus) {
  return status === DevOpsJobStatus.READY_FOR_REVIEW || status === DevOpsJobStatus.DEPLOY_APPROVAL_PENDING;
}

function isClaimableStatus(status: DevOpsJobStatus) {
  return status === DevOpsJobStatus.PENDING || status === DevOpsJobStatus.DEPLOY_APPROVAL_PENDING;
}

function isExecutionFinishedStatus(status: DevOpsJobStatus) {
  return status === DevOpsJobStatus.READY_FOR_REVIEW
    || status === DevOpsJobStatus.VALIDATION_FAILED
    || status === DevOpsJobStatus.BLOCKED_SENSITIVE_CHANGE
    || status === DevOpsJobStatus.FAILED
    || status === DevOpsJobStatus.FAILED_DIRTY_REPO
    || status === DevOpsJobStatus.CANCELLED;
}

function isDeployFinishedStatus(status: DevOpsJobStatus) {
  return status === DevOpsJobStatus.DEPLOYED
    || status === DevOpsJobStatus.FAILED
    || status === DevOpsJobStatus.FAILED_DEPLOY_NOT_CONFIGURED;
}

function summarizeValidation(validationJson: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(validationJson) || validationJson.length === 0) {
    return 'sin validaciones reportadas';
  }

  const last = validationJson[validationJson.length - 1];
  if (!last || typeof last !== 'object') {
    return 'validaciones reportadas';
  }

  const command = typeof (last as { command?: unknown }).command === 'string'
    ? (last as { command: string }).command
    : 'validación';
  const exitCode = typeof (last as { exitCode?: unknown }).exitCode === 'number'
    ? (last as { exitCode: number }).exitCode
    : null;

  return exitCode === null ? command : `${command} (exit ${exitCode})`;
}

function buildJobStatusReply(job: {
  code: string;
  status: DevOpsJobStatus;
  targetWorkerSlug: string | null;
  claimedByWorker: { slug: string } | null;
  changedFilesJson: Prisma.JsonValue | null;
  validationJson: Prisma.JsonValue | null;
}) {
  const changedFiles = normalizeChangedFiles(job.changedFilesJson);
  return [
    `${job.code} · ${job.status}`,
    `Worker: ${job.claimedByWorker?.slug ?? job.targetWorkerSlug ?? 'sin asignar'}`,
    `Archivos: ${changedFiles.length > 0 ? changedFiles.slice(0, 5).join(', ') : 'sin cambios reportados'}`,
    `Última validación: ${summarizeValidation(job.validationJson)}`,
  ].join('\n');
}

function buildExecutionSummary(job: {
  code: string;
  status: DevOpsJobStatus;
  targetWorkerSlug: string | null;
  claimedByWorker: { slug: string } | null;
  changedFilesJson: Prisma.JsonValue | null;
  validationJson: Prisma.JsonValue | null;
  exitCode: number | null;
}) {
  const changedFiles = normalizeChangedFiles(job.changedFilesJson);
  return [
    `${job.code} · ${job.status}`,
    `Worker: ${job.claimedByWorker?.slug ?? job.targetWorkerSlug ?? 'sin asignar'}`,
    `Archivos tocados: ${changedFiles.length}`,
    `Última validación: ${summarizeValidation(job.validationJson)}`,
    `Exit code: ${job.exitCode ?? 'n/d'}`,
  ].join('\n');
}

function buildDeploySummary(job: {
  code: string;
  status: DevOpsJobStatus;
  claimedByWorker: { slug: string } | null;
  exitCode: number | null;
}) {
  return [
    `${job.code} · ${job.status}`,
    `Worker deploy: ${job.claimedByWorker?.slug ?? 'sin asignar'}`,
    `Exit code: ${job.exitCode ?? 'n/d'}`,
  ].join('\n');
}

async function markConversationAsDevOps(sourceThreadId: string, sourceMessageId: string) {
  await prisma.$transaction([
    prisma.conversationThread.update({
      where: { id: sourceThreadId },
      data: {
        participantKind: 'DEVOPS',
        resolutionStatus: 'RESOLVED',
        resolutionSource: 'DEVOPS_AUTHORIZED_SENDER',
      },
    }),
    prisma.conversationMessage.update({
      where: { id: sourceMessageId },
      data: {
        actorKind: 'DEVOPS',
        payloadJson: {
          source: 'DEVOPS_WHATSAPP_COMMAND',
        } as Prisma.InputJsonValue,
      },
    }),
  ]);
}

async function sendDevOpsReply(to: string, text: string, metadata?: Record<string, unknown>) {
  await sendConversationTextMessage({
    channel: 'WHATSAPP',
    provider: 'META_CLOUD',
    to,
    text,
    actorKind: 'DEVOPS',
    metadata: {
      source: 'devops_whatsapp',
      ...(metadata ?? {}),
    },
  });
}

async function resolveAuthorizedSender(phoneNumber: string) {
  const normalized = normalizePhone(phoneNumber);
  if (!normalized) {
    return null;
  }

  const senders = await prisma.devOpsAuthorizedSender.findMany({
    where: { active: true },
    orderBy: { createdAt: 'asc' },
  });

  return senders.find((sender) => normalizePhone(sender.phoneE164) === normalized) ?? null;
}

async function createJobCode() {
  const latest = await prisma.devOpsJob.findFirst({
    orderBy: { createdAt: 'desc' },
    select: { code: true },
  });
  const current = latest?.code ? Number.parseInt(latest.code.replace(/^DEV-/, ''), 10) : 0;
  return `DEV-${String((Number.isFinite(current) ? current : 0) + 1).padStart(3, '0')}`;
}

async function createDevOpsJob(input: {
  requestedByPhone: string;
  sourceThreadId: string;
  sourceMessageId: string;
  targetWorkerSlug?: string | null;
  prompt: string;
}) {
  const normalizedPrompt = normalizePrompt(input.prompt);
  const requestedByPhoneNormalized = normalizePhone(input.requestedByPhone);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const code = await createJobCode();
      return await prisma.devOpsJob.create({
        data: {
          code,
          source: 'WHATSAPP',
          requestedByPhone: input.requestedByPhone,
          requestedByPhoneNormalized,
          sourceThreadId: input.sourceThreadId,
          sourceMessageId: input.sourceMessageId,
          targetWorkerSlug: input.targetWorkerSlug ?? null,
          prompt: input.prompt.trim(),
          normalizedPrompt,
          riskLevel: detectRiskLevel(normalizedPrompt),
          events: {
            create: {
              type: 'CREATED',
              message: 'Job creado desde WhatsApp.',
              metadataJson: {
                targetWorkerSlug: input.targetWorkerSlug ?? null,
              },
            },
          },
        },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
        throw error;
      }
    }
  }

  throw new Error('No pudimos asignar un código único al job DevOps.');
}

async function recordUnauthorizedAttempt(phoneNumber: string, text: string) {
  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: null,
      action: 'DEVOPS_WHATSAPP_UNAUTHORIZED_ATTEMPT',
      entityType: 'DevOpsJob',
      entityId: null,
      metadataJson: {
        phoneNormalized: normalizePhone(phoneNumber),
        command: truncateText(text, 240),
      },
    },
  });
}

async function requireWorker(slug: string) {
  const worker = await prisma.devOpsWorker.findUnique({ where: { slug } });
  if (!worker || !worker.active) {
    const error = new Error('DEVOPS_WORKER_NOT_FOUND');
    error.name = 'DEVOPS_WORKER_NOT_FOUND';
    throw error;
  }

  return worker;
}

async function requireJob(jobId: string) {
  const job = await prisma.devOpsJob.findUnique({
    where: { id: jobId },
    include: {
      claimedByWorker: { select: { id: true, slug: true, canDeploy: true } },
      approvals: { orderBy: { createdAt: 'desc' } },
    },
  });
  if (!job) {
    const error = new Error('DEVOPS_JOB_NOT_FOUND');
    error.name = 'DEVOPS_JOB_NOT_FOUND';
    throw error;
  }

  return job;
}

export function resolveDevOpsWorkerTokenMap() {
  if (!env.DEVOPS_WORKER_TOKENS) {
    return {} as Record<string, string>;
  }

  try {
    const parsed = JSON.parse(env.DEVOPS_WORKER_TOKENS) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Formato inválido');
    }

    return Object.fromEntries(
      Object.entries(parsed)
        .filter((entry): entry is [string, string] => typeof entry[0] === 'string' && typeof entry[1] === 'string' && entry[1].trim().length > 0)
        .map(([slug, token]) => [slug, token.trim()]),
    );
  } catch (error) {
    throw new Error(`DEVOPS_WORKER_TOKENS inválido: ${error instanceof Error ? error.message : 'JSON inválido'}`);
  }
}

export function validateDevOpsWorkerToken(slug: string, providedToken: string | undefined) {
  const expectedToken = resolveDevOpsWorkerTokenMap()[slug];
  return Boolean(expectedToken && providedToken && expectedToken === providedToken);
}

export async function handleIncomingDevOpsWhatsAppCommand(input: DevOpsWhatsappCommandInput) {
  const text = input.text.trim();
  const prefix = parseCommandPrefix(text);
  if (!prefix) {
    return { handled: false as const };
  }

  const sender = await resolveAuthorizedSender(input.phoneNumber);
  if (!sender) {
    await recordUnauthorizedAttempt(input.phoneNumber, text);
    return { handled: true as const, authorized: false as const };
  }

  await markConversationAsDevOps(input.sourceThreadId, input.sourceMessageId);

  if (prefix === '/devs') {
    const workers = await prisma.devOpsWorker.findMany({
      where: { active: true },
      orderBy: { slug: 'asc' },
      select: { slug: true, displayName: true, canDeploy: true, lastSeenAt: true },
    });
    await sendDevOpsReply(
      input.phoneNumber,
      workers.length === 0
        ? 'No hay workers DevOps activos.'
        : workers.map((worker) => `${worker.slug} · ${worker.displayName} · deploy=${worker.canDeploy ? 'sí' : 'no'} · lastSeen=${worker.lastSeenAt ? worker.lastSeenAt.toISOString() : 'nunca'}`).join('\n'),
    );
    return { handled: true as const, authorized: true as const };
  }

  if (prefix === '/estado') {
    const [, code] = text.split(/\s+/, 2);
    if (!code) {
      await sendDevOpsReply(input.phoneNumber, 'Uso: /estado DEV-001');
      return { handled: true as const, authorized: true as const };
    }

    const job = await prisma.devOpsJob.findUnique({
      where: { code: code.trim().toUpperCase() },
      include: { claimedByWorker: { select: { slug: true } } },
    });
    if (!job) {
      await sendDevOpsReply(input.phoneNumber, `No encontramos ${code.trim().toUpperCase()}.`);
      return { handled: true as const, authorized: true as const };
    }

    await sendDevOpsReply(input.phoneNumber, buildJobStatusReply(job), { jobCode: job.code });
    return { handled: true as const, authorized: true as const };
  }

  if (prefix === '/cancelar') {
    const [, code] = text.split(/\s+/, 2);
    if (!code) {
      await sendDevOpsReply(input.phoneNumber, 'Uso: /cancelar DEV-001');
      return { handled: true as const, authorized: true as const };
    }

    if (sender.role === DevOpsAuthorizedSenderRole.VIEWER) {
      await sendDevOpsReply(input.phoneNumber, 'Tu número autorizado no tiene permisos para cancelar jobs.');
      return { handled: true as const, authorized: true as const };
    }

    const job = await prisma.devOpsJob.findUnique({ where: { code: code.trim().toUpperCase() } });
    if (!job) {
      await sendDevOpsReply(input.phoneNumber, `No encontramos ${code.trim().toUpperCase()}.`);
      return { handled: true as const, authorized: true as const };
    }
    if (job.status === DevOpsJobStatus.DEPLOYING) {
      await sendDevOpsReply(input.phoneNumber, `${job.code} está deployando y no se puede cancelar.`);
      return { handled: true as const, authorized: true as const };
    }
    if (isTerminalCancelStatus(job.status)) {
      await sendDevOpsReply(input.phoneNumber, `${job.code} ya está ${job.status}.`);
      return { handled: true as const, authorized: true as const };
    }

    await prisma.devOpsJob.update({
      where: { id: job.id },
      data: {
        status: DevOpsJobStatus.CANCELLED,
        finishedAt: new Date(),
        events: {
          create: {
            type: 'CANCELLED',
            message: `Job cancelado por ${sender.displayName}.`,
            metadataJson: { approvedByPhone: input.phoneNumber },
          },
        },
      },
    });
    await sendDevOpsReply(input.phoneNumber, `${job.code} cancelado.`);
    return { handled: true as const, authorized: true as const };
  }

  if (prefix === '/deploy') {
    const match = text.match(/^\/deploy\s+(DEV-\d+)\s+(.+)$/i);
    if (!match) {
      await sendDevOpsReply(input.phoneNumber, 'Uso: /deploy DEV-001 CONFIRMO PRODUCCION');
      return { handled: true as const, authorized: true as const };
    }
    if (sender.role === DevOpsAuthorizedSenderRole.VIEWER) {
      await sendDevOpsReply(input.phoneNumber, 'Tu número autorizado no tiene permisos para aprobar deploy.');
      return { handled: true as const, authorized: true as const };
    }

    const code = match[1].toUpperCase();
    const phrase = match[2].trim();
    if (phrase !== deployConfirmationPhrase) {
      await sendDevOpsReply(input.phoneNumber, 'La frase de aprobación no coincide. Usá: /deploy DEV-001 CONFIRMO PRODUCCION');
      return { handled: true as const, authorized: true as const };
    }

    const job = await prisma.devOpsJob.findUnique({ where: { code } });
    if (!job) {
      await sendDevOpsReply(input.phoneNumber, `No encontramos ${code}.`);
      return { handled: true as const, authorized: true as const };
    }
    if (!isDeployRequestableStatus(job.status)) {
      await sendDevOpsReply(input.phoneNumber, `${code} no está listo para deploy. Estado actual: ${job.status}.`);
      return { handled: true as const, authorized: true as const };
    }

    const approval = await prisma.devOpsApproval.create({
      data: {
        jobId: job.id,
        type: DevOpsApprovalType.DEPLOY,
        status: DevOpsApprovalStatus.APPROVED,
        requiredPhrase: deployConfirmationPhrase,
        approvedByPhone: input.phoneNumber,
        approvedByPhoneNormalized: normalizePhone(input.phoneNumber),
        approvedAt: new Date(),
      },
    });

    await prisma.devOpsJob.update({
      where: { id: job.id },
      data: {
        status: DevOpsJobStatus.DEPLOY_APPROVAL_PENDING,
        deployRequestedAt: job.deployRequestedAt ?? new Date(),
        deployApprovedAt: approval.approvedAt,
        events: {
          create: {
            type: 'DEPLOY_APPROVAL_REQUESTED',
            message: `Deploy aprobado por ${sender.displayName}.`,
            metadataJson: { approvalId: approval.id, approvedByPhone: input.phoneNumber },
          },
        },
      },
    });
    await sendDevOpsReply(input.phoneNumber, `${code} quedó aprobado para deploy. El worker con deploy habilitado lo retomará.`);
    return { handled: true as const, authorized: true as const };
  }

  const devMatch = text.match(/^\/dev(?:\s+@([a-z0-9_-]+))?\s+([\s\S]+)$/i);
  if (!devMatch) {
    await sendDevOpsReply(input.phoneNumber, 'Uso: /dev <prompt> o /dev @barberos <prompt>');
    return { handled: true as const, authorized: true as const };
  }

  const targetWorkerSlug = devMatch[1]?.trim().toLowerCase() ?? null;
  const prompt = devMatch[2]?.trim() ?? '';
  if (!prompt) {
    await sendDevOpsReply(input.phoneNumber, 'El prompt del job no puede quedar vacío.');
    return { handled: true as const, authorized: true as const };
  }
  if (targetWorkerSlug) {
    const worker = await prisma.devOpsWorker.findUnique({ where: { slug: targetWorkerSlug } });
    if (!worker || !worker.active) {
      await sendDevOpsReply(input.phoneNumber, `No encontramos un worker activo con slug ${targetWorkerSlug}.`);
      return { handled: true as const, authorized: true as const };
    }
  }

  const job = await createDevOpsJob({
    requestedByPhone: input.phoneNumber,
    sourceThreadId: input.sourceThreadId,
    sourceMessageId: input.sourceMessageId,
    targetWorkerSlug,
    prompt,
  });
  await sendDevOpsReply(
    input.phoneNumber,
    [`${job.code} creado.`, `Worker: ${job.targetWorkerSlug ?? 'cualquier worker activo'}`, `Riesgo: ${job.riskLevel}`, 'Esperando claim del worker local.'].join('\n'),
    { jobCode: job.code },
  );
  return { handled: true as const, authorized: true as const, jobId: job.id, jobCode: job.code };
}

export async function recordDevOpsWorkerHeartbeat(slug: string, input: DevOpsWorkerHeartbeatInput) {
  await requireWorker(slug);
  return prisma.devOpsWorker.update({
    where: { slug },
    data: {
      lastSeenAt: new Date(),
      ...(input.machineName ? { machineName: input.machineName } : {}),
      ...(input.repoPath ? { repoPath: input.repoPath } : {}),
      ...(input.capabilitiesJson !== undefined ? { capabilitiesJson: toNullableJsonValue(input.capabilitiesJson) } : {}),
      ...(typeof input.canDeploy === 'boolean' ? { canDeploy: input.canDeploy } : {}),
    },
  });
}

export async function getNextDevOpsJobForWorker(slug: string) {
  const worker = await requireWorker(slug);
  if (worker.canDeploy) {
    const deployCandidate = await prisma.devOpsJob.findFirst({
      where: {
        status: DevOpsJobStatus.DEPLOY_APPROVAL_PENDING,
        claimedByWorkerId: null,
        OR: [{ targetWorkerSlug: null }, { targetWorkerSlug: slug }],
        approvals: { some: { type: DevOpsApprovalType.DEPLOY, status: DevOpsApprovalStatus.APPROVED } },
      },
      orderBy: { createdAt: 'asc' },
    });
    if (deployCandidate) {
      return deployCandidate;
    }
  }

  return prisma.devOpsJob.findFirst({
    where: {
      status: DevOpsJobStatus.PENDING,
      claimedByWorkerId: null,
      OR: [{ targetWorkerSlug: null }, { targetWorkerSlug: slug }],
    },
    orderBy: { createdAt: 'asc' },
  });
}

export async function claimDevOpsJob(jobId: string, slug: string) {
  const worker = await requireWorker(slug);
  const job = await requireJob(jobId);
  if (job.targetWorkerSlug && job.targetWorkerSlug !== slug) {
    const error = new Error('DEVOPS_JOB_TARGET_MISMATCH');
    error.name = 'DEVOPS_JOB_TARGET_MISMATCH';
    throw error;
  }
  if (job.claimedByWorkerId && job.claimedByWorkerId !== worker.id) {
    const error = new Error('DEVOPS_JOB_ALREADY_CLAIMED');
    error.name = 'DEVOPS_JOB_ALREADY_CLAIMED';
    throw error;
  }
  if (!isClaimableStatus(job.status)) {
    const error = new Error('DEVOPS_JOB_NOT_CLAIMABLE');
    error.name = 'DEVOPS_JOB_NOT_CLAIMABLE';
    throw error;
  }

  return prisma.devOpsJob.update({
    where: { id: job.id },
    data: {
      claimedByWorkerId: worker.id,
      targetWorkerSlug: job.targetWorkerSlug ?? slug,
      startedAt: job.startedAt ?? new Date(),
      ...(job.status === DevOpsJobStatus.PENDING ? { status: DevOpsJobStatus.CLAIMED } : {}),
      events: { create: { type: 'CLAIMED', message: `Job reclamado por ${slug}.` } },
    },
    include: {
      claimedByWorker: { select: { slug: true, repoPath: true, canDeploy: true } },
      approvals: { orderBy: { createdAt: 'desc' } },
    },
  });
}

export async function recordDevOpsJobEvent(jobId: string, slug: string, input: DevOpsJobEventInput) {
  const worker = await requireWorker(slug);
  const job = await requireJob(jobId);
  if (job.claimedByWorkerId && job.claimedByWorkerId !== worker.id) {
    const error = new Error('DEVOPS_JOB_CLAIM_MISMATCH');
    error.name = 'DEVOPS_JOB_CLAIM_MISMATCH';
    throw error;
  }

  return prisma.devOpsJobEvent.create({
    data: {
      jobId,
      type: input.type,
      message: input.message,
      metadataJson: toNullableJsonValue(input.metadataJson),
    },
  });
}

export async function reportDevOpsJobExecution(jobId: string, slug: string, input: DevOpsJobReportInput) {
  const worker = await requireWorker(slug);
  const job = await requireJob(jobId);
  if (job.claimedByWorkerId !== worker.id) {
    const error = new Error('DEVOPS_JOB_CLAIM_MISMATCH');
    error.name = 'DEVOPS_JOB_CLAIM_MISMATCH';
    throw error;
  }

  const status = DevOpsJobStatus[input.status];
  const updated = await prisma.devOpsJob.update({
    where: { id: jobId },
    data: {
      status,
      branchName: input.branchName ?? null,
      stdoutSnippet: truncateText(input.stdoutSnippet),
      stderrSnippet: truncateText(input.stderrSnippet),
      exitCode: input.exitCode ?? null,
      changedFilesJson: toNullableJsonValue(input.changedFilesJson),
      diffStat: truncateText(input.diffStat, 4000),
      validationJson: toNullableJsonValue(input.validationJson),
      finishedAt: isExecutionFinishedStatus(status) ? new Date() : null,
      events: {
        create: {
          type: 'REPORT_RECEIVED',
          message: `Worker ${slug} reportó ${status}.`,
          metadataJson: { exitCode: input.exitCode ?? null },
        },
      },
    },
    include: { claimedByWorker: { select: { slug: true } } },
  });

  await sendDevOpsReply(updated.requestedByPhone, buildExecutionSummary(updated), { jobCode: updated.code });
  return updated;
}

export async function getDevOpsDeployApproval(jobId: string, slug: string) {
  const worker = await requireWorker(slug);
  const job = await requireJob(jobId);
  if (job.targetWorkerSlug && job.targetWorkerSlug !== worker.slug) {
    const error = new Error('DEVOPS_JOB_TARGET_MISMATCH');
    error.name = 'DEVOPS_JOB_TARGET_MISMATCH';
    throw error;
  }

  return {
    jobId: job.id,
    jobCode: job.code,
    worker: worker.slug,
    canDeploy: worker.canDeploy,
    approval: job.approvals.find((item) => item.type === DevOpsApprovalType.DEPLOY) ?? null,
  };
}

export async function reportDevOpsDeploy(jobId: string, slug: string, input: DevOpsDeployReportInput) {
  const worker = await requireWorker(slug);
  const job = await requireJob(jobId);
  if (job.claimedByWorkerId !== worker.id) {
    const error = new Error('DEVOPS_JOB_CLAIM_MISMATCH');
    error.name = 'DEVOPS_JOB_CLAIM_MISMATCH';
    throw error;
  }
  if (!worker.canDeploy) {
    const error = new Error('DEVOPS_WORKER_CANNOT_DEPLOY');
    error.name = 'DEVOPS_WORKER_CANNOT_DEPLOY';
    throw error;
  }

  const status = DevOpsJobStatus[input.status];
  const updated = await prisma.devOpsJob.update({
    where: { id: jobId },
    data: {
      status,
      stdoutSnippet: truncateText(input.stdoutSnippet),
      stderrSnippet: truncateText(input.stderrSnippet),
      exitCode: input.exitCode ?? null,
      validationJson: toNullableJsonValue(input.validationJson),
      deployStartedAt: status === DevOpsJobStatus.DEPLOYING ? (job.deployStartedAt ?? new Date()) : job.deployStartedAt,
      deployFinishedAt: isDeployFinishedStatus(status) ? new Date() : null,
      finishedAt: isDeployFinishedStatus(status) ? new Date() : job.finishedAt,
      events: {
        create: {
          type: status === DevOpsJobStatus.DEPLOYING ? 'DEPLOY_STARTED' : 'DEPLOY_FINISHED',
          message: `Worker ${slug} reportó deploy ${status}.`,
          metadataJson: { exitCode: input.exitCode ?? null },
        },
      },
    },
    include: { claimedByWorker: { select: { slug: true } } },
  });

  await sendDevOpsReply(updated.requestedByPhone, buildDeploySummary(updated), { jobCode: updated.code });
  return updated;
}

export { deployConfirmationPhrase };
