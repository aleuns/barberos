import type { FastifyInstance } from 'fastify';

// Version endpoint para pinning de SHA (G2). Devuelve el SHA inyectado en build
// (ARG/ENV APP_SHA en el Dockerfile), nunca el HEAD del checkout del host.
export function versionPayload() {
  return { sha: process.env.APP_SHA ?? null };
}

export function registerVersionRoute(app: FastifyInstance) {
  app.get('/version', async () => versionPayload());
}
