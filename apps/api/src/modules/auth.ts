import { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { loginSchema, registerSchema } from '@barberos/shared';
import { buildAccessDecision } from '../lib/account-access';
import { env } from '../lib/env';
import { sendMail } from '../lib/mail';
import { createInitialSubscription, serializeSubscription } from '../lib/payments';
import { prisma } from '../lib/prisma';
import { buildValidationErrorPayload } from '../lib/validation-errors';
import { requireAuth } from '../middlewares/auth';
import { applyDueSubscriptionTransition } from '../services/account-subscription.service';
import { awardReferralPointsIfEligible, createReferralForNewAccount, ensureReferralCodeForAccount, INVALID_REFERRAL_CODE_MESSAGE } from '../services/referral.service';

let authAccountWarningLogged = false;

const authAccountInclude = {
  branding: true,
  subscription: true,
} as const;

const authAccountIncludeFallback = {
  branding: true,
} as const;

const authUserInclude = {
  barberias: {
    include: {
      barberia: { include: { cuenta: { include: authAccountInclude } } },
    },
    orderBy: { createdAt: 'asc' as const },
  },
  ownedAccount: { include: authAccountInclude },
} as const;

const authUserIncludeFallback = {
  barberias: {
    include: {
      barberia: { include: { cuenta: { include: authAccountIncludeFallback } } },
    },
    orderBy: { createdAt: 'asc' as const },
  },
  ownedAccount: { include: authAccountIncludeFallback },
} as const;

const authUserIncludeLegacy = {
  barberias: {
    include: {
      barberia: {
        select: {
          id: true,
          nombre: true,
          activa: true,
        },
      },
    },
    orderBy: { createdAt: 'asc' as const },
  },
} as const;

function isAuthAccountStorageUnavailable(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }

  if (!['P2021', 'P2022'].includes(error.code)) {
    return false;
  }

  const details = `${error.message} ${JSON.stringify(error.meta ?? {})}`;
  return details.includes('AccountSubscription')
    || details.includes('changeStatus')
    || details.includes('Cuenta')
    || details.includes('deletedAt');
}

function logAuthAccountWarning() {
  if (authAccountWarningLogged) {
    return;
  }

  authAccountWarningLogged = true;
  console.warn('[auth] Account-related storage is behind the current schema. Falling back to session payloads without account details.');
}

export async function findUserForAuth(where: { id: string } | { email: string }) {
  try {
    return await prisma.usuario.findUnique({
      where,
      include: authUserInclude,
    });
  } catch (error) {
    if (!isAuthAccountStorageUnavailable(error)) {
      throw error;
    }

    logAuthAccountWarning();

    try {
      return await prisma.usuario.findUnique({
        where,
        include: authUserIncludeFallback,
      });
    } catch (fallbackError) {
      if (!isAuthAccountStorageUnavailable(fallbackError)) {
        throw fallbackError;
      }

      return prisma.usuario.findUnique({
        where,
        include: authUserIncludeLegacy,
      });
    }
  }
}

async function findActiveBarberiaAccount(barberiaId: string) {
  try {
    const activeBarberia = await prisma.barberia.findUnique({
      where: { id: barberiaId },
      include: {
        cuenta: {
          include: authAccountInclude,
        },
      },
    });

    return activeBarberia?.cuenta ?? null;
  } catch (error) {
    if (!isAuthAccountStorageUnavailable(error)) {
      throw error;
    }

    logAuthAccountWarning();
    return null;
  }
}

function normalizeSlug(value: string) {
  return (
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'cuenta'
  );
}

async function buildUniqueAccountSlug(tx: any, businessName: string) {
  const base = normalizeSlug(businessName);

  for (let suffix = 0; suffix < 100; suffix += 1) {
    const candidate = suffix === 0 ? base : `${base}-${suffix + 1}`;
    const existing = await tx.cuenta.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing) {
      return candidate;
    }
  }

  return `${base}-${Date.now()}`;
}

function serializeAccount(account: any) {
  if (!account) {
    return null;
  }

  return {
    id: account.id,
    plan: account.plan,
    businessName: account.businessName,
    phone: account.phone,
    countryCode: account.countryCode,
    slug: account.slug,
    isActive: account.isActive,
    deletedAt: account.deletedAt ?? null,
    deletionRequestedAt: account.deletionRequestedAt ?? null,
    deletionReason: account.deletionReason ?? null,
    canBeRestored: account.canBeRestored ?? true,
    subscription: serializeSubscription(account.subscription),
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
  };
}

async function loadActiveSucursales(activeBarberiaId?: string | null) {
  if (!activeBarberiaId) {
    return [] as Array<{ id: string; nombre: string; activa: boolean }>;
  }

  return prisma.sucursal.findMany({
    where: {
      barberiaId: activeBarberiaId,
      activa: true,
      deleted: false,
    },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      nombre: true,
      activa: true,
    },
  });
}

