import { existsSync } from 'node:fs';
import { access } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';

type DevOpsJobStatus =
  | 'PENDING'
  | 'CLAIMED'
  | 'RUNNING_COPILOT'
  | 'CHANGES_READY'
  | 'BLOCKED_SENSITIVE_CHANGE'
  | 'VALIDATING'
  | 'VALIDATION_FAILED'
  | 'READY_FOR_REVIEW'
  | 'DEPLOY_APPROVAL_PENDING'
  | 'DEPLOYING'
  | 'DEPLOYED'
  | 'FAILED'
  | 'FAILED_DIRTY_REPO'
  | 'FAILED_DEPLOY_NOT_CONFIGURED'
  | 'CANCELLED';

type ValidationRecord = {
  command: string;
  exitCode: number | null;
  stdoutSnippet: string;
  stderrSnippet: string;
};

type NextJobResponse = {
  job: null | {
    id: string;
    code: string;
    prompt: string;
    normalizedPrompt: string;
    status: DevOpsJobStatus;
    targetWorkerSlug: string | null;
  };
};

type ClaimResponse = {
  id: string;
  code: string;
  prompt: string;
  normalizedPrompt: string;
  status: DevOpsJobStatus;
  targetWorkerSlug: string | null;
  approvals: Array<{
    type: 'FUNCTIONAL' | 'DEPLOY';
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
    requiredPhrase: string;
  }>;
};

type DeployApprovalResponse = {
  jobId: string;
  jobCode: string;
  worker: string;
  canDeploy: boolean;
  approval: null | {
    type: 'FUNCTIONAL' | 'DEPLOY';
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
    requiredPhrase: string;
  };
};

const forbiddenPatterns = [
  '.env',
  '.env.production',
  'prisma/migrations',
  'schema.prisma',
  'payment',
  'payments',
  'mercado',
  'rebill',
  'provider',
  'docker',
  'deploy',
  'nginx',
];

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing env ${name}`);
  }
  return value;
}

const config = {
  apiUrl: requiredEnv('DEVOPS_API_URL').replace(/\/$/, ''),
  workerToken: requiredEnv('DEVOPS_WORKER_TOKEN'),
  workerSlug: requiredEnv('DEVOPS_WORKER_SLUG'),
  repoPath: requiredEnv('DEVOPS_REPO_PATH'),
  pollSeconds: Number.parseInt(process.env.DEVOPS_POLL_SECONDS?.trim() || '20', 10),
  canDeploy: ['1', 'true', 'yes', 'on'].includes((process.env.DEVOPS_CAN_DEPLOY || '').trim().toLowerCase()),
  deployCommand: process.env.DEVOPS_DEPLOY_COMMAND?.trim() || '',
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function truncate(value: string, maxLength = 2000) {
  const normalized = value.trim();
  return normalized.length <= maxLength ? normalized : `${normalized.slice(0, maxLength - 1)}...`;
}

async function ensureRepoPath() {
  if (!existsSync(config.repoPath)) {
    throw new Error(`Repo path not found: ${config.repoPath}`);
  }
  await access(config.repoPath);
}

function runCommand(command: string, args: string[], cwd: string) {
  return new Promise<{ exitCode: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (exitCode) => {
      resolve({ exitCode, stdout, stderr });
    });
  });
}

async function apiRequest<T>(pathname: string, init: RequestInit = {}) {
  const response = await fetch(`${config.apiUrl}${pathname}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-devops-worker-token': config.workerToken,
      ...(init.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw new Error(`Request failed ${response.status} ${pathname}: ${await response.text()}`);
  }

  return response.json() as Promise<T>;
}

async function sendHeartbeat() {
  return apiRequest(`/api/system/devops/workers/${config.workerSlug}/heartbeat`, {
    method: 'POST',
    body: JSON.stringify({
      machineName: process.env.HOSTNAME || process.env.COMPUTERNAME || 'local-machine',
      repoPath: config.repoPath,
      capabilitiesJson: {
        localCopilotCli: true,
        canDeploy: config.canDeploy,
      },
      canDeploy: config.canDeploy,
    }),
  });
}

async function getNextJob() {
  return apiRequest<NextJobResponse>(`/api/system/devops/workers/${config.workerSlug}/next`);
}

async function claimJob(jobId: string) {
  return apiRequest<ClaimResponse>(`/api/system/devops/jobs/${jobId}/claim`, {
    method: 'POST',
    body: JSON.stringify({ slug: config.workerSlug }),
  });
}

async function postEvent(jobId: string, type: string, message: string, metadataJson?: unknown) {
  return apiRequest(`/api/system/devops/jobs/${jobId}/event?slug=${encodeURIComponent(config.workerSlug)}`, {
    method: 'POST',
    body: JSON.stringify({ type, message, metadataJson }),
  });
}

