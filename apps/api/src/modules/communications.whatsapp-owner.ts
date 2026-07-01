import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import {
  completeOwnerWhatsAppEmbeddedSignup,
  getOwnerWhatsAppChannelStatus,
  recordOwnerWhatsAppFrontendAudit,
  revokeOwnerWhatsAppChannel,
  sendOwnerWhatsAppTestMessage,
  startOwnerWhatsAppEmbeddedSignup,
} from '../services/whatsapp-embedded-signup.service';

const callbackBodySchema = z.object({
  code: z.string().trim().min(1, 'El code de Embedded Signup es obligatorio.'),
  redirectUri: z.string().trim().url().nullable().optional(),
  sessionInfo: z.object({
    wabaId: z.string().trim().min(1).nullable().optional(),
    phoneNumberId: z.string().trim().min(1).nullable().optional(),
    businessId: z.string().trim().min(1).nullable().optional(),
  }).strict().nullable().optional(),
}).strict();

const disconnectBodySchema = z.object({
  reason: z.string().trim().max(500).nullable().optional(),
}).strict();

const testSendBodySchema = z.object({
  to: z.string().trim().regex(/^\+[1-9][0-9]{7,19}$/, 'Ingresá el destino en formato internacional, por ejemplo +5491122334455.'),
  message: z.string().trim().min(1).max(1000).optional(),
}).strict();

const frontendAuditBodySchema = z.object({
  action: z.enum(['OWNER_WHATSAPP_FB_SDK_READY', 'OWNER_WHATSAPP_EMBEDDED_SIGNUP_RESULT']),
  metadata: z.record(z.string(), z.unknown()).default({}),
}).strict();

async function loadOwnerWhatsAppContext(input: {
  userId: string;
  activeBarberiaId?: string | null;
  impersonation?: {
    active?: boolean;
    targetAccountId?: string | null;
    targetBarberiaId?: string | null;
    targetOwnerUserId?: string | null;
  } | null;
}) {
  if (input.impersonation?.active && input.impersonation.targetAccountId && input.impersonation.targetBarberiaId) {
    const barberia = await prisma.barberia.findFirst({
      where: {
        id: input.impersonation.targetBarberiaId,
        cuentaId: input.impersonation.targetAccountId,
        activa: true,
      },
      select: {
        id: true,
        cuentaId: true,
      },
    });

    if (barberia?.cuentaId) {
      return {
        accountId: barberia.cuentaId,
        barberiaId: barberia.id,
        access: 'IMPERSONATION' as const,
      };
    }
  }

  const account = await prisma.cuenta.findUnique({
    where: { ownerId: input.userId },
    select: {
      id: true,
      barberias: {
        where: { activa: true },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      },
    },
  });

  if (!account) {
    return {
      accountId: null,
      barberiaId: null,
      access: 'DENIED' as const,
    };
  }

  if (input.activeBarberiaId) {
    const selectedBarberia = account.barberias.find((barberia) => barberia.id === input.activeBarberiaId);
    if (!selectedBarberia) {
      return {
        accountId: account.id,
        barberiaId: null,
        access: 'MISSING_BARBERIA' as const,
      };
    }

    return {
      accountId: account.id,
      barberiaId: selectedBarberia.id,
      access: 'OWNER' as const,
    };
  }

  if (account.barberias.length === 1) {
    return {
      accountId: account.id,
      barberiaId: account.barberias[0]!.id,
      access: 'OWNER' as const,
    };
  }

  return {
    accountId: account.id,
    barberiaId: null,
    access: 'MISSING_BARBERIA' as const,
  };
}

function handleOwnerContextFailure(reply: { forbidden: (message: string) => unknown; badRequest: (message: string) => unknown; notFound: (message: string) => unknown }, context: { accountId: string | null; barberiaId: string | null; access: 'OWNER' | 'IMPERSONATION' | 'DENIED' | 'MISSING_BARBERIA' }) {
  if (context.access === 'DENIED') {
    return reply.forbidden('Solo el Owner o una impersonación de Owner puede gestionar el WhatsApp del salón.');
  }

  if (!context.accountId) {
    return reply.notFound('No encontramos una cuenta asociada al usuario actual.');
  }

  return reply.badRequest('Debes seleccionar una barbería activa para gestionar el WhatsApp del salón.');
}

