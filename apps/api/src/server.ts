import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import sensible from '@fastify/sensible';
import { env } from './lib/env';
import { registerRoutes } from './routes';
import { prisma } from './lib/prisma';

async function buildServer() {
  const app = Fastify({ logger: true });

  await app.register(cors, {
    origin: env.WEB_ORIGIN,
    credentials: true,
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

buildServer()
  .then((app) => app.listen({ port: env.PORT, host: '0.0.0.0' }))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