async function postReport(jobId: string, payload: Record<string, unknown>) {
  return apiRequest(`/api/system/devops/jobs/${jobId}/report?slug=${encodeURIComponent(config.workerSlug)}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function getDeployApproval(jobId: string) {
  return apiRequest<DeployApprovalResponse>(`/api/system/devops/jobs/${jobId}/deploy-approval?slug=${encodeURIComponent(config.workerSlug)}`);
}

async function postDeployReport(jobId: string, payload: Record<string, unknown>) {
  return apiRequest(`/api/system/devops/jobs/${jobId}/deploy-report?slug=${encodeURIComponent(config.workerSlug)}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

function buildCopilotPrompt(job: ClaimResponse) {
  return [
    'Implementa solo el slice pedido con cambios minimos y sin salir del repo local.',
    'Reglas obligatorias: no tocar pagos, Mercado Pago, Rebill, provider selection, .env, secretos, deploy, ni prisma db push.',
    'No hagas commit, no hagas push, no ejecutes deploy.',
    'Si el cambio toca una zona sensible, detente y deja evidencia clara en el diff.',
    `Job ${job.code}: ${job.normalizedPrompt}`,
  ].join('\n');
}

function detectSensitiveFiles(changedFiles: string[]) {
  const lowered = changedFiles.map((file) => file.toLowerCase());
  return lowered.filter((file) => forbiddenPatterns.some((pattern) => file.includes(pattern)));
}

async function collectGitState() {
  const [status, diffStat, diffNames] = await Promise.all([
    runCommand('git', ['status', '--short'], config.repoPath),
    runCommand('git', ['diff', '--stat'], config.repoPath),
    runCommand('git', ['diff', '--name-only'], config.repoPath),
  ]);

  return {
    status,
    diffStat,
    changedFiles: diffNames.stdout.split('\n').map((item) => item.trim()).filter(Boolean),
  };
}

async function runValidations(changedFiles: string[], prompt: string) {
  const validations: ValidationRecord[] = [];
  const commands: Array<{ command: string; args: string[] }> = [];

  if (changedFiles.some((file) => file.startsWith('apps/web/'))) {
    commands.push({ command: 'npm', args: ['run', 'build', '-w', '@barberos/web'] });
  }
  if (changedFiles.some((file) => file.startsWith('apps/api/'))) {
    commands.push({ command: 'npm', args: ['run', 'build', '-w', '@barberos/api'] });
  }
  if (changedFiles.some((file) => file.startsWith('apps/landing/'))) {
    commands.push({ command: 'npm', args: ['run', 'build', '-w', '@barberos/landing'] });
  }
  if (changedFiles.some((file) => file.startsWith('packages/shared/'))) {
    commands.push({ command: 'npm', args: ['run', 'build', '-w', '@barberos/shared'] });
  }
  if (/test|vitest|spec/i.test(prompt) && changedFiles.some((file) => file.startsWith('apps/web/src/'))) {
    commands.push({ command: 'npm', args: ['exec', 'vitest', 'run'] });
  }

  for (const item of commands) {
    const result = await runCommand(item.command, item.args, config.repoPath);
    validations.push({
      command: [item.command, ...item.args].join(' '),
      exitCode: result.exitCode,
      stdoutSnippet: truncate(result.stdout),
      stderrSnippet: truncate(result.stderr),
    });
  }

  return validations;
}

async function runCopilot(job: ClaimResponse) {
  const prompt = buildCopilotPrompt(job);
  await postEvent(job.id, 'COPILOT_STARTED', `Copilot iniciado para ${job.code}.`);
  const result = await runCommand('copilot', ['-C', config.repoPath, '-p', prompt, '-s', '--no-ask-user', '--no-remote', '--allow-all-tools'], config.repoPath);
  await postEvent(job.id, 'COPILOT_FINISHED', `Copilot finalizado para ${job.code}.`, { exitCode: result.exitCode });
  return result;
}

async function processStandardJob(job: ClaimResponse) {
  const initialStatus = await runCommand('git', ['status', '--short'], config.repoPath);
  if (initialStatus.stdout.trim().length > 0) {
    await postReport(job.id, {
      status: 'FAILED_DIRTY_REPO',
      stdoutSnippet: truncate(initialStatus.stdout),
      stderrSnippet: truncate(initialStatus.stderr),
      exitCode: initialStatus.exitCode,
      changedFilesJson: [],
      diffStat: 'dirty repo before job execution',
      validationJson: [],
    });
    return;
  }

  await runCommand('git', ['checkout', '-b', `dev/${job.code.toLowerCase()}`], config.repoPath);

  await postReport(job.id, {
    status: 'RUNNING_COPILOT',
    stdoutSnippet: null,
    stderrSnippet: null,
    exitCode: null,
    changedFilesJson: [],
    diffStat: null,
    validationJson: [],
  });

  const copilot = await runCopilot(job);
  const gitState = await collectGitState();
  const sensitiveFiles = detectSensitiveFiles(gitState.changedFiles);
  const validations = await runValidations(gitState.changedFiles, job.normalizedPrompt);
  const hasValidationFailures = validations.some((item) => item.exitCode !== 0);

  if (sensitiveFiles.length > 0) {
    await postEvent(job.id, 'GUARDRAIL_BLOCKED', `Cambio sensible bloqueado: ${sensitiveFiles.join(', ')}`);
    await postReport(job.id, {
      status: 'BLOCKED_SENSITIVE_CHANGE',
      branchName: `dev/${job.code.toLowerCase()}`,
      stdoutSnippet: truncate(copilot.stdout),
      stderrSnippet: truncate(copilot.stderr),
      exitCode: copilot.exitCode,
      changedFilesJson: gitState.changedFiles,
      diffStat: truncate(gitState.diffStat.stdout, 4000),
      validationJson: validations,
    });
    return;
  }

  await postReport(job.id, {
    status: hasValidationFailures ? 'VALIDATION_FAILED' : 'READY_FOR_REVIEW',
    branchName: `dev/${job.code.toLowerCase()}`,
    stdoutSnippet: truncate(copilot.stdout),
    stderrSnippet: truncate(copilot.stderr),
    exitCode: copilot.exitCode,
    changedFilesJson: gitState.changedFiles,
    diffStat: truncate(gitState.diffStat.stdout, 4000),
    validationJson: validations,
  });
}

async function processDeployJob(job: ClaimResponse) {
  const approval = await getDeployApproval(job.id);
  if (!approval.canDeploy) {
    await postDeployReport(job.id, {
      status: 'FAILED_DEPLOY_NOT_CONFIGURED',
      stdoutSnippet: '',
      stderrSnippet: 'Worker sin permisos de deploy.',
      exitCode: 1,
      validationJson: [],
    });
    return;
  }

  if (!approval.approval || approval.approval.status !== 'APPROVED' || approval.approval.requiredPhrase !== 'CONFIRMO PRODUCCION') {
    return;
  }

  if (!config.deployCommand) {
    await postDeployReport(job.id, {
      status: 'FAILED_DEPLOY_NOT_CONFIGURED',
      stdoutSnippet: '',
      stderrSnippet: 'DEVOPS_DEPLOY_COMMAND no configurado localmente.',
      exitCode: 1,
      validationJson: [],
    });
    return;
  }

  const gitState = await collectGitState();
  const sensitiveFiles = detectSensitiveFiles(gitState.changedFiles);
  const validations = await runValidations(gitState.changedFiles, `deploy ${job.code}`);

  if (sensitiveFiles.length > 0) {
    await postDeployReport(job.id, {
      status: 'FAILED',
      stdoutSnippet: '',
      stderrSnippet: `Deploy bloqueado por archivos sensibles: ${sensitiveFiles.join(', ')}`,
      exitCode: 1,
      validationJson: validations,
    });
    return;
  }

  await postDeployReport(job.id, {
    status: 'DEPLOYING',
    stdoutSnippet: '',
    stderrSnippet: '',
    exitCode: null,
    validationJson: validations,
  });

  const shell = process.platform === 'win32' ? 'cmd.exe' : '/bin/sh';
  const args = process.platform === 'win32' ? ['/d', '/s', '/c', config.deployCommand] : ['-lc', config.deployCommand];
  const result = await runCommand(shell, args, config.repoPath);

  await postDeployReport(job.id, {
    status: result.exitCode === 0 ? 'DEPLOYED' : 'FAILED',
    stdoutSnippet: truncate(result.stdout),
    stderrSnippet: truncate(result.stderr),
    exitCode: result.exitCode,
    validationJson: validations,
  });
}

async function loop() {
  await ensureRepoPath();

  for (;;) {
    try {
      await sendHeartbeat();
      const next = await getNextJob();
      if (!next.job) {
        await sleep(config.pollSeconds * 1000);
        continue;
      }

      const job = await claimJob(next.job.id);
      if (job.status === 'DEPLOY_APPROVAL_PENDING') {
        await processDeployJob(job);
      } else {
        await processStandardJob(job);
      }
    } catch (error) {
      console.error('[devops-worker]', error instanceof Error ? error.message : error);
      await sleep(config.pollSeconds * 1000);
    }
  }
}

void loop();
