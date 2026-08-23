import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

const repoRoot = process.cwd();
const STATE = path.join(repoRoot, '.agent', 'state');
const statusPath = path.join(STATE, 'status.json');
const runtimePath = path.join(STATE, 'runtime.json');
const lockPath = path.join(STATE, 'orchestrator.lock');

const maxCycles = Number(process.env.AGENT_MAX_CYCLES || 20);
const CONTEXT_TOKENS = process.env.CLAUDE_CODE_MAX_CONTEXT_TOKENS || '1000000';

const WATCHDOG_SECONDS = {
  Supervisor: Number(process.env.AGENT_WATCHDOG_SUPERVISOR_SECONDS || 600),
  Builder: Number(process.env.AGENT_WATCHDOG_BUILDER_SECONDS || 1800),
  Reviewer: Number(process.env.AGENT_WATCHDOG_REVIEWER_SECONDS || 900),
};

// ─────────────────────────────────────────────────────────────
// helpers
// ─────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Timestamps en America/Argentina/Buenos_Aires (UTC-3, sin DST).
function nowISO() {
  const d = new Date(Date.now() - 3 * 3600 * 1000);
  return d.toISOString().slice(0, 19) + '-03:00';
}

async function readJson(p, fallback) {
  try {
    return JSON.parse(await readFile(p, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJson(p, value) {
  await writeFile(p, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

// ─────────────────────────────────────────────────────────────
// estado
// ─────────────────────────────────────────────────────────────

async function readStatus() {
  return readJson(statusPath, {});
}

function shouldStop(status) {
  if (status.status === 'EPIC_DONE') {
    return 'EPIC_DONE: roadmap completo';
  }

  if (status.blocked) {
    return `BLOCKED: ${status.blockReason || 'sin motivo'}`;
  }

  const humanStates = ['HUMAN_DECISION', 'WAITING_HUMAN', 'PAUSED', 'BLOCKED'];
  if (humanStates.includes(status.status)) {
    return status.status;
  }

  if (!status.currentAgent) {
    return 'No hay currentAgent';
  }

  return null;
}

function progressFingerprint(status) {
  return JSON.stringify({
    status: status.status,
    currentAgent: status.currentAgent,
    currentTask: status.currentTask,
    review: status.review ?? null,
    blocked: status.blocked,
  });
}

// ─────────────────────────────────────────────────────────────
// transiciones válidas
// ─────────────────────────────────────────────────────────────

const VALID_TRANSITIONS = {
  Supervisor: {
    PLAN: [['BUILD', 'Builder'], ['HUMAN_DECISION', null]],
    IDLE: [['BUILD', 'Builder'], ['HUMAN_DECISION', null]],
    DONE: [
      ['BUILD', 'Builder'],
      ['EPIC_DONE', null],
      ['HUMAN_DECISION', null],
      ['BLOCKED', null],
      ['PAUSED', null],
    ],
  },
  Builder: {
    BUILD: [['READY_FOR_REVIEW', 'Reviewer']],
  },
  Reviewer: {
    READY_FOR_REVIEW: [
      ['DONE', 'Supervisor'],
      ['BUILD', 'Builder'],
      ['HUMAN_DECISION', null],
    ],
  },
};

function validateTransition(before, after) {
  const fromAgent = before.currentAgent;
  const fromStatus = before.status;
  const toAgent = after.currentAgent;
  const toStatus = after.status;
  const allowed = (VALID_TRANSITIONS[fromAgent] || {})[fromStatus] || [];

  const valid = allowed.some(([s, a]) => s === toStatus && a === toAgent);

  return {
    valid,
    fromAgent,
    fromStatus,
    toAgent,
    toStatus,
    allowed,
  };
}

// ─────────────────────────────────────────────────────────────
// commit automático tras APPROVED
// ─────────────────────────────────────────────────────────────

const COMMIT_ALLOW_PREFIXES = [
  'apps/',
  'packages/',
  'docs/',
  '.agent/',
  'tools/',
  '.env.example',
  'AGENTS.md',
  'README.md',
  'INSTALL.md',
  'package.json',
  'package-lock.json',
  'tsconfig.base.json',
  'tsconfig.json',
];

const COMMIT_DENY = [
  /(^|\/)\.env$/,
  /(^|\/)\.env\.(production|local|test|staging)$/,
  /\.(pem|key|crt|p12|pfx)$/,
  /(^|\/)orchestrator\.lock$/,
  /(^|\/)runtime\.json$/,
];

function taskTitle(status) {
  const item = (status.roadmap || []).find((r) => r.id === status.currentTask);
  return item?.title || status.currentTask;
}

function runGit(args, opts = {}) {
  return spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8', ...opts });
}

async function autoCommit(status) {
  const porc = runGit(['status', '--porcelain']);
  if (porc.status !== 0) {
    return { ok: false, humanDecision: false, error: `git status falló: ${porc.stderr || porc.status}` };
  }

  const lines = porc.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    return { ok: true, committed: false, reason: 'working tree limpio, nada para commitear' };
  }

  const files = lines.map((l) => (l.slice(3).split(' -> ').pop() || '').trim()).filter(Boolean);

  const allowed = [];
  const unexpected = [];
  for (const f of files) {
    const denied = COMMIT_DENY.some((re) => re.test(f));
    const known = COMMIT_ALLOW_PREFIXES.some((p) => f.startsWith(p));

    if (denied || !known) {
      unexpected.push(f);
    } else {
      allowed.push(f);
    }
  }

  if (unexpected.length > 0) {
    return {
      ok: false,
      humanDecision: true,
      error: `cambios inesperados o ajenos a la tarea (revisar a mano): ${unexpected.join(', ')}`,
    };
  }

  if (allowed.length === 0) {
    return { ok: true, committed: false, reason: 'sólo había archivos excluidos, nada seguro para commitear' };
  }

  const add = runGit(['add', '--', ...allowed]);
  if (add.status !== 0) {
    return { ok: false, humanDecision: false, error: `git add falló: ${add.stderr || add.status}` };
  }

  const message = `${status.currentTask}: ${taskTitle(status)}`;
  const commit = runGit(['commit', '-m', message]);
  if (commit.status !== 0) {
    return { ok: false, humanDecision: false, error: `git commit falló: ${(commit.stderr || '').trim()}` };
  }

  const hash = (runGit(['rev-parse', '--short', 'HEAD']).stdout || '').trim();
  return { ok: true, committed: true, hash, message };
}

// ─────────────────────────────────────────────────────────────
// lock con PID + detección de huérfano
// ─────────────────────────────────────────────────────────────

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM'; // existe pero sin permiso
  }
}

async function acquireLock() {
  await mkdir(STATE, { recursive: true });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await writeFile(lockPath, `${process.pid}\n`, { flag: 'wx' });
      return;
    } catch {
      const raw = await readFile(lockPath, 'utf8').catch(() => '');
      const pid = Number(String(raw).trim());
      if (!pid || !pidAlive(pid)) {
        // lock huérfano: dueño muerto, se limpia y se reintenta
        await rm(lockPath, { force: true });
        continue;
      }
      throw new Error(`Ya hay un Agent Orchestrator ejecutándose (PID ${pid}).`);
    }
  }

  throw new Error('No se pudo adquirir el lock del Orchestrator.');
}

async function releaseLock() {
  await rm(lockPath, { force: true });
}

// ─────────────────────────────────────────────────────────────
// runtime.json (estado efímero del orchestrator)
// ─────────────────────────────────────────────────────────────

async function writeRuntime(partial) {
  const current = await readJson(runtimePath, {});
  const next = {
    schemaVersion: 1,
    orchestrator: { running: true, pid: process.pid, startedAt: current.orchestrator?.startedAt ?? nowISO(), maxCycles },
    currentAgentProcess: {},
    lastCycle: {},
    lastError: null,
    ...current,
    ...partial,
    updatedAt: nowISO(),
  };
  await writeJson(runtimePath, next);
}

// ─────────────────────────────────────────────────────────────
// agentes
// ─────────────────────────────────────────────────────────────

function agentConfig(agent) {
  switch (agent) {
    case 'Supervisor':
      return {
        command: 'claude-ds-pro',
        role: '.agent/roles/supervisor.md',
        prompt: `Leé AGENTS.md, .agent/roles/supervisor.md,
.agent/state/status.json y .agent/state/current-task.md.
Sólo leé documentación específica si la tarea lo exige.

Actuá exclusivamente como Supervisor.

Continuá el workflow desde el estado actual.
Flujo canónico: Supervisor → Builder → Reviewer → Commit → Supervisor.

Si la tarea anterior está DONE:
- si quedan tareas del roadmap, definí la siguiente autorizada
  y dejala lista para Builder (status=BUILD, currentAgent=Builder);
- si TODAS están DONE, cerrá la épica (status=EPIC_DONE,
  currentAgent=null, next=null) y no inventes tareas nuevas.

Actualizá current-task.md y status.json (schema canónico).

No alteres el roadmap por problemas laterales: los fallos preexistentes
o la deuda técnica se registran en knownIssues, no como tareas.

No implementes código.
No hagas commit, push, deploy ni migraciones productivas.
No releas documentación amplia innecesariamente.
Mantené la salida corta.`,
      };

    case 'Builder':
      return {
        command: 'claude-ds-flash',
        role: '.agent/roles/builder.md',
        prompt: `Leé AGENTS.md, .agent/roles/builder.md,
.agent/state/current-task.md y .agent/state/status.json.

Implementá exclusivamente la tarea activa.
No amplíes alcance.

Ejecutá tests focales y regresión de la superficie afectada.
No re-diagnostiques fallos ya registrados en knownIssues.
No repitas stash + baseline salvo que cambie el síntoma.

Actualizá status.json sólo en hitos relevantes.

Al finalizar:
- status = READY_FOR_REVIEW
- currentAgent = Reviewer
- reflejá tests (focal/regression/build) en status.json
- dejá reporte corto en .agent/reports/

No hagas commit, push, deploy ni migraciones productivas.`,
      };

    case 'Reviewer':
      return {
        command: 'claude-ds-pro',
        role: '.agent/roles/reviewer.md',
        prompt: `Leé AGENTS.md, .agent/roles/reviewer.md,
.agent/state/current-task.md, .agent/state/status.json,
el reporte Builder correspondiente y revisá el diff actual.

Actuá exclusivamente como Reviewer.
No amplíes alcance ni implementes mejoras opcionales.

Si cumple:
- review = APPROVED
- status = DONE
- currentAgent = Supervisor
- tarea del roadmap = DONE
- actualizá status.json y dejá reporte corto.
(El commit tras APPROVED lo hace el Orchestrator, no vos.)

Si no cumple:
- review = CHANGES_REQUESTED
- status = BUILD
- currentAgent = Builder
- documentá sólo bloqueantes concretos.

Los fallos ya registrados en knownIssues no bloquean la aprobación.

No hagas commit, push, deploy ni migraciones productivas.`,
      };

    default:
      return null;
  }
}

// ─────────────────────────────────────────────────────────────
// ejecución de un agente (con watchdog y kill limpio)
// ─────────────────────────────────────────────────────────────

let currentChild = null;

async function runAgent(status) {
  const config = agentConfig(status.currentAgent);
  if (!config) {
    throw new Error(`Agente no automatizable: ${status.currentAgent}`);
  }

  console.log('');
  console.log('────────────────────────────────────');
  console.log(`▶ ${status.currentAgent} · ${status.currentTask}`);
  console.log(`  ${status.status}`);
  console.log('────────────────────────────────────');

  const watchdogSeconds = WATCHDOG_SECONDS[status.currentAgent] || 1800;

  await writeRuntime({
    currentAgentProcess: {
      agent: status.currentAgent,
      pid: null,
      startedAt: nowISO(),
      watchdogSeconds,
    },
  });

  return new Promise((resolve, reject) => {
    const child = spawn(config.command, ['-p', config.prompt], {
      cwd: repoRoot,
      stdio: 'inherit',
      env: {
        ...process.env,
        CLAUDE_CODE_MAX_CONTEXT_TOKENS: CONTEXT_TOKENS,
      },
    });

    currentChild = child;
    let settled = false;

    writeRuntime({
      currentAgentProcess: { agent: status.currentAgent, pid: child.pid, startedAt: nowISO(), watchdogSeconds },
    });

    const watchdog = setTimeout(async () => {
      if (settled) return;
      settled = true;
      await writeRuntime({
        lastError: `${status.currentAgent} superó el watchdog de ${watchdogSeconds}s`,
      });
      killChild('SIGTERM');
      setTimeout(() => killChild('SIGKILL'), 5000);
      reject(new Error(`${status.currentAgent} superó el watchdog de ${watchdogSeconds}s`));
    }, watchdogSeconds * 1000);

    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      reject(error);
    });

    child.on('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      currentChild = null;
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${status.currentAgent} terminó con exit ${code}`));
      }
    });
  });
}

function killChild(signal) {
  if (currentChild && currentChild.pid) {
    try {
      currentChild.kill(signal);
    } catch {
      // ya terminó
    }
  }
}

// ─────────────────────────────────────────────────────────────
// main
// ─────────────────────────────────────────────────────────────

async function main() {
  await acquireLock();

  console.log('TurnoGestor Agent Orchestrator');
  console.log(`Repo: ${repoRoot}`);
  console.log(`Max cycles: ${maxCycles}`);
  console.log(`Context tokens: ${CONTEXT_TOKENS}`);

  await writeRuntime({
    orchestrator: { running: true, pid: process.pid, startedAt: nowISO(), maxCycles },
    currentAgentProcess: {},
    lastCycle: {},
    lastError: null,
  });

  let exitCode = 0;
  let cycle = 1;

  try {
    for (; cycle <= maxCycles; cycle++) {
      const before = await readStatus();

      const stopReason = shouldStop(before);
      if (stopReason) {
        console.log(`⏸ Orchestrator detenido: ${stopReason}`);
        break;
      }

      console.log(`\nCiclo ${cycle}/${maxCycles}`);
      const beforeFingerprint = progressFingerprint(before);

      await runAgent(before);
      await sleep(1000);

      const after = await readStatus();

      // 1) agente terminó sin modificar estado → evitar loop
      if (progressFingerprint(after) === beforeFingerprint) {
        console.log('\n⏸ El agente terminó pero no modificó el estado.');
        console.log('   Se detiene para evitar un loop infinito.');
        await writeRuntime({
          lastCycle: { at: nowISO(), fromStatus: before.status, toStatus: after.status, transition: null, valid: false },
          lastError: `${before.currentAgent} terminó sin modificar el estado`,
          orchestrator: { running: false, pid: process.pid, startedAt: null, maxCycles },
          currentAgentProcess: {},
        });
        break;
      }

      // 2) validar transición
      const transition = validateTransition(before, after);
      await writeRuntime({
        lastCycle: {
          at: nowISO(),
          fromStatus: before.status,
          toStatus: after.status,
          fromAgent: before.currentAgent,
          toAgent: after.currentAgent,
          valid: transition.valid,
        },
      });

      if (!transition.valid) {
        console.log('\n⛔ Transición inválida de estado:');
        console.log(`   ${before.currentAgent} (${before.status}) → ${after.currentAgent} (${after.status})`);
        console.log(`   Permitidas: ${JSON.stringify(transition.allowed)}`);
        await writeRuntime({
          lastError: `Transición inválida: ${before.currentAgent} (${before.status}) → ${after.currentAgent} (${after.status})`,
          orchestrator: { running: false, pid: process.pid, startedAt: null, maxCycles },
          currentAgentProcess: {},
        });
        break;
      }

      console.log(`✓ ${before.currentAgent} → ${after.currentAgent}`);
      console.log(`  ${before.status} → ${after.status}`);

      // 3) commit automático tras aprobación del Reviewer
      const approved =
        before.currentAgent === 'Reviewer' &&
        before.status === 'READY_FOR_REVIEW' &&
        after.review === 'APPROVED' &&
        after.status === 'DONE';

      if (approved) {
        console.log('\n🔒 Review APPROVED → commit automático');
        const commitResult = await autoCommit(after);

        if (commitResult.humanDecision) {
          console.log(`⛔ ${commitResult.error}`);
          await writeRuntime({
            lastError: `Commit bloqueado (HUMAN_DECISION): ${commitResult.error}`,
            orchestrator: { running: false, pid: process.pid, startedAt: null, maxCycles },
            currentAgentProcess: {},
          });
          exitCode = 2;
          break;
        }

        if (!commitResult.ok) {
          console.log(`⛔ Error de commit: ${commitResult.error}`);
          await writeRuntime({
            lastError: `Error de commit: ${commitResult.error}`,
            orchestrator: { running: false, pid: process.pid, startedAt: null, maxCycles },
            currentAgentProcess: {},
          });
          exitCode = 2;
          break;
        }

        if (commitResult.committed) {
          console.log(`✓ commit ${commitResult.hash} — ${commitResult.message}`);
          // registrar hash/mensaje en activity de status.json
          after.activity = [...(after.activity || []), {
            at: nowISO(),
            agent: 'Orchestrator',
            action: `Commit automático ${commitResult.hash}: ${commitResult.message}`,
            from: 'DONE',
            to: 'DONE',
          }];
          await writeJson(statusPath, after);
        } else {
          console.log(`ℹ ${commitResult.reason}`);
        }
      }

      // 4) detenerse si el nuevo estado requiere intervención humana
      const newStopReason = shouldStop(after);
      if (newStopReason) {
        console.log(`⏸ Esperando intervención: ${newStopReason}`);
        break;
      }
    }

    if (cycle >= maxCycles) {
      console.log(`⏸ Alcanzado límite de ${maxCycles} ciclos.`);
    }
  } finally {
    await writeRuntime({
      orchestrator: { running: false, pid: process.pid, startedAt: null, maxCycles },
      currentAgentProcess: {},
    }).catch(() => {});
    await releaseLock();
  }

  return exitCode;
}

// ─────────────────────────────────────────────────────────────
// señales: kill limpio del hijo + liberar lock
// ─────────────────────────────────────────────────────────────

async function shutdown(signal) {
  console.log(`\nRecibido ${signal}. Terminando proceso hijo y liberando lock…`);
  killChild('SIGTERM');
  await sleep(2000);
  killChild('SIGKILL');
  await releaseLock();
  process.exit(128 + (signal === 'SIGINT' ? 2 : 15));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

main()
  .then((code) => process.exit(code))
  .catch(async (error) => {
    console.error('');
    console.error('Orchestrator error:');
    console.error(error.message);
    await writeRuntime({ lastError: error.message }).catch(() => {});
    await releaseLock();
    process.exit(1);
  });
