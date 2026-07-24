import { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { Prisma, TwoFactorMethod } from '@prisma/client';
import { INITIAL_TRIAL_DAYS, JwtPayload, loginSchema, normalizeMarketingCampaignCode, registerSchema, revokeTrustedDeviceSchema, trustedDeviceHeaderName, twoFactorTotpSetupConfirmSchema, twoFactorVerifySchema } from '@barberos/shared';
import { z } from 'zod';
import { buildAccessDecision } from '../lib/account-access';
import { resolveAccountEntitlements } from '../lib/account';
import { env } from '../lib/env';
import { sendMail } from '../lib/mail';
import { createInitialSubscriptionWithSnapshot, serializeSubscription } from '../lib/payments';
import { prisma } from '../lib/prisma';
import { issueUserAccessSetupEmail } from '../lib/user-access-setup';
import { buildOtpAuthUri, buildTrustedDeviceRecord, consumeRecoveryCode, decryptText, encryptText, generateEmailOtpCode, generateRecoveryCodes, generateTotpSecret, hashOpaqueToken, maskEmail, resolveEmailOtpExpiry, resolveLoginChallengeExpiry, resolveTotpSetupExpiry, verifyTotpCode } from '../lib/two-factor';
import { normalizePhone } from '../lib/phone';
import { buildValidationErrorPayload } from '../lib/validation-errors';
import { requireAuth } from '../middlewares/auth';
import { applyDueSubscriptionTransition } from '../services/account-subscription.service';
import { applyBenefitCodeToAccount, BenefitCodeValidationError } from '../services/benefit-codes.service';
import { resolveCommunicationProvider } from '../services/communication-providers.service';
import { resolvePlanCommercialSnapshot } from '../services/plan-catalog.service';
import { acceptBarberInvitation, previewBarberInvitation } from '../services/barber-invitations';
import { awardReferralRewardForEvent, createReferralForNewAccount, ensureReferralCodeForAccount, INVALID_REFERRAL_CODE_MESSAGE, isReferralStorageUnavailable, resolveReferralTrialDays, validateReferralCode } from '../services/referral.service';
import { getSmtpOperationalStatus } from '../services/smtp-config.service';
import { resolveWhatsAppRuntimeConfig } from '../services/whatsapp-config.service';

let authAccountWarningLogged = false;
let phoneVerificationStorageWarningLogged = false;
const PHONE_VERIFICATION_TTL_MINUTES = 10;
const PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS = 60;
const PHONE_VERIFICATION_MAX_ATTEMPTS = 5;
const INVALID_REGISTRATION_SPECIALTY_MESSAGE = 'La especialidad seleccionada no está disponible.';

class InvalidRegistrationSpecialtyError extends Error {
  constructor() {
    super(INVALID_REGISTRATION_SPECIALTY_MESSAGE);
    this.name = 'InvalidRegistrationSpecialtyError';
  }
}

function trimToNullable(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function normalizeMarketingUtmMedium(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed.toLowerCase() : null;
}

async function markMarketingProspectConverted(input: {
  prospectId: string;
  accountId: string;
}) {
  const current = await prisma.marketingProspect.findUnique({
    where: { id: input.prospectId },
    select: {
      id: true,
      status: true,
      convertedAt: true,
      convertedAccountId: true,
    },
  });

  if (!current) {
    return;
  }

  await prisma.marketingProspect.update({
    where: { id: current.id },
    data: {
      status: current.status === 'CONVERTED' ? undefined : 'CONVERTED',
      convertedAt: current.convertedAt ?? new Date(),
      convertedAccountId: current.convertedAccountId ?? input.accountId,
    },
  });
}

const activeAccessOverlaysInclude: Prisma.Cuenta$accessOverlaysArgs = {
  where: { status: 'ACTIVE' },
  orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
  take: 5,
};

const authAccountInclude: Prisma.CuentaInclude = {
  branding: true,
  subscription: true,
  accessOverlays: activeAccessOverlaysInclude,
  primarySpecialty: {
    include: { area: true },
  },
};

const authAccountIncludeFallback: Prisma.CuentaInclude = {
  branding: true,
  accessOverlays: activeAccessOverlaysInclude,
};

const authUserSelect: Prisma.UsuarioSelect = {
  id: true,
  nombre: true,
  apellido: true,
  email: true,
  passwordHash: true,
  activo: true,
  platformRole: true,
  emailVerifiedAt: true,
  twoFactorEnabled: true,
  twoFactorMethod: true,
  twoFactorSecretCiphertext: true,
  twoFactorRecoveryCodesJson: true,
  barberias: {
    include: {
      barberia: { include: { cuenta: { include: authAccountInclude } } },
    },
    orderBy: { createdAt: 'asc' },
  },
  ownedAccount: { include: authAccountInclude },
};

const authUserSelectFallback: Prisma.UsuarioSelect = {
  id: true,
  nombre: true,
  apellido: true,
  email: true,
  passwordHash: true,
  activo: true,
  platformRole: true,
  emailVerifiedAt: true,
  twoFactorEnabled: true,
  twoFactorMethod: true,
  twoFactorSecretCiphertext: true,
  twoFactorRecoveryCodesJson: true,
  barberias: {
    include: {
      barberia: { include: { cuenta: { include: authAccountIncludeFallback } } },
    },
    orderBy: { createdAt: 'asc' },
  },
  ownedAccount: { include: authAccountIncludeFallback },
};

const authUserSelectLegacy: Prisma.UsuarioSelect = {
  id: true,
  nombre: true,
  apellido: true,
  email: true,
  passwordHash: true,
  activo: true,
  platformRole: true,
  emailVerifiedAt: true,
  twoFactorEnabled: true,
  twoFactorMethod: true,
  twoFactorSecretCiphertext: true,
  twoFactorRecoveryCodesJson: true,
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
    orderBy: { createdAt: 'asc' },
  },
};

const accessSetupCompleteSchema = z.object({
  token: z.string().trim().min(16),
  password: z.string().trim().min(8),
});

const acceptProfessionalInvitationSchema = z.object({
  token: z.string().trim().min(16),
  name: z.string().trim().min(1).optional(),
  password: z.string().trim().min(8).optional(),
});

const professionalInvitationPreviewQuerySchema = z.object({
  token: z.string().trim().min(16),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().trim().min(1),
  newPassword: z.string().trim().min(8),
}).strict();

const phoneVerificationStartSchema = z.object({
  phone: z.string().trim().min(6).max(32),
}).strict();

const phoneVerificationConfirmSchema = z.object({
  code: z.string().trim().length(6),
}).strict();

const phoneVerificationResendSchema = z.object({}).strict();

function isProfessionalInvitationError(error: unknown): error is Error {
  return error instanceof Error && error.name.startsWith('BarberInvitation');
}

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
    || details.includes('AccountAccessOverlay')
    || details.includes('BenefitAssignment')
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

function isPhoneVerificationStorageUnavailable(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }

  if (!['P2021', 'P2022'].includes(error.code)) {
    return false;
  }

  const details = `${error.message} ${JSON.stringify(error.meta ?? {})}`;
  return details.includes('PhoneVerificationChallenge')
    || details.includes('Usuario.phone')
    || details.includes('phoneVerifiedAt')
    || details.includes('phoneVerificationRequestedAt');
}

function logPhoneVerificationStorageWarning() {
  if (phoneVerificationStorageWarningLogged) {
    return;
  }

  phoneVerificationStorageWarningLogged = true;
  console.warn('[auth] Phone verification storage is behind the current schema. Falling back to legacy security status without phone verification challenge details.');
}

