import crypto from 'node:crypto';
import { parse as parseQueryString } from 'node:querystring';
import { Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function resolveMetaAppSecret() {
  return normalizeOptionalString(env.WHATSAPP_EMBEDDED_SIGNUP_APP_SECRET)
    ?? normalizeOptionalString(env.WHATSAPP_APP_SECRET);
}

function decodeBase64UrlSegment(value: string) {
  return Buffer.from(value, 'base64url');
}

function parseSignedRequest(signedRequest: string, appSecret: string) {
  const [encodedSignature, encodedPayload] = signedRequest.split('.', 2);
  if (!encodedSignature || !encodedPayload) {
    const error = new Error('signed_request inválido.');
    error.name = 'META_SIGNED_REQUEST_INVALID';
    throw error;
  }

  const expectedSignature = crypto.createHmac('sha256', appSecret).update(encodedPayload).digest();
  const providedSignature = decodeBase64UrlSegment(encodedSignature);

  if (providedSignature.length !== expectedSignature.length || !crypto.timingSafeEqual(providedSignature, expectedSignature)) {
    const error = new Error('La firma de signed_request es inválida.');
    error.name = 'META_SIGNED_REQUEST_INVALID';
    throw error;
  }

  return JSON.parse(decodeBase64UrlSegment(encodedPayload).toString('utf8')) as Record<string, unknown>;
}

function collectStringValues(value: unknown, keys: string[], results = new Map<string, string>()) {
  if (!value || typeof value !== 'object') {
    return results;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectStringValues(item, keys, results);
    }
    return results;
  }

  const record = value as Record<string, unknown>;
  for (const [key, candidate] of Object.entries(record)) {
    if (keys.includes(key)) {
      const normalized = normalizeOptionalString(candidate);
      if (normalized) {
        results.set(key, normalized);
      }
    }

    collectStringValues(candidate, keys, results);
  }

  return results;
}

function buildDataDeletionStatusUrl(confirmationCode: string) {
  const baseOrigin = normalizeOptionalString(env.WEB_ORIGIN) ?? 'https://app.barberos.fashion';
  return `${baseOrigin}/api/integrations/meta/data-deletion/status/${encodeURIComponent(confirmationCode)}`;
}

async function disconnectChannelsFromMetaIdentifiers(input: {
  reason: string;
  metadata: Record<string, unknown> | null;
}) {
  const identifiers = collectStringValues(input.metadata, ['waba_id', 'whatsapp_business_account_id', 'phone_number_id']);
  const wabaId = identifiers.get('waba_id') ?? identifiers.get('whatsapp_business_account_id') ?? null;
  const phoneNumberId = identifiers.get('phone_number_id') ?? null;

  if (!wabaId && !phoneNumberId) {
    return {
      matchedChannelIds: [] as string[],
      matchedCount: 0,
    };
  }

  const channels = await prisma.whatsAppChannel.findMany({
    where: {
      ownerType: 'ACCOUNT',
      useCase: 'TENANT_BOOKING',
      OR: [
        ...(wabaId ? [{ wabaId }] : []),
        ...(phoneNumberId ? [{ phoneNumberId }] : []),
      ],
    },
    select: { id: true },
  });

  if (channels.length === 0) {
    return {
      matchedChannelIds: [] as string[],
      matchedCount: 0,
    };
  }

  await prisma.whatsAppChannel.updateMany({
    where: {
      id: { in: channels.map((channel) => channel.id) },
    },
    data: {
      status: 'DESCONECTADO',
      disconnectedAt: new Date(),
      lastError: input.reason,
    },
  });

  return {
    matchedChannelIds: channels.map((channel) => channel.id),
    matchedCount: channels.length,
  };
}

