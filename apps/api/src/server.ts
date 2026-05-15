import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import sensible from '@fastify/sensible';
import { env } from './lib/env';
import { registerRoutes } from './routes';
import { prisma } from './lib/prisma';
import { ensureUploadsDirectories, uploadsRoot } from './lib/uploads';

export async function buildServer() {
  const app = Fastify({ logger: true });
  const allowedOrigins = new Set(env.WEB_ORIGINS_LIST);

  await ensureUploadsDirectories();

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