export async function registerOwnerWhatsAppRoutes(app: FastifyInstance) {
  app.post('/me/communications/whatsapp/embedded-signup/start', { preHandler: [requireAuth] }, async (request, reply) => {
    const context = await loadOwnerWhatsAppContext({
      userId: request.authUser!.id,
      activeBarberiaId: request.authUser?.barberiaId ?? null,
      impersonation: request.authUser?.impersonation ?? null,
    });

    if (!context.accountId || !context.barberiaId) {
      return handleOwnerContextFailure(reply, context);
    }

    const embeddedSignup = await startOwnerWhatsAppEmbeddedSignup({
      accountId: context.accountId,
      barberiaId: context.barberiaId,
      requestedByUserId: request.authUser!.id,
      activeSucursalId: request.authUser?.sucursalId ?? null,
    });

    request.log.info({
      redirectUri: embeddedSignup.redirectUri,
      graphApiVersion: embeddedSignup.graphApiVersion,
      hasAppId: Boolean(embeddedSignup.clientConfig.appId),
      hasConfigId: Boolean(embeddedSignup.clientConfig.configId),
    }, 'Owner WhatsApp Embedded Signup start');

    return {
      ok: true,
      embeddedSignup,
    };
  });

  app.post('/me/communications/whatsapp/embedded-signup/callback', { preHandler: [requireAuth] }, async (request, reply) => {
    const context = await loadOwnerWhatsAppContext({
      userId: request.authUser!.id,
      activeBarberiaId: request.authUser?.barberiaId ?? null,
      impersonation: request.authUser?.impersonation ?? null,
    });

    if (!context.accountId || !context.barberiaId) {
      return handleOwnerContextFailure(reply, context);
    }

    const input = callbackBodySchema.parse(request.body ?? {});

    request.log.info({
      redirectUri: input.redirectUri ?? null,
      hasSessionInfo: Boolean(input.sessionInfo),
      sessionInfoKeys: input.sessionInfo ? Object.keys(input.sessionInfo).filter((key) => input.sessionInfo?.[key as keyof NonNullable<typeof input.sessionInfo>] != null) : [],
    }, 'Owner WhatsApp Embedded Signup callback');

    try {
      const result = await completeOwnerWhatsAppEmbeddedSignup({
        accountId: context.accountId,
        barberiaId: context.barberiaId,
        requestedByUserId: request.authUser!.id,
        code: input.code,
        redirectUri: input.redirectUri ?? null,
        sessionInfo: input.sessionInfo ?? null,
      });

      return {
        ok: true,
        channel: result.channel,
      };
    } catch (error) {
      if (error instanceof Error && error.name === 'WHATSAPP_EMBEDDED_SIGNUP_UNAVAILABLE') {
        return reply.code(503).send({ message: error.message });
      }

      if (error instanceof Error && [
        'WHATSAPP_ACCOUNT_CONNECT_MISSING_WABA_ID',
        'WHATSAPP_ACCOUNT_CONNECT_NO_PHONE_NUMBERS',
        'WHATSAPP_ACCOUNT_CONNECT_MISSING_PHONE_NUMBER_ID',
        'WHATSAPP_ACCOUNT_CONNECT_FALLBACK_BLOCKED',
      ].includes(error.name)) {
        return reply.code(409).send({
          ok: false,
          code: error.name,
          message: error.message,
        });
      }

      throw error;
    }
  });

  app.post('/me/communications/whatsapp/audit', { preHandler: [requireAuth] }, async (request, reply) => {
    const context = await loadOwnerWhatsAppContext({
      userId: request.authUser!.id,
      activeBarberiaId: request.authUser?.barberiaId ?? null,
      impersonation: request.authUser?.impersonation ?? null,
    });

    if (!context.accountId || !context.barberiaId) {
      return handleOwnerContextFailure(reply, context);
    }

    const input = frontendAuditBodySchema.parse(request.body ?? {});

    await recordOwnerWhatsAppFrontendAudit({
      accountId: context.accountId,
      barberiaId: context.barberiaId,
      requestedByUserId: request.authUser!.id,
      action: input.action,
      metadata: input.metadata,
    });

    return { ok: true };
  });

  app.get('/me/communications/whatsapp/channel', { preHandler: [requireAuth] }, async (request, reply) => {
    const context = await loadOwnerWhatsAppContext({
      userId: request.authUser!.id,
      activeBarberiaId: request.authUser?.barberiaId ?? null,
      impersonation: request.authUser?.impersonation ?? null,
    });

    if (!context.accountId || !context.barberiaId) {
      return handleOwnerContextFailure(reply, context);
    }

    return getOwnerWhatsAppChannelStatus({
      accountId: context.accountId,
      barberiaId: context.barberiaId,
    });
  });

  app.post('/me/communications/whatsapp/channel/disconnect', { preHandler: [requireAuth] }, async (request, reply) => {
    const context = await loadOwnerWhatsAppContext({
      userId: request.authUser!.id,
      activeBarberiaId: request.authUser?.barberiaId ?? null,
      impersonation: request.authUser?.impersonation ?? null,
    });

    if (!context.accountId || !context.barberiaId) {
      return handleOwnerContextFailure(reply, context);
    }

    const input = disconnectBodySchema.parse(request.body ?? {});

    return {
      ok: true,
      ...(await revokeOwnerWhatsAppChannel({
        accountId: context.accountId,
        barberiaId: context.barberiaId,
        requestedByUserId: request.authUser!.id,
        reason: input.reason ?? null,
      })),
    };
  });

  app.post('/me/communications/whatsapp/test', { preHandler: [requireAuth] }, async (request, reply) => {
    const context = await loadOwnerWhatsAppContext({
      userId: request.authUser!.id,
      activeBarberiaId: request.authUser?.barberiaId ?? null,
      impersonation: request.authUser?.impersonation ?? null,
    });

    if (!context.accountId || !context.barberiaId) {
      return handleOwnerContextFailure(reply, context);
    }

    const input = testSendBodySchema.parse(request.body ?? {});

    try {
      const result = await sendOwnerWhatsAppTestMessage({
        accountId: context.accountId,
        barberiaId: context.barberiaId,
        requestedByUserId: request.authUser!.id,
        to: input.to,
        message: input.message,
      });

      return {
        ok: true,
        channel: result.channel,
        result: result.result,
        defaults: result.defaults,
      };
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error;
      }

      if ([
        'WHATSAPP_ACCOUNT_CHANNEL_NOT_CONNECTED',
        'WHATSAPP_ACCOUNT_CHANNEL_INACTIVE',
        'WHATSAPP_ACCOUNT_CHANNEL_MISSING_PHONE_NUMBER_ID',
        'WHATSAPP_ACCOUNT_CHANNEL_MISSING_CREDENTIALS',
      ].includes(error.name)) {
        return reply.code(409).send({
          ok: false,
          code: error.name,
          message: error.message,
        });
      }

      if (error.name === 'WHATSAPP_ACCOUNT_TEST_SEND_FAILED') {
        return reply.code(502).send({
          ok: false,
          code: error.name,
          message: error.message,
        });
      }

      throw error;
    }
  });
}