import crypto from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { resolveUnknownWahaDelivery } from '../services/waha-outbound-delivery.service';
import { ingestWahaWebhook, ingestWhatsAppWebhook } from '../services/conversation-engine.service';
import {
  getConversationThreadDetail,
  getConversationThreadMessages,
  listConversationThreads,
  resolveConversationThread,
  returnConversationThreadToBot,
  sendConversationTextMessage,
  takeConversationThread,
} from '../services/conversation-engine.service';
import { resolveWhatsAppRuntimeConfig, verifyWhatsAppWebhookSignature } from '../services/whatsapp-config.service';

const conversationChannelSchema = z.enum(['WHATSAPP', 'LANDING_ASSISTANT']);

const conversationsQuerySchema = z.object({
  search: z.string().trim().min(1).optional(),
  resolutionStatus: z.enum(['RESOLVED', 'AMBIGUOUS', 'UNRESOLVED']).optional(),
  channel: conversationChannelSchema.optional(),
  onlyPending: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const whatsappInboxThreadsQuerySchema = z.object({
  search: z.string().trim().min(1).optional(),
  resolutionStatus: z.enum(['RESOLVED', 'AMBIGUOUS', 'UNRESOLVED']).optional(),
  onlyPending: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const whatsappInboxThreadParamsSchema = z.object({
  threadId: z.string().trim().min(1),
});

const whatsappInboxMessagesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

const whatsappInboxSendMessageBodySchema = z.object({
  text: z.string().trim().min(1).max(4096),
}).strict();

const conversationThreadActionParamsSchema = z.object({
  threadId: z.string().trim().min(1),
});

function readSignatureHeader(headers: Record<string, string | string[] | undefined>) {
  const candidate = headers['x-hub-signature-256'];
  if (typeof candidate === 'string') {
    return candidate;
  }

  if (Array.isArray(candidate)) {
    return typeof candidate[0] === 'string' ? candidate[0] : null;
  }

  return null;
}

function readWahaHmacHeader(headers: Record<string, string | string[] | undefined>) {
  const candidate = headers['x-webhook-hmac'];
  return typeof candidate === 'string' ? candidate.trim() : Array.isArray(candidate) && typeof candidate[0] === 'string' ? candidate[0].trim() : null;
}

function verifyWahaWebhookHmac(rawBody: string, provided: string | null) {
  const secret = process.env.WHATSAPP_HOOK_HMAC_KEY?.trim();
  if (!secret) return null;
  if (!provided) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const actual = provided.replace(/^sha256=/i, '');
  if (!/^[a-fA-F0-9]{64}$/.test(actual)) return false;
  const expectedBuffer = Buffer.from(expected, 'hex');
  const actualBuffer = Buffer.from(actual, 'hex');
  return expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

function readApiKeyHeader(headers: Record<string, string | string[] | undefined>) {
  const candidate = headers['x-api-key'];
  if (typeof candidate === 'string') {
    return candidate.trim();
  }

  if (Array.isArray(candidate)) {
    return typeof candidate[0] === 'string' ? candidate[0].trim() : null;
  }

  return null;
}

function sanitizeWebhookConfigSource(source: Awaited<ReturnType<typeof resolveWhatsAppRuntimeConfig>>['source']) {
  if (source === 'database') {
    return 'DB';
  }

  if (source === 'environment_fallback') {
    return 'ENV';
  }

  return 'MISSING';
}

function buildWebhookSignatureDiagnostics(input: {
  config: Awaited<ReturnType<typeof resolveWhatsAppRuntimeConfig>>;
  signatureHeader: string | null;
  rawBody: string;
  signatureValid: boolean;
}) {
  const signatureRequired = Boolean(input.config.appSecret);

  return {
    configSource: sanitizeWebhookConfigSource(input.config.source),
    appSecret: input.config.appSecret ? 'set' : 'missing',
    verifyToken: input.config.verifyToken ? 'set' : 'missing',
    webhookUrl: input.config.webhookUrl,
    signatureHeader: input.signatureHeader ? 'present' : 'missing',
    signature: signatureRequired ? (input.signatureValid ? 'valid' : 'invalid') : 'skipped',
    rawBodyLength: Buffer.byteLength(input.rawBody, 'utf8'),
  };
}

function summarizeWebhookPayload(payload: unknown) {
  if (!payload || typeof payload !== 'object') {
    return {
      object: null,
      entryCount: 0,
      changeCount: 0,
      messagesCount: 0,
      statusesCount: 0,
    };
  }

  const root = payload as {
    object?: unknown;
    field?: unknown;
    entry?: Array<{
      changes?: Array<{
        value?: {
          messages?: unknown[];
          statuses?: unknown[];
        };
      }>;
    }>;
    value?: {
      messages?: unknown[];
      statuses?: unknown[];
    };
  };

  const entries = Array.isArray(root.entry) ? root.entry : [];
  const changes = entries.flatMap((entry) => Array.isArray(entry.changes) ? entry.changes : []);
  const normalizedChanges = changes.length > 0
    ? changes
    : (typeof root.field === 'string' && root.value && typeof root.value === 'object'
      ? [{ value: root.value }]
      : []);
  const messagesCount = normalizedChanges.reduce((total, change) => total + (Array.isArray(change.value?.messages) ? change.value.messages.length : 0), 0);
  const statusesCount = normalizedChanges.reduce((total, change) => total + (Array.isArray(change.value?.statuses) ? change.value.statuses.length : 0), 0);

  return {
    object: typeof root.object === 'string' ? root.object : null,
    field: typeof root.field === 'string' ? root.field : null,
    entryCount: entries.length,
    changeCount: normalizedChanges.length,
    messagesCount,
    statusesCount,
  };
}

export async function registerCommunicationRoutes(app: FastifyInstance) {
  const whatsappInboxAccess = [requireAuth, requireTenant, requirePermission('appointments')];

  app.get('/me/conversations', { preHandler: whatsappInboxAccess }, async (request) => {
    const query = conversationsQuerySchema.parse(request.query ?? {});
    const isWhatsAppChannel = query.channel === 'WHATSAPP';

    return listConversationThreads({
      search: query.search ?? null,
      resolutionStatus: query.resolutionStatus ?? null,
      channel: query.channel ?? null,
      onlyPending: query.onlyPending ?? false,
      whatsappOwnerType: isWhatsAppChannel ? 'ACCOUNT' : null,
      whatsappUseCase: isWhatsAppChannel ? 'TENANT_BOOKING' : null,
      cuentaId: request.tenant!.accountId,
      barberiaId: request.tenant!.barberiaId,
      sucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
      linkedSucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
      page: query.page,
      pageSize: query.pageSize,
    });
  });

  app.get('/me/conversations/:threadId', { preHandler: whatsappInboxAccess }, async (request, reply) => {
    const params = conversationThreadActionParamsSchema.parse(request.params ?? {});

    try {
      return await getConversationThreadDetail({
        threadId: params.threadId,
        cuentaId: request.tenant!.accountId,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
        linkedSucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'THREAD_NOT_FOUND') {
        return reply.code(404).send({ message: 'No encontramos la conversación solicitada.' });
      }

      throw error;
    }
  });

  app.get('/me/conversations/:threadId/messages', { preHandler: whatsappInboxAccess }, async (request, reply) => {
    const params = conversationThreadActionParamsSchema.parse(request.params ?? {});
    const query = whatsappInboxMessagesQuerySchema.parse(request.query ?? {});

    try {
      return await getConversationThreadMessages({
        threadId: params.threadId,
        cuentaId: request.tenant!.accountId,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
        linkedSucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
        page: query.page,
        pageSize: query.pageSize,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'THREAD_NOT_FOUND') {
        return reply.code(404).send({ message: 'No encontramos la conversación solicitada.' });
      }

      throw error;
    }
  });

  app.post('/me/conversations/:threadId/messages', { preHandler: whatsappInboxAccess }, async (request, reply) => {
    const params = conversationThreadActionParamsSchema.parse(request.params ?? {});
    const input = whatsappInboxSendMessageBodySchema.parse(request.body ?? {});

    try {
      const detail = await getConversationThreadDetail({
        threadId: params.threadId,
        cuentaId: request.tenant!.accountId,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
        linkedSucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
      });

      const destination = detail.thread.externalContactId
        ?? detail.thread.participantNormalizedPhone
        ?? detail.thread.participantPhone
        ?? detail.thread.id;

      const requiredOwnerType = detail.thread.channel === 'WHATSAPP' ? 'ACCOUNT' : undefined;
      const useCase = detail.thread.channel === 'WHATSAPP' ? 'BOOKING' : 'GENERAL';

      const result = await sendConversationTextMessage({
        channel: detail.thread.channel as 'WHATSAPP' | 'LANDING_ASSISTANT',
        threadId: detail.thread.id,
        to: destination,
        text: input.text,
        actorKind: 'OWNER',
        requiredOwnerType,
        recipientScope: 'CUSTOMER_FINAL',
        useCase,
        requestedByUserId: request.authUser!.id,
        participantUserId: detail.thread.participantUserId,
        clienteId: detail.thread.clienteId,
        barberoId: detail.thread.barberoId,
        cuentaId: detail.thread.cuentaId,
        barberiaId: detail.thread.barberiaId,
        sucursalId: detail.thread.sucursalId,
        metadata: {
          source: 'conversations_inbox',
        },
      });

      return reply.code(201).send({ ok: true, result });
    } catch (error) {
      if (error instanceof Error && error.name === 'THREAD_NOT_FOUND') {
        return reply.code(404).send({ message: 'No encontramos la conversación solicitada.' });
      }

      throw error;
    }
  });

  app.post('/me/conversations/:threadId/deliveries/:deliveryId/resolve-unknown', { preHandler: whatsappInboxAccess }, async (request, reply) => {
    const params = z.object({ threadId: z.string().cuid(), deliveryId: z.string().cuid() }).parse(request.params);
    const input = z.object({ decision: z.enum(['MARK_SENT', 'RETRY', 'DISCARD']), reason: z.string().trim().min(2).max(500) }).parse(request.body);
    try {
      return await resolveUnknownWahaDelivery({ deliveryId: params.deliveryId, threadId: params.threadId, cuentaId: request.tenant!.accountId!, barberiaId: request.tenant!.barberiaId, userId: request.tenant!.userId, ...input });
    } catch {
      return reply.notFound('Entrega no encontrada');
    }
  });

  app.post('/me/conversations/:threadId/take', { preHandler: whatsappInboxAccess }, async (request, reply) => {
    const params = conversationThreadActionParamsSchema.parse(request.params ?? {});

    try {
      return await takeConversationThread({
        threadId: params.threadId,
        requestedByUserId: request.authUser!.id,
        cuentaId: request.tenant!.accountId,
        barberiaId: request.tenant!.barberiaId,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'THREAD_NOT_FOUND') {
        return reply.code(404).send({ message: 'No encontramos la conversación solicitada.' });
      }

      throw error;
    }
  });

  app.post('/me/conversations/:threadId/resolve', { preHandler: whatsappInboxAccess }, async (request, reply) => {
    const params = conversationThreadActionParamsSchema.parse(request.params ?? {});

    try {
      return await resolveConversationThread({
        threadId: params.threadId,
        requestedByUserId: request.authUser!.id,
        cuentaId: request.tenant!.accountId,
        barberiaId: request.tenant!.barberiaId,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'THREAD_NOT_FOUND') {
        return reply.code(404).send({ message: 'No encontramos la conversación solicitada.' });
      }

      throw error;
    }
  });

  app.post('/me/conversations/:threadId/return-to-bot', { preHandler: whatsappInboxAccess }, async (request, reply) => {
    const params = conversationThreadActionParamsSchema.parse(request.params ?? {});

    try {
      return await returnConversationThreadToBot({
        threadId: params.threadId,
        requestedByUserId: request.authUser!.id,
        cuentaId: request.tenant!.accountId,
        barberiaId: request.tenant!.barberiaId,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'THREAD_NOT_FOUND') {
        return reply.code(404).send({ message: 'No encontramos la conversación solicitada.' });
      }

      throw error;
    }
  });

  app.get('/me/communications/whatsapp/inbox/threads', { preHandler: whatsappInboxAccess }, async (request) => {
    const query = whatsappInboxThreadsQuerySchema.parse(request.query ?? {});

    return listConversationThreads({
      search: query.search ?? null,
      resolutionStatus: query.resolutionStatus ?? null,
      channel: 'WHATSAPP',
      onlyPending: query.onlyPending ?? false,
      whatsappOwnerType: 'ACCOUNT',
      whatsappUseCase: 'TENANT_BOOKING',
      cuentaId: request.tenant!.accountId,
      barberiaId: request.tenant!.barberiaId,
      sucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
      linkedSucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
      page: query.page,
      pageSize: query.pageSize,
    });
  });

  app.get('/me/communications/whatsapp/inbox/threads/:threadId', { preHandler: whatsappInboxAccess }, async (request, reply) => {
    const params = whatsappInboxThreadParamsSchema.parse(request.params ?? {});

    try {
      return await getConversationThreadDetail({
        threadId: params.threadId,
        cuentaId: request.tenant!.accountId,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
        linkedSucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
        whatsappOwnerType: 'ACCOUNT',
        whatsappUseCase: 'TENANT_BOOKING',
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'THREAD_NOT_FOUND') {
        return reply.code(404).send({ message: 'No encontramos el thread solicitado.' });
      }

      throw error;
    }
  });

  app.get('/me/communications/whatsapp/inbox/threads/:threadId/messages', { preHandler: whatsappInboxAccess }, async (request, reply) => {
    const params = whatsappInboxThreadParamsSchema.parse(request.params ?? {});
    const query = whatsappInboxMessagesQuerySchema.parse(request.query ?? {});

    try {
      return await getConversationThreadMessages({
        threadId: params.threadId,
        cuentaId: request.tenant!.accountId,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
        linkedSucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
        whatsappOwnerType: 'ACCOUNT',
        whatsappUseCase: 'TENANT_BOOKING',
        page: query.page,
        pageSize: query.pageSize,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'THREAD_NOT_FOUND') {
        return reply.code(404).send({ message: 'No encontramos el thread solicitado.' });
      }

      throw error;
    }
  });

  app.post('/me/communications/whatsapp/inbox/threads/:threadId/messages', { preHandler: whatsappInboxAccess }, async (request, reply) => {
    const params = whatsappInboxThreadParamsSchema.parse(request.params ?? {});
    const input = whatsappInboxSendMessageBodySchema.parse(request.body ?? {});

    try {
      const detail = await getConversationThreadDetail({
        threadId: params.threadId,
        cuentaId: request.tenant!.accountId,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
        linkedSucursalId: request.tenant!.allSucursales ? null : request.tenant!.sucursalId,
        whatsappOwnerType: 'ACCOUNT',
        whatsappUseCase: 'TENANT_BOOKING',
      });

      const destination = detail.thread.externalContactId
        ?? detail.thread.participantNormalizedPhone
        ?? detail.thread.participantPhone;

      if (!destination) {
        return reply.code(409).send({
          code: 'THREAD_DESTINATION_MISSING',
          message: 'El thread no tiene un destino de WhatsApp utilizable para responder.',
        });
      }

      const result = await sendConversationTextMessage({
        channel: 'WHATSAPP',
        threadId: detail.thread.id,
        to: destination,
        text: input.text,
        actorKind: 'OWNER',
        requiredOwnerType: 'ACCOUNT',
        recipientScope: 'CUSTOMER_FINAL',
        useCase: 'BOOKING',
        requestedByUserId: request.authUser!.id,
        participantUserId: detail.thread.participantUserId,
        clienteId: detail.thread.clienteId,
        barberoId: detail.thread.barberoId,
        cuentaId: detail.thread.cuentaId,
        barberiaId: detail.thread.barberiaId,
        sucursalId: detail.thread.sucursalId,
        metadata: {
          source: 'BARBEROS_WHATSAPP_INBOX',
          humanInbox: true,
        },
      });

      return {
        ok: true,
        result,
      };
    } catch (error) {
      if (error instanceof Error && error.name === 'THREAD_NOT_FOUND') {
        return reply.code(404).send({ message: 'No encontramos el thread solicitado.' });
      }

      if (error instanceof Error && [
        'WHATSAPP_ACCOUNT_CHANNEL_REQUIRED',
        'WHATSAPP_CHANNEL_OWNER_TYPE_MISMATCH',
      ].includes(error.name)) {
        return reply.code(409).send({
          code: error.name,
          message: error.message,
        });
      }

      throw error;
    }
  });

  await app.register(async (whatsappApp) => {
    whatsappApp.removeAllContentTypeParsers();

    whatsappApp.addContentTypeParser(/^application\/json(?:\s*;.*)?$/u, { parseAs: 'string' }, (request, body, done) => {
      const rawBody = typeof body === 'string' ? body : body.toString('utf8');
      request.rawBody = rawBody;

      try {
        done(null, rawBody.length > 0 ? JSON.parse(rawBody) : {});
      } catch {
        const error = new Error('El webhook recibió un JSON inválido.') as Error & { statusCode?: number };
        error.statusCode = 400;
        done(error, undefined);
      }
    });

    whatsappApp.get('/whatsapp/webhook', async (request, reply) => {
      const query = request.query as {
        'hub.mode'?: string;
        'hub.verify_token'?: string;
        'hub.challenge'?: string;
      };
      const config = await resolveWhatsAppRuntimeConfig();

      if (query['hub.mode'] !== 'subscribe' || !query['hub.verify_token']) {
        return reply.code(400).send({ message: 'Falta el handshake del webhook.' });
      }

      if (!config.verifyToken || query['hub.verify_token'] !== config.verifyToken) {
        return reply.code(403).send({ message: 'Verify token inválido.' });
      }

      await prisma.technicalAuditLog.create({
        data: {
          actorUserId: null,
          action: 'WHATSAPP_WEBHOOK_VERIFIED',
          entityType: 'WhatsAppWebhook',
          entityId: 'global',
          ip: request.ip,
          userAgent: request.headers['user-agent'] ?? null,
        },
      });

      return reply.type('text/plain').send(query['hub.challenge'] ?? 'ok');
    });

    whatsappApp.post('/whatsapp/webhook', async (request, reply) => {
      const config = await resolveWhatsAppRuntimeConfig();
      const signatureHeader = readSignatureHeader(request.headers);
      const rawBody = request.rawBody ?? '';
      const signatureRequired = Boolean(config.appSecret);
      const signatureValid = signatureRequired
        ? verifyWhatsAppWebhookSignature({
            appSecret: config.appSecret!,
            rawBody,
            signatureHeader,
          })
        : false;
      const summary = summarizeWebhookPayload(request.body);
      const signatureDiagnostics = buildWebhookSignatureDiagnostics({
        config,
        signatureHeader,
        rawBody,
        signatureValid,
      });

      request.log.debug({ whatsappWebhookSignature: signatureDiagnostics }, 'WhatsApp webhook signature validation');

      if (!signatureRequired || !signatureValid) {
        await prisma.technicalAuditLog.create({
          data: {
            actorUserId: null,
            action: 'WHATSAPP_WEBHOOK_REJECTED',
            entityType: 'WhatsAppWebhook',
            entityId: 'global',
            ip: request.ip,
            userAgent: request.headers['user-agent'] ?? null,
            metadataJson: {
              reason: signatureRequired ? 'INVALID_SIGNATURE' : 'MISSING_APP_SECRET',
              ...signatureDiagnostics,
              summary,
            },
          },
        });

        return reply.code(signatureRequired ? 401 : 503).send({
          received: false,
          error: signatureRequired ? 'INVALID_SIGNATURE' : 'WEBHOOK_SIGNATURE_NOT_CONFIGURED',
        });
      }

      const ingestResult = await ingestWhatsAppWebhook({
        rawBody,
        payload: request.body,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        signatureValidated: signatureRequired ? signatureValid : false,
      });

      await prisma.technicalAuditLog.create({
        data: {
          actorUserId: null,
          action: 'WHATSAPP_WEBHOOK_RECEIVED',
          entityType: 'WhatsAppWebhook',
          entityId: ingestResult.fingerprint,
          ip: request.ip,
          userAgent: request.headers['user-agent'] ?? null,
          metadataJson: {
            enabled: config.enabled,
            provider: config.provider,
            ...signatureDiagnostics,
            signatureValidated: signatureRequired ? signatureValid : null,
            verificationMode: signatureRequired ? 'raw_body_hmac_sha256' : 'not_configured',
            summary,
            deduplicated: ingestResult.deduplicated,
          },
        },
      });

      return reply.code(ingestResult.deduplicated ? 202 : 200).send({
        received: true,
        signatureValidated: signatureRequired ? signatureValid : null,
        deduplicated: ingestResult.deduplicated,
        eventCount: ingestResult.eventCount,
      });
    });

    whatsappApp.post('/waha/webhook', async (request, reply) => {
      // Temporary legacy inbound secret; WAHA_API_KEY remains the historical fallback only without HMAC.
      const apiKey = process.env.WHATSAPP_HOOK_LEGACY_API_KEY?.trim() || env.WAHA_API_KEY;
      const rawBody = request.rawBody ?? '';
      const hmacConfigured = Boolean(process.env.WHATSAPP_HOOK_HMAC_KEY?.trim());
      const hmacValid = verifyWahaWebhookHmac(rawBody, readWahaHmacHeader(request.headers));
      if (!hmacConfigured && !apiKey) {
        return reply.code(503).send({ received: false, code: 'WAHA_MISSING_CONFIGURATION', message: 'Configurá WHATSAPP_HOOK_HMAC_KEY o la compatibilidad temporal WAHA_API_KEY.' });
      }
      // HMAC is the preferred inbound authentication when configured. X-Api-Key
      // remains a temporary compatibility path for existing WAHA deployments.
      const headerApiKey = readApiKeyHeader(request.headers);
      if (hmacValid === false || (hmacValid === null && headerApiKey !== apiKey)) {
        await prisma.technicalAuditLog.create({
          data: {
            actorUserId: null,
            action: 'WAHA_WEBHOOK_REJECTED',
            entityType: 'WhatsAppWebhook',
            entityId: 'waha-global',
            ip: request.ip,
            userAgent: request.headers['user-agent'] ?? null,
            metadataJson: {
              reason: hmacConfigured ? 'INVALID_HMAC' : 'INVALID_API_KEY',
            },
          },
        });

        return reply.code(401).send({
          received: false,
          error: 'WAHA_WEBHOOK_UNAUTHORIZED',
        });
      }

      const ingestResult = await ingestWahaWebhook({
        rawBody,
        payload: request.body,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
      });

      return reply.code(ingestResult.deduplicated ? 202 : 200).send({
        received: true,
        deduplicated: ingestResult.deduplicated,
        eventCount: ingestResult.eventCount,
      });
    });
  }, { prefix: '/communications' });
}
