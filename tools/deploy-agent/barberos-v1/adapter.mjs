// Adapter barberos-v1 (G2) — versión REAL del deploy de Barberos/TurnoGestor.
// Vive en el repo del proyecto (NO en ai-dev-control / Control Plane). El core del
// deploy-agent (G1) resuelve este adapter por (adapterId, adapterVersion) y lo invoca
// vía `run(ctx)`. Los comandos concretos están acá; el Control Plane nunca los envía.
//
// Flujo (equivalente al runbook vigente):
//   build (SHA inyectado) → migrate versionada (expand-contract) → compose up.
// La verificación de runtime (health/smoke/SHA) es `barberosServiceCheck`, que el core
// invoca por separado (no reconstruye).
//
// Prohibido: prisma db push, seeds, docker compose down -v, SQL destructivo, rollback
// automático de schema.

import { spawnSync } from 'node:child_process';

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: opts.cwd, encoding: 'utf8', env: { ...process.env, ...opts.env } });
  return { ok: r.status === 0, error: r.stderr?.trim() || r.stdout?.trim() || `${cmd} exit ${r.status}` };
}

// SHA inyectado durante build (no se infiere del checkout del host). En producción se
// propaga a API/Web/Landing (p. ej. ARG APP_SHA + ENV en cada Dockerfile, o VITE_APP_SHA).
const defaultBuild = ({ sha, cwd }) => run('docker', ['compose', 'build', '--build-arg', `APP_SHA=${sha}`], { cwd });
const defaultMigrate = ({ cwd }) => run('npm', ['run', 'db:migrate:deploy'], { cwd }); // prisma migrate deploy
const defaultUp = ({ cwd }) => run('docker', ['compose', 'up', '-d'], { cwd });

// steps inyectables (tests): build/migrate/up({ sha, cwd }) → { ok, error }.
export function barberosV1Adapter(steps = {}) {
  const build = steps.build ?? defaultBuild;
  const migrate = steps.migrate ?? defaultMigrate;
  const up = steps.up ?? defaultUp;
  return {
    adapterId: 'barberos-v1',
    adapterVersion: '1.0.0',
    async run(ctx) {
      const sha = ctx.requestedCommitSha;
      const cwd = ctx.repoPath;
      const b = await build({ sha, cwd });
      if (!b.ok) return { ok: false, errorKind: 'CODE', error: `build falló: ${b.error}` };
      const m = await migrate({ sha, cwd });
      if (!m.ok) return { ok: false, errorKind: 'CODE', error: `migración falló: ${m.error}` };
      const u = await up({ sha, cwd });
      if (!u.ok) return { ok: false, errorKind: 'INFRA', error: `up falló: ${u.error}` };
      return { ok: true };
    },
  };
}

// Version endpoint: API expone GET /version y Web/Landing /version.json, ambos
// devuelven JSON {"sha":"<APP_SHA|VITE_APP_SHA>"}. `versionJson` genera ese payload y
// `parseVersionPayload` extrae el sha (tolerando texto plano).
export function versionJson(sha) {
  return JSON.stringify({ sha: sha ?? null });
}

export function parseVersionPayload(text) {
  if (text == null) return null;
  try {
    const obj = JSON.parse(text);
    return typeof obj?.sha === 'string' ? obj.sha : null;
  } catch {
    const t = String(text).trim();
    return t.length ? t : null;
  }
}

// Verificación de runtime multi-servicio (API/Web/Landing). Cada servicio declara
// `versionEndpoint` en deployParams. `fetchService` es inyectable (default: curl que
// parsea el JSON). Devuelve el contrato que el core (G1) espera de serviceCheck.verify.
const defaultFetch = (url) => {
  const r = spawnSync('curl', ['-fsS', url], { encoding: 'utf8' });
  return r.status === 0 ? parseVersionPayload(r.stdout) : null;
};

export function barberosServiceCheck({ fetchService } = {}) {
  const fetch = fetchService ?? defaultFetch;
  return {
    async verify(requestedCommitSha, declaredServices) {
      const results = [];
      for (const s of (declaredServices ?? [])) {
        const raw = s.versionEndpoint ? await fetch(s.versionEndpoint) : null;
        const runtimeSha = parseVersionPayload(raw);
        results.push({ id: s.id, healthy: runtimeSha != null, smokeOk: runtimeSha != null, runtimeSha });
      }
      for (const r of results) {
        if (!r.healthy || !r.smokeOk) return { ok: false, reason: `${r.id} no healthy/smoke`, healthcheck: null };
        if (r.runtimeSha !== requestedCommitSha) return { ok: false, reason: `${r.id} SHA ${r.runtimeSha} != ${requestedCommitSha}`, healthcheck: null };
      }
      if (results.length !== (declaredServices ?? []).length) return { ok: false, reason: 'faltan servicios', healthcheck: null };
      return { ok: true, reason: null, healthcheck: { services: results.map((r) => ({ id: r.id, ok: true, runtimeSha: r.runtimeSha })) } };
    },
  };
}
