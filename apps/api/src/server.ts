import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import sensible from '@fastify/sensible';
import { ZodError } from 'zod';
import { env } from './lib/env';
import { getPublicMarketingUrl } from './lib/public-urls';
import { buildValidationErrorPayload } from './lib/validation-errors';
import { registerRoutes } from './routes';
import { registerVersionRoute } from './routes/version';
import { recoverWahaWebhookEvents } from './services/communication-webhook-recovery.service';
import { recoverWahaOutboundDeliveries } from './services/waha-outbound-delivery.service';
import { recoverAppointmentNotificationIntents } from './services/appointment-notification-orchestrator.service';
import { conversationRecoveryEnabled, createConversationRecoveryScheduler } from './services/conversation-recovery-scheduler';
import { prisma } from './lib/prisma';
import { ensureUploadsDirectories, uploadsRoot } from './lib/uploads';
import { ensurePlanCatalogSeeded } from './services/plan-catalog.service';
import { ensureSpecialtiesSeeded } from './services/specialty.service';

export async function buildServer() {
  const app = Fastify({ logger: true });
  const allowedOrigins = new Set(env.WEB_ORIGINS_LIST);

  function isTrustedPublicLandingOrigin(origin: string) {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== 'https:') {
        return false;
      }

      const marketingHostname = new URL(getPublicMarketingUrl()).hostname;
      const trustedHostnames = [marketingHostname, 'turnosalon.com', 'turnoconsulta.com', 'barberos.fashion'];

      return trustedHostnames.some((hostname) => parsed.hostname === hostname || parsed.hostname.endsWith(`.${hostname}`));
    } catch {
      return false;
    }
  }

  function isTrustedDevelopmentOrigin(origin: string) {
    if (env.APP_ENV !== 'development') {
      return false;
    }

    try {
      const parsed = new URL(origin);
      const { hostname } = parsed;
      return hostname === 'localhost'
        || hostname === '127.0.0.1'
        || /^10\./.test(hostname)
        || /^192\.168\./.test(hostname)
        || /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname);
    } catch {
      return false;
    }
  }

  await ensureUploadsDirectories();
  await ensurePlanCatalogSeeded(prisma);
  await ensureSpecialtiesSeeded(prisma);

  await app.register(cors, {
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }

      callback(null, allowedOrigins.has(origin) || isTrustedPublicLandingOrigin(origin) || isTrustedDevelopmentOrigin(origin));
    },
    credentials: true,
  });

  await app.register(multipart, {
    limits: {
      fileSize: Math.floor(3.2 * 1024 * 1024),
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

  // Version endpoint para pinning de SHA (G2): devuelve el SHA inyectado en build.
  registerVersionRoute(app);

  await app.register(async (api) => {
    await registerRoutes(api);
  }, { prefix: '/api' });

  const recovery = createConversationRecoveryScheduler({
    tasks: [
      { name: 'WAHA_INBOUND', run: recoverWahaWebhookEvents },
      { name: 'WAHA_DELIVERY', run: recoverWahaOutboundDeliveries },
      { name: 'APPOINTMENT_NOTIFICATION', run: recoverAppointmentNotificationIntents },
    ],
    onError: (task) => app.log.error({ task }, 'Conversation recovery batch failed'),
  });
  app.addHook('onReady', async () => {
    if (conversationRecoveryEnabled()) recovery.start();
  });

  app.addHook('onClose', async () => {
    await recovery.stop();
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