export async function registerMetaIntegrationRoutes(app: FastifyInstance) {
  await app.register(async (metaApp) => {
    metaApp.addContentTypeParser(/^application\/x-www-form-urlencoded(?:\s*;.*)?$/u, { parseAs: 'string' }, (_request, body, done) => {
      try {
        done(null, parseQueryString(typeof body === 'string' ? body : body.toString('utf8')));
      } catch (error) {
        done(error as Error, undefined);
      }
    });

    metaApp.post('/deauthorize', async (request, reply) => {
      const body = request.body as Record<string, unknown> | null;
      const signedRequest = normalizeOptionalString(body?.signed_request)
        ?? normalizeOptionalString(body?.signedRequest);
      const appSecret = resolveMetaAppSecret();

      if (!signedRequest || !appSecret) {
        return reply.code(400).send({ ok: false, message: 'signed_request inválido o configuración Meta incompleta.' });
      }

      let payload: Record<string, unknown>;
      let disconnectResult: { matchedChannelIds: string[]; matchedCount: number } = { matchedChannelIds: [], matchedCount: 0 };

      try {
        payload = parseSignedRequest(signedRequest, appSecret);
        disconnectResult = await disconnectChannelsFromMetaIdentifiers({
          reason: 'Revocado por callback de deauthorize de Meta.',
          metadata: payload,
        });
      } catch (error) {
        await prisma.technicalAuditLog.create({
          data: {
            actorUserId: null,
            action: 'META_DEAUTHORIZE_REJECTED',
            entityType: 'MetaIntegration',
            entityId: null,
            ip: request.ip,
            userAgent: request.headers['user-agent'] ?? null,
            metadataJson: {
              message: error instanceof Error ? error.message : 'signed_request inválido',
            },
          },
        });

        return reply.code(401).send({ ok: false, message: 'signed_request inválido.' });
      }

      await prisma.technicalAuditLog.create({
        data: {
          actorUserId: null,
          action: 'META_DEAUTHORIZE_RECEIVED',
          entityType: 'MetaIntegration',
          entityId: normalizeOptionalString(payload.user_id) ?? disconnectResult.matchedChannelIds[0] ?? null,
          ip: request.ip,
          userAgent: request.headers['user-agent'] ?? null,
          metadataJson: {
            payload: payload as Prisma.InputJsonValue,
            matchedChannelIds: disconnectResult.matchedChannelIds,
            matchedCount: disconnectResult.matchedCount,
          } satisfies Prisma.InputJsonValue,
        },
      });

      return reply.code(200).send({ ok: true });
    });

    metaApp.post('/data-deletion', async (request, reply) => {
      const body = request.body as Record<string, unknown> | null;
      const signedRequest = normalizeOptionalString(body?.signed_request)
        ?? normalizeOptionalString(body?.signedRequest);
      const appSecret = resolveMetaAppSecret();

      if (!signedRequest || !appSecret) {
        return reply.code(400).send({ ok: false, message: 'signed_request inválido o configuración Meta incompleta.' });
      }

      let payload: Record<string, unknown>;
      try {
        payload = parseSignedRequest(signedRequest, appSecret);
      } catch (error) {
        await prisma.technicalAuditLog.create({
          data: {
            actorUserId: null,
            action: 'META_DATA_DELETION_REJECTED',
            entityType: 'MetaIntegration',
            entityId: null,
            ip: request.ip,
            userAgent: request.headers['user-agent'] ?? null,
            metadataJson: {
              message: error instanceof Error ? error.message : 'signed_request inválido',
            },
          },
        });

        return reply.code(401).send({ ok: false, message: 'signed_request inválido.' });
      }

      const confirmationCode = crypto.randomUUID();
      const disconnectResult = await disconnectChannelsFromMetaIdentifiers({
        reason: `Solicitud de eliminación de datos Meta (${confirmationCode}).`,
        metadata: payload,
      });

      await prisma.technicalAuditLog.create({
        data: {
          actorUserId: null,
          action: 'META_DATA_DELETION_REQUESTED',
          entityType: 'MetaIntegration',
          entityId: confirmationCode,
          ip: request.ip,
          userAgent: request.headers['user-agent'] ?? null,
          metadataJson: {
            payload: payload as Prisma.InputJsonValue,
            matchedChannelIds: disconnectResult.matchedChannelIds,
            matchedCount: disconnectResult.matchedCount,
            status: 'pending',
          } satisfies Prisma.InputJsonValue,
        },
      });

      await prisma.technicalAuditLog.create({
        data: {
          actorUserId: null,
          action: 'META_DATA_DELETION_COMPLETED',
          entityType: 'MetaIntegration',
          entityId: confirmationCode,
          ip: request.ip,
          userAgent: request.headers['user-agent'] ?? null,
          metadataJson: {
            payload: payload as Prisma.InputJsonValue,
            matchedChannelIds: disconnectResult.matchedChannelIds,
            matchedCount: disconnectResult.matchedCount,
            status: 'completed',
          } satisfies Prisma.InputJsonValue,
        },
      });

      return reply.code(200).send({
        url: buildDataDeletionStatusUrl(confirmationCode),
        confirmation_code: confirmationCode,
      });
    });

    metaApp.get('/data-deletion/status/:code', async (request, reply) => {
      const code = normalizeOptionalString((request.params as { code?: string }).code);

      if (!code) {
        return reply.code(400).send({ status: 'not_found', confirmation_code: null });
      }

      const audit = await prisma.technicalAuditLog.findFirst({
        where: {
          entityType: 'MetaIntegration',
          entityId: code,
          action: {
            in: ['META_DATA_DELETION_REQUESTED', 'META_DATA_DELETION_COMPLETED'],
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      const status = audit?.action === 'META_DATA_DELETION_COMPLETED'
        ? 'completed'
        : audit?.action === 'META_DATA_DELETION_REQUESTED'
          ? 'pending'
          : 'not_found';

      return reply.code(200).send({
        status,
        confirmation_code: code,
      });
    });
  }, { prefix: '/integrations/meta' });
}
