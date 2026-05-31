import { FastifyInstance } from 'fastify';
import QRCode from 'qrcode';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireSuperadmin } from '../middlewares/platform';
import {
  buildReferralValidationMessage,
  clearReferralReferrerDefaultBenefitCode,
  createReferralReferrer,
  createReferralRewardAdjustment,
  getAdminReferralAccounts,
  getAdminReferralAudit,
  getAdminReferralLedger,
  getAdminReferralSummary,
  getMyReferralBenefitCodes,
  getReferralPublicPayload,
  getMyReferralSummary,
  getMyReferrals,
  listReferralRewardPolicies,
  renewReferralReferrerCode,
  setReferralReferrerDefaultBenefitCode,
  sendReferralKit,
  settleReferralRewardLedgerEntry,
  updateReferralReferrerStatus,
  validateReferralCode,
} from '../services/referral.service';

function parsePositiveInt(value: unknown) {
  const candidate = Number(value);
  return Number.isFinite(candidate) && candidate > 0 ? Math.floor(candidate) : undefined;
}

function parseBooleanFlag(value: unknown) {
  if (typeof value !== 'string') {
    return undefined;
  }

  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  return undefined;
}

async function loadAccessibleAccountId(userId: string, barberiaId?: string | null) {
  const ownedAccount = await prisma.cuenta.findUnique({
    where: { ownerId: userId },
    select: { id: true },
  });

  if (ownedAccount) {
    return ownedAccount.id;
  }

  const membership = await prisma.usuarioBarberia.findFirst({
    where: {
      usuarioId: userId,
      barberiaId: barberiaId ?? undefined,
    },
    orderBy: { createdAt: 'asc' },
    select: {
      barberia: {
        select: {
          cuentaId: true,
        },
      },
    },
  });

  return membership?.barberia.cuentaId ?? null;
}

async function loadOwnReferralAccountContext(input: {
  userId: string;
  barberiaId?: string | null;
  impersonationActive?: boolean;
}) {
  const ownedAccount = await prisma.cuenta.findUnique({
    where: { ownerId: input.userId },
    select: { id: true },
  });

  if (ownedAccount) {
    return {
      accountId: ownedAccount.id,
      access: 'OWNER' as const,
    };
  }

  if (input.impersonationActive && input.barberiaId) {
    const barberia = await prisma.barberia.findUnique({
      where: { id: input.barberiaId },
      select: { cuentaId: true },
    });

    if (barberia?.cuentaId) {
      return {
        accountId: barberia.cuentaId,
        access: 'IMPERSONATION' as const,
      };
    }
  }

  return {
    accountId: null,
    access: 'DENIED' as const,
  };
}

