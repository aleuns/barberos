import { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma';
import { ingestWhatsAppWebhook } from '../services/conversation-engine.service';
import { resolveWhatsAppRuntimeConfig, verifyWhatsAppWebhookSignature } from '../services/whatsapp-config.service';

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

      if (signatureRequired && !signatureValid) {
        await prisma.technicalAuditLog.create({
          data: {
            actorUserId: null,
            action: 'WHATSAPP_WEBHOOK_REJECTED',
            entityType: 'WhatsAppWebhook',
            entityId: 'global',
            ip: request.ip,
            userAgent: request.headers['user-agent'] ?? null,
            metadataJson: {
              reason: 'INVALID_SIGNATURE',
              ...signatureDiagnostics,
              summary,
            },
          },
        });

        return reply.code(401).send({ received: false, error: 'INVALID_SIGNATURE' });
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
  }, { prefix: '/communications' });
}