export async function findUserForAuth(where: { id: string } | { email: string }) {
  try {
    return await prisma.usuario.findUnique({
      where,
      select: authUserSelect,
    });
  } catch (error) {
    if (!isAuthAccountStorageUnavailable(error)) {
      throw error;
    }

    logAuthAccountWarning();

    try {
      return await prisma.usuario.findUnique({
        where,
        select: authUserSelectFallback,
      });
    } catch (fallbackError) {
      if (!isAuthAccountStorageUnavailable(fallbackError)) {
        throw fallbackError;
      }

      return prisma.usuario.findUnique({
        where,
        select: authUserSelectLegacy,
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

async function serializeAccount(account: any) {
  if (!account) {
    return null;
  }

  let entitlements = null;

  try {
    entitlements = await resolveAccountEntitlements(account.id);
  } catch (error) {
    if (!isAuthAccountStorageUnavailable(error)) {
      throw error;
    }

    logAuthAccountWarning();
  }

  const effectiveFeatures = entitlements?.features ?? [];
  const activeOverlay = entitlements?.overlay ?? null;

  return {
    id: account.id,
    plan: account.plan,
    realPlan: entitlements?.realPlan ?? account.plan,
    effectivePlan: entitlements?.effectivePlan ?? account.plan,
    effectiveFeatures,
    effectiveLimits: entitlements?.limits ?? {
      branches: null,
      barbers: null,
      users: null,
      clients: null,
    },
    accessReason: entitlements?.accessReason ?? null,
    accessSource: entitlements?.accessReason ?? null,
    activeOverlay,
    productProfile: {
      specialty: account.primarySpecialty
        ? {
            id: account.primarySpecialty.id,
            slug: account.primarySpecialty.slug,
            name: account.primarySpecialty.name,
            area: {
              id: account.primarySpecialty.area.id,
              slug: account.primarySpecialty.area.slug,
              name: account.primarySpecialty.area.name,
            },
          }
        : null,
    },
    canConfigureLanding: effectiveFeatures.includes('ACCOUNT_LANDING'),
    canConfigurePublicBooking: effectiveFeatures.includes('PUBLIC_BOOKING'),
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

function isPendingPaymentAccount(account: any) {
  const subscription = account?.subscription;
  if (!subscription) {
    return false;
  }

  if (subscription.status === 'CANCELLED') {
    return !subscription.activatedAt;
  }

  return ['PENDING_PAYMENT', 'PENDING_ACTIVATION', 'PAYMENT_FAILED', 'PAST_DUE', 'GRACE_PERIOD'].includes(subscription.status);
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

function normalizeFallbackBarberiasForImpersonation(
  fallbackBarberias?: Array<{ id: string; nombre: string; rol: string; activa: boolean }>,
  impersonationActive?: boolean,
) {
  if (!fallbackBarberias) {
    return undefined;
  }

  if (!impersonationActive) {
    return fallbackBarberias;
  }

  return fallbackBarberias.map((item) => ({
    ...item,
    rol: item.rol === 'ADMINISTRATOR' ? 'OWNER' : item.rol,
  }));
}

async function resolveUpToDateAccessibleAccount(user: any, activeBarberiaId?: string | null) {
  const accessibleAccount = await resolveAccessibleAccount(user, activeBarberiaId);
  if (!accessibleAccount?.subscription) {
    return accessibleAccount;
  }

  try {
    const updatedSubscription = await applyDueSubscriptionTransition(prisma, accessibleAccount.id);
    if (!updatedSubscription) {
      return accessibleAccount;
    }

    return await prisma.cuenta.findUnique({
      where: { id: accessibleAccount.id },
      include: authAccountInclude,
    });
  } catch (error) {
    if (!isAuthAccountStorageUnavailable(error)) {
      throw error;
    }

    logAuthAccountWarning();
    return accessibleAccount;
  }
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
  const normalizedFallbackBarberias = normalizeFallbackBarberiasForImpersonation(
    fallbackBarberias,
    options?.impersonation?.active,
  );
  const resolvedBarberiaId = activeBarberiaId ?? user.barberias[0]?.barberiaId ?? null;
  const accessibleAccount = await resolveUpToDateAccessibleAccount(user, resolvedBarberiaId);
  const sucursales = await loadActiveSucursales(resolvedBarberiaId);
  const selectedRole = resolveSelectedBarberiaRole(user, resolvedBarberiaId, normalizedFallbackBarberias);
  const allowAllSucursales = canUseAllSucursales({ platformRole: user.platformRole, role: selectedRole });
  const resolvedSucursalId = resolveActiveSucursalId(sucursales, activeSucursalId, allowAllSucursales);
  const accessDecision = buildAccessDecision(accessibleAccount);
  const allSucursales = allowAllSucursales && resolvedSucursalId === null;
  const securitySetupRequired = requiresSuperadminTwoFactorSetup(user, options);

  return {
    token: app.jwt.sign({
      sub: user.id,
      email: user.email,
      barberiaId: resolvedBarberiaId ?? undefined,
      sucursalId: resolvedSucursalId,
      allSucursales,
      securitySetupRequired,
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
      ...serializeTwoFactorSummary(user),
    },
    barberias: serializeAccessibleBarberias(user, normalizedFallbackBarberias),
    activeBarberiaId: resolvedBarberiaId,
    sucursales,
    activeSucursalId: resolvedSucursalId,
    allSucursales,
    securitySetupRequired,
    localSuperadminTwoFactorBypassEnabled: env.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION,
    impersonation: options?.impersonation ?? null,
    account: await serializeAccount(accessibleAccount),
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
  const normalizedFallbackBarberias = normalizeFallbackBarberiasForImpersonation(
    fallbackBarberias,
    options?.impersonation?.active,
  );
  const accessibleAccount = await resolveUpToDateAccessibleAccount(user, activeBarberiaId ?? null);
  const sucursales = await loadActiveSucursales(activeBarberiaId ?? null);
  const selectedRole = resolveSelectedBarberiaRole(user, activeBarberiaId ?? null, normalizedFallbackBarberias);
  const allowAllSucursales = canUseAllSucursales({ platformRole: user.platformRole, role: selectedRole });
  const resolvedSucursalId = resolveActiveSucursalId(sucursales, activeSucursalId, allowAllSucursales);
  const accessDecision = buildAccessDecision(accessibleAccount);
  const allSucursales = allowAllSucursales && resolvedSucursalId === null;
  const securitySetupRequired = requiresSuperadminTwoFactorSetup(user, options);

  return {
    user: {
      id: user.id,
      nombre: user.nombre,
      apellido: user.apellido,
      email: user.email,
      platformRole: user.platformRole,
      emailVerifiedAt: user.emailVerifiedAt,
      emailVerified: Boolean(user.emailVerifiedAt),
      ...serializeTwoFactorSummary(user),
    },
    barberias: serializeAccessibleBarberias(user, normalizedFallbackBarberias),
    activeBarberiaId: activeBarberiaId ?? null,
    sucursales,
    activeSucursalId: resolvedSucursalId,
    allSucursales,
    securitySetupRequired,
    localSuperadminTwoFactorBypassEnabled: env.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION,
    impersonation: options?.impersonation ?? null,
    account: await serializeAccount(accessibleAccount),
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

function parseRecoveryCodeHashes(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }

  return value.filter((item): item is string => typeof item === 'string');
}

function serializeTwoFactorSummary(user: any) {
  const recoveryCodesRemaining = parseRecoveryCodeHashes(user.twoFactorRecoveryCodesJson).length;

  return {
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
    twoFactorMethod: (user.twoFactorMethod ?? null) as TwoFactorMethod | null,
    recoveryCodesRemaining,
  };
}

function requiresSuperadminTwoFactorSetup(
  user: { platformRole?: string | null; twoFactorEnabled?: boolean | null },
  options?: { impersonation?: { active: boolean } | null },
) {
  if (env.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION) {
    return false;
  }

  return user.platformRole === 'SUPERADMIN' && !options?.impersonation?.active && !Boolean(user.twoFactorEnabled);
}

function extractRequestMetadata(request: { ip?: string; headers?: Record<string, unknown> }) {
  return {
    ip: typeof request.ip === 'string' ? request.ip : null,
    userAgent: typeof request.headers?.['user-agent'] === 'string' ? request.headers['user-agent'] : null,
  };
}

async function recordSecurityAudit(input: {
  actorUserId?: string | null;
  action: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
}) {
  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: 'Usuario',
      entityId: input.entityId ?? input.actorUserId ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      ...(input.metadata ? { metadataJson: input.metadata as Prisma.InputJsonValue } : {}),
    },
  });
}

async function findTrustedDeviceForUser(userId: string, rawToken?: string | null) {
  const token = rawToken?.trim();
  if (!token) {
    return null;
  }

  return prisma.trustedDevice.findFirst({
    where: {
      userId,
      tokenHash: hashOpaqueToken(token),
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
}

async function issueLoginChallenge(user: { id: string; email: string; nombre: string; twoFactorMethod: TwoFactorMethod }, metadata: { ip?: string | null; userAgent?: string | null }) {
  await prisma.authChallenge.updateMany({
    where: {
      userId: user.id,
      type: { in: ['LOGIN_TOTP', 'LOGIN_EMAIL'] },
      consumedAt: null,
    },
    data: {
      consumedAt: new Date(),
    },
  });

  const expiresAt = resolveLoginChallengeExpiry();
  const challengeType = user.twoFactorMethod === 'EMAIL' ? 'LOGIN_EMAIL' : 'LOGIN_TOTP';
  const code = user.twoFactorMethod === 'EMAIL' ? generateEmailOtpCode() : null;
  const challenge = await prisma.authChallenge.create({
    data: {
      userId: user.id,
      type: challengeType,
      codeHash: code ? hashOpaqueToken(code) : null,
      expiresAt,
      metadataJson: {
        maskedEmail: maskEmail(user.email),
      },
    },
    select: {
      id: true,
      type: true,
      expiresAt: true,
      metadataJson: true,
    },
  });

  if (code) {
    const smtpStatus = await getSmtpOperationalStatus();
    if (!smtpStatus.available) {
      const error = new Error(smtpStatus.errorMessage ?? 'SMTP no está disponible para emitir códigos por email.');
      error.name = 'SMTP_UNAVAILABLE';
      throw error;
    }

    await sendMail({
      to: user.email,
      subject: 'Código de acceso de dos pasos',
      text: [
        `Hola ${user.nombre},`,
        '',
        `Tu código de acceso es: ${code}`,
        'Vence en 10 minutos.',
      ].join('\n'),
      html: `<p>Hola ${user.nombre},</p><p>Tu código de acceso es <strong>${code}</strong>.</p><p>Vence en 10 minutos.</p>`,
    });
  }

  await recordSecurityAudit({
    actorUserId: user.id,
    action: 'USER_2FA_LOGIN_CHALLENGE_CREATED',
    entityId: user.id,
    metadata: { method: user.twoFactorMethod, challengeId: challenge.id },
    ip: metadata.ip,
    userAgent: metadata.userAgent,
  });

  return {
    requiresTwoFactor: true as const,
    challengeId: challenge.id,
    method: user.twoFactorMethod,
    expiresAt: challenge.expiresAt.toISOString(),
    maskedEmail: user.twoFactorMethod === 'EMAIL' ? maskEmail(user.email) : null,
    canTrustDevice: true,
  };
}

function serializeTrustedDevice(device: { id: string; deviceLabel: string | null; userAgent: string | null; ip: string | null; expiresAt: Date; createdAt: Date; lastUsedAt: Date | null; revokedAt: Date | null }) {
  return {
    id: device.id,
    deviceLabel: device.deviceLabel,
    userAgent: device.userAgent,
    ip: device.ip,
    expiresAt: device.expiresAt.toISOString(),
    createdAt: device.createdAt.toISOString(),
    lastUsedAt: device.lastUsedAt ? device.lastUsedAt.toISOString() : null,
    revokedAt: device.revokedAt ? device.revokedAt.toISOString() : null,
  };
}

async function buildSecurityStatus(userId: string) {
  const securityUserSelect = {
    id: true,
    email: true,
    phone: true,
    emailVerifiedAt: true,
    phoneVerifiedAt: true,
    phoneVerificationRequestedAt: true,
    twoFactorEnabled: true,
    twoFactorMethod: true,
    twoFactorRecoveryCodesJson: true,
    trustedDevices: {
      where: { revokedAt: null },
      orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        deviceLabel: true,
        userAgent: true,
        ip: true,
        expiresAt: true,
        createdAt: true,
        lastUsedAt: true,
        revokedAt: true,
      },
    },
  } satisfies Prisma.UsuarioSelect;
  const securityUserLegacySelect = {
    id: true,
    email: true,
    emailVerifiedAt: true,
    twoFactorEnabled: true,
    twoFactorMethod: true,
    twoFactorRecoveryCodesJson: true,
    trustedDevices: {
      where: { revokedAt: null },
      orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        deviceLabel: true,
        userAgent: true,
        ip: true,
        expiresAt: true,
        createdAt: true,
        lastUsedAt: true,
        revokedAt: true,
      },
    },
  } satisfies Prisma.UsuarioSelect;

  let user:
    | Prisma.UsuarioGetPayload<{ select: typeof securityUserSelect }>
    | Prisma.UsuarioGetPayload<{ select: typeof securityUserLegacySelect }>;

  try {
    user = await prisma.usuario.findUniqueOrThrow({
      where: { id: userId },
      select: securityUserSelect,
    });
  } catch (error) {
    if (!isPhoneVerificationStorageUnavailable(error)) {
      throw error;
    }

    logPhoneVerificationStorageWarning();
    user = await prisma.usuario.findUniqueOrThrow({
      where: { id: userId },
      select: securityUserLegacySelect,
    });
  }

  let latestPhoneChallenge: {
    status: 'PENDING' | 'VERIFIED' | 'EXPIRED' | 'BLOCKED' | 'CANCELLED';
    attempts: number;
    maxAttempts: number;
    cooldownUntil: Date | null;
    expiresAt: Date;
  } | null = null;

  try {
    latestPhoneChallenge = await prisma.phoneVerificationChallenge.findFirst({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        status: true,
        attempts: true,
        maxAttempts: true,
        cooldownUntil: true,
        expiresAt: true,
      },
    });
  } catch (error) {
    if (!isPhoneVerificationStorageUnavailable(error)) {
      throw error;
    }

    logPhoneVerificationStorageWarning();
  }

  const phone = 'phone' in user ? user.phone : null;
  const phoneVerifiedAt = 'phoneVerifiedAt' in user ? user.phoneVerifiedAt : null;
  const phoneVerificationRequestedAt = 'phoneVerificationRequestedAt' in user ? user.phoneVerificationRequestedAt : null;

  const challengeExpired = latestPhoneChallenge?.status === 'PENDING'
    && latestPhoneChallenge.expiresAt.getTime() <= Date.now();
  const phoneVerificationStatus = phoneVerifiedAt
    ? 'VERIFIED'
    : latestPhoneChallenge?.status === 'BLOCKED'
      ? 'BLOCKED'
      : latestPhoneChallenge?.status === 'VERIFIED'
        ? 'VERIFIED'
        : challengeExpired || latestPhoneChallenge?.status === 'EXPIRED'
          ? 'EXPIRED'
          : latestPhoneChallenge?.status === 'PENDING'
            ? 'PENDING'
            : 'UNVERIFIED';
  const attemptsRemaining = latestPhoneChallenge
    ? Math.max(0, latestPhoneChallenge.maxAttempts - latestPhoneChallenge.attempts)
    : null;

  return {
    email: user.email,
    phone,
    emailVerified: Boolean(user.emailVerifiedAt),
    emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
    phoneVerified: Boolean(phoneVerifiedAt),
    phoneVerifiedAt: phoneVerifiedAt?.toISOString() ?? null,
    phoneVerificationRequestedAt: phoneVerificationRequestedAt?.toISOString() ?? null,
    phoneVerificationPending: phoneVerificationStatus === 'PENDING',
    phoneVerificationStatus,
    phoneVerificationExpiresAt: latestPhoneChallenge?.expiresAt?.toISOString() ?? null,
    phoneVerificationCooldownUntil: latestPhoneChallenge?.cooldownUntil?.toISOString() ?? null,
    phoneVerificationAttemptsRemaining: attemptsRemaining,
    phoneVerificationMaxAttempts: latestPhoneChallenge?.maxAttempts ?? null,
    twoFactorEnabled: user.twoFactorEnabled,
    twoFactorMethod: user.twoFactorMethod,
    recoveryCodesRemaining: parseRecoveryCodeHashes(user.twoFactorRecoveryCodesJson).length,
    trustedDevices: user.trustedDevices.map(serializeTrustedDevice),
  };
}

function resolvePhoneVerificationExpiry() {
  return new Date(Date.now() + PHONE_VERIFICATION_TTL_MINUTES * 60 * 1000);
}

function resolvePhoneVerificationCooldown() {
  return new Date(Date.now() + PHONE_VERIFICATION_RESEND_COOLDOWN_SECONDS * 1000);
}

async function sendPhoneVerificationCode(input: { userId: string; phone: string; code: string }) {
  const runtimeConfig = await resolveWhatsAppRuntimeConfig();
  if (!runtimeConfig.operational || !runtimeConfig.enabled) {
    return {
      deliveryAvailable: false,
      externalMessageId: null,
      message: runtimeConfig.errorMessage ?? 'WhatsApp no está operativo para enviar el código de validación.',
    };
  }

  const provider = resolveCommunicationProvider({ channel: 'WHATSAPP', provider: 'META_CLOUD' });
  const result = await provider.sendTextMessage({
    channel: 'WHATSAPP',
    provider: 'META_CLOUD',
    to: input.phone,
    text: `Barberos.Fashion: tu código de verificación es ${input.code}. Vence en ${PHONE_VERIFICATION_TTL_MINUTES} minutos.`,
    actorKind: 'PROFESIONAL',
    requestedByUserId: input.userId,
    participantUserId: input.userId,
    metadata: {
      useCase: 'PHONE_VERIFICATION',
    },
  });

  return {
    deliveryAvailable: result.accepted,
    externalMessageId: result.externalMessageId,
    message: result.accepted
      ? 'Enviamos el código de validación por WhatsApp.'
      : 'No pudimos enviar el código de validación por WhatsApp.',
  };
}

async function createPhoneVerificationChallenge(input: {
  userId: string;
  phone: string;
  preserveVerifiedAt: Date | null;
  clearVerifiedAt: boolean;
}) {
  const requestedAt = new Date();
  const code = generateEmailOtpCode();
  const challenge = await prisma.$transaction(async (tx) => {
    await tx.phoneVerificationChallenge.updateMany({
      where: {
        userId: input.userId,
        status: 'PENDING',
      },
      data: {
        status: 'CANCELLED',
      },
    });

    await tx.usuario.update({
      where: { id: input.userId },
      data: {
        phone: input.phone,
        phoneVerifiedAt: input.clearVerifiedAt ? null : input.preserveVerifiedAt,
        phoneVerificationRequestedAt: requestedAt,
      },
    });

    return tx.phoneVerificationChallenge.create({
      data: {
        userId: input.userId,
        phoneE164: input.phone,
        codeHash: hashOpaqueToken(code),
        status: 'PENDING',
        attempts: 0,
        maxAttempts: PHONE_VERIFICATION_MAX_ATTEMPTS,
        cooldownUntil: resolvePhoneVerificationCooldown(),
        expiresAt: resolvePhoneVerificationExpiry(),
      },
    });
  });

  return {
    challenge,
    code,
    requestedAt,
  };
}

async function sendPasswordChangedNotification(user: { email: string; nombre: string }) {
  const smtpStatus = await getSmtpOperationalStatus();
  if (!smtpStatus.available) {
    return false;
  }

  await sendMail({
    to: user.email,
    subject: 'Tu clave de Barberia Manager fue actualizada',
    text: [
      `Hola ${user.nombre},`,
      '',
      'Te confirmamos que la clave de acceso a tu cuenta fue cambiada correctamente.',
      'Si no reconoces esta acción, revisá tu cuenta de inmediato.',
    ].join('\n'),
    html: `<p>Hola ${user.nombre},</p><p>Te confirmamos que la clave de acceso a tu cuenta fue cambiada correctamente.</p><p>Si no reconoces esta acción, revisá tu cuenta de inmediato.</p>`,
  });

  return true;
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

    const existing = await prisma.usuario.findUnique({
      where: { email: input.email },
      include: {
        ownedAccount: {
          include: {
            subscription: true,
          },
        },
      },
    });
    if (existing) {
      if (isPendingPaymentAccount(existing.ownedAccount)) {
        return reply.code(409).send({
          code: 'EXISTING_PENDING_PAYMENT_ACCOUNT',
          message: 'Ya tenés una cuenta creada con este email. Ingresá para continuar con el pago.',
          loginUrl: '/login',
          loginEmail: input.email,
        });
      }

      return reply.conflict('Ya existe un usuario con ese email');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
  const initialPlanSnapshot = await resolvePlanCommercialSnapshot(prisma, input.plan);
    let payload;
    let createdUserId: string | null = null;
    let createdAccountId: string | null = null;
    let registerBenefitCode: { code: string; applied: boolean; message: string } | null = null;

    try {
      const registrationResult = await prisma.$transaction(async (tx: any) => {
        const user = await tx.usuario.create({
          data: {
            nombre: input.nombre,
            apellido: input.apellido,
            email: input.email,
            passwordHash,
            emailVerifiedAt: env.APP_ENV === 'development' ? new Date() : null,
          },
        });

        const slug = await buildUniqueAccountSlug(tx, input.businessName);
        const primarySpecialty = input.specialtySlug
          ? await tx.specialty.findFirst({
              where: {
                slug: input.specialtySlug,
                status: 'ACTIVE',
                area: { status: 'ACTIVE' },
              },
              select: { id: true },
            })
          : null;

        if (input.specialtySlug && !primarySpecialty) {
          throw new InvalidRegistrationSpecialtyError();
        }

        await tx.cuenta.create({
          data: {
            ownerId: user.id,
            plan: input.plan,
            businessName: input.businessName,
            phone: input.telefono,
            countryCode: input.countryCode,
            slug,
            primarySpecialtyId: primarySpecialty?.id ?? null,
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

        const referralValidation = input.referralCode
          ? await validateReferralCode(input.referralCode, tx)
          : null;
        const referralDefaultBenefitCode = referralValidation?.valid && referralValidation.item?.defaultBenefitCode?.isApplicableNow
          ? referralValidation.item.defaultBenefitCode.code
          : null;
        const trialDays = referralValidation && account.plan === 'INITIAL'
          && !referralDefaultBenefitCode
          ? Math.max(INITIAL_TRIAL_DAYS, resolveReferralTrialDays(referralValidation))
          : undefined;

        const subscription = await createInitialSubscriptionWithSnapshot(tx, account, initialPlanSnapshot, { trialDays });
        if (input.referralCode) {
          await createReferralForNewAccount(account.id, input.referralCode, tx);
          await awardReferralRewardForEvent(account.id, 'ACCOUNT_CREATED', { plan: account.plan }, tx);
        }

        const hydratedUser = await tx.usuario.findUniqueOrThrow({
          where: { id: user.id },
          include: {
            barberias: {
              include: { barberia: { include: { cuenta: { include: authAccountInclude } } } },
              orderBy: { createdAt: 'asc' },
            },
            ownedAccount: { include: authAccountInclude },
          },
        });

        const visibleBarberias = await loadVisibleBarberiasForUser(hydratedUser);
        return {
          payload: await serializeSession(app, hydratedUser, null, null, visibleBarberias),
          userId: user.id,
          accountId: account.id,
          referralDefaultBenefitCode,
        };
      });

      payload = registrationResult.payload;
      createdUserId = registrationResult.userId;
      createdAccountId = registrationResult.accountId;
      const effectiveBenefitCode = input.benefitCode || registrationResult.referralDefaultBenefitCode;
      registerBenefitCode = effectiveBenefitCode
        ? {
            code: effectiveBenefitCode,
            applied: false,
            message: '',
          }
        : null;
    } catch (error) {
      if (error instanceof InvalidRegistrationSpecialtyError) {
        return reply.code(422).send({
          code: 'INVALID_SPECIALTY',
          message: error.message,
        });
      }

      if (error instanceof Error && (error.message === INVALID_REFERRAL_CODE_MESSAGE || error.message.includes('referido'))) {
        return reply.badRequest(error.message);
      }

      throw error;
    }

    if (registerBenefitCode?.code && createdAccountId && createdUserId) {
      try {
        await applyBenefitCodeToAccount({
          code: registerBenefitCode.code,
          accountId: createdAccountId,
          createdByUserId: createdUserId,
          reason: input.benefitCode
            ? `Código público aplicado durante el alta: ${registerBenefitCode.code}`
            : `BenefitCode por defecto aplicado desde ReferralCode: ${registerBenefitCode.code}`,
          source: input.benefitCode ? 'PUBLIC_REGISTER_BENEFIT_CODE' : 'PUBLIC_REGISTER_REFERRAL_DEFAULT_BENEFIT_CODE',
        });

        if (input.plan === 'INITIAL') {
          await prisma.accountSubscription.updateMany({
            where: {
              accountId: createdAccountId,
              status: 'TRIAL',
            },
            data: {
              nextBillingAt: new Date(),
              gracePeriodEndsAt: null,
            },
          });
        }

        const refreshedUser = await findUserForAuth({ id: createdUserId });
        if (!refreshedUser) {
          throw new Error('No encontramos el usuario recién creado después de aplicar el beneficio.');
        }

        const visibleBarberias = await loadVisibleBarberiasForUser(refreshedUser);
        payload = await serializeSession(app, refreshedUser, null, null, visibleBarberias);
        registerBenefitCode = {
          code: registerBenefitCode.code,
          applied: true,
          message: 'Tu beneficio fue aplicado correctamente.',
        };
      } catch (error) {
        if (!(error instanceof BenefitCodeValidationError)) {
          throw error;
        }

        registerBenefitCode = {
          code: registerBenefitCode.code,
          applied: false,
          message: input.benefitCode
            ? 'Registramos tu cuenta, pero el código promocional ya no estaba disponible.'
            : 'Registramos tu cuenta, pero el beneficio comercial asociado al código de invitación ya no estaba disponible.',
        };
      }
    }

    if (createdAccountId) {
      const campaignLookupCode = normalizeMarketingCampaignCode(input.campaignCode ?? input.utmCampaign ?? '');

      try {
        const [campaign, prospect, referralCode, benefitCode] = await Promise.all([
          campaignLookupCode
            ? prisma.marketingCampaign.findUnique({
              where: { code: campaignLookupCode },
              select: { id: true },
            })
            : Promise.resolve(null),
          input.prospectId
            ? prisma.marketingProspect.findUnique({
              where: { id: input.prospectId },
              select: { id: true },
            })
            : Promise.resolve(null),
          input.referralCode
            ? prisma.referralCode.findUnique({
              where: { code: input.referralCode },
              select: { id: true },
            })
            : Promise.resolve(null),
          input.benefitCode
            ? prisma.benefitCode.findUnique({
              where: { code: input.benefitCode },
              select: { id: true },
            })
            : Promise.resolve(null),
        ]);

        if (
          campaignLookupCode
          || input.prospectId
          || input.referralCode
          || input.benefitCode
          || input.specialtySlug
          || input.acquisitionSiteId
          || input.utmSource
          || input.utmMedium
          || input.utmCampaign
          || input.utmContent
          || input.utmTerm
        ) {
          await prisma.marketingAttribution.upsert({
            where: { accountId: createdAccountId },
            update: {
              prospectId: prospect?.id ?? null,
              campaignId: campaign?.id ?? null,
              referralCodeId: referralCode?.id ?? null,
              benefitCodeId: benefitCode?.id ?? null,
              rawCampaignCode: campaignLookupCode || null,
              rawReferralCode: input.referralCode ?? null,
              rawBenefitCode: input.benefitCode ?? null,
              specialtySlug: input.specialtySlug ?? null,
              acquisitionSiteId: input.acquisitionSiteId ?? null,
              utmSource: trimToNullable(input.utmSource),
              utmMedium: normalizeMarketingUtmMedium(input.utmMedium),
              utmCampaign: trimToNullable(input.utmCampaign),
              utmContent: trimToNullable(input.utmContent),
              utmTerm: trimToNullable(input.utmTerm),
            },
            create: {
              accountId: createdAccountId,
              prospectId: prospect?.id ?? null,
              campaignId: campaign?.id ?? null,
              referralCodeId: referralCode?.id ?? null,
              benefitCodeId: benefitCode?.id ?? null,
              rawCampaignCode: campaignLookupCode || null,
              rawReferralCode: input.referralCode ?? null,
              rawBenefitCode: input.benefitCode ?? null,
              specialtySlug: input.specialtySlug ?? null,
              acquisitionSiteId: input.acquisitionSiteId ?? null,
              utmSource: trimToNullable(input.utmSource),
              utmMedium: normalizeMarketingUtmMedium(input.utmMedium),
              utmCampaign: trimToNullable(input.utmCampaign),
              utmContent: trimToNullable(input.utmContent),
              utmTerm: trimToNullable(input.utmTerm),
            },
          });
        }
      } catch {
        // Attribution must remain observational and never block account creation.
      }

      if (input.prospectId) {
        try {
          await markMarketingProspectConverted({
            prospectId: input.prospectId,
            accountId: createdAccountId,
          });
        } catch {
          // Prospect conversion must remain observational and never block account creation.
        }
      }
    }

    if (payload.account) {
      try {
        await ensureReferralCodeForAccount(payload.account.id);
      } catch (error) {
        if (!isReferralStorageUnavailable(error)) {
          throw error;
        }
      }
    }

    const smtpStatus = await getSmtpOperationalStatus();
    if (smtpStatus.available) {
      await issueEmailVerification({
        id: payload.user.id,
        email: payload.user.email,
        nombre: payload.user.nombre,
      });
    }

    return reply.code(201).send({
      ...payload,
      registerBenefitCode,
    });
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

    const trustedDeviceToken = typeof request.headers[trustedDeviceHeaderName] === 'string'
      ? request.headers[trustedDeviceHeaderName]
      : null;
    const metadata = extractRequestMetadata(request);

    if (user.twoFactorEnabled && user.twoFactorMethod) {
      const trustedDevice = await findTrustedDeviceForUser(user.id, trustedDeviceToken);
      if (trustedDevice) {
        await prisma.trustedDevice.update({
          where: { id: trustedDevice.id },
          data: { lastUsedAt: new Date() },
        });
      } else {
        try {
          return await issueLoginChallenge({
            id: user.id,
            email: user.email,
            nombre: user.nombre,
            twoFactorMethod: user.twoFactorMethod,
          }, metadata);
        } catch (error) {
          if (error instanceof Error && error.name === 'SMTP_UNAVAILABLE') {
            return reply.code(503).send({
              code: 'SMTP_UNAVAILABLE',
              message: error.message,
            });
          }

          throw error;
        }
      }
    }

    if (requiresSuperadminTwoFactorSetup(user)) {
      await recordSecurityAudit({
        actorUserId: user.id,
        action: 'SUPERADMIN_2FA_SETUP_REQUIRED_LOGIN_ALLOWED_RESTRICTED',
        entityId: user.id,
        metadata: { platformRole: user.platformRole },
        ip: metadata.ip,
        userAgent: metadata.userAgent,
      });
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

  app.get('/auth/security', { preHandler: [requireAuth] }, async (request) => {
    return buildSecurityStatus(request.authUser!.id);
  });

  app.post('/auth/password/change', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = changePasswordSchema.parse(request.body);
    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: request.authUser!.id },
      select: {
        id: true,
        email: true,
        nombre: true,
        passwordHash: true,
      },
    });

    const currentPasswordValid = await bcrypt.compare(input.currentPassword, user.passwordHash);
    if (!currentPasswordValid) {
      return reply.badRequest('La clave actual no es válida.');
    }

    if (input.currentPassword === input.newPassword) {
      return reply.badRequest('La nueva clave debe ser distinta a la actual.');
    }

    await prisma.usuario.update({
      where: { id: user.id },
      data: {
        passwordHash: await bcrypt.hash(input.newPassword, 10),
      },
    });

    const metadata = extractRequestMetadata(request);
    await recordSecurityAudit({
      actorUserId: user.id,
      action: 'USER_PASSWORD_CHANGED',
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });

    let emailNoticeSent = false;
    try {
      emailNoticeSent = await sendPasswordChangedNotification(user);
    } catch {
      emailNoticeSent = false;
    }

    return {
      ok: true,
      emailNoticeSent,
    };
  });

  const phoneVerificationStartHandler = async (request: any, reply: any) => {
    const input = phoneVerificationStartSchema.parse(request.body);
    const normalizedPhone = normalizePhone(input.phone);

    if (!normalizedPhone) {
      return reply.badRequest('Ingresá un móvil válido en formato internacional.');
    }

    const currentUser = await prisma.usuario.findUniqueOrThrow({
      where: { id: request.authUser!.id },
      select: {
        id: true,
        phone: true,
        phoneVerifiedAt: true,
      },
    });

    if (currentUser.phone === normalizedPhone && currentUser.phoneVerifiedAt) {
      return {
        requested: false,
        alreadyVerified: true,
        phone: normalizedPhone,
        deliveryAvailable: false,
        verificationAvailable: false,
        requestedAt: currentUser.phoneVerifiedAt.toISOString(),
        security: await buildSecurityStatus(currentUser.id),
      };
    }

    const phoneChanged = currentUser.phone !== normalizedPhone;
    const { challenge, code, requestedAt } = await createPhoneVerificationChallenge({
      userId: currentUser.id,
      phone: normalizedPhone,
      preserveVerifiedAt: currentUser.phoneVerifiedAt,
      clearVerifiedAt: phoneChanged,
    });

    let deliveryAvailable = false;
    let deliveryMessage = 'Guardamos la solicitud, pero WhatsApp todavía no está disponible para enviar el código.';

    try {
      const delivery = await sendPhoneVerificationCode({
        userId: currentUser.id,
        phone: normalizedPhone,
        code,
      });
      deliveryAvailable = delivery.deliveryAvailable;
      deliveryMessage = delivery.message;

      if (delivery.deliveryAvailable) {
        await prisma.phoneVerificationChallenge.update({
          where: { id: challenge.id },
          data: {
            cooldownUntil: resolvePhoneVerificationCooldown(),
            lastSentAt: new Date(),
            lastSentMessageId: delivery.externalMessageId,
          },
        });
      }
    } catch {
      deliveryAvailable = false;
      deliveryMessage = 'Guardamos la solicitud, pero no pudimos enviar el código por WhatsApp.';
    }

    const metadata = extractRequestMetadata(request);
    await recordSecurityAudit({
      actorUserId: currentUser.id,
      action: 'USER_PHONE_VERIFICATION_REQUESTED',
      metadata: {
        phoneChanged,
        deliveryAvailable,
      },
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });

    return {
      requested: true,
      phone: normalizedPhone,
      deliveryAvailable,
      deliveryMessage,
      verificationAvailable: deliveryAvailable,
      requestedAt: requestedAt.toISOString(),
      security: await buildSecurityStatus(currentUser.id),
    };
  };

  const phoneVerificationConfirmHandler = async (request: any, reply: any) => {
    const input = phoneVerificationConfirmSchema.parse(request.body);
    const currentUser = await prisma.usuario.findUniqueOrThrow({
      where: { id: request.authUser!.id },
      select: {
        id: true,
        phone: true,
      },
    });

    const challenge = await prisma.phoneVerificationChallenge.findFirst({
      where: {
        userId: currentUser.id,
        status: 'PENDING',
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    if (!challenge || !currentUser.phone) {
      return reply.badRequest('No hay una validación de móvil pendiente para confirmar.');
    }

    if (challenge.expiresAt.getTime() <= Date.now()) {
      await prisma.phoneVerificationChallenge.update({
        where: { id: challenge.id },
        data: { status: 'EXPIRED' },
      });
      return reply.badRequest('El código de validación venció. Solicitá uno nuevo.');
    }

    if (hashOpaqueToken(input.code) !== challenge.codeHash) {
      const attempts = challenge.attempts + 1;
      const blocked = attempts >= challenge.maxAttempts;
      await prisma.phoneVerificationChallenge.update({
        where: { id: challenge.id },
        data: {
          attempts,
          status: blocked ? 'BLOCKED' : challenge.status,
          cooldownUntil: blocked ? null : challenge.cooldownUntil,
        },
      });

      const metadata = extractRequestMetadata(request);
      await recordSecurityAudit({
        actorUserId: currentUser.id,
        action: blocked ? 'USER_PHONE_VERIFICATION_BLOCKED' : 'USER_PHONE_VERIFICATION_CONFIRM_FAILED',
        metadata: {
          attempts,
          maxAttempts: challenge.maxAttempts,
        },
        ip: metadata.ip,
        userAgent: metadata.userAgent,
      });

      if (blocked) {
        return reply.code(429).send({
          message: 'Bloqueamos temporalmente la validación por demasiados intentos inválidos.',
          security: await buildSecurityStatus(currentUser.id),
        });
      }

      return reply.badRequest('El código de validación no es válido.');
    }

    const verifiedAt = new Date();
    await prisma.$transaction([
      prisma.phoneVerificationChallenge.update({
        where: { id: challenge.id },
        data: {
          status: 'VERIFIED',
          verifiedAt,
        },
      }),
      prisma.usuario.update({
        where: { id: currentUser.id },
        data: {
          phoneVerifiedAt: verifiedAt,
          phoneVerificationRequestedAt: verifiedAt,
        },
      }),
    ]);

    const metadata = extractRequestMetadata(request);
    await recordSecurityAudit({
      actorUserId: currentUser.id,
      action: 'USER_PHONE_VERIFICATION_CONFIRMED',
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });

    return {
      verified: true,
      verifiedAt: verifiedAt.toISOString(),
      security: await buildSecurityStatus(currentUser.id),
    };
  };

  const phoneVerificationResendHandler = async (request: any, reply: any) => {
    phoneVerificationResendSchema.parse(request.body ?? {});
    const currentUser = await prisma.usuario.findUniqueOrThrow({
      where: { id: request.authUser!.id },
      select: {
        id: true,
        phone: true,
        phoneVerifiedAt: true,
      },
    });

    if (!currentUser.phone) {
      return reply.badRequest('Primero registrá un móvil para poder reenviar el código.');
    }

    if (currentUser.phoneVerifiedAt) {
      return reply.badRequest('Tu móvil actual ya está validado.');
    }

    const latestChallenge = await prisma.phoneVerificationChallenge.findFirst({
      where: {
        userId: currentUser.id,
      },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        status: true,
        cooldownUntil: true,
      },
    });

    if (latestChallenge?.status === 'BLOCKED') {
      return reply.code(429).send({
        message: 'La validación está bloqueada por demasiados intentos inválidos. Reiniciá el flujo cambiando el número o contactá soporte.',
        security: await buildSecurityStatus(currentUser.id),
      });
    }

    if (latestChallenge?.cooldownUntil && latestChallenge.cooldownUntil.getTime() > Date.now()) {
      return reply.code(429).send({
        message: 'Esperá un momento antes de reenviar el código.',
        security: await buildSecurityStatus(currentUser.id),
      });
    }

    const { challenge, code, requestedAt } = await createPhoneVerificationChallenge({
      userId: currentUser.id,
      phone: currentUser.phone,
      preserveVerifiedAt: currentUser.phoneVerifiedAt,
      clearVerifiedAt: false,
    });

    let deliveryAvailable = false;
    let deliveryMessage = 'Regeneramos el desafío, pero WhatsApp todavía no está disponible para reenviar el código.';

    try {
      const delivery = await sendPhoneVerificationCode({
        userId: currentUser.id,
        phone: currentUser.phone,
        code,
      });
      deliveryAvailable = delivery.deliveryAvailable;
      deliveryMessage = delivery.message;

      if (delivery.deliveryAvailable) {
        await prisma.phoneVerificationChallenge.update({
          where: { id: challenge.id },
          data: {
            cooldownUntil: resolvePhoneVerificationCooldown(),
            lastSentAt: new Date(),
            lastSentMessageId: delivery.externalMessageId,
          },
        });
      }
    } catch {
      deliveryAvailable = false;
      deliveryMessage = 'Regeneramos el desafío, pero no pudimos reenviar el código por WhatsApp.';
    }

    const metadata = extractRequestMetadata(request);
    await recordSecurityAudit({
      actorUserId: currentUser.id,
      action: 'USER_PHONE_VERIFICATION_RESENT',
      metadata: {
        deliveryAvailable,
      },
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });

    return {
      resent: true,
      phone: currentUser.phone,
      deliveryAvailable,
      deliveryMessage,
      verificationAvailable: deliveryAvailable,
      requestedAt: requestedAt.toISOString(),
      security: await buildSecurityStatus(currentUser.id),
    };
  };

  app.post('/auth/phone-verification/start', { preHandler: [requireAuth] }, phoneVerificationStartHandler);
  app.post('/me/phone-verification/start', { preHandler: [requireAuth] }, phoneVerificationStartHandler);
  app.post('/me/phone-verification/confirm', { preHandler: [requireAuth] }, phoneVerificationConfirmHandler);
  app.post('/me/phone-verification/resend', { preHandler: [requireAuth] }, phoneVerificationResendHandler);

  app.post('/auth/2fa/setup/totp/start', { preHandler: [requireAuth] }, async (request) => {
    await prisma.authChallenge.updateMany({
      where: {
        userId: request.authUser!.id,
        type: 'TOTP_SETUP',
        consumedAt: null,
      },
      data: {
        consumedAt: new Date(),
      },
    });

    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: request.authUser!.id },
      select: { id: true, email: true },
    });
    const secret = generateTotpSecret();
    const challenge = await prisma.authChallenge.create({
      data: {
        userId: user.id,
        type: 'TOTP_SETUP',
        secretCiphertext: encryptText(secret),
        expiresAt: resolveTotpSetupExpiry(),
      },
      select: { id: true, expiresAt: true },
    });

    return {
      challengeId: challenge.id,
      manualEntryKey: secret,
      otpauthUrl: buildOtpAuthUri({ secret, email: user.email, issuer: 'Barberos' }),
      expiresAt: challenge.expiresAt.toISOString(),
    };
  });

  app.post('/auth/2fa/setup/totp/confirm', { preHandler: [requireAuth] }, async (request, reply) => {
    const input = twoFactorTotpSetupConfirmSchema.parse(request.body);
    const challenge = await prisma.authChallenge.findFirst({
      where: {
        id: input.challengeId,
        userId: request.authUser!.id,
        type: 'TOTP_SETUP',
        consumedAt: null,
      },
      select: {
        id: true,
        secretCiphertext: true,
        expiresAt: true,
      },
    });

    if (!challenge || !challenge.secretCiphertext || challenge.expiresAt.getTime() < Date.now()) {
      return reply.badRequest('La configuración de Authenticator venció. Generá un nuevo secreto.');
    }

    const secret = decryptText(challenge.secretCiphertext);
    if (!verifyTotpCode(secret, input.code)) {
      return reply.badRequest('El código de Authenticator no es válido.');
    }

    const recoveryCodes = generateRecoveryCodes();
    await prisma.$transaction([
      prisma.usuario.update({
        where: { id: request.authUser!.id },
        data: {
          twoFactorEnabled: true,
          twoFactorMethod: 'TOTP',
          twoFactorSecretCiphertext: encryptText(secret),
          twoFactorRecoveryCodesJson: recoveryCodes.hashes,
          twoFactorEnabledAt: new Date(),
        },
      }),
      prisma.authChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: new Date() },
      }),
    ]);

    const metadata = extractRequestMetadata(request);
    await recordSecurityAudit({
      actorUserId: request.authUser!.id,
      action: 'USER_2FA_TOTP_ENABLED',
      metadata: { method: 'TOTP' },
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });

    return {
      enabled: true,
      method: 'TOTP' as const,
      recoveryCodes: recoveryCodes.codes,
      security: await buildSecurityStatus(request.authUser!.id),
    };
  });

  app.post('/auth/2fa/email/enable', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: request.authUser!.id },
      select: { id: true, emailVerifiedAt: true },
    });

    if (!user.emailVerifiedAt) {
      return reply.badRequest('Validá tu correo antes de activar 2FA por email.');
    }

    const smtpStatus = await getSmtpOperationalStatus();
    if (!smtpStatus.available) {
      return reply.badRequest(smtpStatus.errorMessage ?? 'Configurá SMTP antes de activar 2FA por email.');
    }

    const recoveryCodes = generateRecoveryCodes();
    await prisma.usuario.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorMethod: 'EMAIL',
        twoFactorSecretCiphertext: null,
        twoFactorRecoveryCodesJson: recoveryCodes.hashes,
        twoFactorEnabledAt: new Date(),
      },
    });

    const metadata = extractRequestMetadata(request);
    await recordSecurityAudit({
      actorUserId: request.authUser!.id,
      action: 'USER_2FA_EMAIL_ENABLED',
      metadata: { method: 'EMAIL' },
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });

    return {
      enabled: true,
      method: 'EMAIL' as const,
      recoveryCodes: recoveryCodes.codes,
      security: await buildSecurityStatus(request.authUser!.id),
    };
  });

  app.post('/auth/2fa/recovery-codes/regenerate', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: request.authUser!.id },
      select: { twoFactorEnabled: true, twoFactorMethod: true },
    });

    if (!user.twoFactorEnabled || !user.twoFactorMethod) {
      return reply.badRequest('Activá 2FA antes de regenerar códigos de recuperación.');
    }

    const recoveryCodes = generateRecoveryCodes();
    await prisma.usuario.update({
      where: { id: request.authUser!.id },
      data: { twoFactorRecoveryCodesJson: recoveryCodes.hashes },
    });

    const metadata = extractRequestMetadata(request);
    await recordSecurityAudit({
      actorUserId: request.authUser!.id,
      action: 'USER_2FA_RECOVERY_CODES_REGENERATED',
      metadata: { method: user.twoFactorMethod },
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });

    return {
      recoveryCodes: recoveryCodes.codes,
      security: await buildSecurityStatus(request.authUser!.id),
    };
  });

  app.post('/auth/2fa/disable', { preHandler: [requireAuth] }, async (request) => {
    await prisma.$transaction([
      prisma.usuario.update({
        where: { id: request.authUser!.id },
        data: {
          twoFactorEnabled: false,
          twoFactorMethod: null,
          twoFactorSecretCiphertext: null,
          twoFactorRecoveryCodesJson: Prisma.JsonNull,
          twoFactorEnabledAt: null,
        },
      }),
      prisma.trustedDevice.updateMany({
        where: { userId: request.authUser!.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    const metadata = extractRequestMetadata(request);
    await recordSecurityAudit({
      actorUserId: request.authUser!.id,
      action: 'USER_2FA_DISABLED',
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });

    return {
      disabled: true,
      security: await buildSecurityStatus(request.authUser!.id),
    };
  });

  app.post('/auth/2fa/verify', async (request, reply) => {
    const input = twoFactorVerifySchema.parse(request.body);
    const challenge = await prisma.authChallenge.findFirst({
      where: {
        id: input.challengeId,
        type: { in: ['LOGIN_TOTP', 'LOGIN_EMAIL'] },
        consumedAt: null,
      },
      select: {
        id: true,
        type: true,
        codeHash: true,
        expiresAt: true,
        userId: true,
      },
    });

    if (!challenge || challenge.expiresAt.getTime() < Date.now()) {
      return reply.badRequest('El desafío de seguridad venció. Volvé a iniciar sesión.');
    }

    const user = await findUserForAuth({ id: challenge.userId });
    if (!user || !user.activo || !user.twoFactorEnabled || !user.twoFactorMethod) {
      return reply.unauthorized('No pudimos validar el segundo factor para este usuario.');
    }

    let recoveryCodeUsed = false;

    if (challenge.type === 'LOGIN_EMAIL') {
      if (!challenge.codeHash || hashOpaqueToken(input.code.trim()) !== challenge.codeHash) {
        return reply.badRequest('El código de email no es válido.');
      }
    } else {
      const secret = user.twoFactorSecretCiphertext ? decryptText(user.twoFactorSecretCiphertext) : null;
      const validTotp = secret ? verifyTotpCode(secret, input.code) : false;

      if (!validTotp) {
        const recoveryResult = consumeRecoveryCode({
          hashes: parseRecoveryCodeHashes(user.twoFactorRecoveryCodesJson),
          code: input.code,
        });

        if (!recoveryResult.ok) {
          return reply.badRequest('El código de Authenticator o de recuperación no es válido.');
        }

        recoveryCodeUsed = true;
        await prisma.usuario.update({
          where: { id: user.id },
          data: { twoFactorRecoveryCodesJson: recoveryResult.remainingHashes },
        });
      }
    }

    await prisma.authChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: new Date() },
    });

    let trustedDeviceToken: string | null = null;
    if (input.trustDevice) {
      const metadata = extractRequestMetadata(request);
      const trustedDevice = buildTrustedDeviceRecord({
        deviceLabel: input.deviceLabel,
        userAgent: metadata.userAgent,
        ip: metadata.ip,
      });
      await prisma.trustedDevice.create({
        data: {
          userId: user.id,
          tokenHash: trustedDevice.tokenHash,
          deviceLabel: trustedDevice.deviceLabel,
          userAgent: trustedDevice.userAgent,
          ip: trustedDevice.ip,
          expiresAt: trustedDevice.expiresAt,
          lastUsedAt: new Date(),
        },
      });
      trustedDeviceToken = trustedDevice.rawToken;
    }

    const visibleBarberias = await loadVisibleBarberiasForUser(user);
    const session = await serializeSession(app, user, undefined, undefined, visibleBarberias);
    const metadata = extractRequestMetadata(request);
    await recordSecurityAudit({
      actorUserId: user.id,
      action: 'USER_2FA_LOGIN_VERIFIED',
      metadata: {
        method: user.twoFactorMethod,
        recoveryCodeUsed,
        trustedDeviceIssued: Boolean(trustedDeviceToken),
      },
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });

    return {
      ...session,
      trustedDeviceToken,
    };
  });

  app.post('/auth/2fa/email/resend', async (request, reply) => {
    const body = request.body as { challengeId?: string };
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId : null;

    if (!challengeId) {
      return reply.badRequest('Falta el identificador del desafío 2FA.');
    }

    const challenge = await prisma.authChallenge.findFirst({
      where: {
        id: challengeId,
        type: 'LOGIN_EMAIL',
        consumedAt: null,
      },
      select: {
        id: true,
        userId: true,
      },
    });

    if (!challenge) {
      return reply.badRequest('El desafío 2FA ya no está disponible.');
    }

    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: challenge.userId },
      select: { id: true, email: true, nombre: true },
    });
    const code = generateEmailOtpCode();
    const expiresAt = resolveEmailOtpExpiry();

    const smtpStatus = await getSmtpOperationalStatus();
    if (!smtpStatus.available) {
      return reply.code(503).send({ message: smtpStatus.errorMessage ?? 'SMTP no está disponible para reenviar códigos 2FA.' });
    }

    await prisma.authChallenge.update({
      where: { id: challenge.id },
      data: {
        codeHash: hashOpaqueToken(code),
        expiresAt,
      },
    });

    await sendMail({
      to: user.email,
      subject: 'Nuevo código de acceso de dos pasos',
      text: [`Hola ${user.nombre},`, '', `Tu nuevo código es: ${code}`, 'Vence en 10 minutos.'].join('\n'),
      html: `<p>Hola ${user.nombre},</p><p>Tu nuevo código es <strong>${code}</strong>.</p><p>Vence en 10 minutos.</p>`,
    });

    return {
      resent: true,
      expiresAt: expiresAt.toISOString(),
      maskedEmail: maskEmail(user.email),
    };
  });

  app.delete('/auth/trusted-devices/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const params = revokeTrustedDeviceSchema.parse({ deviceId: (request.params as { id?: string }).id });
    const result = await prisma.trustedDevice.updateMany({
      where: {
        id: params.deviceId,
        userId: request.authUser!.id,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    if (!result.count) {
      return reply.notFound('No encontramos el dispositivo confiable indicado.');
    }

    const metadata = extractRequestMetadata(request);
    await recordSecurityAudit({
      actorUserId: request.authUser!.id,
      action: 'USER_TRUSTED_DEVICE_REVOKED',
      entityId: params.deviceId,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
    });

    return {
      revoked: true,
      security: await buildSecurityStatus(request.authUser!.id),
    };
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

  app.post('/auth/access/setup/complete', async (request, reply) => {
    const input = accessSetupCompleteSchema.parse(request.body);
    const tokenHash = crypto.createHash('sha256').update(input.token).digest('hex');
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
      return reply.badRequest('El enlace de activacion no es valido. Solicita uno nuevo.');
    }

    if (!user.emailVerificationExpiresAt || user.emailVerificationExpiresAt.getTime() < Date.now()) {
      return reply.badRequest('El enlace de activacion vencio. Solicita uno nuevo.');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);

    await prisma.usuario.update({
      where: { id: user.id },
      data: {
        passwordHash,
        emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
        emailVerificationHash: null,
        emailVerificationExpiresAt: null,
      },
    });

    return {
      completed: true,
      emailVerified: true,
    };
  });

  app.get('/auth/professional-invitations/preview', async (request, reply) => {
    const query = professionalInvitationPreviewQuerySchema.parse(request.query);

    let authenticatedUserId: string | null = null;
    if (request.headers.authorization) {
      try {
        const payload = await request.jwtVerify<JwtPayload>();
        authenticatedUserId = payload.sub;
      } catch {
        authenticatedUserId = null;
      }
    }

    try {
      const preview = await prisma.$transaction((tx) => previewBarberInvitation(tx, {
        token: query.token,
        authenticatedUserId,
      }));

      return {
        invitation: preview,
      };
    } catch (error) {
      if (isProfessionalInvitationError(error)) {
        if (error.name === 'BarberInvitationInvalidError' || error.name === 'BarberInvitationExpiredError') {
          return reply.badRequest(error.message);
        }

        return reply.conflict(error.message);
      }

      throw error;
    }
  });

  app.post('/auth/professional-invitations/accept', async (request, reply) => {
    const input = acceptProfessionalInvitationSchema.parse(request.body);

    let authenticatedUserId: string | null = null;
    if (request.headers.authorization) {
      try {
        const payload = await request.jwtVerify<JwtPayload>();
        authenticatedUserId = payload.sub;
      } catch {
        return reply.unauthorized('Sesión inválida');
      }
    }

    try {
      const result = await prisma.$transaction((tx) => acceptBarberInvitation(tx, {
        token: input.token,
        authenticatedUserId,
        name: input.name ?? null,
        password: input.password ?? null,
      }));

      const user = await findUserForAuth({ id: result.userId });
      if (!user) {
        throw new Error('No pudimos reconstruir la sesión del profesional aceptado.');
      }

      const visibleBarberias = await loadVisibleBarberiasForUser(user);
      const session = await serializeSession(
        app,
        user,
        result.invitation.barberiaId,
        result.invitation.sucursalId ?? undefined,
        visibleBarberias,
      );

      return {
        accepted: true,
        userCreated: result.userCreated,
        userId: result.userId,
        barberId: result.invitation.barberId,
        barberiaId: result.invitation.barberiaId,
        ...session,
      };
    } catch (error) {
      if (isProfessionalInvitationError(error)) {
        if (error.name === 'BarberInvitationInvalidError' || error.name === 'BarberInvitationExpiredError') {
          return reply.badRequest(error.message);
        }

        return reply.conflict(error.message);
      }

      throw error;
    }
  });
}