export async function registerReferralRoutes(app: FastifyInstance) {
  app.get('/referrals/codes/:code/validate', async (request) => {
    const params = request.params as { code?: string };
    const validation = await validateReferralCode(params.code ?? '');

    return validation.valid
      ? {
          valid: true,
          code: validation.code,
          referrerBusinessName: validation.item.businessName,
          promotionType: validation.item.promotionType,
          freeDays: validation.item.freeDays,
          benefitSource: validation.item.defaultBenefitCode?.isApplicableNow ? 'DEFAULT_BENEFIT_CODE' : 'FREE_DAYS',
          defaultBenefitCode: validation.item.defaultBenefitCode,
          message: buildReferralValidationMessage({
            freeDays: validation.item.freeDays,
            defaultBenefitCode: validation.item.defaultBenefitCode,
          }),
        }
      : {
          valid: false,
          code: validation.code,
          message: validation.message,
        };
  });

  app.get('/referrals/codes/:code/public', async (request, reply) => {
    const params = request.params as { code?: string };

    try {
      return await getReferralPublicPayload(params.code ?? '');
    } catch {
      return reply.code(404).send({
        valid: false,
        code: params.code ?? '',
        message: 'No encontramos ese código de referido.',
      });
    }
  });

  app.get('/referrals/codes/:code/qr.svg', async (request, reply) => {
    const params = request.params as { code?: string };
    const payload = await getReferralPublicPayload(params.code ?? '');
    const svg = await QRCode.toString(payload.publicLink, {
      type: 'svg',
      margin: 1,
      width: 320,
      color: {
        dark: '#0f172a',
        light: '#ffffffff',
      },
    });

    reply.header('Content-Type', 'image/svg+xml; charset=utf-8');
    return svg;
  });

  app.get('/referrals/codes/:code/qr.png', async (request, reply) => {
    const params = request.params as { code?: string };
    const payload = await getReferralPublicPayload(params.code ?? '');
    const dataUrl = await QRCode.toDataURL(payload.publicLink, {
      margin: 1,
      width: 320,
      color: {
        dark: '#0f172a',
        light: '#ffffffff',
      },
    });

    reply.header('Content-Type', 'image/png');
    return reply.send(Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64'));
  });

  app.get('/me/referrals/summary', { preHandler: [requireAuth] }, async (request, reply) => {
    const referralContext = await loadOwnReferralAccountContext({
      userId: request.authUser!.id,
      barberiaId: request.authUser?.barberiaId ?? null,
      impersonationActive: request.authUser?.impersonation?.active ?? false,
    });

    if (!referralContext.accountId) {
      if (referralContext.access === 'DENIED') {
        return reply.forbidden('Solo el Owner o una impersonación de Owner puede consultar sus referidos.');
      }

      return reply.notFound('No encontramos una cuenta asociada al usuario actual.');
    }

    return getMyReferralSummary(referralContext.accountId);
  });

  app.get('/me/referrals', { preHandler: [requireAuth] }, async (request, reply) => {
    const referralContext = await loadOwnReferralAccountContext({
      userId: request.authUser!.id,
      barberiaId: request.authUser?.barberiaId ?? null,
      impersonationActive: request.authUser?.impersonation?.active ?? false,
    });

    if (!referralContext.accountId) {
      if (referralContext.access === 'DENIED') {
        return reply.forbidden('Solo el Owner o una impersonación de Owner puede consultar sus referidos.');
      }

      return reply.notFound('No encontramos una cuenta asociada al usuario actual.');
    }

    return {
      items: await getMyReferrals(referralContext.accountId),
    };
  });

  app.get('/me/referrals/benefit-codes', { preHandler: [requireAuth] }, async (request, reply) => {
    const referralContext = await loadOwnReferralAccountContext({
      userId: request.authUser!.id,
      barberiaId: request.authUser?.barberiaId ?? null,
      impersonationActive: request.authUser?.impersonation?.active ?? false,
    });

    if (!referralContext.accountId) {
      if (referralContext.access === 'DENIED') {
        return reply.forbidden('Solo el Owner o una impersonación de Owner puede consultar sus referidos.');
      }

      return reply.notFound('No encontramos una cuenta asociada al usuario actual.');
    }

    return getMyReferralBenefitCodes(referralContext.accountId);
  });

  const adminAccess = { preHandler: [requireAuth, requireSuperadmin] };

  const parseAdminReferralQuery = (query: Record<string, unknown>) => ({
    referrer: typeof query.referrer === 'string' && query.referrer.trim() ? query.referrer.trim() : undefined,
    referrerId: typeof query.referrerId === 'string' && query.referrerId.trim() ? query.referrerId.trim() : undefined,
    referred: typeof query.referred === 'string' && query.referred.trim() ? query.referred.trim() : undefined,
    code: typeof query.code === 'string' && query.code.trim() ? query.code.trim() : undefined,
    plan: typeof query.plan === 'string' && ['INITIAL', 'PROFESSIONAL', 'MULTI_BRANCH'].includes(query.plan) ? query.plan as 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH' : undefined,
    status: typeof query.status === 'string' && ['PENDING', 'ACTIVE', 'POINTS_AWARDED', 'CANCELLED', 'REJECTED'].includes(query.status) ? query.status as 'PENDING' | 'ACTIVE' | 'POINTS_AWARDED' | 'CANCELLED' | 'REJECTED' : undefined,
    fromDate: typeof query.fromDate === 'string' && query.fromDate.trim() ? query.fromDate.trim() : undefined,
    toDate: typeof query.toDate === 'string' && query.toDate.trim() ? query.toDate.trim() : undefined,
    minPoints: parsePositiveInt(query.minPoints),
    onlyPending: parseBooleanFlag(query.onlyPending),
    onlyAwarded: parseBooleanFlag(query.onlyAwarded),
    page: parsePositiveInt(query.page),
    pageSize: parsePositiveInt(query.pageSize),
  });

  app.get('/admin/referrals/summary', adminAccess, async () => {
    return getAdminReferralSummary();
  });

  app.get('/admin/referrals/reward-policies', adminAccess, async () => {
    return {
      items: await listReferralRewardPolicies(),
    };
  });

  app.post('/admin/referrals/referrers', adminAccess, async (request, reply) => {
    const body = (request.body ?? {}) as {
      type?: string;
      accountId?: string;
      displayName?: string;
      publicName?: string;
      email?: string;
      phone?: string;
      notes?: string;
      freeDays?: number | string;
      suggestedCode?: string;
      status?: string;
    };

    if (!body.displayName?.trim()) {
      return reply.badRequest('Hace falta completar el nombre visible del referente.');
    }

    try {
      const item = await createReferralReferrer({
        type: (typeof body.type === 'string' && ['ACCOUNT', 'EXTERNAL', 'PARTNER', 'INFLUENCER', 'EVENT', 'OTHER'].includes(body.type) ? body.type : 'EXTERNAL') as 'ACCOUNT' | 'EXTERNAL' | 'PARTNER' | 'INFLUENCER' | 'EVENT' | 'OTHER',
        accountId: typeof body.accountId === 'string' && body.accountId.trim() ? body.accountId.trim() : null,
        displayName: body.displayName.trim(),
        publicName: typeof body.publicName === 'string' && body.publicName.trim() ? body.publicName.trim() : null,
        email: typeof body.email === 'string' && body.email.trim() ? body.email.trim() : null,
        phone: typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null,
        notes: typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null,
        freeDays: Number(body.freeDays ?? 0),
        suggestedCode: typeof body.suggestedCode === 'string' && body.suggestedCode.trim() ? body.suggestedCode.trim() : null,
        status: (typeof body.status === 'string' && ['ACTIVE', 'PAUSED', 'ARCHIVED'].includes(body.status) ? body.status : 'ACTIVE') as 'ACTIVE' | 'PAUSED' | 'ARCHIVED',
        performedByUserId: request.authUser?.id ?? null,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
      });

      return reply.code(201).send(item);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos crear el referente.';
      if (/código de referido ya está en uso/i.test(message)) {
        return reply.code(409).send({ message });
      }
      return reply.badRequest(message);
    }
  });

  app.get('/admin/referrals/accounts', adminAccess, async (request) => {
    const query = request.query as Record<string, unknown>;
    return getAdminReferralAccounts(parseAdminReferralQuery(query));
  });

  app.post('/admin/referrals/referrers/:referrerId/benefit-codes', adminAccess, async (request, reply) => {
    const params = request.params as { referrerId?: string };
    const body = (request.body ?? {}) as { benefitCodeId?: string };
    const referrerId = params.referrerId?.trim() ?? '';
    const benefitCodeId = body.benefitCodeId?.trim() ?? '';

    if (!referrerId || !benefitCodeId) {
      return reply.badRequest('Hace falta indicar el referente y el BenefitCode a asignar.');
    }

    const [referrer, benefitCode] = await Promise.all([
      prisma.referralReferrer.findUnique({
        where: { id: referrerId },
        select: { id: true },
      }),
      prisma.benefitCode.findUnique({
        where: { id: benefitCodeId },
        select: {
          id: true,
          code: true,
          assignedReferrerId: true,
        },
      }),
    ]);

    if (!referrer) {
      return reply.notFound('No encontramos el referente indicado.');
    }

    if (!benefitCode) {
      return reply.notFound('No encontramos el BenefitCode indicado.');
    }

    if (benefitCode.assignedReferrerId && benefitCode.assignedReferrerId !== referrer.id) {
      return reply.code(409).send({ message: 'Ese BenefitCode ya está asignado a otro referente.' });
    }

    await prisma.benefitCode.update({
      where: { id: benefitCode.id },
      data: { assignedReferrerId: referrer.id },
    });

    return { success: true, referrerId: referrer.id, benefitCodeId: benefitCode.id, code: benefitCode.code };
  });

  app.delete('/admin/referrals/referrers/:referrerId/benefit-codes/:benefitCodeId', adminAccess, async (request, reply) => {
    const params = request.params as { referrerId?: string; benefitCodeId?: string };
    const referrerId = params.referrerId?.trim() ?? '';
    const benefitCodeId = params.benefitCodeId?.trim() ?? '';

    if (!referrerId || !benefitCodeId) {
      return reply.badRequest('Hace falta indicar el referente y el BenefitCode a desasignar.');
    }

    const benefitCode = await prisma.benefitCode.findUnique({
      where: { id: benefitCodeId },
      select: {
        id: true,
        code: true,
        assignedReferrerId: true,
      },
    });

    if (!benefitCode) {
      return reply.notFound('No encontramos el BenefitCode indicado.');
    }

    if (benefitCode.assignedReferrerId !== referrerId) {
      return reply.code(409).send({ message: 'Ese BenefitCode no está asignado a este referente.' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.referralCode.updateMany({
        where: {
          referrerId,
          defaultBenefitCodeId: benefitCode.id,
        },
        data: {
          defaultBenefitCodeId: null,
        },
      });

      await tx.benefitCode.update({
        where: { id: benefitCode.id },
        data: { assignedReferrerId: null },
      });
    });

    return { success: true, referrerId, benefitCodeId: benefitCode.id, code: benefitCode.code };
  });

  app.patch('/system/referrals/referrers/:referrerId/default-benefit-code', adminAccess, async (request, reply) => {
    const params = request.params as { referrerId?: string };
    const body = (request.body ?? {}) as { benefitCodeId?: string };
    const referrerId = params.referrerId?.trim() ?? '';
    const benefitCodeId = body.benefitCodeId?.trim() ?? '';

    if (!referrerId || !benefitCodeId) {
      return reply.badRequest('Hace falta indicar el referente y el BenefitCode por defecto.');
    }

    try {
      const item = await setReferralReferrerDefaultBenefitCode(referrerId, {
        benefitCodeId,
        performedByUserId: request.authUser?.id ?? null,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
      });

      return item;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos configurar el BenefitCode por defecto.';
      if (/no encontramos el referente/i.test(message) || /no encontramos el BenefitCode/i.test(message)) {
        return reply.notFound(message);
      }
      if (/no está asignado a este referente/i.test(message) || /no está disponible para configurar/i.test(message)) {
        return reply.code(409).send({ message });
      }
      return reply.badRequest(message);
    }
  });

  app.delete('/system/referrals/referrers/:referrerId/default-benefit-code', adminAccess, async (request, reply) => {
    const params = request.params as { referrerId?: string };
    const referrerId = params.referrerId?.trim() ?? '';

    if (!referrerId) {
      return reply.badRequest('Hace falta indicar el referente.');
    }

    try {
      const item = await clearReferralReferrerDefaultBenefitCode(referrerId, {
        performedByUserId: request.authUser?.id ?? null,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
      });

      return item;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos quitar el BenefitCode por defecto.';
      if (/no encontramos un código de invitación activo/i.test(message)) {
        return reply.notFound(message);
      }
      return reply.badRequest(message);
    }
  });

  app.post('/admin/referrals/referrers/:referrerId/send-kit', adminAccess, async (request, reply) => {
    const params = request.params as { referrerId?: string };

    try {
      return await sendReferralKit({
        referrerId: params.referrerId ?? '',
        performedByUserId: request.authUser?.id ?? null,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
      });
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No pudimos enviar el kit comercial.');
    }
  });

  app.post('/admin/referrals/referrers/:referrerId/pause', adminAccess, async (request) => {
    const params = request.params as { referrerId?: string };
    return updateReferralReferrerStatus(params.referrerId ?? '', {
      status: 'PAUSED',
      performedByUserId: request.authUser?.id ?? null,
      ip: request.ip,
      userAgent: request.headers['user-agent'] ?? null,
    });
  });

  app.post('/admin/referrals/referrers/:referrerId/archive', adminAccess, async (request) => {
    const params = request.params as { referrerId?: string };
    return updateReferralReferrerStatus(params.referrerId ?? '', {
      status: 'ARCHIVED',
      performedByUserId: request.authUser?.id ?? null,
      ip: request.ip,
      userAgent: request.headers['user-agent'] ?? null,
    });
  });

  app.post('/admin/referrals/referrers/:referrerId/activate', adminAccess, async (request) => {
    const params = request.params as { referrerId?: string };
    return updateReferralReferrerStatus(params.referrerId ?? '', {
      status: 'ACTIVE',
      performedByUserId: request.authUser?.id ?? null,
      ip: request.ip,
      userAgent: request.headers['user-agent'] ?? null,
    });
  });

  app.post('/admin/referrals/referrers/:referrerId/renew-code', adminAccess, async (request, reply) => {
    const params = request.params as { referrerId?: string };
    const body = (request.body ?? {}) as { suggestedCode?: string };

    try {
      return await renewReferralReferrerCode(params.referrerId ?? '', {
        suggestedCode: typeof body.suggestedCode === 'string' && body.suggestedCode.trim() ? body.suggestedCode.trim() : null,
        performedByUserId: request.authUser?.id ?? null,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos renovar el código.';
      if (/código de referido ya está en uso/i.test(message)) {
        return reply.code(409).send({ message });
      }
      return reply.badRequest(message);
    }
  });

  app.get('/admin/referrals/audit', adminAccess, async (request) => {
    const query = request.query as Record<string, unknown>;
    return getAdminReferralAudit(parseAdminReferralQuery(query));
  });

  app.get('/admin/referrals/ledger', adminAccess, async (request) => {
    const query = request.query as Record<string, unknown>;

    return getAdminReferralLedger({
      page: parsePositiveInt(query.page),
      pageSize: parsePositiveInt(query.pageSize),
      type: typeof query.type === 'string' && ['REFERRER_REWARD', 'REFERRED_WELCOME_REWARD', 'ADJUSTMENT', 'REDEEMED', 'REVERSED'].includes(query.type)
        ? query.type as 'REFERRER_REWARD' | 'REFERRED_WELCOME_REWARD' | 'ADJUSTMENT' | 'REDEEMED' | 'REVERSED'
        : undefined,
      accountId: typeof query.accountId === 'string' && query.accountId.trim() ? query.accountId.trim() : undefined,
      referrerId: typeof query.referrerId === 'string' && query.referrerId.trim() ? query.referrerId.trim() : undefined,
      code: typeof query.code === 'string' && query.code.trim() ? query.code.trim() : undefined,
    });
  });

  app.post('/admin/referrals/ledger/:ledgerId/settle', adminAccess, async (request) => {
    const params = request.params as { ledgerId?: string };
    const body = (request.body ?? {}) as { note?: string; method?: string; equivalentAmount?: number | string };

    return settleReferralRewardLedgerEntry(params.ledgerId ?? '', {
      note: typeof body.note === 'string' && body.note.trim() ? body.note.trim() : undefined,
      method: typeof body.method === 'string' && body.method.trim() ? body.method.trim() : undefined,
      equivalentAmount: Number(body.equivalentAmount ?? Number.NaN),
      performedByUserId: request.authUser?.id ?? null,
    });
  });

  app.post('/admin/referrals/adjustments', adminAccess, async (request) => {
    const body = (request.body ?? {}) as {
      referrerId?: string;
      accountId?: string;
      referralId?: string;
      points?: number | string;
      reason?: string;
      note?: string;
    };

    return createReferralRewardAdjustment({
      referrerId: typeof body.referrerId === 'string' && body.referrerId.trim() ? body.referrerId.trim() : null,
      accountId: typeof body.accountId === 'string' && body.accountId.trim() ? body.accountId.trim() : null,
      referralId: typeof body.referralId === 'string' && body.referralId.trim() ? body.referralId.trim() : null,
      points: Number(body.points ?? 0),
      reason: typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim() : 'Ajuste manual de recompensa de referido',
      note: typeof body.note === 'string' && body.note.trim() ? body.note.trim() : undefined,
      performedByUserId: request.authUser?.id ?? null,
    });
  });
}