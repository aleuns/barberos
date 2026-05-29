import { FastifyReply, FastifyRequest } from 'fastify';
import { accountAddonCatalog, type AccountFeature, type AccountPlan, getAccountPlanLimit, hasAccountFeature } from '@barberos/shared';
import { prisma } from './prisma';
import { resolvePlanCommercialSnapshot } from '../services/plan-catalog.service';

export async function resolveAccountAddonEntitlements(accountId: string, at = new Date()) {
  const items = await prisma.accountAddonSubscription.findMany({
    where: {
      accountId,
      status: 'ACTIVE',
      startsAt: { lte: at },
      OR: [
        { endsAt: null },
        { endsAt: { gt: at } },
      ],
    },
    select: {
      code: true,
      quantity: true,
    },
  });

  return items.reduce((accumulator, item) => {
    const catalogEntry = accountAddonCatalog[item.code];
    if (!catalogEntry) {
      return accumulator;
    }

    const quantity = Math.max(1, item.quantity);
    accumulator.branches += (catalogEntry.limitIncrements.branches ?? 0) * quantity;
    accumulator.barbers += (catalogEntry.limitIncrements.barbers ?? 0) * quantity;

    for (const unlock of catalogEntry.unlocks) {
      accumulator.unlocks.add(unlock);
    }

    return accumulator;
  }, {
    branches: 0,
    barbers: 0,
    unlocks: new Set<'AI_RECEPTIONIST' | 'PREMIUM_SUPPORT' | 'CUSTOM_DOMAIN'>(),
  });
}

export async function resolveAccountPlanLimit(plan: AccountPlan, limitKey: 'branches' | 'barbers' | 'users' | 'clients', accountId?: string) {
  if (limitKey === 'clients') {
    return getAccountPlanLimit(plan, 'clients');
  }

  const snapshot = await resolvePlanCommercialSnapshot(prisma, plan);
  const addonEntitlements = accountId ? await resolveAccountAddonEntitlements(accountId) : null;

  switch (limitKey) {
    case 'branches':
      return snapshot.maxBranches === null ? null : snapshot.maxBranches + (addonEntitlements?.branches ?? 0);
    case 'barbers':
      return snapshot.maxBarbers === null ? null : snapshot.maxBarbers + (addonEntitlements?.barbers ?? 0);
    case 'users':
      return snapshot.maxUsers;
    default:
      return null;
  }
}

export async function resolveTenantAccount(request: FastifyRequest) {
  const tenant = request.tenant;
  if (!tenant) {
    return null;
  }

  if (tenant.accountId && tenant.accountPlan) {
    return {
      id: tenant.accountId,
      plan: tenant.accountPlan,
    };
  }

  const barberia = await prisma.barberia.findUnique({
    where: { id: tenant.barberiaId },
    select: {
      cuenta: {
        select: {
          id: true,
          plan: true,
        },
      },
    },
  });

  return barberia?.cuenta ?? null;
}

export async function requireAccountFeature(request: FastifyRequest, reply: FastifyReply, feature: AccountFeature, message: string) {
  const account = await resolveTenantAccount(request);
  if (!account) {
    return;
  }

  if (!hasAccountFeature(account.plan, feature)) {
    return reply.forbidden(message);
  }
}

export async function enforceAccountLimit(
  request: FastifyRequest,
  reply: FastifyReply,
  limitKey: 'branches' | 'barbers' | 'users' | 'clients',
  currentCount: number,
  message: string,
) {
  const account = await resolveTenantAccount(request);
  if (!account) {
    return;
  }

  const limit = await resolveAccountPlanLimit(account.plan, limitKey, account.id);
  if (limit !== null && currentCount >= limit) {
    return reply.forbidden(message);
  }
}

export async function getPublicAccountBySlug(slug: string) {
  const account = await prisma.cuenta.findUnique({
    where: { slug },
    include: {
      branding: true,
      barberias: {
        where: { activa: true },
        include: {
          sucursales: {
            where: { activa: true, deleted: false },
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              nombre: true,
              direccion: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!account || !account.isActive) {
    return null;
  }

  return {
    id: account.id,
    slug: account.slug,
    plan: account.plan,
    businessName: account.businessName,
    phone: account.phone,
    features: {
      customBranding: hasAccountFeature(account.plan, 'CUSTOM_BRANDING'),
      publicBooking: hasAccountFeature(account.plan, 'PUBLIC_BOOKING'),
      multiBranch: hasAccountFeature(account.plan, 'MULTI_BRANCH'),
    },
    branding: account.branding
      ? {
          businessName: account.branding.businessName,
          logoUrl: account.branding.logoUrl,
          primaryColor: account.branding.primaryColor,
          loginBackgroundUrl: account.branding.loginBackgroundUrl,
          welcomeText: account.branding.welcomeText,
          publicBookingSlug: account.branding.publicBookingSlug,
          instagramUrl: account.branding.instagramUrl,
          whatsappNumber: account.branding.whatsappNumber,
        }
      : null,
    branches: account.barberias.flatMap((barberia) =>
      barberia.sucursales.map((branch) => ({
        id: branch.id,
        nombre: branch.nombre,
        direccion: branch.direccion,
        barberiaId: barberia.id,
        barberiaNombre: barberia.nombre,
      })),
    ),
  };
}