function canUseAllSucursales(input: { platformRole?: string | null; role?: string | null }) {
  return input.platformRole === 'SUPERADMIN' || input.role === 'OWNER';
}

function resolveSelectedBarberiaRole(
  user: any,
  activeBarberiaId?: string | null,
  fallbackBarberias?: Array<{ id: string; nombre: string; rol: string; activa: boolean }>,
) {
  const accessible = serializeAccessibleBarberias(user, fallbackBarberias);
  return accessible.find((item: { id: string; rol: string }) => item.id === activeBarberiaId)?.rol ?? null;
}

function resolveActiveSucursalId(
  sucursales: Array<{ id: string }>,
  requestedSucursalId?: string | null,
  allowAllSucursales = false,
) {
  if (allowAllSucursales && requestedSucursalId === null) {
    return null;
  }

  return sucursales.find((item) => item.id === requestedSucursalId)?.id ?? sucursales[0]?.id ?? null;
}

function serializeAccessibleBarberias(user: any, fallbackBarberias?: Array<{ id: string; nombre: string; rol: string; activa: boolean }>) {
  if (fallbackBarberias) {
    return fallbackBarberias;
  }

  return user.barberias.map((item: any) => ({
    id: item.barberia.id,
    nombre: item.barberia.nombre,
    rol: item.rol,
    activa: item.barberia.activa,
  }));
}

async function resolveAccessibleAccount(user: any, activeBarberiaId?: string | null) {
  if (user.ownedAccount) {
    return user.ownedAccount;
  }

  const membership = (activeBarberiaId
    ? user.barberias.find((item: any) => item.barberiaId === activeBarberiaId)
    : null) ?? user.barberias[0];

  if (membership?.barberia?.cuenta) {
    return membership.barberia.cuenta;
  }

  if (user.platformRole === 'SUPERADMIN' && activeBarberiaId) {
    return findActiveBarberiaAccount(activeBarberiaId);
  }

  return null;
}

async function resolveUpToDateAccessibleAccount(user: any, activeBarberiaId?: string | null) {
  const accessibleAccount = await resolveAccessibleAccount(user, activeBarberiaId);
  if (!accessibleAccount?.subscription) {
    return accessibleAccount;
  }

  const updatedSubscription = await applyDueSubscriptionTransition(prisma, accessibleAccount.id);
  if (!updatedSubscription) {
    return accessibleAccount;
  }

  return prisma.cuenta.findUnique({
    where: { id: accessibleAccount.id },
    include: {
      branding: true,
      subscription: true,
    },
  });
}

export async function serializeSession(
  app: FastifyInstance,
  user: any,
  activeBarberiaId?: string | null,
  activeSucursalId?: string | null,
  fallbackBarberias?: Array<{ id: string; nombre: string; rol: string; activa: boolean }>,
  options?: {
    impersonation?: {
      active: boolean;
      targetAccountId: string;
      targetBarberiaId: string;
      targetOwnerUserId: string;
      targetBusinessName?: string | null;
      sourceBarberiaId?: string | null;
      sourceSucursalId?: string | null;
    } | null;
  },
) {
  const resolvedBarberiaId = activeBarberiaId ?? user.barberias[0]?.barberiaId ?? null;
  const accessibleAccount = await resolveUpToDateAccessibleAccount(user, resolvedBarberiaId);
  const sucursales = await loadActiveSucursales(resolvedBarberiaId);
  const selectedRole = resolveSelectedBarberiaRole(user, resolvedBarberiaId, fallbackBarberias);
  const allowAllSucursales = canUseAllSucursales({ platformRole: user.platformRole, role: selectedRole });
  const resolvedSucursalId = resolveActiveSucursalId(sucursales, activeSucursalId, allowAllSucursales);
  const accessDecision = buildAccessDecision(accessibleAccount);
  const allSucursales = allowAllSucursales && resolvedSucursalId === null;

  return {
    token: app.jwt.sign({
      sub: user.id,
      email: user.email,
      barberiaId: resolvedBarberiaId ?? undefined,
      sucursalId: resolvedSucursalId,
      allSucursales,
      impersonation: options?.impersonation ?? null,
      platformRole: user.platformRole,
    }),
    user: {
      id: user.id,
      nombre: user.nombre,
      apellido: user.apellido,
      email: user.email,
      platformRole: user.platformRole,
      emailVerifiedAt: user.emailVerifiedAt,
      emailVerified: Boolean(user.emailVerifiedAt),
    },
    barberias: serializeAccessibleBarberias(user, fallbackBarberias),
    activeBarberiaId: resolvedBarberiaId,
    sucursales,
    activeSucursalId: resolvedSucursalId,
    allSucursales,
    impersonation: options?.impersonation ?? null,
    account: serializeAccount(accessibleAccount),
    accessDecision,
  };
}

