import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import sensible from '@fastify/sensible';
import { ZodError } from 'zod';
import { env } from './lib/env';
import { buildValidationErrorPayload } from './lib/validation-errors';
import { registerRoutes } from './routes';
import { prisma } from './lib/prisma';
import { ensureUploadsDirectories, uploadsRoot } from './lib/uploads';
import { ensurePlanCatalogSeeded } from './services/plan-catalog.service';

export async function buildServer() {
  const app = Fastify({ logger: true });
  const allowedOrigins = new Set(env.WEB_ORIGINS_LIST);

  await ensureUploadsDirectories();
  await ensurePlanCatalogSeeded(prisma);

  await app.register(cors, {
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }

      callback(null, allowedOrigins.has(origin));
    },
    credentials: true,
  });

  await app.register(multipart, {
    limits: {
      fileSize: 2 * 1024 * 1024,
      files: 1,
    },
  });

  await app.register(fastifyStatic, {
    root: uploadsRoot,
    prefix: '/uploads/',
  });

  await app.register(sensible);
  await app.register(jwt, {
    secret: env.JWT_SECRET,
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(422).send(buildValidationErrorPayload(error));
    }

    const statusCode = typeof (error as { statusCode?: number }).statusCode === 'number'
      ? (error as { statusCode: number }).statusCode
      : 500;

    if (statusCode >= 500) {
      request.log.error({ err: error }, 'Unhandled API error');
      const detail = env.APP_ENV === 'development' && error instanceof Error
        ? error.message
        : undefined;
      return reply.code(500).send({
        error: 'INTERNAL_SERVER_ERROR',
        message: detail ? `Ocurrió un error inesperado. ${detail}` : 'Ocurrió un error inesperado.',
      });
    }

    return reply.code(statusCode).send({
      error: 'REQUEST_ERROR',
      message: error instanceof Error ? error.message : 'No pudimos procesar la solicitud.',
    });
  });

  app.get('/health', async () => ({ ok: true }));

  await app.register(async (api) => {
    await registerRoutes(api);
  }, { prefix: '/api' });

  app.addHook('onClose', async () => {
    await prisma.$disconnect();
  });

  return app;
}

if (require.main === module) {
  buildServer()
    .then((app) => app.listen({ port: env.PORT, host: '0.0.0.0' }))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
