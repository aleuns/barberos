import { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireSuperadmin } from '../middlewares/platform';
import {
  getAdminReferralAccounts,
  getAdminReferralAudit,
  getAdminReferralLedger,
  getAdminReferralSummary,
  getMyReferralSummary,
  getMyReferrals,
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

export async function registerReferralRoutes(app: FastifyInstance) {
  app.get('/referrals/codes/:code/validate', async (request) => {
    const params = request.params as { code?: string };
    const validation = await validateReferralCode(params.code ?? '');

    return validation.valid
      ? {
          valid: true,
          code: validation.code,
          referrerBusinessName: validation.item.businessName,
          message: 'Código válido. Al activar tu cuenta vas a recibir puntos de bienvenida.',
        }
      : {
          valid: false,
          code: validation.code,
          message: validation.message,
        };
  });

  app.get('/me/referrals/summary', { preHandler: [requireAuth] }, async (request, reply) => {
    const accountId = await loadAccessibleAccountId(request.authUser!.id, request.authUser?.barberiaId ?? null);

    if (!accountId) {
      return reply.notFound('No encontramos una cuenta asociada al usuario actual.');
    }

    return getMyReferralSummary(accountId);
  });

  app.get('/me/referrals', { preHandler: [requireAuth] }, async (request, reply) => {
    const accountId = await loadAccessibleAccountId(request.authUser!.id, request.authUser?.barberiaId ?? null);

    if (!accountId) {
      return reply.notFound('No encontramos una cuenta asociada al usuario actual.');
    }

    return {
      items: await getMyReferrals(accountId),
    };
  });

  const adminAccess = { preHandler: [requireAuth, requireSuperadmin] };

  const parseAdminReferralQuery = (query: Record<string, unknown>) => ({
    referrer: typeof query.referrer === 'string' && query.referrer.trim() ? query.referrer.trim() : undefined,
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

  app.get('/admin/referrals/accounts', adminAccess, async (request) => {
    const query = request.query as Record<string, unknown>;
    return getAdminReferralAccounts(parseAdminReferralQuery(query));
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
      code: typeof query.code === 'string' && query.code.trim() ? query.code.trim() : undefined,
    });
  });
}