async function serializeCurrentUser(
  user: any,
  activeBarberiaId?: string | null,
  activeSucursalId?: string | null,
  fallbackBarberias?: Array<{ id: string; nombre: string; rol: string; activa: boolean }>,
  options?: {
    impersonation?: {
      active: boolean;
      targetAccountId: string;
      targetBarberiaId: string;
      targetOwnerUserId: string;
      targetBusinessName?: string | null;
      sourceBarberiaId?: string | null;
      sourceSucursalId?: string | null;
    } | null;
  },
) {
  const accessibleAccount = await resolveUpToDateAccessibleAccount(user, activeBarberiaId ?? null);
  const sucursales = await loadActiveSucursales(activeBarberiaId ?? null);
  const selectedRole = resolveSelectedBarberiaRole(user, activeBarberiaId ?? null, fallbackBarberias);
  const allowAllSucursales = canUseAllSucursales({ platformRole: user.platformRole, role: selectedRole });
  const resolvedSucursalId = resolveActiveSucursalId(sucursales, activeSucursalId, allowAllSucursales);
  const accessDecision = buildAccessDecision(accessibleAccount);
  const allSucursales = allowAllSucursales && resolvedSucursalId === null;

  return {
    user: {
      id: user.id,
      nombre: user.nombre,
      apellido: user.apellido,
      email: user.email,
      platformRole: user.platformRole,
      emailVerifiedAt: user.emailVerifiedAt,
      emailVerified: Boolean(user.emailVerifiedAt),
    },
    barberias: serializeAccessibleBarberias(user, fallbackBarberias),
    activeBarberiaId: activeBarberiaId ?? null,
    sucursales,
    activeSucursalId: resolvedSucursalId,
    allSucursales,
    impersonation: options?.impersonation ?? null,
    account: serializeAccount(accessibleAccount),
    accessDecision,
  };
}

async function loadVisibleBarberiasForUser(user: { platformRole?: string | null }) {
  if (user.platformRole !== 'SUPERADMIN') {
    return undefined;
  }

  const barberias = await prisma.barberia.findMany({
    where: { activa: true },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      nombre: true,
      activa: true,
    },
  });

  return barberias.map((item) => ({
    id: item.id,
    nombre: item.nombre,
    rol: 'ADMINISTRATOR',
    activa: item.activa,
  }));
}

function createEmailVerificationToken() {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  return { rawToken, tokenHash };
}

async function issueEmailVerification(user: { id: string; email: string; nombre: string }) {
  const { rawToken, tokenHash } = createEmailVerificationToken();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24);

  await prisma.usuario.update({
    where: { id: user.id },
    data: {
      emailVerificationHash: tokenHash,
      emailVerificationSentAt: new Date(),
      emailVerificationExpiresAt: expiresAt,
    },
  });

  const verificationUrl = new URL(env.EMAIL_VERIFICATION_URL);
  verificationUrl.searchParams.set('token', rawToken);

  await sendMail({
    to: user.email,
    subject: 'Verificá tu correo en Barbería Manager',
    text: [
      `Hola ${user.nombre},`,
      '',
      'Necesitamos validar tu correo electrónico para completar la seguridad de tu cuenta.',
      `Abrí este enlace: ${verificationUrl.toString()}`,
      '',
      'Si no iniciaste esta acción, podés ignorar este mensaje.',
    ].join('\n'),
    html: `<p>Hola ${user.nombre},</p><p>Necesitamos validar tu correo electrónico para completar la seguridad de tu cuenta.</p><p><a href="${verificationUrl.toString()}">Validar correo</a></p><p>Si no iniciaste esta acción, podés ignorar este mensaje.</p>`,
  });

  return {
    sentAt: new Date().toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
}

