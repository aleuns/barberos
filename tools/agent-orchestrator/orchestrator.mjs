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

// Strategist: se lanza de forma automática y NO bloqueante cuando el
// roadmap operativo se está quedando sin trabajo (remaining < threshold).
const STRATEGIST_WATCHDOG_SECONDS = Number(process.env.AGENT_WATCHDOG_STRATEGIST_SECONDS || 1200);
const STRATEGIST_TRIGGER_THRESHOLD = 3;
const STRATEGIST_COOLDOWN_MINUTES = Number(process.env.AGENT_STRATEGIST_COOLDOWN_MINUTES || 60);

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

  const lines = porc.stdout.split('\n').filter((l) => l.length > 0);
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
    strategistProcess: {},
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

function agentConfig(agent, reviewLevel) {
  switch (agent) {
    case 'Supervisor':
      return {
        command: 'claude-ds-flash',
        model: 'flash',
        role: '.agent/roles/supervisor.md',
        prompt: `Leé AGENTS.md, .agent/roles/supervisor.md,
.agent/state/status.json y .agent/state/current-task.md.
Sólo leé documentación específica si la tarea lo exige.

Actuá exclusivamente como Supervisor (rutina, Flash).

Continuá el workflow desde el estado actual.
Flujo canónico: Supervisor → Builder → Reviewer → Commit → Supervisor.

Si la tarea anterior está DONE:
- si quedan tareas del roadmap, definí la siguiente autorizada,
  dejala lista para Builder y marcá esa tarea BUILD en el roadmap
  (status=BUILD, currentAgent=Builder);
- si TODAS están DONE:
  - revisá .agent/strategic/opportunities.md;
  - si hay oportunidades PROPOSED pendientes → status=HUMAN_DECISION,
    currentAgent=null, next="esperando priorización/promoción del
    backlog estratégico" (no uses EPIC_DONE);
  - no inventes tareas nuevas; usá EPIC_DONE sólo si la épica está
    realmente terminada y no hay backlog estratégico pendiente.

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
        model: 'flash',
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
- marcá la tarea READY_FOR_REVIEW en el roadmap
- reflejá tests (focal/regression/build) en status.json
- dejá reporte corto en .agent/reports/

No hagas commit, push, deploy ni migraciones productivas.`,
      };

    case 'Reviewer':
      if (reviewLevel === 'L2') {
        return {
          command: 'claude-ds-pro',
          model: 'pro',
          level: 'L2',
          role: '.agent/roles/reviewer.md',
          prompt: `Leé AGENTS.md, .agent/roles/reviewer.md,
.agent/state/current-task.md y .agent/state/status.json.

Actuá exclusivamente como Reviewer L2 (Pro, escalamiento).

Leé SOLO lo relevante al escalamiento:
- .agent/state/current-task.md
- el reporte del Builder (.agent/reports/)
- el reporte del Reviewer L1 (si existe)
- el diff actual (git diff)
- tests y knownIssues en .agent/state/status.json
- el motivo de escalamiento (.agent/state/status.json → escalationReason)

No releas documentación amplia ni el repo completo.

Da una decisión FINAL (no vuelvas a escalar a vos mismo):
- Si cumple: review = APPROVED, status = DONE, currentAgent = Supervisor,
  tarea del roadmap = DONE.
- Si no cumple: review = CHANGES_REQUESTED, status = BUILD,
  currentAgent = Builder, tarea del roadmap = BUILD.

Actualizá status.json (borrá escalationReason) y dejá reporte corto.

No hagas commit, push, deploy ni migraciones productivas.`,
        };
      }
      return {
        command: 'claude-ds-flash',
        model: 'flash',
        level: 'L1',
        role: '.agent/roles/reviewer.md',
        prompt: `Leé AGENTS.md, .agent/roles/reviewer.md,
.agent/state/current-task.md, .agent/state/status.json,
el reporte Builder correspondiente y revisá el diff actual.

Actuá exclusivamente como Reviewer L1 (rutina, Flash).

No amplíes alcance ni implementes mejoras opcionales.

Si cumple (cambio rutinario/aditivo, tests verdes, sin riesgo):
- review = APPROVED
- status = DONE
- currentAgent = Supervisor
- tarea del roadmap = DONE
- actualizá status.json y dejá reporte corto.
(El commit tras APPROVED lo hace el Orchestrator, no vos.)

Si NO cumple por un problema concreto de la tarea (no arquitectónico):
- review = CHANGES_REQUESTED
- status = BUILD
- currentAgent = Builder
- tarea del roadmap = BUILD
- documentá sólo bloqueantes concretos.

ESCALAMIENTO A PRO (Reviewer L2): si se cumple AL MENOS UNO de estos,
NO decidas vos; seté review = ESCALATE, escalationReason = <motivo> y
mantené status = READY_FOR_REVIEW, currentAgent = Reviewer:
- seguridad, auth, RBAC o permisos;
- aislamiento multi-tenant;
- pagos/facturación;
- migración destructiva o posible pérdida de datos;
- cambio arquitectónico transversal;
- regresión nueva no explicada;
- conflicto serio entre documentación y código;
- diff grande (más de ~400 líneas o muchos archivos de dominio);
- tenés baja confianza;
- considerarías CHANGES_REQUESTED por una cuestión arquitectónica/riesgosa.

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

async function runAgent(status, reviewLevel) {
  const config = agentConfig(status.currentAgent, reviewLevel);
  if (!config) {
    throw new Error(`Agente no automatizable: ${status.currentAgent}`);
  }

  console.log('');
  console.log('────────────────────────────────────');
  console.log(`▶ ${status.currentAgent}${config.level ? ` ${config.level}` : ''} · ${status.currentTask}`);
  console.log(`  ${status.status} · ${config.model}`);
  console.log('────────────────────────────────────');

  const watchdogSeconds = WATCHDOG_SECONDS[status.currentAgent] || 1800;
  const startedAt = nowISO();

  await writeRuntime({
    currentAgentProcess: {
      agent: status.currentAgent,
      pid: null,
      startedAt,
      watchdogSeconds,
      model: config.model,
      level: config.level ?? null,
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
      currentAgentProcess: { agent: status.currentAgent, pid: child.pid, startedAt, watchdogSeconds, model: config.model, level: config.level ?? null },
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
// Strategist (auto, no bloqueante)
// ─────────────────────────────────────────────────────────────

let strategistChild = null;

// Reintento transitorio de agentes operativos (Supervisor/Builder/Reviewer).
const AUTO_RETRY_ENABLED = (process.env.AGENT_AUTO_RETRY ?? '1') !== '0';
const retryTracker = new Set();

function isRetryableFailure(error) {
  // "terminó con exit N" (N >= 1) = fallo potencialmente transitorio (conexión/API).
  return error instanceof Error && /terminó con exit [1-9]\d*/.test(error.message);
}

function countRemaining(status) {
  const active = new Set(['TODO', 'BUILD', 'READY_FOR_REVIEW']);
  return (status.roadmap || []).filter((r) => active.has(r.status)).length;
}

async function countOpenOpportunities() {
  try {
    const raw = await readFile(path.join(repoRoot, '.agent', 'strategic', 'opportunities.md'), 'utf8');
    // cuenta sólo propuestas reales (### STRATEGIC-<n>), no el placeholder de la plantilla (STRATEGIC-XXX)
    return (raw.match(/^###\s+STRATEGIC-\d+/gm) || []).length;
  } catch {
    return 0;
  }
}

function strategistFingerprint(status) {
  // Sin HEAD: el dedup se basa en el estado lógico del roadmap (estados + restantes),
  // no en el commit, para no relanzar el Strategist por cada commit de tarea.
  const roadmapStates = (status.roadmap || []).map((r) => `${r.id}:${r.status}`).join(',');
  return JSON.stringify({ roadmapStates, remaining: countRemaining(status) });
}

function strategistConfig() {
  return {
    command: 'claude-ds-pro',
    role: '.agent/roles/strategist.md',
    prompt: `Leé AGENTS.md, .agent/roles/strategist.md,
.agent/state/status.json, .agent/state/roadmap.md y .agent/strategic/.

Actuá exclusivamente como Strategist (no bloqueante, paralelo al loop operativo).

Proponé oportunidades estratégicas en el backlog, NO en el roadmap.

Escribí SÓLO en:
- .agent/strategic/opportunities.md (backlog estratégico)
- .agent/reports/YYYY-MM-DD_strategist.md (reporte corto)

No modifiques código de producto, .agent/state/status.json ni .agent/state/roadmap.md.
No crees tareas ejecutables. No hagas commit, push, deploy ni migraciones.

Límites: máximo 3 oportunidades nuevas; si ya hay 5 abiertas (PROPOSED),
primero fusioná o descartá antes de agregar nuevas.

Mantené la salida corta.`,
  };
}

async function strategistIsRunning() {
  const rt = await readJson(runtimePath, {});
  const sp = rt.strategistProcess;
  return Boolean(sp && sp.status === 'RUNNING' && sp.pid && pidAlive(sp.pid));
}

async function maybeLaunchStrategist(status) {
  try {
    const remaining = countRemaining(status);

    if (remaining >= STRATEGIST_TRIGGER_THRESHOLD) {
      return { launched: false, reason: `remaining_tasks=${remaining} (>= ${STRATEGIST_TRIGGER_THRESHOLD})` };
    }

    if (await strategistIsRunning()) {
      return { launched: false, reason: 'strategist ya en ejecución' };
    }

    const rt = await readJson(runtimePath, {});
    const fingerprint = strategistFingerprint(status);

    // cooldown: no relanzar automático dentro de N minutos de la última corrida
    if (rt.strategistProcess?.lastRunAt) {
      const lastRunMs = Date.parse(rt.strategistProcess.lastRunAt);
      if (!Number.isNaN(lastRunMs) && Date.now() - lastRunMs < STRATEGIST_COOLDOWN_MINUTES * 60 * 1000) {
        return { launched: false, reason: `cooldown: última corrida hace menos de ${STRATEGIST_COOLDOWN_MINUTES} min` };
      }
    }

    if (rt.strategistProcess?.lastFingerprint === fingerprint && rt.strategistProcess?.lastRunAt) {
      return { launched: false, reason: 'ya se ejecutó para el mismo estado (fingerprint sin cambios)' };
    }

    const config = strategistConfig();
    const watchdogSeconds = STRATEGIST_WATCHDOG_SECONDS;
    const openOpportunities = await countOpenOpportunities();

    const child = spawn(config.command, ['-p', config.prompt], {
      cwd: repoRoot,
      stdio: 'ignore',
      env: { ...process.env, CLAUDE_CODE_MAX_CONTEXT_TOKENS: CONTEXT_TOKENS },
    });
    strategistChild = child;

    await writeRuntime({
      strategistProcess: {
        status: 'RUNNING',
        pid: child.pid,
        startedAt: nowISO(),
        lastRunAt: null,
        lastTriggerReason: `remaining_tasks=${remaining}`,
        lastFingerprint: fingerprint,
        watchdogSeconds,
        openOpportunities,
      },
    });

    console.log(`\n♟ Strategist lanzado (remaining_tasks=${remaining}, open=${openOpportunities}) PID ${child.pid} — no bloqueante`);

    const watchdog = setTimeout(async () => {
      if (!pidAlive(child.pid)) return;
      try { child.kill('SIGTERM'); } catch {}
      setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 5000);
      const prev = (await readJson(runtimePath, {})).strategistProcess || {};
      await writeRuntime({
        strategistProcess: {
          ...prev,
          status: 'FAILED',
          pid: null,
          lastRunAt: nowISO(),
          lastError: `Strategist superó el watchdog de ${watchdogSeconds}s`,
        },
      });
    }, watchdogSeconds * 1000);

    child.on('error', async (error) => {
      clearTimeout(watchdog);
      strategistChild = null;
      const prev = (await readJson(runtimePath, {})).strategistProcess || {};
      await writeRuntime({
        strategistProcess: {
          ...prev,
          status: 'FAILED',
          pid: null,
          lastRunAt: nowISO(),
          lastError: `Strategist no pudo iniciar: ${error.message}`,
        },
      });
    });

    child.on('exit', async (code) => {
      clearTimeout(watchdog);
      strategistChild = null;
      const prev = (await readJson(runtimePath, {})).strategistProcess || {};
      await writeRuntime({
        strategistProcess: {
          ...prev,
          status: code === 0 ? 'IDLE' : 'FAILED',
          pid: null,
          lastRunAt: nowISO(),
          lastError: code === 0 ? null : `Strategist exit ${code}`,
          openOpportunities: await countOpenOpportunities(),
        },
      });
    });

    return { launched: true, reason: `remaining_tasks=${remaining}`, pid: child.pid };
  } catch (error) {
    return { launched: false, reason: `error: ${error instanceof Error ? error.message : String(error)}` };
  }
}

function killStrategist(signal) {
  if (strategistChild && strategistChild.pid) {
    try {
      strategistChild.kill(signal);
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
    strategistProcess: {},
    lastCycle: {},
    lastError: null,
  });

  // al iniciar, evaluar si corresponde lanzar el Strategist (remaining < threshold)
  const initialStatus = await readStatus();
  const strategistStart = await maybeLaunchStrategist(initialStatus);
  if (!strategistStart.launched) {
    console.log(`♟ Strategist no lanzado al iniciar: ${strategistStart.reason}`);
  }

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

      const rt = await readJson(runtimePath, {});
      const reviewLevel = before.currentAgent === 'Reviewer' ? (rt.reviewLevel ?? 'L1') : null;

      let agentError = null;
      try {
        await runAgent(before, reviewLevel);
      } catch (error) {
        agentError = error instanceof Error ? error : new Error(String(error));
      }

      if (agentError) {
        const retryKey = `${before.currentTask}:${before.currentAgent}`;
        if (AUTO_RETRY_ENABLED && !retryTracker.has(retryKey) && isRetryableFailure(agentError)) {
          retryTracker.add(retryKey);
          await writeRuntime({ lastError: `Error transitorio (${agentError.message}) — reintento automático 1/1` });
          console.log(`\n⚠ ${before.currentAgent} falló (transitorio). Reintento 1/1 (mismo task).`);
          continue;
        }
        await writeRuntime({
          lastError: agentError.message,
          orchestrator: { running: false, pid: process.pid, startedAt: null, maxCycles },
          currentAgentProcess: {},
        });
        console.log(`\n⛔ ${before.currentAgent} falló (${agentError.message}). Detenido (no bloqueado).`);
        exitCode = 2;
        break;
      }

      await sleep(1000);

      let after = await readStatus();

      // 0) escalamiento Reviewer L1 (Flash) → L2 (Pro)
      if (before.currentAgent === 'Reviewer' && reviewLevel === 'L1' && after.review === 'ESCALATE') {
        const reason = after.escalationReason || 'sin motivo';
        console.log(`\n⚠ Reviewer L1 (Flash) escaló a Pro: ${reason}`);
        await writeRuntime({ reviewLevel: 'L2', lastError: `Reviewer L1 escaló: ${reason}` });
        try {
          await runAgent(after, 'L2');
        } catch (error) {
          const err = error instanceof Error ? error : new Error(String(error));
          await writeRuntime({
            lastError: `Reviewer L2 (Pro) falló: ${err.message}`,
            orchestrator: { running: false, pid: process.pid, startedAt: null, maxCycles },
            currentAgentProcess: {},
          });
          console.log(`⛔ Reviewer L2 (Pro) falló: ${err.message}. Detenido.`);
          exitCode = 2;
          break;
        }
        await sleep(1000);
        after = await readStatus();
      }

      // reset de reviewLevel al salir de la revisión
      if (after.status !== 'READY_FOR_REVIEW') {
        await writeRuntime({ reviewLevel: null });
      }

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

      // 3.5) tras un commit aprobado, evaluar lanzar Strategist si quedan pocas tareas
      const strategistAfter = await maybeLaunchStrategist(after);
      if (strategistAfter.launched) {
        console.log(`♟ Strategist: ${strategistAfter.reason}`);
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
  killStrategist('SIGTERM');
  await sleep(2000);
  killChild('SIGKILL');
  killStrategist('SIGKILL');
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