export async function registerAuthRoutes(app: FastifyInstance) {
  app.post('/auth/register', async (request, reply) => {
    const parsedInput = registerSchema.safeParse(request.body);
    if (!parsedInput.success) {
      return reply.code(422).send(buildValidationErrorPayload(parsedInput.error));
    }

    const input = parsedInput.data;

    const existing = await prisma.usuario.findUnique({ where: { email: input.email } });
    if (existing) {
      return reply.conflict('Ya existe un usuario con ese email');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    let payload;

    try {
      payload = await prisma.$transaction(async (tx: any) => {
        const user = await tx.usuario.create({
          data: {
            nombre: input.nombre,
            apellido: input.apellido,
            email: input.email,
            passwordHash,
          },
        });

        const slug = await buildUniqueAccountSlug(tx, input.businessName);

        await tx.cuenta.create({
          data: {
            ownerId: user.id,
            plan: input.plan,
            businessName: input.businessName,
            phone: input.telefono,
            countryCode: input.countryCode,
            slug,
            branding: {
              create: {
                businessName: input.businessName,
                welcomeText: `Bienvenido a ${input.businessName}`,
                whatsappNumber: input.telefono,
                publicBookingSlug: input.plan === 'INITIAL' ? null : slug,
              },
            },
          },
        });

        const account = await tx.cuenta.findUniqueOrThrow({
          where: { ownerId: user.id },
          select: { id: true, plan: true, countryCode: true },
        });

        const subscription = await createInitialSubscription(tx, account);
        await ensureReferralCodeForAccount(account.id, tx);

        if (input.referralCode) {
          await createReferralForNewAccount(account.id, input.referralCode, tx);
        }

        if (subscription.status === 'TRIAL') {
          await awardReferralPointsIfEligible(account.id, account.plan, tx);
        }

        const hydratedUser = await tx.usuario.findUniqueOrThrow({
          where: { id: user.id },
          include: {
            barberias: {
              include: { barberia: { include: { cuenta: { include: { branding: true, subscription: true } } } } },
              orderBy: { createdAt: 'asc' },
            },
            ownedAccount: { include: { branding: true, subscription: true } },
          },
        });

        const visibleBarberias = await loadVisibleBarberiasForUser(hydratedUser);
        return serializeSession(app, hydratedUser, null, null, visibleBarberias);
      });
    } catch (error) {
      if (error instanceof Error && (error.message === INVALID_REFERRAL_CODE_MESSAGE || error.message.includes('referido'))) {
        return reply.badRequest(error.message);
      }

      throw error;
    }

    await issueEmailVerification({
      id: payload.user.id,
      email: payload.user.email,
      nombre: payload.user.nombre,
    });

    return reply.code(201).send(payload);
  });

  app.post('/auth/login', async (request, reply) => {
    const input = loginSchema.parse(request.body);
    const user = await findUserForAuth({ email: input.email });

    if (!user || !user.activo) {
      return reply.unauthorized('Email o contraseña incorrectos.');
    }

    const isValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!isValid) {
      return reply.unauthorized('Email o contraseña incorrectos.');
    }

    const visibleBarberias = await loadVisibleBarberiasForUser(user);
    return serializeSession(app, user, undefined, undefined, visibleBarberias);
  });

  app.get('/auth/me', { preHandler: [requireAuth] }, async (request) => {
    const user = await findUserForAuth({ id: request.authUser!.id });
    if (!user) {
      throw new Error('No encontramos el usuario autenticado.');
    }

    const visibleBarberias = await loadVisibleBarberiasForUser(user);
    return serializeCurrentUser(
      user,
      request.authUser?.barberiaId ?? null,
      request.authUser?.sucursalId ?? null,
      visibleBarberias,
      { impersonation: request.authUser?.impersonation ?? null },
    );
  });

  app.post('/auth/email-verification/send', { preHandler: [requireAuth] }, async (request) => {
    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: request.authUser!.id },
      select: {
        id: true,
        email: true,
        nombre: true,
        emailVerifiedAt: true,
      },
    });

    if (user.emailVerifiedAt) {
      return {
        alreadyVerified: true,
        emailVerifiedAt: user.emailVerifiedAt,
      };
    }

    const delivery = await issueEmailVerification(user);

    return {
      alreadyVerified: false,
      ...delivery,
    };
  });

  app.post('/auth/email-verification/confirm', async (request, reply) => {
    const body = request.body as { token?: string };
    const rawToken = body?.token?.trim();

    if (!rawToken) {
      return reply.badRequest('Falta el token de validación.');
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const user = await prisma.usuario.findFirst({
      where: {
        emailVerificationHash: tokenHash,
      },
      select: {
        id: true,
        emailVerifiedAt: true,
        emailVerificationExpiresAt: true,
      },
    });

    if (!user) {
      return reply.badRequest('El enlace de validación no es válido.');
    }

    if (user.emailVerifiedAt) {
      return {
        verified: true,
        alreadyVerified: true,
      };
    }

    if (!user.emailVerificationExpiresAt || user.emailVerificationExpiresAt.getTime() < Date.now()) {
      return reply.badRequest('El enlace de validación venció. Solicitá uno nuevo desde Seguridad.');
    }

    await prisma.usuario.update({
      where: { id: user.id },
      data: {
        emailVerifiedAt: new Date(),
        emailVerificationHash: null,
        emailVerificationExpiresAt: null,
      },
    });

    return {
      verified: true,
      alreadyVerified: false,
    };
  });
}
