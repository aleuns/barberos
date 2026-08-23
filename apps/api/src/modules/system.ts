import { statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { FastifyInstance } from 'fastify';
import { accountPlanSchema, accountPlanToPaidPlanId, buildMarketingLandingPath, countryCodeSchema, getBillingCurrencyForCountry, isBillingCountryActiveInWeb, landingAssistantPlatformConfigSchema, landingAssistantVisualStateSchema, normalizeMarketingCampaignCode, paymentProviderSchema, resolveServicePreset, systemAccountRealPlanChangeSchema } from '@barberos/shared';
import { AccountPlan, AccountSubscriptionStatus, AlertSeverity, BackupRunStatus, BenefitCodeScope, BenefitCodeStatus, CommunicationWebhookProcessingStatus, MarketingCampaignStatus, MarketingCityDiscoveryStatus, MarketingCityOutreachStatus, MarketingDiscoveryRunMode, MarketingDiscoveryRunStatus, MarketingOutreachChannel, MarketingProspectSource, MarketingProspectStatus, PlatformRole, Prisma, SpecialtyStatus, SystemAlertStatus, SystemStatus, UserRole, WhatsAppChannelOwnerType, WhatsAppChannelUseCase } from '@prisma/client';
import { z } from 'zod';
import { resolveAccountEntitlements } from '../lib/account';
import { buildAccessDecision } from '../lib/account-access';
import { buildSystemBackupSummary, type BackupTrafficLight } from '../lib/backups';
import { env, envDiagnostics } from '../lib/env';
import { createMercadoPagoRecurringSubscription, summarizeMercadoPagoPreapproval, summarizeMercadoPagoUser } from '../lib/payments';
import { prisma } from '../lib/prisma';
import { publicUploadPath, removeUpload, systemLandingAssistantUploadsRoot } from '../lib/uploads';
import { findUserForAuth, serializeSession } from './auth';
import { requireAuth } from '../middlewares/auth';
import { requireSuperadmin } from '../middlewares/platform';
import { containsMercadoPagoPlaceholderValue, getMaskedMercadoPagoRuntimeConfig, importMercadoPagoConfigFromEnv, mercadoPagoSecretKeys, mercadoPagoSettingKeys, resolveMercadoPagoRuntimeConfig, storeMercadoPagoLastError, validateMercadoPagoConnection } from '../services/mercadopago-config.service';
import { importPlanPricesFromEnv, listPlanCatalog, recordSubscriptionEvent, resolvePlanCommercialSnapshot } from '../services/plan-catalog.service';
import { attachRebillPlanConfig, setRebillPlanConfig, syncRebillPlan } from '../services/rebill-plan-config.service';
import { containsRebillPlaceholderValue, getMaskedRebillRuntimeConfig, importRebillConfigFromEnv, isValidRebillApiBaseUrl, isValidRebillCheckoutBaseUrl, rebillSecretKeys, rebillSettingKeys, resolveRebillRuntimeConfig, storeRebillLastError, validateRebillConnection } from '../services/rebill-config.service';
import { getRebillPlanConfig } from '../services/rebill-plan-config.service';
import { secretService } from '../services/secret.service';
import { getMaskedSmtpRuntimeConfig, importSmtpConfigFromEnv, smtpSecretKeys, smtpSettingKeys, storeSmtpLastError, testSmtpDelivery } from '../services/smtp-config.service';
import { getMaskedWhatsAppRuntimeConfig, importWhatsAppConfigFromEnv, storeWhatsAppLastError, validateWhatsAppConnection, whatsappSecretKeys, whatsappSettingKeys } from '../services/whatsapp-config.service';
import { createWahaChannel, getPlatformWhatsAppCloudApiChecklist, getPlatformWhatsAppOperationalDiagnostic, getSystemWhatsAppChannelDetail, getSystemWhatsAppChannelDiagnostic, importPlatformWhatsAppChannelFromLegacyConfig, listSystemWhatsAppChannels, toMaskedWhatsAppChannel } from '../services/whatsapp-channel.service';
import { getWahaSessionQr, getWahaSessionState, startWahaSession, stopWahaSession } from '../services/waha-session.service';
import { runAppointmentReminder24hSweep } from '../services/appointment-whatsapp-notifications.service';
import { getConversationEngineStatus, getConversationThreadMessages, getConversationThreadResolutionCandidates, listConversationThreads, resolveConversationThreadManually, sendConversationTextMessage } from '../services/conversation-engine.service';
import { claimDevOpsJob, getDevOpsDeployApproval, getNextDevOpsJobForWorker, recordDevOpsJobEvent, recordDevOpsWorkerHeartbeat, reportDevOpsDeploy, reportDevOpsJobExecution, validateDevOpsWorkerToken } from '../services/devops.service';
import {
  buildSubscriptionProviderSelectionContext,
  defaultSubscriptionProviderPolicy,
  getAccountSubscriptionProviderOverride,
  getSubscriptionProviderPolicy,
  resolveSubscriptionProviderDecisionForAccount,
  resolveSubscriptionProviderForAccount,
  resolveSubscriptionProviderSelection,
  setAccountSubscriptionProviderOverride,
  subscriptionProviderPolicySettingKey,
  updateSubscriptionProviderPolicy,
  type SubscriptionProviderSelectionReason,
} from '../services/subscription-provider-selection.service';
import { getPlatformAccountsSummary, getPlatformBarbershopsPerformance, getPlatformDashboardSummary, getPlatformReferralsSummary, getPlatformRevenueMonthly, getPlatformRisksSummary, getPlatformSubscriptionsSummary, resolvePlatformDashboardDefaultMonths } from '../services/platform-dashboard.service';
import { recordAccountSubscriptionChange } from '../services/account-subscription.service';
import { importArgentinaGeoMarket } from '../services/geo-import-argentina.service';
import { bootstrapPreviewGeoMarket, isGeoMarketStorageUnavailable, listGeoCities, listGeoProvinces } from '../services/geo-market.service';
import { listMarketingDiscoveryRuns, listMarketingOutreachQueueItems, runMarketingDiscovery, updateMarketingOutreachQueueItem } from '../services/marketing-discovery.service';
import { createMarketingMessageTemplate, listMarketingMessageTemplates, normalizeMarketingMessageTemplateCode, updateMarketingMessageTemplate, validateMarketingTemplateVariables } from '../services/marketing-message-template.service';
import { listRenderedMarketingOutreachQueueItems } from '../services/marketing-outreach-render.service';
import { createSpecialty, createSpecialtyArea, getSpecialtyById, listSpecialties, listSpecialtyAreas, updateSpecialty, updateSpecialtyArea } from '../services/specialty.service';
import { systemSettingsService } from '../services/system-settings.service';
import { getSystemVersionSnapshot } from '../services/system-version.service';
import { applyBenefitCodeToAccount, getEffectiveBenefitCodeStatus, isBenefitCodeApplicableNow, normalizeBenefitCode, validateBenefitCodeFormat, type BenefitCodeValidationError } from '../services/benefit-codes.service';
import { getLandingAssistantPlatformConfig, updateLandingAssistantPlatformConfig } from '../services/landing-assistant-config.service';

const updatePlanCatalogSchema = z.object({
  name: z.string().trim().min(2).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  active: z.boolean().optional(),
  publiclyAvailable: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  maxBranches: z.number().int().nullable().optional(),
  maxBarbers: z.number().int().nullable().optional(),
  maxUsers: z.number().int().nullable().optional(),
  amount: z.number().int().nonnegative().optional(),
  monthlyAmount: z.number().int().nonnegative().optional(),
  annualAmount: z.number().int().nonnegative().optional(),
  currency: z.string().trim().min(3).max(3).optional(),
  featuresJson: z.unknown().optional(),
  rebill: z.object({
    monthly: z.object({
      enabled: z.boolean(),
      remotePlanIdSandbox: z.string().trim().min(1).nullable(),
      remotePlanIdProduction: z.string().trim().min(1).nullable(),
      syncStatus: z.enum(['NOT_SYNCED', 'SYNCED', 'ERROR']),
      lastSyncedAt: z.string().nullable(),
      lastError: z.string().nullable(),
      currencies: z.array(z.object({
        currency: z.enum(['ARS', 'BRL', 'CLP', 'COP', 'MXN', 'PEN']),
        amount: z.number().nonnegative(),
        enabled: z.boolean(),
        isDefault: z.boolean(),
      })),
    }),
    annual: z.object({
      enabled: z.boolean(),
      remotePlanIdSandbox: z.string().trim().min(1).nullable(),
      remotePlanIdProduction: z.string().trim().min(1).nullable(),
      syncStatus: z.enum(['NOT_SYNCED', 'SYNCED', 'ERROR']),
      lastSyncedAt: z.string().nullable(),
      lastError: z.string().nullable(),
      currencies: z.array(z.object({
        currency: z.enum(['ARS', 'BRL', 'CLP', 'COP', 'MXN', 'PEN']),
        amount: z.number().nonnegative(),
        enabled: z.boolean(),
        isDefault: z.boolean(),
      })),
    }),
  }).optional(),
});

const appointmentReminder24hRunSchema = z.object({
  now: z.string().datetime().optional(),
  limit: z.number().int().min(1).max(500).optional(),
});

const landingAssistantAssetParamsSchema = z.object({
  state: landingAssistantVisualStateSchema,
});

const allowedLandingAssistantAssetTypes = new Set([
  'image/gif',
  'image/webp',
  'image/png',
  'image/jpeg',
]);

function getLandingAssistantAssetExtension(mimeType: string) {
  switch (mimeType) {
    case 'image/gif':
      return 'gif';
    case 'image/webp':
      return 'webp';
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    default:
      return null;
  }
}

const importPlanEnvSchema = z.object({
  replaceExisting: z.boolean().default(false),
});

const restoreAccountSchema = z.object({
  targetPlan: accountPlanSchema.optional(),
  restoreSubscription: z.boolean().default(false),
});

const updateAccountRealPlanSchema = z.object({
  targetPlan: accountPlanSchema,
  reason: z.string().trim().min(3, 'Indicá un motivo breve para cambiar el plan real.').max(500),
  revokeActiveOverlay: z.boolean().default(false),
});

const deactivateAccountSchema = z.object({
  reason: z.string().trim().min(3, 'Indicá un motivo breve para desactivar la cuenta.').max(500),
});

const softDeleteAccountSchema = z.object({
  reason: z.string().trim().min(3, 'Indicá un motivo breve para eliminar la cuenta.').max(500),
});

const updateMercadoPagoConfigSchema = z.object({
  environment: z.enum(['sandbox', 'production']).optional(),
  sellerUserId: z.string().trim().min(1).nullable().optional(),
  backUrl: z.string().trim().url().nullable().optional(),
  notificationUrl: z.string().trim().url().nullable().optional(),
  successUrl: z.string().trim().url().nullable().optional(),
  failureUrl: z.string().trim().url().nullable().optional(),
  pendingUrl: z.string().trim().url().nullable().optional(),
  enabledCountries: z.array(z.string().trim().min(2)).optional(),
  accessToken: z.string().trim().min(1).nullable().optional(),
  publicKey: z.string().trim().min(1).nullable().optional(),
  clientSecret: z.string().trim().min(1).nullable().optional(),
  webhookSecret: z.string().trim().min(1).nullable().optional(),
});

const updateRebillConfigSchema = z.object({
  enabled: z.boolean().optional(),
  environment: z.enum(['sandbox', 'production']).optional(),
  apiBaseUrl: z.string().trim().url().nullable().optional(),
  checkoutBaseUrl: z.string().trim().url().nullable().optional(),
  webhookUrl: z.string().trim().url().nullable().optional(),
  allowPlanSync: z.boolean().optional(),
  secretKey: z.string().trim().min(1).nullable().optional(),
  publicKey: z.string().trim().min(1).nullable().optional(),
  webhookSecret: z.string().trim().min(1).nullable().optional(),
});

const systemMercadoPagoTestSubscriptionSchema = z.object({
  payerEmail: z.string().trim().email(),
  plan: accountPlanSchema,
  businessName: z.string().trim().min(2).max(120),
  countryCode: z.string().trim().min(2).max(2).default('AR'),
});

const importMercadoPagoEnvSchema = z.object({
  replaceExisting: z.boolean().default(false),
});

const importRebillEnvSchema = z.object({
  replaceExisting: z.boolean().default(false),
});

const syncRebillPlanSchema = z.object({
  billingCycle: z.enum(['monthly', 'annual']),
});

const updateSmtpConfigSchema = z.object({
  host: z.string().trim().min(1).nullable().optional(),
  port: z.coerce.number().int().positive().max(65535).nullable().optional(),
  secure: z.boolean().nullable().optional(),
  from: z.string().trim().min(3).nullable().optional(),
  replyTo: z.string().trim().email().nullable().optional(),
  user: z.string().trim().min(1).nullable().optional(),
  pass: z.string().trim().min(1).nullable().optional(),
});

const importSmtpEnvSchema = z.object({
  replaceExisting: z.boolean().default(false),
});

const smtpTestSendSchema = z.object({
  to: z.string().trim().email(),
});

const updateWhatsAppConfigSchema = z.object({
  provider: z.enum(['META_CLOUD']).optional(),
  enabled: z.boolean().optional(),
  capabilities: z.object({
    professionalInvitations: z.object({
      whatsappEnabled: z.boolean().optional(),
      emailEnabled: z.boolean().optional(),
      defaultChannelMode: z.enum(['EMAIL', 'WHATSAPP', 'EMAIL_WHATSAPP']).optional(),
    }).optional(),
  }).optional(),
  phoneNumberId: z.string().trim().min(1).nullable().optional(),
  businessAccountId: z.string().trim().min(1).nullable().optional(),
  webhookUrl: z.string().trim().url().nullable().optional(),
  accessToken: z.string().trim().min(1).nullable().optional(),
  verifyToken: z.string().trim().min(1).nullable().optional(),
  appSecret: z.string().trim().min(1).nullable().optional(),
});

const importWhatsAppEnvSchema = z.object({
  replaceExisting: z.boolean().default(false),
});

const updateLandingAssistantPlatformConfigSchema = landingAssistantPlatformConfigSchema;

const whatsappTestSchema = z.object({
  mode: z.enum(['connection', 'message']).default('connection'),
  to: z.string().trim().min(6).optional(),
  message: z.string().trim().min(1).max(1000).optional(),
});

const subscriptionProviderPolicyUpdateSchema = z.object({
  policy: z.record(countryCodeSchema, paymentProviderSchema),
});

const subscriptionProviderOverrideUpdateSchema = z.object({
  provider: paymentProviderSchema.nullable(),
});

const subscriptionProviderSelectionPreviewSchema = z.object({
  accountId: z.string().trim().min(1).optional(),
  countryCode: countryCodeSchema,
  plan: accountPlanSchema,
  billingCycle: z.enum(['monthly', 'annual']),
});

const platformRevenueMonthlyQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(24).optional(),
});

const platformPerformanceQuerySchema = z.object({
  from: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const booleanQueryParamSchema = z.union([z.boolean(), z.enum(['true', 'false'])]).transform((value) => {
  if (typeof value === 'boolean') {
    return value;
  }

  return value === 'true';
});

const conversationThreadsQuerySchema = z.object({
  search: z.string().trim().min(1).optional(),
  resolutionStatus: z.enum(['RESOLVED', 'AMBIGUOUS', 'UNRESOLVED']).optional(),
  participantKind: z.enum(['CLIENTE', 'PROFESIONAL', 'OWNER', 'ADMINISTRATOR', 'DEVOPS', 'UNKNOWN']).optional(),
  channel: z.enum(['WHATSAPP']).optional(),
  onlyPending: booleanQueryParamSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const conversationThreadMessagesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

const whatsappEventsQuerySchema = z.object({
  eventType: z.string().trim().min(1).optional(),
  provider: z.string().trim().min(1).optional(),
  processingStatus: z.nativeEnum(CommunicationWebhookProcessingStatus).optional(),
  phoneNumberId: z.string().trim().min(1).optional(),
  externalContactId: z.string().trim().min(1).optional(),
  from: z.string().trim().datetime().optional(),
  to: z.string().trim().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const conversationThreadParamsSchema = z.object({
  threadId: z.string().trim().min(1),
});

const whatsappChannelParamsSchema = z.object({
  channelId: z.string().trim().min(1),
});

const createWahaChannelSchema = z.object({
  wahaSessionId: z.string().trim().min(1, 'El wahaSessionId es obligatorio.'),
  ownerType: z.nativeEnum(WhatsAppChannelOwnerType).optional(),
  useCase: z.nativeEnum(WhatsAppChannelUseCase).optional(),
  accountId: z.string().trim().min(1).nullable().optional(),
  barberiaId: z.string().trim().min(1).nullable().optional(),
  displayPhoneNumber: z.string().trim().min(1).nullable().optional(),
});

const resolveConversationThreadSchema = z.object({
  clear: z.boolean().optional(),
  actorKind: z.enum(['CLIENTE', 'PROFESIONAL', 'OWNER', 'ADMINISTRATOR', 'DEVOPS', 'UNKNOWN']).nullable().optional(),
  participantUserId: z.string().trim().min(1).nullable().optional(),
  clienteId: z.string().trim().min(1).nullable().optional(),
  barberoId: z.string().trim().min(1).nullable().optional(),
  cuentaId: z.string().trim().min(1).nullable().optional(),
  barberiaId: z.string().trim().min(1).nullable().optional(),
  sucursalId: z.string().trim().min(1).nullable().optional(),
  resolutionSource: z.string().trim().min(3).max(100).nullable().optional(),
});

const devOpsWorkerParamsSchema = z.object({
  slug: z.string().trim().min(1),
});

const devOpsJobParamsSchema = z.object({
  id: z.string().trim().min(1),
});

const devOpsWorkerHeartbeatSchema = z.object({
  machineName: z.string().trim().min(1).optional(),
  repoPath: z.string().trim().min(1).optional(),
  capabilitiesJson: z.unknown().optional(),
  canDeploy: z.boolean().optional(),
});

const devOpsJobEventSchema = z.object({
  type: z.enum(['CREATED', 'CLAIMED', 'STATUS_NOTE', 'COPILOT_STARTED', 'COPILOT_FINISHED', 'GUARDRAIL_BLOCKED', 'VALIDATION_RECORDED', 'REPORT_RECEIVED', 'CANCELLED', 'DEPLOY_APPROVAL_REQUESTED', 'DEPLOY_STARTED', 'DEPLOY_FINISHED', 'SYSTEM']),
  message: z.string().trim().min(1).max(1000),
  metadataJson: z.unknown().optional(),
});

const devOpsJobReportSchema = z.object({
  status: z.enum(['PENDING', 'CLAIMED', 'RUNNING_COPILOT', 'CHANGES_READY', 'BLOCKED_SENSITIVE_CHANGE', 'VALIDATING', 'VALIDATION_FAILED', 'READY_FOR_REVIEW', 'DEPLOY_APPROVAL_PENDING', 'DEPLOYING', 'DEPLOYED', 'FAILED', 'FAILED_DIRTY_REPO', 'FAILED_DEPLOY_NOT_CONFIGURED', 'CANCELLED']),
  branchName: z.string().trim().min(1).nullable().optional(),
  stdoutSnippet: z.string().trim().min(1).nullable().optional(),
  stderrSnippet: z.string().trim().min(1).nullable().optional(),
  exitCode: z.number().int().nullable().optional(),
  changedFilesJson: z.unknown().optional(),
  diffStat: z.string().trim().min(1).nullable().optional(),
  validationJson: z.unknown().optional(),
});

const devOpsDeployReportSchema = z.object({
  status: z.enum(['DEPLOYING', 'DEPLOYED', 'FAILED', 'FAILED_DEPLOY_NOT_CONFIGURED']),
  stdoutSnippet: z.string().trim().min(1).nullable().optional(),
  stderrSnippet: z.string().trim().min(1).nullable().optional(),
  exitCode: z.number().int().nullable().optional(),
  validationJson: z.unknown().optional(),
});

const systemUsersQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
  platformRole: z.nativeEnum(PlatformRole).optional(),
  role: z.nativeEnum(UserRole).optional(),
  active: booleanQueryParamSchema.optional(),
  accountId: z.string().trim().min(1).optional(),
  barberiaId: z.string().trim().min(1).optional(),
  plan: z.nativeEnum(AccountPlan).optional(),
  hasBarberProfile: booleanQueryParamSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

const systemUserStatusUpdateSchema = z.object({
  active: z.boolean(),
});

type SystemUsersQuery = z.infer<typeof systemUsersQuerySchema>;

type SystemUserMembershipRecord = {
  id: string;
  active: boolean;
  role: UserRole;
  barberiaId: string;
  barberiaName: string;
  accountId: string | null;
  accountPlan: AccountPlan | null;
  barberProfile: {
    id: string;
    name: string;
  } | null;
};

type SystemUserRecord = {
  id: string;
  name: string;
  email: string;
  platformRole: PlatformRole;
  active: boolean;
  memberships: SystemUserMembershipRecord[];
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
};

const benefitOverlayAccessStatusSchema = z.enum(['TRIAL', 'ACTIVE', 'GRACE_PERIOD']);

const benefitTemplateCreateSchema = z.object({
  code: z.string().trim().min(2).max(80),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  accessStatus: benefitOverlayAccessStatusSchema.default('ACTIVE'),
  effectivePlan: accountPlanSchema.nullable().optional(),
  allowsPermanent: z.boolean().default(false),
  defaultDurationDays: z.number().int().min(1).max(3650).nullable().optional(),
  active: z.boolean().default(true),
});

const benefitTemplateUpdateSchema = benefitTemplateCreateSchema.partial().refine((value) => Object.keys(value).length > 0, {
  message: 'Debés enviar al menos un cambio.',
});

const benefitAssignmentsQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
  accountId: z.string().trim().min(1).optional(),
  templateId: z.string().trim().min(1).optional(),
  status: z.enum(['ALL', 'ACTIVE', 'REVOKED', 'EXPIRED']).default('ACTIVE'),
});

const benefitAssignmentCreateSchema = z.object({
  templateId: z.string().trim().min(1),
  accountId: z.string().trim().min(1),
  reason: z.string().trim().min(3).max(1000),
  note: z.string().trim().max(1000).nullable().optional(),
  startsAt: z.string().trim().datetime().optional(),
  endsAt: z.string().trim().datetime().nullable().optional(),
  durationDays: z.number().int().min(1).max(3650).nullable().optional(),
  permanent: z.boolean().default(false),
});

const benefitAssignmentRevokeSchema = z.object({
  reason: z.string().trim().min(3).max(1000),
});

const benefitAccountsSearchQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
});

const benefitCodesQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
  templateId: z.string().trim().min(1).optional(),
  status: z.nativeEnum(BenefitCodeStatus).optional(),
  scope: z.nativeEnum(BenefitCodeScope).optional(),
});

const benefitCodeCreateSchema = z.object({
  code: z.string().trim().min(1).max(40),
  benefitTemplateId: z.string().trim().min(1),
  scope: z.nativeEnum(BenefitCodeScope).default(BenefitCodeScope.SUPERADMIN),
  status: z.nativeEnum(BenefitCodeStatus).default(BenefitCodeStatus.ACTIVE),
  maxUses: z.number().int().min(1).max(1000000).nullable().optional(),
  startsAt: z.string().trim().datetime().nullable().optional(),
  expiresAt: z.string().trim().datetime().nullable().optional(),
  reason: z.string().trim().min(3).max(1000).nullable().optional(),
  metadataJson: z.unknown().nullable().optional(),
});

const benefitCodeUpdateSchema = benefitCodeCreateSchema.partial().refine((value) => Object.keys(value).length > 0, {
  message: 'Debés enviar al menos un cambio.',
});

const benefitCodeStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'REVOKED']),
});

const benefitCodeApplySchema = z.object({
  accountId: z.string().trim().min(1),
  reason: z.string().trim().min(3).max(1000),
  source: z.string().trim().min(2).max(120).default('SYSTEM_SUPERADMIN_MANUAL'),
});

const benefitCodeApplyByCodeSchema = benefitCodeApplySchema.extend({
  code: z.string().trim().min(1).max(40),
});

const specialtyAreaParamsSchema = z.object({
  id: z.string().trim().min(1),
});

const specialtyAreaCreateSchema = z.object({
  slug: z.string().trim().min(1),
  name: z.string().trim().min(1),
  description: z.string().trim().max(1000).nullable().optional(),
  status: z.nativeEnum(SpecialtyStatus).default(SpecialtyStatus.ACTIVE),
  displayOrder: z.number().int().optional(),
});

const specialtyAreaUpdateSchema = specialtyAreaCreateSchema.partial().refine((value) => Object.keys(value).length > 0, {
  message: 'Debés enviar al menos un cambio.',
});

const specialtyParamsSchema = z.object({
  id: z.string().trim().min(1),
});

const specialtyQuerySchema = z.object({
  areaId: z.string().trim().min(1).optional(),
  status: z.nativeEnum(SpecialtyStatus).optional(),
  q: z.string().trim().min(1).optional(),
  search: z.string().trim().min(1).optional(),
  incomplete: booleanQueryParamSchema.optional(),
});

const specialtyJsonFieldSchema: z.ZodType<Prisma.InputJsonValue> = z.custom<Prisma.InputJsonValue>((value) => {
  if (Array.isArray(value)) {
    return true;
  }

  return Boolean(value) && typeof value === 'object';
}, {
  message: 'Debés enviar un array u objeto JSON válido.',
});

const specialtyCreateSchema = z.object({
  areaId: z.string().trim().min(1),
  slug: z.string().trim().min(1),
  name: z.string().trim().min(1),
  pluralName: z.string().trim().max(200).nullable().optional(),
  aliasesJson: specialtyJsonFieldSchema.nullable().optional(),
  status: z.nativeEnum(SpecialtyStatus).default(SpecialtyStatus.ACTIVE),
  displayOrder: z.number().int().optional(),
  recommendedPlan: accountPlanSchema.nullable().optional(),
  benefitCode: z.string().trim().max(80).nullable().optional(),
  campaignCode: z.string().trim().max(120).nullable().optional(),
  seoTitle: z.string().trim().max(200).nullable().optional(),
  seoDescription: z.string().trim().max(300).nullable().optional(),
  heroTitle: z.string().trim().max(200).nullable().optional(),
  heroSubtitle: z.string().trim().max(300).nullable().optional(),
  positioning: z.string().trim().max(400).nullable().optional(),
  painPointsJson: specialtyJsonFieldSchema.nullable().optional(),
  adaptedFeaturesJson: specialtyJsonFieldSchema.nullable().optional(),
  exampleServicesJson: specialtyJsonFieldSchema.nullable().optional(),
  serviceCategoriesJson: specialtyJsonFieldSchema.nullable().optional(),
  faqJson: specialtyJsonFieldSchema.nullable().optional(),
  canonicalPath: z.string().trim().max(300).nullable().optional(),
  sitemapPriority: z.number().min(0).max(1).nullable().optional(),
  sitemapChangefreq: z.string().trim().max(40).nullable().optional(),
  primaryCtaLabel: z.string().trim().max(120).nullable().optional(),
  secondaryCtaLabel: z.string().trim().max(120).nullable().optional(),
});

const specialtyUpdateSchema = specialtyCreateSchema.partial().extend({
  areaId: z.string().trim().min(1),
}).refine((value) => Object.keys(value).length > 0, {
  message: 'Debés enviar al menos un cambio.',
});

const marketingCampaignQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
  status: z.nativeEnum(MarketingCampaignStatus).optional(),
});

const marketingCampaignCreateSchema = z.object({
  code: z.string().trim().min(2).max(80),
  name: z.string().trim().min(2).max(140),
  description: z.string().trim().max(1000).nullable().optional(),
  status: z.nativeEnum(MarketingCampaignStatus).default(MarketingCampaignStatus.DRAFT),
  channel: z.string().trim().max(80).nullable().optional(),
  utmSource: z.string().trim().max(120).nullable().optional(),
  utmMedium: z.string().trim().max(120).nullable().optional(),
  landingPath: z.string().trim().max(300).nullable().optional(),
  defaultBenefitCodeId: z.string().trim().min(1).nullable().optional(),
  startsAt: z.string().trim().datetime().nullable().optional(),
  endsAt: z.string().trim().datetime().nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

const marketingCampaignUpdateSchema = marketingCampaignCreateSchema.partial().refine((value) => Object.keys(value).length > 0, {
  message: 'Debés enviar al menos un cambio.',
});

const marketingProspectQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
  search: z.string().trim().min(1).optional(),
  status: z.nativeEnum(MarketingProspectStatus).optional(),
  campaignId: z.string().trim().min(1).optional(),
  source: z.nativeEnum(MarketingProspectSource).optional(),
  geoCityId: z.string().trim().min(1).optional(),
  city: z.string().trim().min(1).optional(),
  province: z.string().trim().min(1).optional(),
  businessType: z.string().trim().min(1).optional(),
  hasContact: z.coerce.boolean().optional(),
});

const marketingProspectCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(160),
  businessName: z.string().trim().max(160).nullable().optional(),
  businessType: z.string().trim().max(120).nullable().optional(),
  instagram: z.string().trim().max(160).nullable().optional(),
  website: z.string().trim().max(240).nullable().optional(),
  facebookUrl: z.string().trim().max(240).nullable().optional(),
  tiktokUrl: z.string().trim().max(240).nullable().optional(),
  city: z.string().trim().max(120).nullable().optional(),
  province: z.string().trim().max(120).nullable().optional(),
  country: z.string().trim().max(120).nullable().optional(),
  whatsapp: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  presentation: z.string().trim().max(4000).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  campaignId: z.string().trim().min(1).nullable().optional(),
  source: z.nativeEnum(MarketingProspectSource).default(MarketingProspectSource.MANUAL),
  status: z.nativeEnum(MarketingProspectStatus).default(MarketingProspectStatus.NEW),
});

const marketingProspectUpdateSchema = marketingProspectCreateSchema.partial().extend({
  convertedAccountId: z.string().trim().min(1).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, {
  message: 'Debés enviar al menos un cambio.',
});

const marketingGeoCitiesQuerySchema = z.object({
  provinceId: z.string().trim().min(1).optional(),
  eligibleOnly: z.coerce.boolean().optional(),
  discoveryStatus: z.nativeEnum(MarketingCityDiscoveryStatus).optional(),
  outreachStatus: z.nativeEnum(MarketingCityOutreachStatus).optional(),
  search: z.string().trim().min(1).optional(),
});

const marketingGeoPreviewBootstrapSchema = z.object({
  resetOperationalStatuses: z.boolean().default(false),
});

const marketingGeoArgentinaImportSchema = z.object({
  dryRun: z.boolean().default(true),
  minPopulation: z.number().int().nonnegative().default(10_000),
  resetOperationalStatuses: z.boolean().default(false),
  sampleSize: z.number().int().min(1).max(100).default(15),
});

const marketingDiscoveryRunsQuerySchema = z.object({
  cityId: z.string().trim().min(1).optional(),
  status: z.nativeEnum(MarketingDiscoveryRunStatus).optional(),
  mode: z.nativeEnum(MarketingDiscoveryRunMode).optional(),
});

const marketingOutreachQueueQuerySchema = z.object({
  cityId: z.string().trim().min(1).optional(),
  campaignId: z.string().trim().min(1).optional(),
  discoveryRunId: z.string().trim().min(1).optional(),
  status: z.enum(['PENDING', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED', 'CANCELLED']).optional(),
  channel: z.enum(['WHATSAPP', 'PHONE', 'INSTAGRAM', 'EMAIL']).optional(),
  search: z.string().trim().min(1).optional(),
});

const marketingOutreachQueueStatusUpdateSchema = z.object({
  status: z.enum(['PENDING', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED', 'CANCELLED']),
  errorMessage: z.string().trim().max(1000).nullable().optional(),
});

const marketingMessageTemplateCreateSchema = z.object({
  code: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(160),
  channel: z.nativeEnum(MarketingOutreachChannel),
  active: z.boolean().default(true),
  isDefault: z.boolean().default(false),
  subjectTemplate: z.string().trim().max(200).nullable().optional(),
  bodyTemplate: z.string().trim().min(1).max(4000),
  notes: z.string().trim().max(1000).nullable().optional(),
});

const marketingMessageTemplateUpdateSchema = marketingMessageTemplateCreateSchema.partial().refine((value) => Object.keys(value).length > 0, {
  message: 'Debés enviar al menos un cambio.',
});

const marketingDiscoveryRunCreateSchema = z.object({
  campaignId: z.string().trim().min(1).nullable().optional(),
  benefitCodeId: z.string().trim().min(1).nullable().optional(),
  messageTemplateId: z.string().trim().min(1).nullable().optional(),
  messageTemplateIdsByChannel: z.object({
    WHATSAPP: z.string().trim().min(1).nullable().optional(),
    PHONE: z.string().trim().min(1).nullable().optional(),
    INSTAGRAM: z.string().trim().min(1).nullable().optional(),
    EMAIL: z.string().trim().min(1).nullable().optional(),
  }).partial().optional(),
  createOutreachQueue: z.boolean().default(false),
  force: z.boolean().default(false),
  reason: z.string().trim().min(3).max(1000).nullable().optional(),
});

type BenefitAssignmentListStatus = z.infer<typeof benefitAssignmentsQuerySchema>['status'];

type BenefitActorSummary = {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
};

function normalizeBenefitTemplateCode(value: string) {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + (days * 24 * 60 * 60 * 1000));
}

function buildMarketingCampaignSharePath(input: {
  landingPath?: string | null;
  campaignCode: string;
  defaultBenefitCode?: {
    code: string;
    template?: { effectivePlan: AccountPlan | null } | null;
  } | null;
  utmSource?: string | null;
  utmMedium?: string | null;
}) {
  return buildMarketingLandingPath({
    landingPath: input.landingPath,
    benefitCode: input.defaultBenefitCode?.code ?? undefined,
    campaignCode: input.campaignCode,
    utmSource: input.utmSource,
    utmMedium: normalizeMarketingUtmMedium(input.utmMedium) ?? undefined,
    utmCampaign: input.campaignCode,
  });
}

function normalizeMarketingUtmMedium(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed.toLowerCase() : null;
}

function getEffectiveBenefitLifecycleStatus(input: {
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  startsAt?: Date | null;
  endsAt?: Date | null;
  permanent?: boolean | null;
}, now = new Date()) {
  if (input.status !== 'ACTIVE') {
    return input.status;
  }

  if (input.startsAt && now < input.startsAt) {
    return 'ACTIVE' as const;
  }

  if (!input.permanent && (!input.endsAt || now > input.endsAt)) {
    return 'EXPIRED' as const;
  }

  return 'ACTIVE' as const;
}

function isApplicableBenefitWindow(input: {
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  startsAt?: Date | null;
  endsAt?: Date | null;
  permanent?: boolean | null;
}, now = new Date()) {
  if (input.status !== 'ACTIVE') {
    return false;
  }

  if (input.startsAt && now < input.startsAt) {
    return false;
  }

  if (input.permanent) {
    return true;
  }

  if (!input.endsAt) {
    return false;
  }

  return now <= input.endsAt;
}

function benefitWindowsOverlap(
  current: { startsAt: Date; endsAt?: Date | null; permanent?: boolean | null },
  next: { startsAt: Date; endsAt?: Date | null; permanent?: boolean | null },
) {
  const currentEndsAt = current.permanent ? null : current.endsAt ?? null;
  const nextEndsAt = next.permanent ? null : next.endsAt ?? null;

  if (!current.permanent && !currentEndsAt) {
    return false;
  }

  if (!next.permanent && !nextEndsAt) {
    return false;
  }

  return (currentEndsAt === null || next.startsAt < currentEndsAt)
    && (nextEndsAt === null || current.startsAt < nextEndsAt);
}

async function loadBenefitActorMap(userIds: string[]) {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return new Map<string, BenefitActorSummary>();
  }

  const users = await prisma.usuario.findMany({
    where: { id: { in: uniqueIds } },
    select: {
      id: true,
      nombre: true,
      apellido: true,
      email: true,
    },
  });

  return new Map(users.map((user) => [user.id, user]));
}

async function findConflictingBenefitAssignment(accountId: string, nextWindow: { startsAt: Date; endsAt: Date | null; permanent: boolean }) {
  const assignments = await prisma.benefitAssignment.findMany({
    where: {
      accountId,
      status: 'ACTIVE',
    },
    orderBy: [
      { startsAt: 'desc' },
      { createdAt: 'desc' },
    ],
    take: 25,
    include: {
      template: true,
      accessOverlay: true,
    },
  });

  const now = new Date();
  return assignments.find((assignment) => {
    if (!assignment.accessOverlay) {
      return false;
    }

    if (!isApplicableBenefitWindow({
      status: assignment.accessOverlay.status,
      startsAt: assignment.accessOverlay.startsAt,
      endsAt: assignment.accessOverlay.endsAt,
      permanent: assignment.accessOverlay.permanent,
    }, now)) {
      return false;
    }

    return benefitWindowsOverlap({
      startsAt: assignment.accessOverlay.startsAt,
      endsAt: assignment.accessOverlay.endsAt,
      permanent: assignment.accessOverlay.permanent,
    }, nextWindow);
  }) ?? null;
}

function serializeBenefitTemplate(template: {
  id: string;
  code: string;
  name: string;
  description: string | null;
  kind: 'ACCESS_OVERLAY';
  active: boolean;
  accessStatus: AccountSubscriptionStatus;
  effectivePlan: AccountPlan | null;
  allowsPermanent: boolean;
  defaultDurationDays: number | null;
  createdAt: Date;
  updatedAt: Date;
  benefitCodes?: Array<{
    status: BenefitCodeStatus;
    startsAt: Date | null;
    expiresAt: Date | null;
  }>;
  assignments?: Array<{ id: string }>;
}, now = new Date()) {
  const activeCodesCount = (template.benefitCodes ?? []).filter((code) => {
    if (code.status !== 'ACTIVE') {
      return false;
    }

    if (code.startsAt && now < code.startsAt) {
      return false;
    }

    if (code.expiresAt && now > code.expiresAt) {
      return false;
    }

    return true;
  }).length;

  return {
    id: template.id,
    code: template.code,
    name: template.name,
    description: template.description,
    kind: template.kind,
    active: template.active,
    accessStatus: template.accessStatus,
    effectivePlan: template.effectivePlan,
    allowsPermanent: template.allowsPermanent,
    defaultDurationDays: template.defaultDurationDays,
    activeCodesCount,
    appliedAssignmentsCount: template.assignments?.length ?? 0,
    createdAt: template.createdAt.toISOString(),
    updatedAt: template.updatedAt.toISOString(),
  };
}

function serializeBenefitCode(code: {
  id: string;
  code: string;
  scope: BenefitCodeScope;
  status: BenefitCodeStatus;
  maxUses: number | null;
  usedCount: number;
  startsAt: Date | null;
  expiresAt: Date | null;
  createdByUserId: string | null;
  reason: string | null;
  metadataJson: Prisma.JsonValue | null;
  createdAt: Date;
  updatedAt: Date;
  assignedReferrer: {
    id: string;
    displayName: string;
    publicName: string | null;
    account: {
      id: string;
      businessName: string;
    } | null;
  } | null;
  template: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    kind: 'ACCESS_OVERLAY';
    active: boolean;
    accessStatus: AccountSubscriptionStatus;
    effectivePlan: AccountPlan | null;
    allowsPermanent: boolean;
    defaultDurationDays: number | null;
    createdAt: Date;
    updatedAt: Date;
  };
}, now = new Date()) {
  const effectiveStatus = getEffectiveBenefitCodeStatus({
    status: code.status,
    startsAt: code.startsAt,
    expiresAt: code.expiresAt,
  }, now);
  const remainingUses = code.maxUses === null ? null : Math.max(code.maxUses - code.usedCount, 0);

  return {
    id: code.id,
    code: code.code,
    scope: code.scope,
    status: effectiveStatus,
    storedStatus: code.status,
    maxUses: code.maxUses,
    usedCount: code.usedCount,
    remainingUses,
    startsAt: code.startsAt?.toISOString() ?? null,
    expiresAt: code.expiresAt?.toISOString() ?? null,
    createdByUserId: code.createdByUserId,
    reason: code.reason,
    metadataJson: code.metadataJson,
    assignedReferrer: code.assignedReferrer
      ? {
          id: code.assignedReferrer.id,
          displayName: code.assignedReferrer.displayName,
          publicName: code.assignedReferrer.publicName,
          accountId: code.assignedReferrer.account?.id ?? null,
          accountBusinessName: code.assignedReferrer.account?.businessName ?? null,
        }
      : null,
    isApplicableNow: isBenefitCodeApplicableNow({
      status: code.status,
      startsAt: code.startsAt,
      expiresAt: code.expiresAt,
    }, now),
    template: serializeBenefitTemplate(code.template),
    createdAt: code.createdAt.toISOString(),
    updatedAt: code.updatedAt.toISOString(),
  };
}

function serializeBenefitAssignment(assignment: {
  id: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
  note: string | null;
  startsAt: Date;
  endsAt: Date | null;
  permanent: boolean;
  grantedByUserId: string;
  revokedAt: Date | null;
  revokedByUserId: string | null;
  revokeReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  template: {
    id: string;
    code: string;
    name: string;
    accessStatus: 'TRIAL' | 'ACTIVE' | 'GRACE_PERIOD';
    effectivePlan: AccountPlan | null;
    allowsPermanent: boolean;
  };
  benefitCode: {
    id: string;
    code: string;
    scope: BenefitCodeScope;
    status: BenefitCodeStatus;
    maxUses: number | null;
    usedCount: number;
    startsAt: Date | null;
    expiresAt: Date | null;
    reason: string | null;
    createdAt: Date;
    updatedAt: Date;
  } | null;
  account: {
    id: string;
    businessName: string;
    plan: AccountPlan;
    isActive: boolean;
    owner: {
      id: string;
      nombre: string;
      apellido: string;
      email: string;
    } | null;
  };
  accessOverlay: {
    id: string;
    status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
    displayName: string;
    reasonCode: string;
    accessStatus: 'TRIAL' | 'ACTIVE' | 'GRACE_PERIOD';
    effectivePlan: AccountPlan | null;
    startsAt: Date;
    endsAt: Date | null;
    permanent: boolean;
    revokedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  } | null;
}, now = new Date(), actorMap = new Map<string, BenefitActorSummary>()) {
  const assignmentStatus = getEffectiveBenefitLifecycleStatus({
    status: assignment.status,
    startsAt: assignment.startsAt,
    endsAt: assignment.endsAt,
    permanent: assignment.permanent,
  }, now);
  const overlayStatus = assignment.accessOverlay
    ? getEffectiveBenefitLifecycleStatus({
      status: assignment.accessOverlay.status,
      startsAt: assignment.accessOverlay.startsAt,
      endsAt: assignment.accessOverlay.endsAt,
      permanent: assignment.accessOverlay.permanent,
    }, now)
    : null;
  const grantedByUser = actorMap.get(assignment.grantedByUserId) ?? null;
  const revokedByUser = assignment.revokedByUserId ? actorMap.get(assignment.revokedByUserId) ?? null : null;
  const assignmentApplicableNow = isApplicableBenefitWindow({
    status: assignment.status,
    startsAt: assignment.startsAt,
    endsAt: assignment.endsAt,
    permanent: assignment.permanent,
  }, now);
  const overlayApplicableNow = assignment.accessOverlay
    ? isApplicableBenefitWindow({
      status: assignment.accessOverlay.status,
      startsAt: assignment.accessOverlay.startsAt,
      endsAt: assignment.accessOverlay.endsAt,
      permanent: assignment.accessOverlay.permanent,
    }, now)
    : false;

  return {
    id: assignment.id,
    status: assignmentStatus,
    note: assignment.note,
    reason: assignment.note,
    startsAt: assignment.startsAt.toISOString(),
    endsAt: assignment.endsAt?.toISOString() ?? null,
    permanent: assignment.permanent,
    isApplicableNow: assignmentApplicableNow,
    grantedByUserId: assignment.grantedByUserId,
    grantedByUser,
    revokedAt: assignment.revokedAt?.toISOString() ?? null,
    revokedByUserId: assignment.revokedByUserId,
    revokedByUser,
    revokeReason: assignment.revokeReason,
    createdAt: assignment.createdAt.toISOString(),
    updatedAt: assignment.updatedAt.toISOString(),
    template: {
      id: assignment.template.id,
      code: assignment.template.code,
      name: assignment.template.name,
      accessStatus: assignment.template.accessStatus,
      effectivePlan: assignment.template.effectivePlan,
      allowsPermanent: assignment.template.allowsPermanent,
    },
    benefitCode: assignment.benefitCode
      ? {
        id: assignment.benefitCode.id,
        code: assignment.benefitCode.code,
        scope: assignment.benefitCode.scope,
        status: getEffectiveBenefitCodeStatus({
          status: assignment.benefitCode.status,
          startsAt: assignment.benefitCode.startsAt,
          expiresAt: assignment.benefitCode.expiresAt,
        }, now),
        maxUses: assignment.benefitCode.maxUses,
        usedCount: assignment.benefitCode.usedCount,
        startsAt: assignment.benefitCode.startsAt?.toISOString() ?? null,
        expiresAt: assignment.benefitCode.expiresAt?.toISOString() ?? null,
        reason: assignment.benefitCode.reason,
        isApplicableNow: isBenefitCodeApplicableNow({
          status: assignment.benefitCode.status,
          startsAt: assignment.benefitCode.startsAt,
          expiresAt: assignment.benefitCode.expiresAt,
        }, now),
        createdAt: assignment.benefitCode.createdAt.toISOString(),
        updatedAt: assignment.benefitCode.updatedAt.toISOString(),
      }
      : null,
    account: {
      id: assignment.account.id,
      businessName: assignment.account.businessName,
      plan: assignment.account.plan,
      isActive: assignment.account.isActive,
      owner: assignment.account.owner,
    },
    accessOverlay: assignment.accessOverlay
      ? {
        id: assignment.accessOverlay.id,
        status: overlayStatus,
        displayName: assignment.accessOverlay.displayName,
        reasonCode: assignment.accessOverlay.reasonCode,
        accessStatus: assignment.accessOverlay.accessStatus,
        effectivePlan: assignment.accessOverlay.effectivePlan,
        startsAt: assignment.accessOverlay.startsAt.toISOString(),
        endsAt: assignment.accessOverlay.endsAt?.toISOString() ?? null,
        permanent: assignment.accessOverlay.permanent,
        isApplicableNow: overlayApplicableNow,
        revokedAt: assignment.accessOverlay.revokedAt?.toISOString() ?? null,
        createdAt: assignment.accessOverlay.createdAt.toISOString(),
        updatedAt: assignment.accessOverlay.updatedAt.toISOString(),
      }
      : null,
  };
}

const providerSelectionAuditSource = 'SUPERADMIN_PROVIDER_SELECTION';
const providerSelectionAuditActions = {
  policyUpdated: 'SUBSCRIPTION_PROVIDER_POLICY_UPDATED',
  overrideUpdated: 'SUBSCRIPTION_PROVIDER_OVERRIDE_UPDATED',
  overrideCleared: 'SUBSCRIPTION_PROVIDER_OVERRIDE_CLEARED',
} as const;

type ProviderSelectionDecisionResponse = {
  decision: 'SELECTED' | 'BLOCKED';
  code?: 'PROVIDER_SELECTION_BLOCKED';
  provider: 'MERCADO_PAGO' | 'REBILL' | 'MANUAL' | null;
  reason: SubscriptionProviderSelectionReason;
  message: string;
  countryCode: string;
  currency: string;
  plan: z.infer<typeof accountPlanSchema>;
  billingCycle: 'monthly' | 'annual';
};

type HealthStatus = 'ok' | 'warning' | 'critical';

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function parsePlatformDateInput(value?: string) {
  if (!value) {
    return undefined;
  }

  return new Date(`${value}T00:00:00.000Z`);
}

function startOfLast24Hours() {
  const now = new Date();
  return new Date(now.getTime() - 24 * 60 * 60 * 1000);
}

function mapSystemStatus(status: SystemStatus | null | undefined) {
  switch (status) {
    case 'CRITICAL':
      return 'critical';
    case 'WARNING':
      return 'warning';
    case 'OK':
    default:
      return 'ok';
  }
}

function mapAlertSeverity(severity: AlertSeverity) {
  switch (severity) {
    case 'CRITICAL':
      return 'critical';
    case 'HIGH':
      return 'high';
    case 'MEDIUM':
      return 'medium';
    case 'LOW':
    default:
      return 'low';
  }
}

function mapAlertStatus(status: SystemAlertStatus) {
  return status === 'ACTIVE' ? 'active' : 'resolved';
}

function mapBackupStatus(status: BackupRunStatus) {
  switch (status) {
    case 'FAILED':
      return 'failed';
    case 'RUNNING':
      return 'running';
    case 'SUCCESS':
    default:
      return 'success';
  }
}

function highestStatus(statuses: HealthStatus[]) {
  if (statuses.includes('critical')) {
    return 'critical';
  }

  if (statuses.includes('warning')) {
    return 'warning';
  }

  return 'ok';
}

function mapTrafficLightToHealthStatus(status: BackupTrafficLight): HealthStatus {
  switch (status) {
    case 'GREEN':
      return 'ok';
    case 'YELLOW':
      return 'warning';
    case 'RED':
      return 'critical';
    case 'UNKNOWN':
    default:
      return 'warning';
  }
}

async function checkDatabaseHealth() {
  const startedAt = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Date.now() - startedAt;
    return {
      status: latencyMs > 1000 ? 'warning' as const : 'ok' as const,
      latencyMs,
      checkedAt: new Date().toISOString(),
    };
  } catch {
    return {
      status: 'critical' as const,
      latencyMs: null,
      checkedAt: new Date().toISOString(),
    };
  }
}

async function checkDiskHealth() {
  try {
    const fsStats = await statfs(path.resolve(process.cwd()));
    const totalBlocks = Number(fsStats.blocks ?? 0);
    const freeBlocks = Number(fsStats.bavail ?? 0);
    const usedBlocks = totalBlocks - freeBlocks;
    const usagePercent = totalBlocks > 0 ? Math.round((usedBlocks / totalBlocks) * 100) : 0;

    return {
      status: usagePercent >= 95 ? 'critical' as const : usagePercent >= 85 ? 'warning' as const : 'ok' as const,
      usagePercent,
    };
  } catch {
    return {
      status: 'warning' as const,
      usagePercent: null,
    };
  }
}

async function getLatestBackup() {
  const runs = await prisma.backupRun.findMany({
    orderBy: { startedAt: 'desc' },
    take: 200,
  });

  const summary = await buildSystemBackupSummary(runs);

  return {
    status: mapTrafficLightToHealthStatus(summary.health.status),
    summary,
  };
}

async function createAuditEntryIfNeeded(input: {
  actorUserId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadataJson?: unknown;
  dedupeMinutes?: number;
}) {
  const recentSince = new Date(Date.now() - (input.dedupeMinutes ?? 60) * 60 * 1000);
  const recent = await prisma.technicalAuditLog.findFirst({
    where: {
      actorUserId: input.actorUserId,
      action: input.action,
      createdAt: { gte: recentSince },
    },
    select: { id: true },
  });

  if (recent) {
    return;
  }

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      metadataJson: input.metadataJson === undefined ? undefined : (input.metadataJson ?? Prisma.JsonNull),
    },
  });
}

function extractRequestMetadata(request: FastifyInstance extends never ? never : any) {
  return {
    ip: request.ip ?? null,
    userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null,
  };
}

function buildSystemUsersWhere(query: SystemUsersQuery): Prisma.UsuarioWhereInput {
  const q = query.q?.trim();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const hasEmailQuery = q?.includes('@') ?? false;

  return {
    ...(query.platformRole ? { platformRole: query.platformRole } : {}),
    ...(query.active !== undefined ? { activo: query.active } : {}),
    ...(tokens.length > 0
      ? {
        AND: tokens.map((token) => ({
          OR: [
            { nombre: { contains: token, mode: 'insensitive' } },
            { apellido: { contains: token, mode: 'insensitive' } },
            { email: { contains: token, mode: 'insensitive' } },
          ],
        })),
        ...(hasEmailQuery
          ? {
            OR: [
              { email: { contains: q, mode: 'insensitive' } },
            ],
          }
          : {}),
      }
      : {}),
    ...(query.hasBarberProfile === undefined
      ? {}
      : query.hasBarberProfile
        ? { barberoProfiles: { some: {} } }
        : { barberoProfiles: { none: {} } }),
    ...((query.role || query.barberiaId || query.accountId || query.plan)
      ? {
        barberias: {
          some: {
            ...(query.role ? { rol: query.role } : {}),
            ...(query.barberiaId ? { barberiaId: query.barberiaId } : {}),
            ...((query.accountId || query.plan)
              ? {
                barberia: {
                  ...(query.accountId ? { cuentaId: query.accountId } : {}),
                  ...(query.plan ? { cuenta: { plan: query.plan } } : {}),
                },
              }
              : {}),
          },
        },
      }
      : {}),
  };
}

function matchMembershipFilters(membership: {
  role: UserRole;
  barberiaId: string;
  accountId: string | null;
  accountPlan: AccountPlan | null;
}, query: Pick<SystemUsersQuery, 'role' | 'barberiaId' | 'accountId' | 'plan'>) {
  if (query.role && membership.role !== query.role) {
    return false;
  }

  if (query.barberiaId && membership.barberiaId !== query.barberiaId) {
    return false;
  }

  if (query.accountId && membership.accountId !== query.accountId) {
    return false;
  }

  if (query.plan && membership.accountPlan !== query.plan) {
    return false;
  }

  return true;
}

function serializeSystemUserRecord(user: {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
  activo: boolean;
  platformRole: PlatformRole;
  createdAt: Date;
  updatedAt: Date;
  barberias: Array<{
    id: string;
    rol: UserRole;
    activo: boolean;
    barberiaId: string;
    barberia: {
      nombre: string;
      cuentaId: string | null;
      cuenta: {
        plan: AccountPlan;
      } | null;
    };
  }>;
  barberoProfiles: Array<{
    id: string;
    barberiaId: string;
    nombre: string;
    apellido: string;
  }>;
  authChallenges: Array<{
    createdAt: Date;
  }>;
  trustedDevices: Array<{
    lastUsedAt: Date | null;
    createdAt: Date;
  }>;
}, query: Pick<SystemUsersQuery, 'role' | 'barberiaId' | 'accountId' | 'plan'>): SystemUserRecord {
  const memberships = user.barberias.map((membership) => {
    const barberProfile = user.barberoProfiles.find((profile) => profile.barberiaId === membership.barberiaId) ?? null;

    return {
      id: membership.id,
      active: membership.activo,
      role: membership.rol,
      barberiaId: membership.barberiaId,
      barberiaName: membership.barberia.nombre,
      accountId: membership.barberia.cuentaId,
      accountPlan: membership.barberia.cuenta?.plan ?? null,
      barberProfile: barberProfile
        ? {
          id: barberProfile.id,
          name: `${barberProfile.nombre} ${barberProfile.apellido}`.trim(),
        }
        : null,
    } satisfies SystemUserMembershipRecord;
  }).filter((membership) => matchMembershipFilters(membership, query));

  const lastActivityCandidates = [
    ...user.authChallenges.map((challenge) => challenge.createdAt),
    ...user.trustedDevices.map((device) => device.lastUsedAt ?? device.createdAt),
  ];
  const lastLoginAt = lastActivityCandidates.length > 0
    ? new Date(Math.max(...lastActivityCandidates.map((item) => item.getTime()))).toISOString()
    : null;

  return {
    id: user.id,
    name: `${user.nombre} ${user.apellido}`.trim(),
    email: user.email,
    platformRole: user.platformRole,
    active: user.activo,
    memberships,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    lastLoginAt,
  };
}

async function buildSystemUsersSummary(where: Prisma.UsuarioWhereInput) {
  const [totalUsers, activeUsers, superadmins, linkedBarbers, membershipCounts] = await Promise.all([
    prisma.usuario.count({ where }),
    prisma.usuario.count({ where: { AND: [where, { activo: true }] } }),
    prisma.usuario.count({ where: { AND: [where, { platformRole: 'SUPERADMIN' }] } }),
    prisma.usuario.count({ where: { AND: [where, { barberoProfiles: { some: {} } }] } }),
    prisma.usuario.findMany({
      where,
      select: {
        id: true,
        _count: {
          select: { barberias: true },
        },
      },
    }),
  ]);

  return {
    totalUsers,
    activeUsers,
    superadmins,
    multiAccountUsers: membershipCounts.filter((item) => item._count.barberias > 1).length,
    linkedBarbers,
  };
}

async function getPaymentsHealth() {
  const lastWebhook = await prisma.technicalAuditLog.findFirst({
    where: {
      action: 'PAYMENTS_WEBHOOK_RECEIVED',
    },
    orderBy: { createdAt: 'desc' },
  });

  const failedPayments = await prisma.accountSubscription.count({
    where: {
      status: {
        in: ['PAYMENT_FAILED', 'PAST_DUE', 'PENDING_PAYMENT'],
      },
    },
  });

  return {
    status: failedPayments > 0 ? 'warning' as const : 'ok' as const,
    lastWebhookAt: lastWebhook?.createdAt.toISOString() ?? null,
  };
}

async function getMetricsSummary() {
  const today = startOfToday();
  const last24Hours = startOfLast24Hours();

  const [activeAccounts, activeUsers, appointmentsToday, salesToday, pendingPayments, errorsLast24Hours] = await Promise.all([
    prisma.cuenta.count({ where: { isActive: true } }),
    prisma.usuario.count({ where: { activo: true } }),
    prisma.turno.count({ where: { fecha: { gte: today } } }),
    prisma.venta.count({ where: { fecha: { gte: today } } }),
    prisma.accountSubscription.count({ where: { status: { in: ['PENDING_PAYMENT', 'PAYMENT_FAILED', 'PAST_DUE'] } } }),
    prisma.technicalAuditLog.count({
      where: {
        createdAt: { gte: last24Hours },
        OR: [
          { action: { startsWith: 'ERROR_' } },
          { action: { startsWith: 'PAYMENTS_' } },
        ],
      },
    }),
  ]);

  return {
    activeAccounts,
    activeUsers,
    appointmentsToday,
    salesToday,
    pendingPayments,
    errorsLast24Hours,
  };
}

function serializeAlert(alert: {
  id: string;
  severity: AlertSeverity;
  component: string;
  title: string;
  message: string;
  status: SystemAlertStatus;
  createdAt: Date;
  resolvedAt: Date | null;
  metadataJson: unknown;
}) {
  return {
    id: alert.id,
    severity: mapAlertSeverity(alert.severity),
    component: alert.component,
    title: alert.title,
    message: alert.message,
    status: mapAlertStatus(alert.status),
    createdAt: alert.createdAt.toISOString(),
    resolvedAt: alert.resolvedAt?.toISOString() ?? null,
    metadataJson: alert.metadataJson ?? null,
  };
}

function serializeBackupRun(backup: {
  id: string;
  status: BackupRunStatus;
  startedAt: Date;
  finishedAt: Date | null;
  sizeBytes: bigint | null;
  destination: string | null;
  errorMessage: string | null;
  checksum: string | null;
  restoreTestedAt: Date | null;
  metadataJson: unknown;
}) {
  return {
    id: backup.id,
    status: mapBackupStatus(backup.status),
    startedAt: backup.startedAt.toISOString(),
    finishedAt: backup.finishedAt?.toISOString() ?? null,
    sizeBytes: backup.sizeBytes ? Number(backup.sizeBytes) : null,
    destination: backup.destination,
    errorMessage: backup.errorMessage,
    checksum: backup.checksum,
    restoreTestedAt: backup.restoreTestedAt?.toISOString() ?? null,
    metadataJson: backup.metadataJson ?? null,
  };
}

function serializeAuditLog(entry: {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
  metadataJson: unknown;
}) {
  return {
    id: entry.id,
    actorUserId: entry.actorUserId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    ip: entry.ip,
    userAgent: entry.userAgent,
    createdAt: entry.createdAt.toISOString(),
    metadataJson: entry.metadataJson ?? null,
  };
}

function serializeSubscriptionProviderPolicyRecord(record: Awaited<ReturnType<typeof systemSettingsService.getSetting>>) {
  return {
    updatedAt: record?.updatedAt?.toISOString() ?? null,
    updatedBy: record?.updatedByUserId ?? null,
  };
}

function serializeSubscriptionProviderSelectionResult(result: ProviderSelectionDecisionResponse) {
  return {
    decision: result.decision,
    code: result.decision === 'BLOCKED' ? 'PROVIDER_SELECTION_BLOCKED' : undefined,
    provider: result.provider,
    reason: result.reason,
    message: result.message,
    countryCode: result.countryCode,
    currency: result.currency,
    plan: result.plan,
    billingCycle: result.billingCycle,
  };
}

function resolveSubscriptionBillingCycle(subscription?: {
  recurringInterval?: number | null;
  recurringIntervalUnit?: string | null;
} | null): 'monthly' | 'annual' {
  const interval = subscription?.recurringInterval ?? null;
  const unit = (subscription?.recurringIntervalUnit ?? '').toLowerCase();

  if (interval === 12 && ['month', 'months'].includes(unit)) {
    return 'annual';
  }

  if (interval === 1 && ['year', 'years'].includes(unit)) {
    return 'annual';
  }

  return 'monthly';
}

function compareAccountPlanRank(left: AccountPlan, right: AccountPlan) {
  const rank: Record<AccountPlan, number> = {
    INITIAL: 0,
    PROFESSIONAL: 1,
    MULTI_BRANCH: 2,
  };

  return rank[left] - rank[right];
}

function resolvePlanChangeType(fromPlan: AccountPlan, toPlan: AccountPlan) {
  return compareAccountPlanRank(toPlan, fromPlan) >= 0 ? 'UPGRADE' as const : 'DOWNGRADE' as const;
}

function planCoversOverlayBenefit(targetPlan: AccountPlan, overlayEffectivePlan?: string | null) {
  if (!overlayEffectivePlan) {
    return false;
  }

  if (overlayEffectivePlan !== 'INITIAL' && overlayEffectivePlan !== 'PROFESSIONAL' && overlayEffectivePlan !== 'MULTI_BRANCH') {
    return false;
  }

  return compareAccountPlanRank(targetPlan, overlayEffectivePlan) >= 0;
}

async function applySystemAccountRealPlanChange(input: {
  accountId: string;
  targetPlan: AccountPlan;
  mode: 'CHANGE_NOW' | 'DOWNGRADE_AT_PERIOD_END' | 'MANUAL_NO_CHARGE';
  reason: string;
  revokeActiveOverlay: boolean;
  actorUserId: string;
  request: any;
}) {
  const account = await prisma.cuenta.findUnique({
    where: { id: input.accountId },
    include: {
      subscription: true,
    },
  });

  if (!account) {
    return { kind: 'not-found' as const };
  }

  if (input.mode === 'DOWNGRADE_AT_PERIOD_END' && compareAccountPlanRank(input.targetPlan, account.plan) >= 0) {
    return { kind: 'invalid-mode' as const, message: 'El modo diferido sólo aplica a downgrades reales.' };
  }

  if (account.plan === input.targetPlan && !input.revokeActiveOverlay) {
    return { kind: 'conflict' as const, message: 'El plan real ya coincide con el seleccionado.' };
  }

  const availablePlans = await listPlanCatalog(prisma, { activeOnly: false });
  const planEntry = availablePlans.find((entry) => entry.code === input.targetPlan) ?? null;
  if (!planEntry) {
    return { kind: 'invalid-plan' as const, message: 'El plan objetivo no existe en el catálogo.' };
  }

  const targetPlanSnapshot = await resolvePlanCommercialSnapshot(
    prisma,
    input.targetPlan,
    new Date(),
    resolveSubscriptionBillingCycle(account.subscription),
  );

  const activeAssignment = input.revokeActiveOverlay
    ? await prisma.benefitAssignment.findFirst({
        where: {
          accountId: input.accountId,
          status: 'ACTIVE',
          accessOverlay: {
            is: {
              status: 'ACTIVE',
            },
          },
        },
        orderBy: [
          { startsAt: 'desc' },
          { createdAt: 'desc' },
        ],
        select: {
          id: true,
          accessOverlay: {
            select: {
              id: true,
              effectivePlan: true,
            },
          },
          template: {
            select: {
              effectivePlan: true,
            },
          },
        },
      })
    : null;

  const shouldRevokeOverlay = Boolean(
    activeAssignment
      && planCoversOverlayBenefit(
        input.targetPlan,
        activeAssignment.accessOverlay?.effectivePlan ?? activeAssignment.template?.effectivePlan ?? null,
      ),
  );

  const effectiveAt = account.subscription?.currentPeriodEnd
    ?? account.subscription?.nextBillingAt
    ?? new Date();
  const meta = extractRequestMetadata(input.request);

  const updated = await prisma.$transaction(async (tx) => {
    const changeType = resolvePlanChangeType(account.plan, input.targetPlan);

    if (input.mode === 'DOWNGRADE_AT_PERIOD_END' && account.subscription) {
      await tx.accountSubscription.update({
        where: { accountId: input.accountId },
        data: {
          changeStatus: 'DOWNGRADE_SCHEDULED',
          pendingPlan: input.targetPlan,
          changeEffectiveAt: effectiveAt,
          changeReason: input.reason,
          lastProviderStatus: 'downgrade_scheduled_by_superadmin',
        },
      });

      await recordAccountSubscriptionChange(tx, {
        accountId: input.accountId,
        subscriptionId: account.subscription.id,
        type: 'DOWNGRADE',
        status: 'DOWNGRADE_SCHEDULED',
        fromPlan: account.plan,
        toPlan: input.targetPlan,
        fromProviderReferenceId: account.subscription.providerReferenceId,
        toProviderReferenceId: account.subscription.providerReferenceId,
        effectiveAt,
        note: 'system_superadmin_downgrade_scheduled',
        payloadJson: {
          source: 'SYSTEM_SUPERADMIN',
          mode: input.mode,
          reason: input.reason,
          revokeActiveOverlayRequested: input.revokeActiveOverlay,
          shouldRevokeOverlay,
        },
      });

      await recordSubscriptionEvent(tx, {
        accountId: input.accountId,
        subscriptionId: account.subscription.id,
        eventType: 'PLAN_DOWNGRADED_SCHEDULED',
        fromPlanCode: account.plan,
        toPlanCode: input.targetPlan,
        amount: targetPlanSnapshot.amount,
        currency: targetPlanSnapshot.currency,
        provider: account.subscription.provider,
        providerReferenceId: account.subscription.providerReferenceId,
        performedByUserId: input.actorUserId,
        metadataJson: {
          source: 'SYSTEM_SUPERADMIN',
          mode: input.mode,
          reason: input.reason,
          effectiveAt: effectiveAt.toISOString(),
          revokeActiveOverlayRequested: input.revokeActiveOverlay,
          shouldRevokeOverlay,
        },
      });
    } else {
      await tx.cuenta.update({
        where: { id: input.accountId },
        data: {
          plan: input.targetPlan,
        },
      });

      if (account.subscription) {
        await tx.accountSubscription.update({
          where: { accountId: input.accountId },
          data: {
            plan: input.targetPlan,
            planCatalogId: targetPlanSnapshot.planId,
            changeStatus: 'NONE',
            pendingPlan: null,
            changeEffectiveAt: null,
            changeReason: input.reason,
            planPriceAtSubscription: targetPlanSnapshot.amount,
            planCurrencyAtSubscription: targetPlanSnapshot.currency,
            recurringAmount: targetPlanSnapshot.amount,
            recurringCurrency: targetPlanSnapshot.currency,
            ...(input.mode === 'MANUAL_NO_CHARGE'
              ? {
                  lastProviderStatus: 'manual_plan_change_no_charge',
                }
              : {
                  lastProviderStatus: 'system_plan_change_applied',
                }),
          },
        });

        await recordAccountSubscriptionChange(tx, {
          accountId: input.accountId,
          subscriptionId: account.subscription.id,
          type: changeType,
          status: 'NONE',
          fromPlan: account.plan,
          toPlan: input.targetPlan,
          fromProviderReferenceId: account.subscription.providerReferenceId,
          toProviderReferenceId: account.subscription.providerReferenceId,
          effectiveAt: new Date(),
          note: input.mode === 'MANUAL_NO_CHARGE' ? 'system_superadmin_manual_no_charge' : 'system_superadmin_change_now',
          processedAt: new Date(),
          payloadJson: {
            source: 'SYSTEM_SUPERADMIN',
            mode: input.mode,
            reason: input.reason,
            revokeActiveOverlayRequested: input.revokeActiveOverlay,
            shouldRevokeOverlay,
          },
        });

        await recordSubscriptionEvent(tx, {
          accountId: input.accountId,
          subscriptionId: account.subscription.id,
          eventType: changeType === 'UPGRADE' ? 'PLAN_UPGRADED' : 'PLAN_DOWNGRADED_APPLIED',
          fromPlanCode: account.plan,
          toPlanCode: input.targetPlan,
          amount: targetPlanSnapshot.amount,
          currency: targetPlanSnapshot.currency,
          provider: account.subscription.provider,
          providerReferenceId: account.subscription.providerReferenceId,
          performedByUserId: input.actorUserId,
          metadataJson: {
            source: 'SYSTEM_SUPERADMIN',
            mode: input.mode,
            reason: input.reason,
            revokeActiveOverlayRequested: input.revokeActiveOverlay,
            shouldRevokeOverlay,
          },
        });
      }
    }

    if (activeAssignment?.id && shouldRevokeOverlay) {
      await tx.benefitAssignment.update({
        where: { id: activeAssignment.id },
        data: {
          status: 'REVOKED',
          revokedAt: new Date(),
          revokedByUserId: input.actorUserId,
          revokeReason: `Revocado al actualizar plan real. ${input.reason}`,
          accessOverlay: activeAssignment.accessOverlay
            ? {
                update: {
                  status: 'REVOKED',
                  revokedAt: new Date(),
                },
              }
            : undefined,
        },
      });
    }

    await tx.technicalAuditLog.create({
      data: {
        actorUserId: input.actorUserId,
        action: 'SYSTEM_ACCOUNT_REAL_PLAN_CHANGED',
        entityType: 'Cuenta',
        entityId: input.accountId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadataJson: {
          accountId: input.accountId,
          previousPlan: account.plan,
          nextPlan: input.targetPlan,
          mode: input.mode,
          reason: input.reason,
          revokeActiveOverlayRequested: input.revokeActiveOverlay,
          revokedBenefitAssignmentId: shouldRevokeOverlay ? activeAssignment?.id ?? null : null,
          keptBenefitAssignmentId: activeAssignment && !shouldRevokeOverlay ? activeAssignment.id : null,
          providerReferenceId: account.subscription?.providerReferenceId ?? null,
        },
      },
    });
  });

  const entitlements = await resolveAccountEntitlements(input.accountId);
  const refreshedAccount = await prisma.cuenta.findUnique({
    where: { id: input.accountId },
    include: { subscription: true },
  });

  return {
    kind: 'ok' as const,
    data: {
      accountId: input.accountId,
      realPlan: refreshedAccount?.plan ?? input.targetPlan,
      effectivePlan: entitlements?.effectivePlan ?? refreshedAccount?.plan ?? input.targetPlan,
      accessReason: entitlements?.accessReason ?? null,
      effectiveAccess: entitlements?.accessDecision ?? null,
      subscription: refreshedAccount?.subscription
        ? {
            id: refreshedAccount.subscription.id,
            plan: refreshedAccount.subscription.plan,
            status: refreshedAccount.subscription.status,
            changeStatus: refreshedAccount.subscription.changeStatus,
            pendingPlan: refreshedAccount.subscription.pendingPlan,
            changeEffectiveAt: refreshedAccount.subscription.changeEffectiveAt?.toISOString() ?? null,
            provider: refreshedAccount.subscription.provider,
            providerReferenceId: refreshedAccount.subscription.providerReferenceId,
          }
        : null,
      mode: input.mode,
      revokedBenefitAssignmentId: shouldRevokeOverlay ? activeAssignment?.id ?? null : null,
      keptBenefitAssignmentId: activeAssignment && !shouldRevokeOverlay ? activeAssignment.id : null,
    },
  };
}

function recommendationForCountry(countryCode: keyof typeof defaultSubscriptionProviderPolicy) {
  return defaultSubscriptionProviderPolicy[countryCode];
}

function currencyForCountry(countryCode: keyof typeof defaultSubscriptionProviderPolicy) {
  return getBillingCurrencyForCountry(countryCode);
}

async function createProviderSelectionAuditEntry(input: {
  actorUserId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  request: any;
  metadataJson: Record<string, unknown>;
}) {
  const meta = extractRequestMetadata(input.request);
  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      ip: meta.ip,
      userAgent: meta.userAgent,
      metadataJson: {
        ...input.metadataJson,
        source: providerSelectionAuditSource,
      },
    },
  });
}

async function buildSubscriptionProviderOperationalStatus() {
  const [mercadoPagoConfig, rebillConfig, plans] = await Promise.all([
    getMaskedMercadoPagoRuntimeConfig(),
    getMaskedRebillRuntimeConfig(),
    listPlanCatalog(prisma, { activeOnly: false, includeHistory: false }),
  ]);

  const rebillPlanStatus = await Promise.all(plans.map(async (plan) => {
    const config = await getRebillPlanConfig(plan);
    return {
      plan: plan.code,
      monthly: {
        remotePlanIdSandbox: config.monthly.remotePlanIdSandbox,
        remotePlanIdProduction: config.monthly.remotePlanIdProduction,
        currencies: config.monthly.currencies,
      },
      annual: {
        remotePlanIdSandbox: config.annual.remotePlanIdSandbox,
        remotePlanIdProduction: config.annual.remotePlanIdProduction,
        currencies: config.annual.currencies,
      },
    };
  }));

  const warnings = [
    !rebillConfig.enabled ? 'REBILL_DISABLED' : null,
    !mercadoPagoConfig.operational ? 'MISSING_PROVIDER_CONFIG' : null,
    !rebillConfig.operational ? 'MISSING_PROVIDER_CONFIG' : null,
  ].filter(Boolean);

  return {
    mercadoPago: {
      enabled: mercadoPagoConfig.operational,
      configured: mercadoPagoConfig.databaseConfigured || mercadoPagoConfig.environmentFallbackAvailable,
      operational: mercadoPagoConfig.operational,
      warningCode: mercadoPagoConfig.warningCode,
      warningMessage: mercadoPagoConfig.warningMessage,
      errorCode: mercadoPagoConfig.errorCode,
      errorMessage: mercadoPagoConfig.errorMessage,
    },
    rebill: {
      enabled: rebillConfig.enabled,
      configured: rebillConfig.databaseConfigured || rebillConfig.environmentFallbackAvailable,
      operational: rebillConfig.operational,
      warningCode: rebillConfig.warningCode,
      warningMessage: rebillConfig.warningMessage,
      errorCode: rebillConfig.errorCode,
      errorMessage: rebillConfig.errorMessage,
      plans: rebillPlanStatus,
    },
    warnings,
  };
}

async function listProviderSelectionAuditEntries() {
  const items = await prisma.technicalAuditLog.findMany({
    where: {
      metadataJson: {
        path: ['source'],
        equals: providerSelectionAuditSource,
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return items.map(serializeAuditLog);
}

function validateMercadoPagoManualInput(input: {
  sellerUserId?: string | null;
  backUrl?: string | null;
  notificationUrl?: string | null;
  successUrl?: string | null;
  failureUrl?: string | null;
  pendingUrl?: string | null;
  accessToken?: string | null;
  publicKey?: string | null;
  clientSecret?: string | null;
  webhookSecret?: string | null;
}) {
  const placeholderFields = Object.entries(input)
    .filter(([key, value]) => containsMercadoPagoPlaceholderValue(key, value))
    .map(([key]) => key);

  return {
    ok: placeholderFields.length === 0,
    placeholderFields,
  };
}

function validateRebillManualInput(input: {
  enabled: boolean;
  apiBaseUrl?: string | null;
  checkoutBaseUrl?: string | null;
  secretKey?: string | null;
  publicKey?: string | null;
  webhookSecret?: string | null;
  webhookUrl?: string | null;
}) {
  const fields = {
    apiBaseUrl: input.apiBaseUrl,
    checkoutBaseUrl: input.checkoutBaseUrl,
    secretKey: input.secretKey,
    publicKey: input.publicKey,
    webhookSecret: input.webhookSecret,
    webhookUrl: input.webhookUrl,
  };
  const missingFields = input.enabled
    ? Object.entries({
        apiBaseUrl: input.apiBaseUrl,
        secretKey: input.secretKey,
        publicKey: input.publicKey,
        webhookUrl: input.webhookUrl,
      }).filter(([, value]) => !value?.trim()).map(([key]) => key)
    : [];
  const placeholderFields = Object.entries(fields)
    .filter(([key, value]) => containsRebillPlaceholderValue(key, value))
    .map(([key]) => key);

  const invalidFields = [
    input.apiBaseUrl && !isValidRebillApiBaseUrl(input.apiBaseUrl) ? 'apiBaseUrl' : null,
    input.checkoutBaseUrl && !isValidRebillCheckoutBaseUrl(input.checkoutBaseUrl) ? 'checkoutBaseUrl' : null,
  ].filter(Boolean);

  return {
    ok: missingFields.length === 0 && placeholderFields.length === 0 && invalidFields.length === 0,
    missingFields,
    placeholderFields,
    invalidFields,
  };
}

async function attachRebillConfigToPlans(items: Awaited<ReturnType<typeof listPlanCatalog>>) {
  return Promise.all(items.map((item) => attachRebillPlanConfig(item)));
}

export async function registerSystemRoutes(app: FastifyInstance) {
  const systemAccess = { preHandler: [requireAuth, requireSuperadmin] };

  async function requireDevOpsWorkerAccess(request: { headers: Record<string, unknown> }, slug: string) {
    const rawHeader = request.headers['x-devops-worker-token'];
    const token = typeof rawHeader === 'string'
      ? rawHeader
      : Array.isArray(rawHeader) && typeof rawHeader[0] === 'string'
        ? rawHeader[0]
        : undefined;

    if (!validateDevOpsWorkerToken(slug, token)) {
      const error = new Error('Unauthorized worker token');
      (error as Error & { statusCode?: number }).statusCode = 401;
      throw error;
    }
  }

  function mapWahaSessionErrorCode(error: unknown) {
    if (error instanceof Error) {
      if (error.name === 'WHATSAPP_CHANNEL_NOT_FOUND') {
        return 404;
      }

      if (error.name === 'WHATSAPP_CHANNEL_WRONG_PROVIDER') {
        return 400;
      }

      if (['WAHA_MISSING_CONFIGURATION', 'WAHA_SESSION_START_FAILED', 'WAHA_SESSION_STOP_FAILED', 'WAHA_SESSION_STATE_FAILED'].includes(error.name)) {
        return 503;
      }
    }

    return null;
  }

  function sendWahaSessionError(reply: any, error: unknown) {
    const statusCode = mapWahaSessionErrorCode(error);
    if (!statusCode) {
      throw error;
    }

    return reply.code(statusCode).send({
      ok: false,
      code: error instanceof Error ? error.name : 'WAHA_SESSION_ERROR',
      message: error instanceof Error ? error.message : 'Error en la operación de sesión WAHA.',
    });
  }

  app.post('/system/devops/workers/:slug/heartbeat', async (request) => {
    const params = devOpsWorkerParamsSchema.parse(request.params ?? {});
    await requireDevOpsWorkerAccess(request, params.slug);
    const input = devOpsWorkerHeartbeatSchema.parse(request.body ?? {});
    return recordDevOpsWorkerHeartbeat(params.slug, {
      machineName: input.machineName,
      repoPath: input.repoPath,
      capabilitiesJson: (input.capabilitiesJson ?? undefined) as Prisma.InputJsonValue | undefined,
      canDeploy: input.canDeploy,
    });
  });

  app.get('/system/devops/workers/:slug/next', async (request, reply) => {
    const params = devOpsWorkerParamsSchema.parse(request.params ?? {});
    await requireDevOpsWorkerAccess(request, params.slug);

    try {
      const job = await getNextDevOpsJobForWorker(params.slug);
      return { job };
    } catch (error) {
      if (error instanceof Error && error.name === 'DEVOPS_WORKER_NOT_FOUND') {
        return reply.code(404).send({ message: 'Worker DevOps no encontrado.' });
      }
      throw error;
    }
  });

  app.post('/system/devops/jobs/:id/claim', async (request, reply) => {
    const params = devOpsJobParamsSchema.parse(request.params ?? {});
    const body = devOpsWorkerParamsSchema.parse(request.body ?? {});
    await requireDevOpsWorkerAccess(request, body.slug);

    try {
      return await claimDevOpsJob(params.id, body.slug);
    } catch (error) {
      if (error instanceof Error && ['DEVOPS_JOB_NOT_FOUND', 'DEVOPS_JOB_TARGET_MISMATCH'].includes(error.name)) {
        return reply.code(404).send({ message: 'Job DevOps no disponible para ese worker.' });
      }
      if (error instanceof Error && ['DEVOPS_JOB_ALREADY_CLAIMED', 'DEVOPS_JOB_NOT_CLAIMABLE'].includes(error.name)) {
        return reply.code(409).send({ message: 'El job DevOps ya no se puede reclamar.' });
      }
      throw error;
    }
  });

  app.post('/system/devops/jobs/:id/event', async (request, reply) => {
    const params = devOpsJobParamsSchema.parse(request.params ?? {});
    const query = devOpsWorkerParamsSchema.parse(request.query ?? {});
    await requireDevOpsWorkerAccess(request, query.slug);
    const input = devOpsJobEventSchema.parse(request.body ?? {});

    try {
      return await recordDevOpsJobEvent(params.id, query.slug, {
        type: input.type,
        message: input.message,
        metadataJson: (input.metadataJson ?? undefined) as Prisma.InputJsonValue | undefined,
      });
    } catch (error) {
      if (error instanceof Error && ['DEVOPS_JOB_NOT_FOUND', 'DEVOPS_JOB_CLAIM_MISMATCH'].includes(error.name)) {
        return reply.code(409).send({ message: 'No pudimos registrar el evento del job.' });
      }
      throw error;
    }
  });

  app.post('/system/devops/jobs/:id/report', async (request, reply) => {
    const params = devOpsJobParamsSchema.parse(request.params ?? {});
    const query = devOpsWorkerParamsSchema.parse(request.query ?? {});
    await requireDevOpsWorkerAccess(request, query.slug);
    const input = devOpsJobReportSchema.parse(request.body ?? {});

    try {
      return await reportDevOpsJobExecution(params.id, query.slug, {
        status: input.status,
        branchName: input.branchName,
        stdoutSnippet: input.stdoutSnippet,
        stderrSnippet: input.stderrSnippet,
        exitCode: input.exitCode,
        changedFilesJson: (input.changedFilesJson ?? undefined) as Prisma.InputJsonValue | undefined,
        diffStat: input.diffStat,
        validationJson: (input.validationJson ?? undefined) as Prisma.InputJsonValue | undefined,
      });
    } catch (error) {
      if (error instanceof Error && ['DEVOPS_JOB_NOT_FOUND', 'DEVOPS_JOB_CLAIM_MISMATCH'].includes(error.name)) {
        return reply.code(409).send({ message: 'No pudimos guardar el reporte del job.' });
      }
      throw error;
    }
  });

  app.get('/system/devops/jobs/:id/deploy-approval', async (request, reply) => {
    const params = devOpsJobParamsSchema.parse(request.params ?? {});
    const query = devOpsWorkerParamsSchema.parse(request.query ?? {});
    await requireDevOpsWorkerAccess(request, query.slug);

    try {
      return await getDevOpsDeployApproval(params.id, query.slug);
    } catch (error) {
      if (error instanceof Error && ['DEVOPS_JOB_NOT_FOUND', 'DEVOPS_JOB_TARGET_MISMATCH'].includes(error.name)) {
        return reply.code(404).send({ message: 'No pudimos resolver la aprobación de deploy.' });
      }
      throw error;
    }
  });

  app.post('/system/devops/jobs/:id/deploy-report', async (request, reply) => {
    const params = devOpsJobParamsSchema.parse(request.params ?? {});
    const query = devOpsWorkerParamsSchema.parse(request.query ?? {});
    await requireDevOpsWorkerAccess(request, query.slug);
    const input = devOpsDeployReportSchema.parse(request.body ?? {});

    try {
      return await reportDevOpsDeploy(params.id, query.slug, {
        status: input.status,
        stdoutSnippet: input.stdoutSnippet,
        stderrSnippet: input.stderrSnippet,
        exitCode: input.exitCode,
        validationJson: (input.validationJson ?? undefined) as Prisma.InputJsonValue | undefined,
      });
    } catch (error) {
      if (error instanceof Error && ['DEVOPS_JOB_NOT_FOUND', 'DEVOPS_JOB_CLAIM_MISMATCH', 'DEVOPS_WORKER_CANNOT_DEPLOY'].includes(error.name)) {
        return reply.code(409).send({ message: 'No pudimos guardar el reporte de deploy.' });
      }
      throw error;
    }
  });

  app.get('/system/health', systemAccess, async () => {
    const [database, backups, payments, disk, activeAlerts] = await Promise.all([
      checkDatabaseHealth(),
      getLatestBackup(),
      getPaymentsHealth(),
      checkDiskHealth(),
      prisma.systemAlert.count({ where: { status: 'ACTIVE' } }),
    ]);

    const api = {
      status: 'ok' as const,
      checkedAt: new Date().toISOString(),
    };

    return {
      status: highestStatus([api.status, database.status, backups.status, payments.status, disk.status]),
      api,
      database,
      backups: {
        status: backups.summary.health.status,
        label: backups.summary.health.label,
        message: backups.summary.health.message,
        lastBackupAt: backups.summary.items[0]?.createdAt ?? null,
        lastSuccessfulBackupAt: backups.summary.health.lastSuccessfulBackupAt,
        backupAgeHours: backups.summary.health.hoursSinceLastSuccess,
        lastStatus: backups.summary.health.lastBackupStatus,
        backupCount: backups.summary.totalBackups,
        warningMessage: backups.summary.health.warnings[0] ?? null,
        nextExpectedRunAt: backups.summary.schedule.nextExpectedRunAt,
        cronInstalled: backups.summary.schedule.cronInstalled,
        retentionDays: backups.summary.retentionDays,
        minKeep: backups.summary.minKeep,
      },
      payments,
      disk,
      activeAlerts,
    };
  });

  app.get('/system/health/db', systemAccess, async () => {
    return checkDatabaseHealth();
  });

  app.get('/system/health/backups', systemAccess, async () => {
    const backups = await getLatestBackup();
    return {
      schedule: backups.summary.schedule,
      health: backups.summary.health,
      backupDir: backups.summary.backupDir,
      backupDirExists: backups.summary.backupDirExists,
      backupDirAccessible: backups.summary.backupDirAccessible,
      totalBackups: backups.summary.totalBackups,
      totalSizeBytes: backups.summary.totalSizeBytes,
      retentionDays: backups.summary.retentionDays,
      minKeep: backups.summary.minKeep,
      warnings: backups.summary.warnings,
      latestBackup: backups.summary.items[0] ?? null,
    };
  });

  app.get('/system/backups', systemAccess, async (request) => {
    const runs = await prisma.backupRun.findMany({
      orderBy: { startedAt: 'desc' },
      take: 200,
    });

    const summary = await buildSystemBackupSummary(runs);

    await createAuditEntryIfNeeded({
      actorUserId: request.authUser!.id,
      action: 'BACKUP_STATUS_VIEWED',
      entityType: 'BackupDirectory',
      ip: request.ip,
      userAgent: request.headers['user-agent'] ?? null,
      metadataJson: {
        totalBackups: summary.totalBackups,
        status: summary.health.status,
      },
      dedupeMinutes: 15,
    });

    if (summary.health.status === 'RED') {
      await createAuditEntryIfNeeded({
        actorUserId: request.authUser!.id,
        action: 'BACKUP_HEALTH_RED_DETECTED',
        entityType: 'BackupDirectory',
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        metadataJson: {
          errors: summary.health.errors,
        },
        dedupeMinutes: 360,
      });
    }

    if (!summary.backupDirExists || !summary.backupDirAccessible) {
      await createAuditEntryIfNeeded({
        actorUserId: request.authUser!.id,
        action: 'BACKUP_DIR_INACCESSIBLE',
        entityType: 'BackupDirectory',
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        metadataJson: {
          backupDir: summary.backupDir,
        },
        dedupeMinutes: 360,
      });
    }

    if (summary.health.hoursSinceLastSuccess !== null && summary.health.hoursSinceLastSuccess > summary.schedule.warningAfterHours) {
      await createAuditEntryIfNeeded({
        actorUserId: request.authUser!.id,
        action: 'BACKUP_STALE_DETECTED',
        entityType: 'BackupDirectory',
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        metadataJson: {
          hoursSinceLastSuccess: summary.health.hoursSinceLastSuccess,
          warningAfterHours: summary.schedule.warningAfterHours,
        },
        dedupeMinutes: 360,
      });
    }

    return summary;
  });

  app.get('/system/alerts', systemAccess, async (request) => {
    const query = request.query as {
      severity?: 'low' | 'medium' | 'high' | 'critical';
      component?: string;
      status?: 'active' | 'resolved';
    };

    const alerts = await prisma.systemAlert.findMany({
      where: {
        severity: query.severity ? query.severity.toUpperCase() as AlertSeverity : undefined,
        component: query.component ?? undefined,
        status: query.status ? query.status.toUpperCase() as SystemAlertStatus : undefined,
      },
      orderBy: [
        { createdAt: 'desc' },
      ],
    });

    return {
      items: alerts.map(serializeAlert),
    };
  });

  app.patch('/system/alerts/:id/resolve', systemAccess, async (request, reply) => {
    const params = request.params as { id?: string };

    if (!params.id) {
      return reply.badRequest('Falta el identificador de la alerta.');
    }

    const updated = await prisma.systemAlert.update({
      where: { id: params.id },
      data: {
        status: 'RESOLVED',
        resolvedAt: new Date(),
      },
    });

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'SYSTEM_ALERT_RESOLVED',
        entityType: 'SystemAlert',
        entityId: updated.id,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        metadataJson: { severity: updated.severity, component: updated.component },
      },
    });

    return {
      item: serializeAlert(updated),
    };
  });

  app.get('/system/backup-runs', systemAccess, async () => {
    const items = await prisma.backupRun.findMany({
      orderBy: { startedAt: 'desc' },
      take: 100,
    });

    return {
      items: items.map(serializeBackupRun),
    };
  });

  app.post('/system/backup-runs/:id/mark-restore-tested', systemAccess, async (request, reply) => {
    const params = request.params as { id?: string };

    if (!params.id) {
      return reply.badRequest('Falta el identificador del backup.');
    }

    const updated = await prisma.backupRun.update({
      where: { id: params.id },
      data: {
        restoreTestedAt: new Date(),
      },
    });

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'BACKUP_RESTORE_MARKED_TESTED',
        entityType: 'BackupRun',
        entityId: updated.id,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
      },
    });

    return {
      item: serializeBackupRun(updated),
    };
  });

  app.get('/system/audit-log', systemAccess, async (request) => {
    const query = request.query as {
      action?: string;
      actorUserId?: string;
      entityType?: string;
      from?: string;
      to?: string;
    };

    const items = await prisma.technicalAuditLog.findMany({
      where: {
        action: query.action ?? undefined,
        actorUserId: query.actorUserId ?? undefined,
        entityType: query.entityType ?? undefined,
        createdAt: query.from || query.to
          ? {
              gte: query.from ? new Date(query.from) : undefined,
              lte: query.to ? new Date(query.to) : undefined,
            }
          : undefined,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return {
      items: items.map(serializeAuditLog),
    };
  });

  app.get('/system/metrics-summary', systemAccess, async () => {
    return getMetricsSummary();
  });

  app.get('/platform/dashboard/summary', systemAccess, async () => {
    return getPlatformDashboardSummary(prisma);
  });

  app.get('/platform/revenue/monthly', systemAccess, async (request) => {
    const query = platformRevenueMonthlyQuerySchema.parse(request.query ?? {});
    return getPlatformRevenueMonthly(prisma, { months: query.months ?? resolvePlatformDashboardDefaultMonths() });
  });

  app.get('/platform/subscriptions/summary', systemAccess, async () => {
    return getPlatformSubscriptionsSummary(prisma);
  });

  app.get('/platform/risks/summary', systemAccess, async () => {
    return getPlatformRisksSummary(prisma);
  });

  app.get('/platform/accounts/summary', systemAccess, async () => {
    return getPlatformAccountsSummary(prisma);
  });

  app.get('/platform/referrals/summary', systemAccess, async (request) => {
    const query = platformPerformanceQuerySchema.parse(request.query ?? {});
    return getPlatformReferralsSummary(prisma, {
      from: parsePlatformDateInput(query.from),
      to: parsePlatformDateInput(query.to),
    });
  });

  app.get('/platform/barbershops/performance', systemAccess, async (request) => {
    const query = platformPerformanceQuerySchema.parse(request.query ?? {});
    return getPlatformBarbershopsPerformance(prisma, {
      from: parsePlatformDateInput(query.from),
      to: parsePlatformDateInput(query.to),
    });
  });

  app.get('/system/users', systemAccess, async (request) => {
    const query = systemUsersQuerySchema.parse(request.query ?? {});
    const where = buildSystemUsersWhere(query);
    const skip = (query.page - 1) * query.pageSize;

    const [users, total, summary] = await Promise.all([
      prisma.usuario.findMany({
        where,
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        skip,
        take: query.pageSize,
        select: {
          id: true,
          nombre: true,
          apellido: true,
          email: true,
          activo: true,
          platformRole: true,
          createdAt: true,
          updatedAt: true,
          barberias: {
            orderBy: [
              { createdAt: 'asc' },
              { id: 'asc' },
            ],
            select: {
              id: true,
              rol: true,
              activo: true,
              barberiaId: true,
              barberia: {
                select: {
                  nombre: true,
                  cuentaId: true,
                  cuenta: {
                    select: { plan: true },
                  },
                },
              },
            },
          },
          barberoProfiles: {
            select: {
              id: true,
              barberiaId: true,
              nombre: true,
              apellido: true,
            },
          },
          authChallenges: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { createdAt: true },
          },
          trustedDevices: {
            orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
            take: 1,
            select: { lastUsedAt: true, createdAt: true },
          },
        },
      }),
      prisma.usuario.count({ where }),
      buildSystemUsersSummary(where),
    ]);

    const items = users.map((user) => {
      const serialized = serializeSystemUserRecord(user, query);

      return {
        ...serialized,
        membershipsCount: serialized.memberships.length,
      };
    });

    return {
      items,
      page: query.page,
      pageSize: query.pageSize,
      total,
      summary,
    };
  });

  app.get('/system/users/:userId', systemAccess, async (request, reply) => {
    const params = request.params as { userId?: string };
    const userId = params.userId?.trim();

    if (!userId) {
      return reply.badRequest('Falta el identificador del usuario.');
    }

    const user = await prisma.usuario.findUnique({
      where: { id: userId },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        email: true,
        activo: true,
        platformRole: true,
        createdAt: true,
        updatedAt: true,
        barberias: {
          orderBy: [
            { createdAt: 'asc' },
            { id: 'asc' },
          ],
          select: {
            id: true,
            rol: true,
            activo: true,
            barberiaId: true,
            barberia: {
              select: {
                nombre: true,
                cuentaId: true,
                cuenta: {
                  select: { plan: true },
                },
              },
            },
          },
        },
        barberoProfiles: {
          select: {
            id: true,
            barberiaId: true,
            nombre: true,
            apellido: true,
          },
        },
        authChallenges: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { createdAt: true },
        },
        trustedDevices: {
          orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
          take: 1,
          select: { lastUsedAt: true, createdAt: true },
        },
      },
    });

    if (!user) {
      return reply.notFound('Usuario no encontrado.');
    }

    await createAuditEntryIfNeeded({
      actorUserId: request.authUser!.id,
      action: 'SYSTEM_USER_DETAIL_VIEWED',
      entityType: 'Usuario',
      entityId: user.id,
      ...extractRequestMetadata(request),
      metadataJson: {
        platformRole: user.platformRole,
        membershipsCount: user.barberias.length,
      },
      dedupeMinutes: 15,
    });

    return serializeSystemUserRecord(user, {});
  });

  app.patch('/system/users/:userId/status', systemAccess, async (request, reply) => {
    const params = request.params as { userId?: string };
    const userId = params.userId?.trim();

    if (!userId) {
      return reply.badRequest('Falta el identificador del usuario.');
    }

    if (userId === request.authUser!.id) {
      return reply.badRequest('No podés cambiar tu propio estado desde esta pantalla.');
    }

    const input = systemUserStatusUpdateSchema.parse(request.body ?? {});

    const existingUser = await prisma.usuario.findUnique({
      where: { id: userId },
      select: {
        id: true,
        activo: true,
        platformRole: true,
      },
    });

    if (!existingUser) {
      return reply.notFound('Usuario no encontrado.');
    }

    const updatedUser = await prisma.usuario.update({
      where: { id: userId },
      data: { activo: input.active },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        email: true,
        activo: true,
        platformRole: true,
        createdAt: true,
        updatedAt: true,
        barberias: {
          orderBy: [
            { createdAt: 'asc' },
            { id: 'asc' },
          ],
          select: {
            id: true,
            rol: true,
            activo: true,
            barberiaId: true,
            barberia: {
              select: {
                nombre: true,
                cuentaId: true,
                cuenta: {
                  select: { plan: true },
                },
              },
            },
          },
        },
        barberoProfiles: {
          select: {
            id: true,
            barberiaId: true,
            nombre: true,
            apellido: true,
          },
        },
        authChallenges: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { createdAt: true },
        },
        trustedDevices: {
          orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
          take: 1,
          select: { lastUsedAt: true, createdAt: true },
        },
      },
    });

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: input.active ? 'SYSTEM_USER_ACTIVATED' : 'SYSTEM_USER_DEACTIVATED',
        entityType: 'Usuario',
        entityId: updatedUser.id,
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        metadataJson: {
          previousActive: existingUser.activo,
          nextActive: updatedUser.activo,
          platformRole: updatedUser.platformRole,
        },
      },
    });

    return serializeSystemUserRecord(updatedUser, {});
  });

  app.get('/system/benefits/templates', systemAccess, async () => {
    const templates = await prisma.benefitTemplate.findMany({
      orderBy: [
        { active: 'desc' },
        { createdAt: 'asc' },
      ],
      include: {
        benefitCodes: {
          select: {
            status: true,
            startsAt: true,
            expiresAt: true,
          },
        },
        assignments: {
          select: { id: true },
        },
      },
    });

    return {
      items: templates.map((template) => serializeBenefitTemplate(template)),
    };
  });

  app.post('/system/benefits/templates', systemAccess, async (request, reply) => {
    const input = benefitTemplateCreateSchema.parse(request.body ?? {});
    const code = normalizeBenefitTemplateCode(input.code);

    if (!code) {
      return reply.badRequest('El código del beneficio es inválido.');
    }
    const created = await prisma.benefitTemplate.create({
      data: {
        code,
        name: input.name,
        description: input.description ?? null,
        kind: 'ACCESS_OVERLAY',
        active: input.active,
        accessStatus: input.accessStatus,
        effectivePlan: input.effectivePlan ?? null,
        allowsPermanent: input.allowsPermanent,
        defaultDurationDays: input.defaultDurationDays ?? null,
        createdByUserId: request.authUser!.id,
        updatedByUserId: request.authUser!.id,
      },
    });

    await createAuditEntryIfNeeded({
      actorUserId: request.authUser!.id,
      action: 'BENEFIT_TEMPLATE_CREATED',
      entityType: 'BenefitTemplate',
      entityId: created.id,
      ...extractRequestMetadata(request),
      metadataJson: {
        code: created.code,
        accessStatus: created.accessStatus,
        effectivePlan: created.effectivePlan,
        allowsPermanent: created.allowsPermanent,
        defaultDurationDays: created.defaultDurationDays,
      },
    });

    reply.code(201);
    return serializeBenefitTemplate(created);
  });

  app.get('/system/benefits/codes', systemAccess, async (request) => {
    const query = benefitCodesQuerySchema.parse(request.query ?? {});
    const search = query.q?.trim();
    const now = new Date();
    const codes = await prisma.benefitCode.findMany({
      where: {
        ...(query.templateId ? { benefitTemplateId: query.templateId } : {}),
        ...(query.scope ? { scope: query.scope } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(search
          ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              { reason: { contains: search, mode: 'insensitive' } },
              { template: { code: { contains: search, mode: 'insensitive' } } },
              { template: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
          : {}),
      },
      include: {
        assignedReferrer: {
          select: {
            id: true,
            displayName: true,
            publicName: true,
            account: {
              select: {
                id: true,
                businessName: true,
              },
            },
          },
        },
        template: true,
      },
      orderBy: [
        { createdAt: 'desc' },
        { code: 'asc' },
      ],
      take: 100,
    });

    const items = codes.map((code) => serializeBenefitCode(code, now));

    return {
      items,
      summary: {
        total: items.length,
        active: items.filter((item) => item.status === 'ACTIVE').length,
        inactive: items.filter((item) => item.status === 'INACTIVE').length,
        expired: items.filter((item) => item.status === 'EXPIRED').length,
        revoked: items.filter((item) => item.status === 'REVOKED').length,
      },
    };
  });

  app.post('/system/benefits/codes', systemAccess, async (request, reply) => {
    const input = benefitCodeCreateSchema.parse(request.body ?? {});
    const template = await prisma.benefitTemplate.findUnique({ where: { id: input.benefitTemplateId } });
    if (!template) {
      return reply.notFound('No encontramos el template seleccionado para el código.');
    }

    const normalizedCode = validateBenefitCodeFormat(input.code);
    const startsAt = input.startsAt ? new Date(input.startsAt) : null;
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    const metadataJson = input.metadataJson === undefined ? undefined : input.metadataJson ?? Prisma.JsonNull;
    if (expiresAt && startsAt && expiresAt <= startsAt) {
      return reply.badRequest('La fecha de vencimiento debe ser posterior al inicio.');
    }

    try {
      const created = await prisma.benefitCode.create({
        data: {
          code: normalizedCode,
          benefitTemplateId: template.id,
          scope: input.scope,
          status: input.status,
          maxUses: input.maxUses ?? null,
          startsAt,
          expiresAt,
          createdByUserId: request.authUser!.id,
          reason: input.reason ?? null,
          metadataJson,
        },
        include: {
          assignedReferrer: {
            select: {
              id: true,
              displayName: true,
              publicName: true,
              account: {
                select: {
                  id: true,
                  businessName: true,
                },
              },
            },
          },
          template: true,
        },
      });

      await createAuditEntryIfNeeded({
        actorUserId: request.authUser!.id,
        action: 'BENEFIT_CODE_CREATED',
        entityType: 'BenefitCode',
        entityId: created.id,
        ...extractRequestMetadata(request),
        metadataJson: {
          code: created.code,
          benefitTemplateId: created.benefitTemplateId,
          scope: created.scope,
          status: created.status,
          maxUses: created.maxUses,
          startsAt: created.startsAt?.toISOString() ?? null,
          expiresAt: created.expiresAt?.toISOString() ?? null,
          reason: created.reason,
        },
      });

      reply.code(201);
      return serializeBenefitCode(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return reply.conflict('Ya existe un código de beneficio con ese valor.');
      }

      throw error;
    }
  });

  app.get('/system/benefits/codes/:codeId', systemAccess, async (request, reply) => {
    const params = request.params as { codeId?: string };
    const codeId = params.codeId?.trim();
    if (!codeId) {
      return reply.badRequest('Falta el código de beneficio.');
    }

    const code = await prisma.benefitCode.findUnique({
      where: { id: codeId },
      include: {
        assignedReferrer: {
          select: {
            id: true,
            displayName: true,
            publicName: true,
            account: {
              select: {
                id: true,
                businessName: true,
              },
            },
          },
        },
        template: true,
      },
    });
    if (!code) {
      return reply.notFound('No encontramos el código solicitado.');
    }

    return serializeBenefitCode(code);
  });

  app.patch('/system/benefits/codes/:codeId', systemAccess, async (request, reply) => {
    const params = request.params as { codeId?: string };
    const codeId = params.codeId?.trim();
    if (!codeId) {
      return reply.badRequest('Falta el código de beneficio.');
    }

    const input = benefitCodeUpdateSchema.parse(request.body ?? {});
    const current = await prisma.benefitCode.findUnique({
      where: { id: codeId },
      include: { template: true },
    });
    if (!current) {
      return reply.notFound('No encontramos el código solicitado.');
    }

    const nextTemplateId = input.benefitTemplateId ?? current.benefitTemplateId;
    if (nextTemplateId !== current.benefitTemplateId) {
      const nextTemplate = await prisma.benefitTemplate.findUnique({ where: { id: nextTemplateId } });
      if (!nextTemplate) {
        return reply.notFound('No encontramos el template seleccionado para el código.');
      }
    }

    const startsAt = input.startsAt === undefined ? current.startsAt : (input.startsAt ? new Date(input.startsAt) : null);
    const expiresAt = input.expiresAt === undefined ? current.expiresAt : (input.expiresAt ? new Date(input.expiresAt) : null);
    const metadataJson = input.metadataJson === undefined ? undefined : input.metadataJson ?? Prisma.JsonNull;
    if (expiresAt && startsAt && expiresAt <= startsAt) {
      return reply.badRequest('La fecha de vencimiento debe ser posterior al inicio.');
    }

    const maxUses = input.maxUses === undefined ? current.maxUses : input.maxUses;
    if (maxUses !== null && maxUses < current.usedCount) {
      return reply.conflict('El máximo de usos no puede quedar por debajo del contador actual.');
    }

    try {
      const updated = await prisma.benefitCode.update({
        where: { id: codeId },
        data: {
          code: input.code === undefined ? undefined : validateBenefitCodeFormat(input.code),
          benefitTemplateId: input.benefitTemplateId,
          scope: input.scope,
          status: input.status,
          maxUses,
          startsAt,
          expiresAt,
          reason: input.reason === undefined ? undefined : input.reason,
          metadataJson,
        },
        include: {
          assignedReferrer: {
            select: {
              id: true,
              displayName: true,
              publicName: true,
              account: {
                select: {
                  id: true,
                  businessName: true,
                },
              },
            },
          },
          template: true,
        },
      });

      await createAuditEntryIfNeeded({
        actorUserId: request.authUser!.id,
        action: 'BENEFIT_CODE_UPDATED',
        entityType: 'BenefitCode',
        entityId: updated.id,
        ...extractRequestMetadata(request),
        metadataJson: {
          code: updated.code,
          benefitTemplateId: updated.benefitTemplateId,
          scope: updated.scope,
          status: updated.status,
          maxUses: updated.maxUses,
          startsAt: updated.startsAt?.toISOString() ?? null,
          expiresAt: updated.expiresAt?.toISOString() ?? null,
          reason: updated.reason,
        },
      });

      return serializeBenefitCode(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return reply.conflict('Ya existe un código de beneficio con ese valor.');
      }

      throw error;
    }
  });

  app.patch('/system/benefits/codes/:codeId/status', systemAccess, async (request, reply) => {
    const params = request.params as { codeId?: string };
    const codeId = params.codeId?.trim();
    if (!codeId) {
      return reply.badRequest('Falta el código de beneficio.');
    }

    const input = benefitCodeStatusSchema.parse(request.body ?? {});
    const updated = await prisma.benefitCode.update({
      where: { id: codeId },
      data: {
        status: input.status,
      },
      include: {
        assignedReferrer: {
          select: {
            id: true,
            displayName: true,
            publicName: true,
            account: {
              select: {
                id: true,
                businessName: true,
              },
            },
          },
        },
        template: true,
      },
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return null;
      }

      throw error;
    });

    if (!updated) {
      return reply.notFound('No encontramos el código solicitado.');
    }

    await createAuditEntryIfNeeded({
      actorUserId: request.authUser!.id,
      action: 'BENEFIT_CODE_STATUS_UPDATED',
      entityType: 'BenefitCode',
      entityId: updated.id,
      ...extractRequestMetadata(request),
      metadataJson: {
        code: updated.code,
        status: updated.status,
      },
    });

    return serializeBenefitCode(updated);
  });

  app.patch('/system/benefits/templates/:templateId', systemAccess, async (request, reply) => {
    const params = request.params as { templateId?: string };
    const templateId = params.templateId?.trim();
    if (!templateId) {
      return reply.badRequest('Falta el template a actualizar.');
    }

    const input = benefitTemplateUpdateSchema.parse(request.body ?? {});
    const existing = await prisma.benefitTemplate.findUnique({ where: { id: templateId } });
    if (!existing) {
      return reply.notFound('No encontramos el beneficio solicitado.');
    }

    const updated = await prisma.benefitTemplate.update({
      where: { id: templateId },
      data: {
        ...(input.code ? { code: normalizeBenefitTemplateCode(input.code) } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description ?? null } : {}),
        ...(input.active !== undefined ? { active: input.active } : {}),
        ...(input.accessStatus !== undefined ? { accessStatus: input.accessStatus } : {}),
        ...(input.effectivePlan !== undefined ? { effectivePlan: input.effectivePlan ?? null } : {}),
        ...(input.allowsPermanent !== undefined ? { allowsPermanent: input.allowsPermanent } : {}),
        ...(input.defaultDurationDays !== undefined ? { defaultDurationDays: input.defaultDurationDays ?? null } : {}),
        updatedByUserId: request.authUser!.id,
      },
    });

    await createAuditEntryIfNeeded({
      actorUserId: request.authUser!.id,
      action: 'BENEFIT_TEMPLATE_UPDATED',
      entityType: 'BenefitTemplate',
      entityId: updated.id,
      ...extractRequestMetadata(request),
      metadataJson: {
        previousValue: serializeBenefitTemplate(existing as typeof updated),
        newValue: serializeBenefitTemplate(updated),
      },
    });

    return serializeBenefitTemplate(updated);
  });

  app.get('/system/benefits/accounts', systemAccess, async (request) => {
    const query = benefitAccountsSearchQuerySchema.parse(request.query ?? {});
    const search = query.q?.trim();
    const items = await prisma.cuenta.findMany({
      where: search
        ? {
          OR: [
            { id: { contains: search, mode: 'insensitive' } },
            { businessName: { contains: search, mode: 'insensitive' } },
            { slug: { contains: search, mode: 'insensitive' } },
            { owner: { email: { contains: search, mode: 'insensitive' } } },
            { owner: { nombre: { contains: search, mode: 'insensitive' } } },
            { owner: { apellido: { contains: search, mode: 'insensitive' } } },
          ],
        }
        : {},
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        businessName: true,
        plan: true,
        isActive: true,
        owner: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            email: true,
          },
        },
      },
    });

    return { items };
  });

  app.get('/system/benefits/assignments', systemAccess, async (request) => {
    const query = benefitAssignmentsQuerySchema.parse(request.query ?? {});
    const now = new Date();
    const search = query.q?.trim();
    const assignments = await prisma.benefitAssignment.findMany({
      where: {
        ...(query.accountId ? { accountId: query.accountId } : {}),
        ...(query.templateId ? { templateId: query.templateId } : {}),
        ...(search
          ? {
            OR: [
              { id: { contains: search, mode: 'insensitive' } },
              { account: { id: { contains: search, mode: 'insensitive' } } },
              { account: { businessName: { contains: search, mode: 'insensitive' } } },
              { account: { owner: { email: { contains: search, mode: 'insensitive' } } } },
              { template: { code: { contains: search, mode: 'insensitive' } } },
              { template: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
          : {}),
      },
      orderBy: [
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
      take: 100,
      include: {
        template: true,
        benefitCode: true,
        account: {
          include: {
            owner: {
              select: {
                id: true,
                nombre: true,
                apellido: true,
                email: true,
              },
            },
          },
        },
        accessOverlay: true,
      },
    });

    const actorMap = await loadBenefitActorMap(assignments.flatMap((assignment) => [
      assignment.grantedByUserId,
      assignment.revokedByUserId ?? '',
    ]));

    const items = assignments
      .map((assignment) => serializeBenefitAssignment(assignment as never, now, actorMap))
      .filter((assignment) => query.status === 'ALL' || assignment.status === query.status);

    return {
      items,
      summary: {
        total: items.length,
        active: items.filter((item) => item.status === 'ACTIVE').length,
        revoked: items.filter((item) => item.status === 'REVOKED').length,
        expired: items.filter((item) => item.status === 'EXPIRED').length,
      },
    };
  });

  app.post('/system/benefits/assignments', systemAccess, async (request, reply) => {
    const input = benefitAssignmentCreateSchema.parse(request.body ?? {});
    const template = await prisma.benefitTemplate.findUnique({ where: { id: input.templateId } });
    if (!template || !template.active) {
      return reply.notFound('No encontramos un beneficio activo para asignar.');
    }

    const account = await prisma.cuenta.findUnique({
      where: { id: input.accountId },
      include: {
        owner: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            email: true,
          },
        },
      },
    });
    if (!account) {
      return reply.notFound('No encontramos la cuenta seleccionada.');
    }

    const startsAt = input.startsAt ? new Date(input.startsAt) : new Date();
    let endsAt: Date | null = null;
    if (input.permanent) {
      if (!template.allowsPermanent) {
        return reply.conflict('Este beneficio no permite asignación permanente.');
      }

      if (input.endsAt || input.durationDays) {
        return reply.badRequest('Una asignación permanente no puede tener vencimiento.');
      }
    } else if (input.endsAt) {
      endsAt = new Date(input.endsAt);
    } else if (input.durationDays) {
      endsAt = addDays(startsAt, input.durationDays);
    } else if (template.defaultDurationDays) {
      endsAt = addDays(startsAt, template.defaultDurationDays);
    } else {
      return reply.badRequest('Debés informar vencimiento o usar un template con duración por defecto.');
    }

    if (endsAt && endsAt <= startsAt) {
      return reply.badRequest('La fecha de vencimiento debe ser posterior al inicio.');
    }

    const conflictingAssignment = await findConflictingBenefitAssignment(account.id, {
      startsAt,
      endsAt,
      permanent: input.permanent,
    });
    if (conflictingAssignment) {
      return reply.conflict('La cuenta ya tiene un overlay activo aplicable. Revocalo o esperá a que venza antes de otorgar otro beneficio.');
    }

    const assignment = await prisma.benefitAssignment.create({
      data: {
        templateId: template.id,
        accountId: account.id,
        note: input.reason,
        startsAt,
        endsAt,
        permanent: input.permanent,
        grantedByUserId: request.authUser!.id,
        accessOverlay: {
          create: {
            accountId: account.id,
            displayName: template.name,
            reasonCode: template.code,
            accessStatus: template.accessStatus,
            effectivePlan: template.effectivePlan,
            startsAt,
            endsAt,
            permanent: input.permanent,
            metadataJson: {
              assignmentReason: input.reason,
              templateCode: template.code,
              templateKind: template.kind,
            },
          },
        },
      },
      include: {
        template: true,
        benefitCode: true,
        account: {
          include: {
            owner: {
              select: {
                id: true,
                nombre: true,
                apellido: true,
                email: true,
              },
            },
          },
        },
        accessOverlay: true,
      },
    });

    await createAuditEntryIfNeeded({
      actorUserId: request.authUser!.id,
      action: 'BENEFIT_ASSIGNMENT_CREATED',
      entityType: 'BenefitAssignment',
      entityId: assignment.id,
      ...extractRequestMetadata(request),
      metadataJson: {
        accountId: assignment.accountId,
        templateId: assignment.templateId,
        overlayId: assignment.accessOverlay?.id ?? null,
        reason: assignment.note,
        permanent: assignment.permanent,
        startsAt: assignment.startsAt.toISOString(),
        endsAt: assignment.endsAt?.toISOString() ?? null,
      },
    });

    const actorMap = await loadBenefitActorMap([assignment.grantedByUserId]);

    reply.code(201);
    return serializeBenefitAssignment(assignment as never, new Date(), actorMap);
  });

  app.post('/system/benefits/codes/:codeId/apply', systemAccess, async (request, reply) => {
    const params = request.params as { codeId?: string };
    const codeId = params.codeId?.trim();
    if (!codeId) {
      return reply.badRequest('Falta el código de beneficio.');
    }

    const input = benefitCodeApplySchema.parse(request.body ?? {});

    try {
      const applied = await applyBenefitCodeToAccount({
        codeId,
        accountId: input.accountId,
        createdByUserId: request.authUser!.id,
        reason: input.reason,
        source: input.source,
      });

      await createAuditEntryIfNeeded({
        actorUserId: request.authUser!.id,
        action: 'BENEFIT_CODE_APPLIED',
        entityType: 'BenefitCode',
        entityId: applied.benefitCode.id,
        ...extractRequestMetadata(request),
        metadataJson: {
          code: applied.benefitCode.code,
          accountId: applied.assignment.accountId,
          assignmentId: applied.assignment.id,
          templateId: applied.assignment.templateId,
          overlayId: applied.assignment.accessOverlay?.id ?? null,
          reason: input.reason,
          source: input.source,
        },
      });

      const actorMap = await loadBenefitActorMap([applied.assignment.grantedByUserId]);
      reply.code(201);
      return serializeBenefitAssignment(applied.assignment as never, new Date(), actorMap);
    } catch (error) {
      if (error instanceof Error && 'statusCode' in error) {
        return reply.code((error as BenefitCodeValidationError).statusCode).send({ message: error.message });
      }

      throw error;
    }
  });

  app.post('/system/benefits/codes/apply', systemAccess, async (request, reply) => {
    const input = benefitCodeApplyByCodeSchema.parse(request.body ?? {});

    try {
      const applied = await applyBenefitCodeToAccount({
        code: normalizeBenefitCode(input.code),
        accountId: input.accountId,
        createdByUserId: request.authUser!.id,
        reason: input.reason,
        source: input.source,
      });

      await createAuditEntryIfNeeded({
        actorUserId: request.authUser!.id,
        action: 'BENEFIT_CODE_APPLIED',
        entityType: 'BenefitCode',
        entityId: applied.benefitCode.id,
        ...extractRequestMetadata(request),
        metadataJson: {
          code: applied.benefitCode.code,
          accountId: applied.assignment.accountId,
          assignmentId: applied.assignment.id,
          templateId: applied.assignment.templateId,
          overlayId: applied.assignment.accessOverlay?.id ?? null,
          reason: input.reason,
          source: input.source,
        },
      });

      const actorMap = await loadBenefitActorMap([applied.assignment.grantedByUserId]);
      reply.code(201);
      return serializeBenefitAssignment(applied.assignment as never, new Date(), actorMap);
    } catch (error) {
      if (error instanceof Error && 'statusCode' in error) {
        return reply.code((error as BenefitCodeValidationError).statusCode).send({ message: error.message });
      }

      throw error;
    }
  });

  app.post('/system/benefits/assignments/:assignmentId/revoke', systemAccess, async (request, reply) => {
    const params = request.params as { assignmentId?: string };
    const assignmentId = params.assignmentId?.trim();
    if (!assignmentId) {
      return reply.badRequest('Falta la asignación a revocar.');
    }

    const input = benefitAssignmentRevokeSchema.parse(request.body ?? {});
    const current = await prisma.benefitAssignment.findUnique({
      where: { id: assignmentId },
      include: {
        template: true,
        benefitCode: true,
        account: {
          include: {
            owner: {
              select: {
                id: true,
                nombre: true,
                apellido: true,
                email: true,
              },
            },
          },
        },
        accessOverlay: true,
      },
    });

    if (!current) {
      return reply.notFound('No encontramos la asignación solicitada.');
    }

    const effectiveStatus = getEffectiveBenefitLifecycleStatus({
      status: current.status,
      endsAt: current.endsAt,
      permanent: current.permanent,
    });
    if (effectiveStatus !== 'ACTIVE') {
      return reply.conflict('La asignación ya no está activa.');
    }

    const revoked = await prisma.benefitAssignment.update({
      where: { id: assignmentId },
      data: {
        status: 'REVOKED',
        revokedAt: new Date(),
        revokedByUserId: request.authUser!.id,
        revokeReason: input.reason,
        accessOverlay: current.accessOverlay
          ? {
            update: {
              status: 'REVOKED',
              revokedAt: new Date(),
            },
          }
          : undefined,
      },
      include: {
        template: true,
        benefitCode: true,
        account: {
          include: {
            owner: {
              select: {
                id: true,
                nombre: true,
                apellido: true,
                email: true,
              },
            },
          },
        },
        accessOverlay: true,
      },
    });

    await createAuditEntryIfNeeded({
      actorUserId: request.authUser!.id,
      action: 'BENEFIT_ASSIGNMENT_REVOKED',
      entityType: 'BenefitAssignment',
      entityId: revoked.id,
      ...extractRequestMetadata(request),
      metadataJson: {
        accountId: revoked.accountId,
        templateId: revoked.templateId,
        overlayId: revoked.accessOverlay?.id ?? null,
        revokeReason: revoked.revokeReason,
      },
    });

    const actorMap = await loadBenefitActorMap([revoked.grantedByUserId, revoked.revokedByUserId ?? '']);

    return serializeBenefitAssignment(revoked as never, new Date(), actorMap);
  });

  app.get('/system/marketing/geo/provinces', systemAccess, async () => {
    const items = await listGeoProvinces();

    return {
      items: items.map((item) => ({
        id: item.id,
        countryCode: item.countryCode,
        code: item.code,
        name: item.name,
        slug: item.slug,
        georefId: item.georefId,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        counts: {
          cities: item._count.cities,
        },
      })),
    };
  });

  app.get('/system/marketing/geo/cities', systemAccess, async (request) => {
    const query = marketingGeoCitiesQuerySchema.parse(request.query ?? {});
    const items = await listGeoCities({
      provinceId: query.provinceId,
      eligibleOnly: query.eligibleOnly,
      discoveryStatus: query.discoveryStatus,
      outreachStatus: query.outreachStatus,
      search: query.search,
    });

    return {
      items: items.map((item) => ({
        id: item.id,
        countryCode: item.countryCode,
        name: item.name,
        slug: item.slug,
        georefId: item.georefId,
        indecCode: item.indecCode,
        population: item.population,
        populationYear: item.populationYear,
        populationSource: item.populationSource,
        eligibleForLaunch: item.eligibleForLaunch,
        marketTier: item.marketTier,
        latitude: item.latitude,
        longitude: item.longitude,
        discoveryStatus: item.discoveryStatus,
        discoveredAt: item.discoveredAt,
        discoveryForcedAt: item.discoveryForcedAt,
        discoveryRunCount: item.discoveryRunCount,
        outreachStatus: item.outreachStatus,
        outreachStartedAt: item.outreachStartedAt,
        outreachExhaustedAt: item.outreachExhaustedAt,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        province: item.province,
      })),
    };
  });

  app.post('/system/marketing/geo/preview/bootstrap', systemAccess, async (request, reply) => {
    const input = marketingGeoPreviewBootstrapSchema.parse(request.body ?? {});
    try {
      const result = await bootstrapPreviewGeoMarket({
        resetOperationalStatuses: input.resetOperationalStatuses,
      });

      return {
        summary: result.summary,
        items: result.items.map((item) => ({
          id: item.id,
          countryCode: item.countryCode,
          name: item.name,
          slug: item.slug,
          georefId: item.georefId,
          indecCode: item.indecCode,
          population: item.population,
          populationYear: item.populationYear,
          populationSource: item.populationSource,
          eligibleForLaunch: item.eligibleForLaunch,
          marketTier: item.marketTier,
          latitude: item.latitude,
          longitude: item.longitude,
          discoveryStatus: item.discoveryStatus,
          discoveredAt: item.discoveredAt,
          discoveryForcedAt: item.discoveryForcedAt,
          discoveryRunCount: item.discoveryRunCount,
          outreachStatus: item.outreachStatus,
          outreachStartedAt: item.outreachStartedAt,
          outreachExhaustedAt: item.outreachExhaustedAt,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          province: item.province,
        })),
      };
    } catch (error) {
      if (isGeoMarketStorageUnavailable(error)) {
        return reply.code(503).send({
          error: 'GEO_MARKET_STORAGE_UNAVAILABLE',
          message: 'La base geográfica no está disponible en esta base de datos. Aplicá la migración 20260618110000_add_marketing_geo_foundation y reintentá.',
        });
      }

      throw error;
    }
  });

  app.post('/system/marketing/geo/import-argentina', systemAccess, async (request, reply) => {
    const input = marketingGeoArgentinaImportSchema.parse(request.body ?? {});
    try {
      const result = await importArgentinaGeoMarket({
        dryRun: input.dryRun,
        minPopulation: input.minPopulation,
        resetOperationalStatuses: input.resetOperationalStatuses,
        sampleSize: input.sampleSize,
      });

      return result;
    } catch (error) {
      if (isGeoMarketStorageUnavailable(error)) {
        return reply.code(503).send({
          error: 'GEO_MARKET_STORAGE_UNAVAILABLE',
          message: 'La base geográfica no está disponible en esta base de datos. Aplicá la migración 20260618110000_add_marketing_geo_foundation y reintentá.',
        });
      }

      throw error;
    }
  });

  app.post('/system/marketing/discovery/cities/:cityId/run', systemAccess, async (request, reply) => {
    const params = request.params as { cityId?: string };
    const cityId = params.cityId?.trim();

    if (!cityId) {
      return reply.badRequest('Falta la ciudad a procesar.');
    }

    const input = marketingDiscoveryRunCreateSchema.parse(request.body ?? {});

    try {
      const run = await runMarketingDiscovery({
        cityId,
        campaignId: input.campaignId ?? null,
        benefitCodeId: input.benefitCodeId ?? null,
        messageTemplateId: input.messageTemplateId ?? null,
        messageTemplateIdsByChannel: input.messageTemplateIdsByChannel,
        createOutreachQueue: input.createOutreachQueue,
        force: input.force,
        reason: input.reason ?? null,
        requestedByUserId: request.authUser!.id,
      });

      reply.code(201);
      return run;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'DISCOVERY_FAILED';
      const statusCode = typeof (error as { statusCode?: number }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;

      return reply.code(statusCode).send({
        error: message,
        message,
      });
    }
  });

  app.get('/system/marketing/discovery-runs', systemAccess, async (request) => {
    const query = marketingDiscoveryRunsQuerySchema.parse(request.query ?? {});
    const items = await listMarketingDiscoveryRuns(query);

    return {
      items,
    };
  });

  app.get('/system/marketing/outreach-queue', systemAccess, async (request) => {
    const query = marketingOutreachQueueQuerySchema.parse(request.query ?? {});
    const items = await listMarketingOutreachQueueItems(query);

    return {
      items,
    };
  });

  app.get('/system/marketing/outreach-queue/rendered', systemAccess, async (request) => {
    const query = marketingOutreachQueueQuerySchema.parse(request.query ?? {});
    const items = await listRenderedMarketingOutreachQueueItems(query);

    return {
      items,
    };
  });

  app.get('/system/marketing/message-templates', systemAccess, async () => {
    const items = await listMarketingMessageTemplates();

    return {
      items,
    };
  });

  app.post('/system/marketing/message-templates', systemAccess, async (request, reply) => {
    const input = marketingMessageTemplateCreateSchema.parse(request.body ?? {});
    const validation = validateMarketingTemplateVariables({
      subjectTemplate: input.subjectTemplate ?? null,
      bodyTemplate: input.bodyTemplate,
    });

    if (!validation.valid) {
      return reply.badRequest(`Variables no permitidas: ${validation.invalidVariables.join(', ')}`);
    }

    try {
      const created = await createMarketingMessageTemplate({
        code: input.code,
        name: input.name,
        channel: input.channel,
        active: input.active,
        isDefault: input.isDefault,
        subjectTemplate: input.subjectTemplate ?? null,
        bodyTemplate: input.bodyTemplate,
        notes: input.notes ?? null,
      });

      reply.code(201);
      return created;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return reply.badRequest('Ya existe un template con ese código.');
      }

      const message = error instanceof Error ? error.message : 'MARKETING_MESSAGE_TEMPLATE_CREATE_FAILED';
      const statusCode = typeof (error as { statusCode?: number }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;

      if (message === 'INVALID_TEMPLATE_CODE') {
        return reply.badRequest('El código del template es inválido.');
      }

      if (message === 'BODY_TEMPLATE_REQUIRED') {
        return reply.badRequest('El bodyTemplate no puede estar vacío.');
      }

      return reply.code(statusCode).send({ error: message, message });
    }
  });

  app.patch('/system/marketing/message-templates/:templateId', systemAccess, async (request, reply) => {
    const params = request.params as { templateId?: string };
    const templateId = params.templateId?.trim();

    if (!templateId) {
      return reply.badRequest('Falta el template de marketing a actualizar.');
    }

    const input = marketingMessageTemplateUpdateSchema.parse(request.body ?? {});
    if (input.code !== undefined && !normalizeMarketingMessageTemplateCode(input.code)) {
      return reply.badRequest('El código del template es inválido.');
    }

    const validation = validateMarketingTemplateVariables({
      subjectTemplate: input.subjectTemplate,
      bodyTemplate: input.bodyTemplate ?? 'placeholder',
    });

    if (input.bodyTemplate !== undefined && !input.bodyTemplate.trim()) {
      return reply.badRequest('El bodyTemplate no puede estar vacío.');
    }

    if (!validation.valid) {
      return reply.badRequest(`Variables no permitidas: ${validation.invalidVariables.join(', ')}`);
    }

    try {
      return await updateMarketingMessageTemplate({
        templateId,
        code: input.code,
        name: input.name,
        channel: input.channel,
        active: input.active,
        isDefault: input.isDefault,
        subjectTemplate: input.subjectTemplate,
        bodyTemplate: input.bodyTemplate,
        notes: input.notes,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return reply.badRequest('Ya existe un template con ese código.');
      }

      const message = error instanceof Error ? error.message : 'MARKETING_MESSAGE_TEMPLATE_UPDATE_FAILED';
      const statusCode = typeof (error as { statusCode?: number }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;

      if (message === 'INVALID_TEMPLATE_CODE') {
        return reply.badRequest('El código del template es inválido.');
      }

      if (message === 'BODY_TEMPLATE_REQUIRED') {
        return reply.badRequest('El bodyTemplate no puede estar vacío.');
      }

      if (message === 'TEMPLATE_NOT_FOUND') {
        return reply.notFound('No encontramos el template solicitado.');
      }

      return reply.code(statusCode).send({ error: message, message });
    }
  });

  app.patch('/system/marketing/outreach-queue/:itemId/status', systemAccess, async (request, reply) => {
    const params = request.params as { itemId?: string };
    const itemId = params.itemId?.trim();

    if (!itemId) {
      return reply.badRequest('Falta el item de outreach a actualizar.');
    }

    const input = marketingOutreachQueueStatusUpdateSchema.parse(request.body ?? {});

    try {
      return await updateMarketingOutreachQueueItem({
        itemId,
        status: input.status,
        errorMessage: input.errorMessage ?? null,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'OUTREACH_QUEUE_UPDATE_FAILED';
      const statusCode = typeof (error as { statusCode?: number }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;

      return reply.code(statusCode).send({
        error: message,
        message,
      });
    }
  });

  app.get('/system/marketing/campaigns', systemAccess, async (request) => {
    const query = marketingCampaignQuerySchema.parse(request.query ?? {});
    const search = query.q?.trim();
    const items = await prisma.marketingCampaign.findMany({
      where: {
        status: query.status,
        ...(search
          ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
              { description: { contains: search, mode: 'insensitive' } },
            ],
          }
          : {}),
      },
      include: {
        defaultBenefitCode: {
          select: {
            id: true,
            code: true,
            template: {
              select: {
                id: true,
                name: true,
                effectivePlan: true,
              },
            },
          },
        },
        _count: {
          select: {
            prospects: true,
            attributions: true,
          },
        },
      },
      orderBy: [
        { createdAt: 'desc' },
        { code: 'asc' },
      ],
      take: 100,
    });

    return {
      items: items.map((item) => ({
        id: item.id,
        code: item.code,
        name: item.name,
        description: item.description,
        status: item.status,
        channel: item.channel,
        utmSource: item.utmSource,
        utmMedium: normalizeMarketingUtmMedium(item.utmMedium),
        landingPath: item.landingPath,
        sharePath: buildMarketingCampaignSharePath({
          landingPath: item.landingPath,
          campaignCode: item.code,
          defaultBenefitCode: item.defaultBenefitCode,
          utmSource: item.utmSource,
          utmMedium: item.utmMedium,
        }),
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        notes: item.notes,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        defaultBenefitCode: item.defaultBenefitCode,
        counts: item._count,
      })),
    };
  });

  app.post('/system/marketing/campaigns', systemAccess, async (request, reply) => {
    const input = marketingCampaignCreateSchema.parse(request.body ?? {});
    const code = normalizeMarketingCampaignCode(input.code);

    if (!code) {
      return reply.badRequest('El código de campaña es inválido.');
    }

    const defaultBenefitCode = input.defaultBenefitCodeId
      ? await prisma.benefitCode.findUnique({
        where: { id: input.defaultBenefitCodeId },
        select: {
          id: true,
          code: true,
          template: {
            select: {
              effectivePlan: true,
            },
          },
        },
      })
      : null;

    if (input.defaultBenefitCodeId && !defaultBenefitCode) {
      return reply.notFound('No encontramos el BenefitCode seleccionado para la campaña.');
    }

    const created = await prisma.marketingCampaign.create({
      data: {
        code,
        name: input.name,
        description: input.description ?? null,
        status: input.status,
        channel: input.channel ?? null,
        utmSource: input.utmSource ?? null,
        utmMedium: normalizeMarketingUtmMedium(input.utmMedium),
        landingPath: input.landingPath ?? null,
        sharePath: buildMarketingCampaignSharePath({
          landingPath: input.landingPath ?? null,
          campaignCode: code,
          defaultBenefitCode,
          utmSource: input.utmSource ?? null,
          utmMedium: normalizeMarketingUtmMedium(input.utmMedium),
        }),
        defaultBenefitCodeId: defaultBenefitCode?.id ?? null,
        startsAt: input.startsAt ? new Date(input.startsAt) : null,
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
        notes: input.notes ?? null,
        createdByUserId: request.authUser!.id,
        updatedByUserId: request.authUser!.id,
      },
      include: {
        defaultBenefitCode: {
          select: {
            id: true,
            code: true,
            template: {
              select: {
                id: true,
                name: true,
                effectivePlan: true,
              },
            },
          },
        },
        _count: {
          select: {
            prospects: true,
            attributions: true,
          },
        },
      },
    });

    reply.code(201);
    return {
      id: created.id,
      code: created.code,
      name: created.name,
      description: created.description,
      status: created.status,
      channel: created.channel,
      utmSource: created.utmSource,
      utmMedium: normalizeMarketingUtmMedium(created.utmMedium),
      landingPath: created.landingPath,
      sharePath: created.sharePath,
      startsAt: created.startsAt,
      endsAt: created.endsAt,
      notes: created.notes,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      defaultBenefitCode: created.defaultBenefitCode,
      counts: created._count,
    };
  });

  app.patch('/system/marketing/campaigns/:campaignId', systemAccess, async (request, reply) => {
    const params = request.params as { campaignId?: string };
    const campaignId = params.campaignId?.trim();

    if (!campaignId) {
      return reply.badRequest('Falta la campaña a actualizar.');
    }

    const input = marketingCampaignUpdateSchema.parse(request.body ?? {});
    const current = await prisma.marketingCampaign.findUnique({
      where: { id: campaignId },
      include: {
        defaultBenefitCode: {
          select: {
            id: true,
            code: true,
            template: {
              select: {
                effectivePlan: true,
              },
            },
          },
        },
      },
    });

    if (!current) {
      return reply.notFound('No encontramos la campaña solicitada.');
    }

    const nextCode = input.code === undefined ? current.code : normalizeMarketingCampaignCode(input.code);
    if (!nextCode) {
      return reply.badRequest('El código de campaña es inválido.');
    }

    const defaultBenefitCode = input.defaultBenefitCodeId === undefined
      ? current.defaultBenefitCode
      : input.defaultBenefitCodeId
        ? await prisma.benefitCode.findUnique({
          where: { id: input.defaultBenefitCodeId },
          select: {
            id: true,
            code: true,
            template: {
              select: {
                effectivePlan: true,
              },
            },
          },
        })
        : null;

    if (input.defaultBenefitCodeId && !defaultBenefitCode) {
      return reply.notFound('No encontramos el BenefitCode seleccionado para la campaña.');
    }

    const updated = await prisma.marketingCampaign.update({
      where: { id: campaignId },
      data: {
        code: nextCode,
        name: input.name,
        description: input.description === undefined ? undefined : input.description ?? null,
        status: input.status,
        channel: input.channel === undefined ? undefined : input.channel ?? null,
        utmSource: input.utmSource === undefined ? undefined : input.utmSource ?? null,
        utmMedium: input.utmMedium === undefined ? undefined : normalizeMarketingUtmMedium(input.utmMedium),
        landingPath: input.landingPath === undefined ? undefined : input.landingPath ?? null,
        sharePath: buildMarketingCampaignSharePath({
          landingPath: input.landingPath === undefined ? current.landingPath : input.landingPath ?? null,
          campaignCode: nextCode,
          defaultBenefitCode,
          utmSource: input.utmSource === undefined ? current.utmSource : input.utmSource ?? null,
          utmMedium: input.utmMedium === undefined ? current.utmMedium : normalizeMarketingUtmMedium(input.utmMedium),
        }),
        defaultBenefitCodeId: input.defaultBenefitCodeId === undefined ? undefined : defaultBenefitCode?.id ?? null,
        startsAt: input.startsAt === undefined ? undefined : input.startsAt ? new Date(input.startsAt) : null,
        endsAt: input.endsAt === undefined ? undefined : input.endsAt ? new Date(input.endsAt) : null,
        notes: input.notes === undefined ? undefined : input.notes ?? null,
        updatedByUserId: request.authUser!.id,
      },
      include: {
        defaultBenefitCode: {
          select: {
            id: true,
            code: true,
            template: {
              select: {
                id: true,
                name: true,
                effectivePlan: true,
              },
            },
          },
        },
        _count: {
          select: {
            prospects: true,
            attributions: true,
          },
        },
      },
    });

    return {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      description: updated.description,
      status: updated.status,
      channel: updated.channel,
      utmSource: updated.utmSource,
      utmMedium: normalizeMarketingUtmMedium(updated.utmMedium),
      landingPath: updated.landingPath,
      sharePath: updated.sharePath,
      startsAt: updated.startsAt,
      endsAt: updated.endsAt,
      notes: updated.notes,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      defaultBenefitCode: updated.defaultBenefitCode,
      counts: updated._count,
    };
  });

  app.get('/system/marketing/prospects', systemAccess, async (request) => {
    const query = marketingProspectQuerySchema.parse(request.query ?? {});
    const search = query.search?.trim() ?? query.q?.trim();
    const items = await prisma.marketingProspect.findMany({
      where: {
        status: query.status,
        campaignId: query.campaignId,
        source: query.source,
        geoCityId: query.geoCityId,
        businessType: query.businessType,
        hasContact: query.hasContact,
        city: query.city ? { contains: query.city, mode: 'insensitive' } : undefined,
        province: query.province ? { contains: query.province, mode: 'insensitive' } : undefined,
        ...(search
          ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { businessName: { contains: search, mode: 'insensitive' } },
              { instagram: { contains: search, mode: 'insensitive' } },
              { website: { contains: search, mode: 'insensitive' } },
              { city: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { whatsapp: { contains: search, mode: 'insensitive' } },
            ],
          }
          : {}),
      },
      include: {
        campaign: {
          select: {
            id: true,
            code: true,
            name: true,
            status: true,
          },
        },
        geoCity: {
          select: {
            id: true,
            name: true,
            province: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
        convertedAccount: {
          select: {
            id: true,
            businessName: true,
          },
        },
      },
      orderBy: [
        { createdAt: 'desc' },
      ],
      take: 100,
    });

    return {
      items,
    };
  });

  app.post('/system/marketing/prospects', systemAccess, async (request, reply) => {
    const input = marketingProspectCreateSchema.parse(request.body ?? {});

    if (input.campaignId) {
      const campaign = await prisma.marketingCampaign.findUnique({
        where: { id: input.campaignId },
        select: { id: true },
      });

      if (!campaign) {
        return reply.notFound('No encontramos la campaña seleccionada para el prospecto.');
      }
    }

    const now = new Date();
    const created = await prisma.marketingProspect.create({
      data: {
        fullName: input.fullName,
        businessName: input.businessName ?? null,
        businessType: input.businessType ?? null,
        instagram: input.instagram ?? null,
        website: input.website ?? null,
        facebookUrl: input.facebookUrl ?? null,
        tiktokUrl: input.tiktokUrl ?? null,
        city: input.city ?? null,
        province: input.province ?? null,
        country: input.country ?? null,
        whatsapp: input.whatsapp ?? null,
        email: input.email ?? null,
        presentation: input.presentation ?? null,
        notes: input.notes ?? null,
        campaignId: input.campaignId ?? null,
        source: input.source,
        status: input.status,
        contactedAt: input.status === 'CONTACTED' ? now : null,
        qualifiedAt: input.status === 'QUALIFIED' ? now : null,
        convertedAt: input.status === 'CONVERTED' ? now : null,
        discardedAt: input.status === 'DISCARDED' ? now : null,
      },
      include: {
        campaign: {
          select: {
            id: true,
            code: true,
            name: true,
            status: true,
          },
        },
        convertedAccount: {
          select: {
            id: true,
            businessName: true,
          },
        },
      },
    });

    reply.code(201);
    return created;
  });

  app.patch('/system/marketing/prospects/:prospectId', systemAccess, async (request, reply) => {
    const params = request.params as { prospectId?: string };
    const prospectId = params.prospectId?.trim();

    if (!prospectId) {
      return reply.badRequest('Falta el prospecto a actualizar.');
    }

    const input = marketingProspectUpdateSchema.parse(request.body ?? {});
    const current = await prisma.marketingProspect.findUnique({
      where: { id: prospectId },
      select: {
        id: true,
        contactedAt: true,
        qualifiedAt: true,
        convertedAt: true,
        discardedAt: true,
      },
    });

    if (!current) {
      return reply.notFound('No encontramos el prospecto solicitado.');
    }

    if (input.campaignId) {
      const campaign = await prisma.marketingCampaign.findUnique({
        where: { id: input.campaignId },
        select: { id: true },
      });

      if (!campaign) {
        return reply.notFound('No encontramos la campaña seleccionada para el prospecto.');
      }
    }

    if (input.convertedAccountId) {
      const account = await prisma.cuenta.findUnique({
        where: { id: input.convertedAccountId },
        select: { id: true },
      });

      if (!account) {
        return reply.notFound('No encontramos la cuenta seleccionada para convertir el prospecto.');
      }
    }

    const now = new Date();
    const updated = await prisma.marketingProspect.update({
      where: { id: prospectId },
      data: {
        fullName: input.fullName,
        businessName: input.businessName === undefined ? undefined : input.businessName ?? null,
        businessType: input.businessType === undefined ? undefined : input.businessType ?? null,
        instagram: input.instagram === undefined ? undefined : input.instagram ?? null,
        website: input.website === undefined ? undefined : input.website ?? null,
        facebookUrl: input.facebookUrl === undefined ? undefined : input.facebookUrl ?? null,
        tiktokUrl: input.tiktokUrl === undefined ? undefined : input.tiktokUrl ?? null,
        city: input.city === undefined ? undefined : input.city ?? null,
        province: input.province === undefined ? undefined : input.province ?? null,
        country: input.country === undefined ? undefined : input.country ?? null,
        whatsapp: input.whatsapp === undefined ? undefined : input.whatsapp ?? null,
        email: input.email === undefined ? undefined : input.email ?? null,
        presentation: input.presentation === undefined ? undefined : input.presentation ?? null,
        notes: input.notes === undefined ? undefined : input.notes ?? null,
        campaignId: input.campaignId === undefined ? undefined : input.campaignId ?? null,
        source: input.source,
        status: input.status,
        convertedAccountId: input.convertedAccountId === undefined ? undefined : input.convertedAccountId ?? null,
        contactedAt: input.status === 'CONTACTED' && !current.contactedAt ? now : undefined,
        qualifiedAt: input.status === 'QUALIFIED' && !current.qualifiedAt ? now : undefined,
        convertedAt: input.status === 'CONVERTED' && !current.convertedAt ? now : undefined,
        discardedAt: input.status === 'DISCARDED' && !current.discardedAt ? now : undefined,
      },
      include: {
        campaign: {
          select: {
            id: true,
            code: true,
            name: true,
            status: true,
          },
        },
        convertedAccount: {
          select: {
            id: true,
            businessName: true,
          },
        },
      },
    });

    return updated;
  });

  app.get('/system/marketing/attributions', systemAccess, async () => {
    const items = await prisma.marketingAttribution.findMany({
      include: {
        campaign: {
          select: {
            id: true,
            code: true,
            name: true,
            status: true,
          },
        },
        referralCode: {
          select: {
            id: true,
            code: true,
          },
        },
        benefitCode: {
          select: {
            id: true,
            code: true,
            template: {
              select: {
                id: true,
                name: true,
                effectivePlan: true,
              },
            },
          },
        },
        prospect: {
          select: {
            id: true,
            fullName: true,
            status: true,
          },
        },
        account: {
          select: {
            id: true,
            businessName: true,
            owner: {
              select: {
                email: true,
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 100,
    });

    return {
      items,
    };
  });

  app.get('/system/version', systemAccess, async () => {
    return getSystemVersionSnapshot();
  });

  app.get('/system/runtime-secrets', systemAccess, async () => {
    return {
      jwtSecretConfigured: Boolean(env.JWT_SECRET),
      jwtSecretSource: envDiagnostics.secretSources.JWT_SECRET,
      systemSecretEncryptionKeyConfigured: Boolean(env.SYSTEM_SECRET_ENCRYPTION_KEY),
      systemSecretEncryptionKeySource: envDiagnostics.secretSources.SYSTEM_SECRET_ENCRYPTION_KEY,
      totpAvailable: Boolean(env.SYSTEM_SECRET_ENCRYPTION_KEY),
      loadedEnvFiles: envDiagnostics.loadedEnvFiles,
    };
  });

  app.get('/system/mercadopago', systemAccess, async () => {
    return getMaskedMercadoPagoRuntimeConfig();
  });

  app.get('/system/rebill', systemAccess, async () => {
    return getMaskedRebillRuntimeConfig();
  });

  app.get('/system/subscription-provider-policy', systemAccess, async () => {
    const [policy, record] = await Promise.all([
      getSubscriptionProviderPolicy(),
      systemSettingsService.getSetting(subscriptionProviderPolicySettingKey),
    ]);

    return {
      policy,
      defaults: defaultSubscriptionProviderPolicy,
      ...serializeSubscriptionProviderPolicyRecord(record),
    };
  });

  app.put('/system/subscription-provider-policy', systemAccess, async (request, reply) => {
    const input = subscriptionProviderPolicyUpdateSchema.parse(request.body ?? {});
    const previousPolicy = await getSubscriptionProviderPolicy();
    const nextPolicy = await updateSubscriptionProviderPolicy(input.policy, request.authUser!.id);

    await createProviderSelectionAuditEntry({
      actorUserId: request.authUser!.id,
      action: providerSelectionAuditActions.policyUpdated,
      entityType: 'SystemSetting',
      entityId: subscriptionProviderPolicySettingKey,
      request,
      metadataJson: {
        previousValue: previousPolicy,
        newValue: nextPolicy,
      },
    });

    const record = await systemSettingsService.getSetting(subscriptionProviderPolicySettingKey);
    return {
      policy: nextPolicy,
      defaults: defaultSubscriptionProviderPolicy,
      ...serializeSubscriptionProviderPolicyRecord(record),
    };
  });

  app.get('/system/accounts/:accountId/subscription-provider-override', systemAccess, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();
    if (!accountId) {
      return reply.badRequest('Falta la cuenta a consultar.');
    }

    const account = await prisma.cuenta.findUnique({
      where: { id: accountId },
      include: {
        owner: { select: { id: true, nombre: true, apellido: true, email: true } },
        subscription: true,
      },
    });
    if (!account) {
      return reply.notFound('No encontramos la cuenta solicitada.');
    }

    const [overrideProvider, resolvedDecision, overrideRecord] = await Promise.all([
      getAccountSubscriptionProviderOverride(accountId),
      resolveSubscriptionProviderDecisionForAccount({
        accountId,
        countryCode: account.subscription?.countryCode ?? account.countryCode,
        plan: account.subscription?.pendingPlan ?? account.subscription?.plan ?? account.plan,
        billingCycle: 'monthly',
      }),
      systemSettingsService.getSetting(`payments.subscriptionProviderOverride.${accountId}`),
    ]);

    return {
      accountId,
      account: {
        businessName: account.businessName,
        countryCode: account.countryCode,
        owner: account.owner,
      },
      overrideProvider,
      effectiveProvider: resolvedDecision.selection.provider,
      reason: resolvedDecision.selection.reason,
      message: resolvedDecision.selection.message,
      existingProvider: resolvedDecision.context.existingProvider,
      updatedAt: overrideRecord?.updatedAt?.toISOString() ?? null,
      updatedBy: overrideRecord?.updatedByUserId ?? null,
    };
  });

  app.put('/system/accounts/:accountId/subscription-provider-override', systemAccess, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();
    if (!accountId) {
      return reply.badRequest('Falta la cuenta a actualizar.');
    }

    const account = await prisma.cuenta.findUnique({
      where: { id: accountId },
      include: {
        owner: { select: { id: true, nombre: true, apellido: true, email: true } },
      },
    });
    if (!account) {
      return reply.notFound('No encontramos la cuenta solicitada.');
    }

    const input = subscriptionProviderOverrideUpdateSchema.parse(request.body ?? {});
    const previousValue = await getAccountSubscriptionProviderOverride(accountId);
    const nextValue = await setAccountSubscriptionProviderOverride(accountId, input.provider, request.authUser!.id);

    await createProviderSelectionAuditEntry({
      actorUserId: request.authUser!.id,
      action: nextValue == null ? providerSelectionAuditActions.overrideCleared : providerSelectionAuditActions.overrideUpdated,
      entityType: 'AccountSubscriptionProviderOverride',
      entityId: accountId,
      request,
      metadataJson: {
        accountId,
        previousValue,
        newValue: nextValue,
      },
    });

    const resolvedDecision = await resolveSubscriptionProviderDecisionForAccount({
      accountId,
      countryCode: account.countryCode,
      plan: account.plan,
      billingCycle: 'monthly',
    });
    const overrideRecord = await systemSettingsService.getSetting(`payments.subscriptionProviderOverride.${accountId}`);

    return {
      accountId,
      account: {
        businessName: account.businessName,
        countryCode: account.countryCode,
        owner: account.owner,
      },
      overrideProvider: nextValue,
      effectiveProvider: resolvedDecision.selection.provider,
      reason: resolvedDecision.selection.reason,
      message: resolvedDecision.selection.message,
      existingProvider: resolvedDecision.context.existingProvider,
      updatedAt: overrideRecord?.updatedAt?.toISOString() ?? null,
      updatedBy: overrideRecord?.updatedByUserId ?? null,
    };
  });

  app.post('/system/subscription-provider-selection/preview', systemAccess, async (request, reply) => {
    const input = subscriptionProviderSelectionPreviewSchema.parse(request.body ?? {});

    const resolvedDecision = input.accountId
      ? await resolveSubscriptionProviderDecisionForAccount({
          accountId: input.accountId,
          countryCode: input.countryCode,
          plan: input.plan,
          billingCycle: input.billingCycle,
        })
      : (() => {
          const normalizedCountryCode = input.countryCode;
          const recommendedProvider = defaultSubscriptionProviderPolicy[normalizedCountryCode as keyof typeof defaultSubscriptionProviderPolicy] ?? null;
          const context = {
            accountId: '',
            countryCode: normalizedCountryCode,
            currency: currencyForCountry(normalizedCountryCode as keyof typeof defaultSubscriptionProviderPolicy),
            plan: input.plan,
            billingCycle: input.billingCycle,
            existingProvider: null,
            accountOverrideProvider: null,
            countryPolicyProvider: recommendedProvider,
            enabledProviders: {
              mercadoPago: true,
              rebill: false,
              manual: true,
            },
            configuredProviders: {
              mercadoPago: false,
              rebill: false,
            },
            remotePlans: {
              rebillRemotePlanId: null,
            },
          };

          return {
            context,
            selection: resolveSubscriptionProviderSelection(context),
          };
        })();

    return {
      ...serializeSubscriptionProviderSelectionResult(resolvedDecision.selection),
      diagnostics: {
        existingProvider: resolvedDecision.context.existingProvider,
        accountOverrideProvider: resolvedDecision.context.accountOverrideProvider,
        countryPolicyProvider: resolvedDecision.context.countryPolicyProvider,
        rebillEnabled: resolvedDecision.context.enabledProviders.rebill,
        mercadoPagoEnabled: resolvedDecision.context.enabledProviders.mercadoPago,
        rebillRemotePlanIdPresent: Boolean(resolvedDecision.context.remotePlans?.rebillRemotePlanId),
      },
    };
  });

  app.get('/system/subscription-provider-selection', systemAccess, async () => {
    const [policy, record, operationalStatus, audit] = await Promise.all([
      getSubscriptionProviderPolicy(),
      systemSettingsService.getSetting(subscriptionProviderPolicySettingKey),
      buildSubscriptionProviderOperationalStatus(),
      listProviderSelectionAuditEntries(),
    ]);

    return {
      policy,
      defaults: defaultSubscriptionProviderPolicy,
      countries: (Object.keys(defaultSubscriptionProviderPolicy) as Array<keyof typeof defaultSubscriptionProviderPolicy>).map((countryCode) => ({
        countryCode,
        currency: currencyForCountry(countryCode),
        providerDefault: policy[countryCode],
        providerRecommended: recommendationForCountry(countryCode),
        status: policy[countryCode] === recommendationForCountry(countryCode) ? 'RECOMMENDED' : 'CUSTOM',
        enabled: isBillingCountryActiveInWeb(countryCode),
      })),
      operationalStatus,
      audit,
      ...serializeSubscriptionProviderPolicyRecord(record),
    };
  });

  app.get('/system/smtp', systemAccess, async () => {
    return getMaskedSmtpRuntimeConfig();
  });

  app.get('/system/landing-assistant', systemAccess, async () => {
    return {
      config: await getLandingAssistantPlatformConfig(),
    };
  });

  app.post('/system/landing-assistant/assets/:state', systemAccess, async (request, reply) => {
    const params = landingAssistantAssetParamsSchema.parse(request.params ?? {});
    const file = await request.file();
    if (!file) {
      return reply.badRequest('Debes enviar un asset.');
    }

    if (!allowedLandingAssistantAssetTypes.has(file.mimetype)) {
      return reply.badRequest('Formato de asset no soportado. Usá GIF, WEBP, PNG o JPG.');
    }

    const extension = getLandingAssistantAssetExtension(file.mimetype);
    if (!extension) {
      return reply.badRequest('Formato de asset no soportado.');
    }

    const buffer = await file.toBuffer();
    const currentConfig = await getLandingAssistantPlatformConfig();
    const previousAssetUrl = currentConfig.assets[params.state] ?? null;
    const fileName = `${params.state}-${Date.now()}-${randomUUID()}.${extension}`;
    const absolutePath = path.join(systemLandingAssistantUploadsRoot, fileName);
    const uploadPath = publicUploadPath('system', 'landing-assistant', fileName);

    await writeFile(absolutePath, buffer);
    if (previousAssetUrl) {
      await removeUpload(previousAssetUrl);
    }

    const nextConfig = await updateLandingAssistantPlatformConfig({
      config: {
        ...currentConfig,
        assets: {
          ...currentConfig.assets,
          [params.state]: uploadPath,
        },
      },
      actorUserId: request.authUser?.id ?? null,
    });

    return reply.code(201).send({
      ok: true,
      state: params.state,
      imageUrl: uploadPath,
      config: nextConfig,
    });
  });

  app.delete('/system/landing-assistant/assets/:state', systemAccess, async (request) => {
    const params = landingAssistantAssetParamsSchema.parse(request.params ?? {});
    const currentConfig = await getLandingAssistantPlatformConfig();
    const previousAssetUrl = currentConfig.assets[params.state] ?? null;

    const nextConfig = await updateLandingAssistantPlatformConfig({
      config: {
        ...currentConfig,
        assets: {
          ...currentConfig.assets,
          [params.state]: null,
        },
      },
      actorUserId: request.authUser?.id ?? null,
    });

    if (previousAssetUrl) {
      await removeUpload(previousAssetUrl);
    }

    return {
      ok: true,
      state: params.state,
      config: nextConfig,
    };
  });

  app.get('/system/communications/whatsapp/status', systemAccess, async () => {
    return getMaskedWhatsAppRuntimeConfig();
  });

  app.get('/system/communications/whatsapp/channels', systemAccess, async () => {
    return {
      items: await listSystemWhatsAppChannels(),
    };
  });

  app.get('/system/communications/whatsapp/channels/:channelId', systemAccess, async (request, reply) => {
    const params = z.object({ channelId: z.string().trim().min(1) }).parse(request.params ?? {});
    const detail = await getSystemWhatsAppChannelDetail(params.channelId);

    if (!detail) {
      return reply.code(404).send({ message: 'No encontramos el canal WhatsApp solicitado.' });
    }

    return detail;
  });

  app.get('/system/communications/whatsapp/channels/:channelId/diagnostic', systemAccess, async (request, reply) => {
    const params = z.object({ channelId: z.string().trim().min(1) }).parse(request.params ?? {});
    const detail = await getSystemWhatsAppChannelDiagnostic(params.channelId);

    if (!detail) {
      return reply.code(404).send({ message: 'No encontramos el canal WhatsApp solicitado.' });
    }

    return detail;
  });

  app.post('/system/communications/whatsapp/channels/waha', systemAccess, async (request, reply) => {
    const parsed = createWahaChannelSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({
        ok: false,
        code: 'WAHA_CHANNEL_SESSION_ID_REQUIRED',
        message: 'El wahaSessionId es obligatorio y no puede estar vacío.',
      });
    }

    const input = parsed.data;

    try {
      const channel = await createWahaChannel({
        wahaSessionId: input.wahaSessionId,
        ownerType: input.ownerType,
        useCase: input.useCase,
        accountId: input.accountId ?? null,
        barberiaId: input.barberiaId ?? null,
        displayPhoneNumber: input.displayPhoneNumber ?? null,
        requestedByUserId: request.authUser!.id,
      });

      return reply.code(201).send({ ok: true, channel });
    } catch (error) {
      if (error instanceof Error && ['WAHA_CHANNEL_SESSION_ID_REQUIRED', 'WAHA_CHANNEL_DUPLICATE_SESSION_ID'].includes(error.name)) {
        return reply.code(400).send({
          ok: false,
          code: error.name,
          message: error.message,
        });
      }
      throw error;
    }
  });

  app.post('/system/communications/whatsapp/channels/:channelId/waha/start', systemAccess, async (request, reply) => {
    const params = whatsappChannelParamsSchema.parse(request.params ?? {});

    try {
      const result = await startWahaSession({
        channelId: params.channelId,
        requestedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        channel: await toMaskedWhatsAppChannel(result.channel),
        session: result.session,
      };
    } catch (error) {
      return sendWahaSessionError(reply, error);
    }
  });

  app.get('/system/communications/whatsapp/channels/:channelId/waha/qr', systemAccess, async (request, reply) => {
    const params = whatsappChannelParamsSchema.parse(request.params ?? {});

    try {
      const result = await getWahaSessionQr({ channelId: params.channelId });

      return {
        ok: true,
        session: result.session,
        qrDataUrl: result.qrDataUrl,
      };
    } catch (error) {
      return sendWahaSessionError(reply, error);
    }
  });

  app.get('/system/communications/whatsapp/channels/:channelId/waha/status', systemAccess, async (request, reply) => {
    const params = whatsappChannelParamsSchema.parse(request.params ?? {});

    try {
      const state = await getWahaSessionState({ channelId: params.channelId });

      return {
        ok: true,
        session: state.session,
        status: state.status,
        instanceId: state.instanceId,
        me: state.me,
        phone: state.phone,
      };
    } catch (error) {
      return sendWahaSessionError(reply, error);
    }
  });

  app.post('/system/communications/whatsapp/channels/:channelId/waha/stop', systemAccess, async (request, reply) => {
    const params = whatsappChannelParamsSchema.parse(request.params ?? {});

    try {
      const result = await stopWahaSession({
        channelId: params.channelId,
        requestedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        channel: await toMaskedWhatsAppChannel(result.channel),
        session: result.session,
      };
    } catch (error) {
      return sendWahaSessionError(reply, error);
    }
  });

  app.post('/system/communications/whatsapp/channels/platform/import-legacy', systemAccess, async (request, reply) => {
    try {
      const channel = await importPlatformWhatsAppChannelFromLegacyConfig({
        requestedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        channel,
      };
    } catch (error) {
      if (error instanceof Error && error.name === 'WHATSAPP_PLATFORM_IMPORT_INVALID') {
        return reply.badRequest(error.message);
      }

      throw error;
    }
  });

  app.get('/system/communications/whatsapp/platform/diagnostic', systemAccess, async (_request, reply) => {
    const diagnostic = await getPlatformWhatsAppOperationalDiagnostic();

    if (!diagnostic) {
      return reply.code(404).send({ message: 'No encontramos configuracion institucional WhatsApp para BarberOS.' });
    }

    return diagnostic;
  });

  app.get('/system/communications/whatsapp/platform/checklist', systemAccess, async (_request, reply) => {
    const checklist = await getPlatformWhatsAppCloudApiChecklist();

    if (!checklist) {
      return reply.code(404).send({ message: 'No encontramos configuracion institucional WhatsApp para BarberOS.' });
    }

    return checklist;
  });

  app.post('/system/communications/whatsapp/account/appointment-reminder-24h/run', systemAccess, async (request) => {
    const input = appointmentReminder24hRunSchema.parse(request.body ?? {});

    return runAppointmentReminder24hSweep({
      now: input.now ? new Date(input.now) : undefined,
      limit: input.limit,
      requestedByUserId: request.authUser?.id ?? null,
    });
  });

  app.get('/system/communications/whatsapp/events', systemAccess, async (request) => {
    const query = whatsappEventsQuerySchema.parse(request.query ?? {});
    const where: Prisma.CommunicationWebhookEventWhereInput = {
      channel: 'WHATSAPP',
      ...(query.eventType ? { eventType: query.eventType } : {}),
      ...(query.provider ? { provider: query.provider } : {}),
      ...(query.processingStatus ? { processingStatus: query.processingStatus } : {}),
      ...(query.phoneNumberId ? { phoneNumberId: query.phoneNumberId } : {}),
      ...(query.externalContactId ? { externalContactId: query.externalContactId } : {}),
      ...((query.from || query.to)
        ? {
            receivedAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await prisma.$transaction([
      prisma.communicationWebhookEvent.findMany({
        where,
        orderBy: { receivedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true,
          channel: true,
          provider: true,
          eventType: true,
          providerEventId: true,
          phoneNumberId: true,
          externalContactId: true,
          processingStatus: true,
          receivedAt: true,
          processedAt: true,
          rawBodyFingerprint: true,
          payloadJson: true,
        },
      }),
      prisma.communicationWebhookEvent.count({ where }),
    ]);

    return {
      items,
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  });

  app.get('/system/communications/engine/status', systemAccess, async () => {
    return getConversationEngineStatus();
  });

  app.get('/system/communications/threads', systemAccess, async (request) => {
    const query = conversationThreadsQuerySchema.parse(request.query ?? {});

    return listConversationThreads({
      search: query.search ?? null,
      resolutionStatus: query.resolutionStatus ?? null,
      participantKind: query.participantKind ?? null,
      channel: query.channel ?? null,
      onlyPending: query.onlyPending ?? false,
      page: query.page,
      pageSize: query.pageSize,
    });
  });

  app.get('/system/communications/threads/:threadId/messages', systemAccess, async (request, reply) => {
    const params = conversationThreadParamsSchema.parse(request.params ?? {});
    const query = conversationThreadMessagesQuerySchema.parse(request.query ?? {});

    try {
      return await getConversationThreadMessages({
        threadId: params.threadId,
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

  app.get('/system/communications/threads/:threadId/candidates', systemAccess, async (request, reply) => {
    const params = conversationThreadParamsSchema.parse(request.params ?? {});

    try {
      return await getConversationThreadResolutionCandidates(params.threadId);
    } catch (error) {
      if (error instanceof Error && error.name === 'THREAD_NOT_FOUND') {
        return reply.code(404).send({ message: 'No encontramos el thread solicitado.' });
      }

      throw error;
    }
  });

  app.patch('/system/communications/threads/:threadId/resolve', systemAccess, async (request, reply) => {
    const params = conversationThreadParamsSchema.parse(request.params ?? {});
    const input = resolveConversationThreadSchema.parse(request.body ?? {});

    try {
      return await resolveConversationThreadManually({
        threadId: params.threadId,
        clear: input.clear,
        actorKind: input.actorKind ?? null,
        participantUserId: input.participantUserId ?? null,
        clienteId: input.clienteId ?? null,
        barberoId: input.barberoId ?? null,
        cuentaId: input.cuentaId ?? null,
        barberiaId: input.barberiaId ?? null,
        sucursalId: input.sucursalId ?? null,
        resolutionSource: input.resolutionSource ?? null,
        requestedByUserId: request.authUser!.id,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'THREAD_NOT_FOUND') {
        return reply.code(404).send({ message: 'No encontramos el thread solicitado.' });
      }

      throw error;
    }
  });

  app.put('/system/mercadopago', systemAccess, async (request, reply) => {
    const input = updateMercadoPagoConfigSchema.parse(request.body ?? {});
    const actorUserId = request.authUser!.id;
    const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
    const environment = input.environment ?? runtimeConfig.environment;

    const inputValidation = validateMercadoPagoManualInput({
      sellerUserId: input.sellerUserId,
      backUrl: input.backUrl,
      notificationUrl: input.notificationUrl,
      successUrl: input.successUrl,
      failureUrl: input.failureUrl,
      pendingUrl: input.pendingUrl,
      accessToken: input.accessToken,
      publicKey: input.publicKey,
      clientSecret: input.clientSecret,
      webhookSecret: input.webhookSecret,
    });
    if (!inputValidation.ok) {
      return reply.badRequest(`No se guardaron placeholders de Mercado Pago. Revisá: ${inputValidation.placeholderFields.join(', ')}.`);
    }

    const settingUpdates = [
      [mercadoPagoSettingKeys.env, input.environment, 'global'],
      [mercadoPagoSettingKeys.sellerUserId, input.sellerUserId, environment],
      [mercadoPagoSettingKeys.backUrl, input.backUrl, environment],
      [mercadoPagoSettingKeys.notificationUrl, input.notificationUrl, environment],
      [mercadoPagoSettingKeys.successUrl, input.successUrl, environment],
      [mercadoPagoSettingKeys.failureUrl, input.failureUrl, environment],
      [mercadoPagoSettingKeys.pendingUrl, input.pendingUrl, environment],
      [mercadoPagoSettingKeys.enabledCountries, input.enabledCountries ? input.enabledCountries.map((item) => item.toUpperCase()).join(',') : undefined, environment],
    ] as const;

    for (const [key, value, scopedEnvironment] of settingUpdates) {
      if (value === undefined) {
        continue;
      }

      if (value === null) {
        await systemSettingsService.deleteSetting(key, scopedEnvironment ?? 'global', actorUserId);
        continue;
      }

      await systemSettingsService.setSetting({
        key,
        value,
        category: 'payments',
        environment: scopedEnvironment ?? 'global',
        updatedByUserId: actorUserId,
      });
    }

    const secretUpdates = [
      [mercadoPagoSecretKeys.accessToken, input.accessToken],
      [mercadoPagoSecretKeys.publicKey, input.publicKey],
      [mercadoPagoSecretKeys.clientSecret, input.clientSecret],
      [mercadoPagoSecretKeys.webhookSecret, input.webhookSecret],
    ] as const;

    for (const [key, value] of secretUpdates) {
      if (value === undefined) {
        continue;
      }

      if (value === null) {
        await secretService.deleteSecret(key, environment, actorUserId);
        continue;
      }

      await secretService.setSecret({
        key,
        value,
        category: 'payments',
        environment,
        updatedByUserId: actorUserId,
      });
    }

    return getMaskedMercadoPagoRuntimeConfig();
  });

  app.put('/system/rebill', systemAccess, async (request, reply) => {
    const input = updateRebillConfigSchema.parse(request.body ?? {});
    const actorUserId = request.authUser!.id;
    const runtimeConfig = await resolveRebillRuntimeConfig();
    const environment = input.environment ?? runtimeConfig.environment;
    const enabled = input.enabled ?? runtimeConfig.enabled;
    const secretKey = input.secretKey === undefined ? runtimeConfig.secretKey : input.secretKey;
    const publicKey = input.publicKey === undefined ? runtimeConfig.publicKey : input.publicKey;
    const webhookSecret = input.webhookSecret === undefined ? runtimeConfig.webhookSecret : input.webhookSecret;
    const apiBaseUrl = input.apiBaseUrl === undefined ? runtimeConfig.apiBaseUrl : input.apiBaseUrl;
    const checkoutBaseUrl = input.checkoutBaseUrl === undefined ? runtimeConfig.checkoutBaseUrl : input.checkoutBaseUrl;
    const webhookUrl = input.webhookUrl === undefined ? runtimeConfig.webhookUrl : input.webhookUrl;
    const allowPlanSync = input.allowPlanSync ?? runtimeConfig.allowPlanSync;

    const validation = validateRebillManualInput({
      enabled,
      apiBaseUrl,
      checkoutBaseUrl,
      secretKey,
      publicKey,
      webhookSecret,
      webhookUrl,
    });
    if (!validation.ok) {
      const details = [
        validation.missingFields.length > 0 ? `faltan: ${validation.missingFields.join(', ')}` : null,
        validation.placeholderFields.length > 0 ? `placeholders: ${validation.placeholderFields.join(', ')}` : null,
        validation.invalidFields.length > 0 ? `inválidos: ${validation.invalidFields.join(', ')}` : null,
      ].filter(Boolean).join(' · ');
      return reply.badRequest(`No se guardó la configuración de Rebill. ${details}`.trim());
    }

    await systemSettingsService.setSetting({
      key: rebillSettingKeys.env,
      value: environment,
      category: 'payments',
      environment: 'global',
      updatedByUserId: actorUserId,
    });
    await systemSettingsService.setSetting({
      key: rebillSettingKeys.enabled,
      value: enabled ? 'true' : 'false',
      category: 'payments',
      environment: 'global',
      updatedByUserId: actorUserId,
    });
    await systemSettingsService.setSetting({
      key: rebillSettingKeys.allowPlanSync,
      value: allowPlanSync ? 'true' : 'false',
      category: 'payments',
      environment: 'global',
      updatedByUserId: actorUserId,
    });

    if (input.apiBaseUrl !== undefined) {
      if (apiBaseUrl) {
        await systemSettingsService.setSetting({
          key: rebillSettingKeys.apiBaseUrl,
          value: apiBaseUrl,
          category: 'payments',
          environment,
          updatedByUserId: actorUserId,
        });
      } else {
        await systemSettingsService.deleteSetting(rebillSettingKeys.apiBaseUrl, environment, actorUserId);
      }
    }

    if (input.checkoutBaseUrl !== undefined) {
      if (checkoutBaseUrl) {
        await systemSettingsService.setSetting({
          key: rebillSettingKeys.checkoutBaseUrl,
          value: checkoutBaseUrl,
          category: 'payments',
          environment,
          updatedByUserId: actorUserId,
        });
      } else {
        await systemSettingsService.deleteSetting(rebillSettingKeys.checkoutBaseUrl, environment, actorUserId);
      }
    }

    if (input.webhookUrl !== undefined) {
      if (webhookUrl) {
        await systemSettingsService.setSetting({
          key: rebillSettingKeys.webhookUrl,
          value: webhookUrl,
          category: 'payments',
          environment,
          updatedByUserId: actorUserId,
        });
      } else {
        await systemSettingsService.deleteSetting(rebillSettingKeys.webhookUrl, environment, actorUserId);
      }
    }

    const secretUpdates = [
      [rebillSecretKeys.secretKey, input.secretKey, secretKey],
      [rebillSecretKeys.publicKey, input.publicKey, publicKey],
      [rebillSecretKeys.webhookSecret, input.webhookSecret, webhookSecret],
    ] as const;

    for (const [key, providedValue, resolvedValue] of secretUpdates) {
      if (providedValue === undefined) {
        continue;
      }

      if (resolvedValue === null) {
        await secretService.deleteSecret(key, environment, actorUserId);
        continue;
      }

      await secretService.setSecret({
        key,
        value: resolvedValue,
        category: 'payments',
        environment,
        updatedByUserId: actorUserId,
      });
    }

    return getMaskedRebillRuntimeConfig();
  });

  app.post('/system/mercadopago/import-env', systemAccess, async (request, reply) => {
    const input = importMercadoPagoEnvSchema.parse(request.body ?? {});

    try {
      const config = await importMercadoPagoConfigFromEnv({
        replaceExisting: input.replaceExisting,
        updatedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        config,
      };
    } catch (error) {
      return reply.code(400).send({
        ok: false,
        message: error instanceof Error ? error.message : 'No pudimos importar la configuración desde .env.',
      });
    }
  });

  app.post('/system/rebill/import-env', systemAccess, async (request, reply) => {
    const input = importRebillEnvSchema.parse(request.body ?? {});

    try {
      const config = await importRebillConfigFromEnv({
        replaceExisting: input.replaceExisting,
        updatedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        config,
      };
    } catch (error) {
      return reply.code(400).send({
        ok: false,
        message: error instanceof Error ? error.message : 'No pudimos importar la configuración Rebill desde .env.',
      });
    }
  });

  app.put('/system/smtp', systemAccess, async (request, reply) => {
    const input = updateSmtpConfigSchema.parse(request.body ?? {});
    const actorUserId = request.authUser!.id;

    const settingUpdates = [
      [smtpSettingKeys.host, input.host],
      [smtpSettingKeys.port, input.port === undefined ? undefined : input.port === null ? null : String(input.port)],
      [smtpSettingKeys.secure, input.secure === undefined ? undefined : input.secure === null ? null : String(input.secure)],
      [smtpSettingKeys.from, input.from],
      [smtpSettingKeys.replyTo, input.replyTo],
    ] as const;

    for (const [key, value] of settingUpdates) {
      if (value === undefined) {
        continue;
      }

      if (value === null) {
        await systemSettingsService.deleteSetting(key, 'global', actorUserId);
        continue;
      }

      await systemSettingsService.setSetting({
        key,
        value,
        category: 'communications',
        environment: 'global',
        updatedByUserId: actorUserId,
      });
    }

    const secretUpdates = [
      [smtpSecretKeys.user, input.user],
      [smtpSecretKeys.pass, input.pass],
    ] as const;

    for (const [key, value] of secretUpdates) {
      if (value === undefined) {
        continue;
      }

      if (value === null) {
        await secretService.deleteSecret(key, 'global', actorUserId);
        continue;
      }

      try {
        await secretService.setSecret({
          key,
          value,
          category: 'communications',
          environment: 'global',
          updatedByUserId: actorUserId,
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes('SYSTEM_SECRET_ENCRYPTION_KEY')) {
          return reply.badRequest('SYSTEM_SECRET_ENCRYPTION_KEY no está configurada. No se pueden guardar secretos SMTP en DB.');
        }

        throw error;
      }
    }

    return getMaskedSmtpRuntimeConfig();
  });

  app.put('/system/landing-assistant', systemAccess, async (request, reply) => {
    const input = updateLandingAssistantPlatformConfigSchema.parse(request.body ?? {});

    return reply.send({
      ok: true,
      config: await updateLandingAssistantPlatformConfig({
        config: input,
        actorUserId: request.authUser?.id ?? null,
      }),
    });
  });

  app.put('/system/communications/whatsapp/config', systemAccess, async (request, reply) => {
    const input = updateWhatsAppConfigSchema.parse(request.body ?? {});
    const actorUserId = request.authUser!.id;

    const settingUpdates = [
      [whatsappSettingKeys.provider, input.provider],
      [whatsappSettingKeys.enabled, input.enabled === undefined ? undefined : String(input.enabled)],
      [whatsappSettingKeys.professionalInvitationsWhatsAppEnabled, input.capabilities?.professionalInvitations?.whatsappEnabled === undefined ? undefined : String(input.capabilities.professionalInvitations.whatsappEnabled)],
      [whatsappSettingKeys.professionalInvitationsEmailEnabled, input.capabilities?.professionalInvitations?.emailEnabled === undefined ? undefined : String(input.capabilities.professionalInvitations.emailEnabled)],
      [whatsappSettingKeys.professionalInvitationsDefaultChannelMode, input.capabilities?.professionalInvitations?.defaultChannelMode],
      [whatsappSettingKeys.phoneNumberId, input.phoneNumberId],
      [whatsappSettingKeys.businessAccountId, input.businessAccountId],
      [whatsappSettingKeys.webhookUrl, input.webhookUrl],
    ] as const;

    for (const [key, value] of settingUpdates) {
      if (value === undefined) {
        continue;
      }

      if (value === null) {
        await systemSettingsService.deleteSetting(key, 'global', actorUserId);
        continue;
      }

      await systemSettingsService.setSetting({
        key,
        value,
        category: 'communications',
        environment: 'global',
        updatedByUserId: actorUserId,
      });
    }

    const secretUpdates = [
      [whatsappSecretKeys.accessToken, input.accessToken],
      [whatsappSecretKeys.verifyToken, input.verifyToken],
      [whatsappSecretKeys.appSecret, input.appSecret],
    ] as const;

    for (const [key, value] of secretUpdates) {
      if (value === undefined) {
        continue;
      }

      if (value === null) {
        await secretService.deleteSecret(key, 'global', actorUserId);
        continue;
      }

      try {
        await secretService.setSecret({
          key,
          value,
          category: 'communications',
          environment: 'global',
          updatedByUserId: actorUserId,
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes('SYSTEM_SECRET_ENCRYPTION_KEY')) {
          return reply.badRequest('SYSTEM_SECRET_ENCRYPTION_KEY no está configurada. No se pueden guardar secretos WhatsApp en DB.');
        }

        throw error;
      }
    }

    return getMaskedWhatsAppRuntimeConfig();
  });

  app.post('/system/smtp/import-env', systemAccess, async (request, reply) => {
    const input = importSmtpEnvSchema.parse(request.body ?? {});

    try {
      const config = await importSmtpConfigFromEnv({
        replaceExisting: input.replaceExisting,
        updatedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        config,
      };
    } catch (error) {
      return reply.code(400).send({
        ok: false,
        message: error instanceof Error ? error.message : 'No pudimos importar la configuración SMTP desde .env.',
      });
    }
  });

  app.post('/system/communications/whatsapp/import-env', systemAccess, async (request, reply) => {
    const input = importWhatsAppEnvSchema.parse(request.body ?? {});

    try {
      const config = await importWhatsAppConfigFromEnv({
        replaceExisting: input.replaceExisting,
        updatedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        config,
      };
    } catch (error) {
      return reply.code(400).send({
        ok: false,
        message: error instanceof Error ? error.message : 'No pudimos importar la configuración WhatsApp desde .env.',
      });
    }
  });

  app.post('/system/smtp/test-send', systemAccess, async (request, reply) => {
    const input = smtpTestSendSchema.parse(request.body ?? {});

    try {
      const result = await testSmtpDelivery({ to: input.to });
      return {
        ok: true,
        result,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos enviar el email de prueba.';
      await storeSmtpLastError(message, request.authUser!.id);
      return reply.code(400).send({
        ok: false,
        message,
      });
    }
  });

  app.post('/system/communications/whatsapp/test', systemAccess, async (request, reply) => {
    const input = whatsappTestSchema.parse(request.body ?? {});

    try {
      if (input.mode === 'connection') {
        const result = await validateWhatsAppConnection();
        return {
          ok: true,
          mode: 'connection',
          source: result.source,
          warningMessage: result.warningMessage,
          phoneNumber: {
            id: result.account.displayPhoneNumber ?? '',
            displayPhoneNumber: result.account.displayPhoneNumber,
            verifiedName: result.account.verifiedName,
            qualityRating: result.account.qualityRating,
            nameStatus: result.account.nameStatus,
          },
        };
      }

      if (!input.to || !input.message) {
        return reply.badRequest('Para enviar un mensaje de prueba debés indicar destino y mensaje.');
      }

      const result = await sendConversationTextMessage({
        channel: 'WHATSAPP',
        provider: 'META_CLOUD',
        to: input.to,
        text: input.message,
        actorKind: 'DEVOPS',
        requestedByUserId: request.authUser!.id,
        metadata: {
          source: 'system_whatsapp_test',
        },
      });

      return {
        ok: true,
        mode: 'message',
        delivery: {
          accepted: result.accepted,
          messageId: result.externalMessageId,
          recipient: result.externalRecipientId ?? input.to,
        },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos validar la configuración de WhatsApp.';
      await storeWhatsAppLastError(message, request.authUser!.id);
      return reply.code(400).send({
        ok: false,
        message,
      });
    }
  });

  app.post('/system/mercadopago/test-connection', systemAccess, async (request, reply) => {
    try {
      const result = await validateMercadoPagoConnection();
      return {
        ok: true,
        source: result.source,
        warningMessage: result.warningMessage,
        tokenOwner: summarizeMercadoPagoUser(result.user),
        matchesConfiguredSeller: result.matchesConfiguredSeller,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos validar la conexión con Mercado Pago.';
      await storeMercadoPagoLastError(message, request.authUser!.id);
      return reply.code(400).send({
        ok: false,
        message,
      });
    }
  });

  app.post('/system/rebill/test-connection', systemAccess, async (request, reply) => {
    try {
      const result = await validateRebillConnection();
      return {
        ok: true,
        source: result.source,
        organization: result.organization,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos validar la conexión con Rebill.';
      await storeRebillLastError(message, request.authUser!.id);
      return reply.code(400).send({
        ok: false,
        message,
      });
    }
  });

  app.post('/system/mercadopago/test-subscription', systemAccess, async (request, reply) => {
    const input = systemMercadoPagoTestSubscriptionSchema.parse(request.body ?? {});
    const planId = accountPlanToPaidPlanId(input.plan);
    if (!planId) {
      return reply.badRequest('La prueba de suscripción solo está disponible para planes pagos.');
    }

    try {
      const preapproval = await createMercadoPagoRecurringSubscription({
        plan: input.plan,
        planId,
        billingCycle: 'monthly',
        countryCode: input.countryCode,
        account: {
          id: 'system_test',
          businessName: input.businessName,
          owner: {
            nombre: 'Superadmin',
            apellido: 'Test',
            email: input.payerEmail,
          },
        },
        subscription: {
          id: 'system_test_subscription',
          externalReference: `system_test_${Date.now()}`,
        },
      });

      if (!preapproval) {
        return reply.code(400).send({
          ok: false,
          message: 'Mercado Pago no está configurado para crear una suscripción de prueba.',
        });
      }

      return {
        ok: true,
        preapproval: summarizeMercadoPagoPreapproval(preapproval, preapproval.init_point ?? preapproval.sandbox_init_point ?? null),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos crear la suscripción de prueba.';
      await storeMercadoPagoLastError(message, request.authUser!.id);
      return reply.code(400).send({
        ok: false,
        message,
      });
    }
  });

  app.get('/system/specialty-areas', systemAccess, async () => {
    return { items: await listSpecialtyAreas(prisma) };
  });

  app.get('/system/service-presets', systemAccess, async () => {
    const specialties = await prisma.specialty.findMany({
      where: { status: SpecialtyStatus.ACTIVE },
      include: { area: true },
      orderBy: [{ area: { displayOrder: 'asc' } }, { displayOrder: 'asc' }, { name: 'asc' }],
    });

    return {
      items: specialties.map((specialty) => {
        const preset = resolveServicePreset({
          areaSlug: specialty.area.slug,
          specialtySlug: specialty.slug,
        });
        const source = preset.specialtySlug === specialty.slug
          ? 'SPECIALTY'
          : preset.areaSlug === specialty.area.slug
            ? 'AREA_FALLBACK'
            : 'GENERAL_FALLBACK';

        return {
          specialty: {
            slug: specialty.slug,
            name: specialty.name,
            areaSlug: specialty.area.slug,
            areaName: specialty.area.name,
          },
          preset: {
            id: preset.id,
            source,
            services: preset.services.map((service) => ({
              key: service.key,
              name: service.name,
              category: service.category ?? 'Servicios sugeridos',
              durationMinutes: service.durationMinutes,
              price: 0,
            })),
          },
        };
      }),
    };
  });

  app.post('/system/specialty-areas', systemAccess, async (request, reply) => {
    const input = specialtyAreaCreateSchema.parse(request.body ?? {});

    try {
      return reply.code(201).send({ item: await createSpecialtyArea(input, prisma) });
    } catch (error) {
      if (error instanceof Error && error.name === 'SPECIALTY_AREA_SLUG_CONFLICT') {
        return reply.conflict(error.message);
      }
      throw error;
    }
  });

  app.patch('/system/specialty-areas/:id', systemAccess, async (request, reply) => {
    const params = specialtyAreaParamsSchema.parse(request.params ?? {});
    const input = specialtyAreaUpdateSchema.parse(request.body ?? {});

    try {
      return { item: await updateSpecialtyArea(params.id, input, prisma) };
    } catch (error) {
      if (error instanceof Error && error.name === 'SPECIALTY_AREA_NOT_FOUND') {
        return reply.notFound(error.message);
      }
      if (error instanceof Error && error.name === 'SPECIALTY_AREA_SLUG_CONFLICT') {
        return reply.conflict(error.message);
      }
      throw error;
    }
  });

  app.get('/system/specialties', systemAccess, async (request) => {
    const query = specialtyQuerySchema.parse(request.query ?? {});
    return {
      items: await listSpecialties({
        areaId: query.areaId,
        status: query.status,
        search: query.search ?? query.q,
        incompleteOnly: query.incomplete,
      }, prisma),
    };
  });

  app.post('/system/specialties', systemAccess, async (request, reply) => {
    const input = specialtyCreateSchema.parse(request.body ?? {});

    try {
      return reply.code(201).send({ item: await createSpecialty(input, prisma) });
    } catch (error) {
      if (error instanceof Error && error.name === 'SPECIALTY_AREA_NOT_FOUND') {
        return reply.notFound(error.message);
      }
      if (error instanceof Error && error.name === 'SPECIALTY_SLUG_CONFLICT') {
        return reply.conflict(error.message);
      }
      throw error;
    }
  });

  app.get('/system/specialties/:id', systemAccess, async (request, reply) => {
    const params = specialtyParamsSchema.parse(request.params ?? {});

    try {
      return { item: await getSpecialtyById(params.id, prisma) };
    } catch (error) {
      if (error instanceof Error && error.name === 'SPECIALTY_NOT_FOUND') {
        return reply.notFound(error.message);
      }
      throw error;
    }
  });

  app.patch('/system/specialties/:id', systemAccess, async (request, reply) => {
    const params = specialtyParamsSchema.parse(request.params ?? {});
    const input = specialtyUpdateSchema.parse(request.body ?? {});

    try {
      return { item: await updateSpecialty(params.id, input, prisma) };
    } catch (error) {
      if (error instanceof Error && error.name === 'SPECIALTY_NOT_FOUND') {
        return reply.notFound(error.message);
      }
      if (error instanceof Error && error.name === 'SPECIALTY_AREA_NOT_FOUND') {
        return reply.notFound(error.message);
      }
      if (error instanceof Error && error.name === 'SPECIALTY_SLUG_CONFLICT') {
        return reply.conflict(error.message);
      }
      throw error;
    }
  });

  app.get('/system/plans', systemAccess, async () => {
    const items = await listPlanCatalog(prisma, { activeOnly: false, includeHistory: true, historyLimit: 24 });
    return { items: await attachRebillConfigToPlans(items) };
  });

  app.post('/system/plans/import-env', systemAccess, async (request, reply) => {
    const input = importPlanEnvSchema.parse(request.body ?? {});

    try {
      const items = await importPlanPricesFromEnv(prisma, {
        replaceExisting: input.replaceExisting,
        updatedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        items: await attachRebillConfigToPlans(items),
      };
    } catch (error) {
      return reply.code(400).send({
        ok: false,
        message: error instanceof Error ? error.message : 'No pudimos importar los precios de planes desde .env.',
      });
    }
  });

  app.put('/system/plans/:code', systemAccess, async (request, reply) => {
    const params = request.params as { code?: string };
    const parsedCode = accountPlanSchema.safeParse(params.code ?? '');
    if (!parsedCode.success) {
      return reply.badRequest('Código de plan inválido.');
    }

    const input = updatePlanCatalogSchema.parse(request.body);
    const plan = await prisma.planCatalog.findUnique({ where: { code: parsedCode.data }, include: { prices: { where: { validTo: null }, orderBy: [{ validFrom: 'desc' }, { createdAt: 'desc' }] } } });
    if (!plan) {
      return reply.notFound('No encontramos el plan solicitado.');
    }

    const nextCurrency = input.currency ?? plan.currency;
    const nextMonthlyAmount = input.monthlyAmount ?? input.amount;
    const nextAnnualAmount = input.annualAmount;

    await prisma.$transaction(async (tx) => {
      await tx.planCatalog.update({
        where: { id: plan.id },
        data: {
          name: input.name ?? undefined,
          description: input.description === undefined ? undefined : input.description,
          active: input.active ?? undefined,
          publiclyAvailable: input.publiclyAvailable ?? undefined,
          sortOrder: input.sortOrder ?? undefined,
          maxBranches: input.maxBranches === undefined ? undefined : input.maxBranches,
          maxBarbers: input.maxBarbers === undefined ? undefined : input.maxBarbers,
          maxUsers: input.maxUsers === undefined ? undefined : input.maxUsers,
          currency: nextCurrency,
          featuresJson: input.featuresJson === undefined ? undefined : (input.featuresJson as Prisma.InputJsonValue),
        },
      });

      const currentOpenMonthlyPrice = plan.prices.find((price) => price.billingCycle === 'MONTHLY') ?? null;
      const currentOpenAnnualPrice = plan.prices.find((price) => price.billingCycle === 'ANNUAL') ?? null;
      const priceUpdates = [
        ['MONTHLY', nextMonthlyAmount, currentOpenMonthlyPrice],
        ['ANNUAL', nextAnnualAmount, currentOpenAnnualPrice],
      ] as const;

      for (const [billingCycle, nextAmount, currentOpenPrice] of priceUpdates) {
        const priceChanged = nextAmount !== undefined && (currentOpenPrice?.amount !== nextAmount || currentOpenPrice?.currency !== nextCurrency);
        if (!priceChanged) {
          continue;
        }

        const now = new Date();
        if (currentOpenPrice) {
          await tx.planPrice.update({
            where: { id: currentOpenPrice.id },
            data: { validTo: now },
          });
        }

        await tx.planPrice.create({
          data: {
            planId: plan.id,
            billingCycle,
            amount: nextAmount!,
            currency: nextCurrency,
            validFrom: now,
            createdByUserId: request.authUser!.id,
          },
        });
      }
    });

    if (input.rebill) {
      await setRebillPlanConfig({
        code: parsedCode.data,
        config: input.rebill,
        updatedByUserId: request.authUser!.id,
      });
    }

    const items = await listPlanCatalog(prisma, { activeOnly: false, includeHistory: true, historyLimit: 24 });
    const enrichedItems = await attachRebillConfigToPlans(items);
    return { item: enrichedItems.find((item) => item.code === parsedCode.data) ?? null };
  });

  app.post('/system/plans/:code/rebill/sync', systemAccess, async (request, reply) => {
    const params = request.params as { code?: string };
    const parsedCode = accountPlanSchema.safeParse(params.code ?? '');
    if (!parsedCode.success) {
      return reply.badRequest('Código de plan inválido.');
    }

    const input = syncRebillPlanSchema.parse(request.body ?? {});

    try {
      const result = await syncRebillPlan({
        code: parsedCode.data,
        billingCycle: input.billingCycle,
        updatedByUserId: request.authUser!.id,
      });

      return {
        ok: true,
        result,
      };
    } catch (error) {
      return reply.code(400).send({
        ok: false,
        message: error instanceof Error ? error.message : 'No pudimos sincronizar el plan con Rebill.',
      });
    }
  });

  app.get('/system/subscriptions', systemAccess, async () => {
    const accounts = await prisma.cuenta.findMany({
      include: {
        owner: {
          select: { id: true, nombre: true, apellido: true, email: true },
        },
        barberias: {
          where: { activa: true },
          orderBy: { createdAt: 'asc' },
          select: { id: true, nombre: true, activa: true },
        },
        planCatalog: {
          select: {
            maxBranches: true,
            maxBarbers: true,
            maxUsers: true,
          },
        },
        subscription: true,
        barberos: {
          where: {
            activo: true,
          },
          select: { id: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    const userCountsByAccountId = new Map(
      await Promise.all(accounts.map(async (account) => {
        const memberships = await prisma.usuarioBarberia.findMany({
          where: {
            activo: true,
            barberia: {
              cuentaId: account.id,
            },
            usuario: {
              activo: true,
              platformRole: 'USER',
            },
          },
          distinct: ['usuarioId'],
          select: {
            usuarioId: true,
          },
        });

        return [account.id, memberships.length] as const;
      })),
    );

    return {
      items: accounts.map((account) => ({
        accountId: account.id,
        businessName: account.businessName,
        owner: account.owner,
        plan: account.plan,
        isActive: account.isActive,
        deletedAt: account.deletedAt,
        deletionRequestedAt: account.deletionRequestedAt,
        deletionReason: account.deletionReason,
        barberCount: account.barberos.length,
        activeBarberiaCount: account.barberias.length,
        userCount: userCountsByAccountId.get(account.id) ?? 0,
        maxBranches: account.planCatalog?.maxBranches ?? null,
        maxBarbers: account.planCatalog?.maxBarbers ?? null,
        maxUsers: account.planCatalog?.maxUsers ?? null,
        subscription: account.subscription
          ? {
              id: account.subscription.id,
              status: account.subscription.status,
              changeStatus: account.subscription.changeStatus,
              nextBillingAt: account.subscription.nextBillingAt,
              currentPeriodEnd: account.subscription.currentPeriodEnd,
              providerReferenceId: account.subscription.providerReferenceId,
              recurringAmount: account.subscription.recurringAmount,
              recurringCurrency: account.subscription.recurringCurrency,
              planPriceAtSubscription: account.subscription.planPriceAtSubscription,
              planCurrencyAtSubscription: account.subscription.planCurrencyAtSubscription,
            }
          : null,
      })),
    };
  });

  app.get('/system/accounts/:accountId', systemAccess, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();

    if (!accountId) {
      return reply.badRequest('Falta el identificador de la cuenta.');
    }

    const account = await prisma.cuenta.findUnique({
      where: { id: accountId },
      include: {
        owner: {
          select: { id: true, nombre: true, apellido: true, email: true },
        },
        barberias: {
          where: { activa: true },
          orderBy: { createdAt: 'asc' },
          select: { id: true, nombre: true, activa: true },
        },
        planCatalog: {
          select: {
            maxBranches: true,
            maxBarbers: true,
            maxUsers: true,
          },
        },
        subscription: true,
        barberos: {
          where: {
            activo: true,
          },
          select: { id: true },
        },
        accessOverlays: {
          where: { status: 'ACTIVE' },
          orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
          take: 5,
        },
      },
    });

    if (!account) {
      return reply.notFound('Cuenta no encontrada.');
    }

    const now = new Date();
    const [activeMemberships, accountMemberships, assignments, subscriptionEvents, technicalAuditHistory, entitlements] = await Promise.all([
      prisma.usuarioBarberia.findMany({
        where: {
          activo: true,
          barberia: {
            cuentaId: account.id,
          },
          usuario: {
            activo: true,
            platformRole: 'USER',
          },
        },
        distinct: ['usuarioId'],
        select: {
          usuarioId: true,
        },
      }),
      prisma.usuarioBarberia.findMany({
        where: {
          barberia: {
            cuentaId: account.id,
          },
          usuario: {
            platformRole: 'USER',
          },
        },
        orderBy: [
          { activo: 'desc' },
          { createdAt: 'desc' },
        ],
        take: 50,
        select: {
          id: true,
          rol: true,
          activo: true,
          createdAt: true,
          updatedAt: true,
          barberia: {
            select: {
              id: true,
              nombre: true,
            },
          },
          usuario: {
            select: {
              id: true,
              nombre: true,
              apellido: true,
              email: true,
              activo: true,
            },
          },
        },
      }),
      prisma.benefitAssignment.findMany({
        where: {
          accountId: account.id,
        },
        orderBy: [
          { startsAt: 'desc' },
          { createdAt: 'desc' },
        ],
        take: 50,
        include: {
          template: true,
          benefitCode: true,
          account: {
            select: {
              id: true,
              businessName: true,
              plan: true,
              isActive: true,
              owner: {
                select: { id: true, nombre: true, apellido: true, email: true },
              },
            },
          },
          accessOverlay: true,
        },
      }),
      prisma.subscriptionEvent.findMany({
        where: {
          accountId: account.id,
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: {
          performedByUser: {
            select: {
              id: true,
              nombre: true,
              apellido: true,
              email: true,
            },
          },
        },
      }),
      prisma.technicalAuditLog.findMany({
        where: {
          OR: [
            {
              entityType: 'Cuenta',
              entityId: account.id,
            },
            {
              metadataJson: {
                path: ['accountId'],
                equals: account.id,
              },
            },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: {
          actorUser: {
            select: {
              id: true,
              nombre: true,
              apellido: true,
              email: true,
            },
          },
        },
      }),
      resolveAccountEntitlements(account.id, now),
    ]);

    const actorMap = await loadBenefitActorMap(assignments.flatMap((assignment) => {
      const userIds = [assignment.grantedByUserId];
      if (assignment.revokedByUserId) {
        userIds.push(assignment.revokedByUserId);
      }

      return userIds;
    }));
    const benefitHistory = assignments.map((assignment) => serializeBenefitAssignment(assignment as never, now, actorMap));
    const effectiveAccess = entitlements?.accessDecision ?? buildAccessDecision({
      isActive: account.isActive,
      subscription: account.subscription,
      accessOverlays: account.accessOverlays,
    }, now);
    const activeBenefitAssignment = benefitHistory.find((assignment) => assignment.status === 'ACTIVE' && assignment.accessOverlay?.isApplicableNow) ?? null;

    await createAuditEntryIfNeeded({
      actorUserId: request.authUser!.id,
      action: 'SYSTEM_ACCOUNT_DETAIL_VIEWED',
      entityType: 'Cuenta',
      entityId: account.id,
      ...extractRequestMetadata(request),
      metadataJson: {
        accountId: account.id,
      },
    });

    return {
      id: account.id,
      businessName: account.businessName,
      realPlan: account.plan,
      effectivePlan: entitlements?.effectivePlan ?? effectiveAccess.accessOverlay?.effectivePlan ?? account.plan,
      isActive: account.isActive,
      deletedAt: account.deletedAt?.toISOString() ?? null,
      deletionRequestedAt: account.deletionRequestedAt?.toISOString() ?? null,
      deletionReason: account.deletionReason,
      owner: account.owner,
      stats: {
        activeBarberiaCount: account.barberias.length,
        barberCount: account.barberos.length,
        userCount: activeMemberships.length,
        maxBranches: account.planCatalog?.maxBranches ?? null,
        maxBarbers: account.planCatalog?.maxBarbers ?? null,
        maxUsers: account.planCatalog?.maxUsers ?? null,
      },
      memberships: accountMemberships.map((membership) => ({
        id: membership.id,
        role: membership.rol,
        active: membership.activo,
        createdAt: membership.createdAt.toISOString(),
        updatedAt: membership.updatedAt.toISOString(),
        barberia: membership.barberia,
        user: {
          id: membership.usuario.id,
          nombre: membership.usuario.nombre,
          apellido: membership.usuario.apellido,
          email: membership.usuario.email,
          active: membership.usuario.activo,
        },
      })),
      subscription: account.subscription
        ? {
          id: account.subscription.id,
          status: account.subscription.status,
          changeStatus: account.subscription.changeStatus,
          nextBillingAt: account.subscription.nextBillingAt?.toISOString() ?? null,
          currentPeriodEnd: account.subscription.currentPeriodEnd?.toISOString() ?? null,
          gracePeriodEndsAt: account.subscription.gracePeriodEndsAt?.toISOString() ?? null,
          provider: account.subscription.provider,
          providerReferenceId: account.subscription.providerReferenceId,
          recurringAmount: account.subscription.recurringAmount,
          recurringCurrency: account.subscription.recurringCurrency,
          planPriceAtSubscription: account.subscription.planPriceAtSubscription,
          planCurrencyAtSubscription: account.subscription.planCurrencyAtSubscription,
        }
        : null,
      subscriptionHistory: subscriptionEvents.map((entry) => ({
        id: entry.id,
        eventType: entry.eventType,
        fromPlanCode: entry.fromPlanCode,
        toPlanCode: entry.toPlanCode,
        amount: entry.amount,
        currency: entry.currency,
        provider: entry.provider,
        providerReferenceId: entry.providerReferenceId,
        createdAt: entry.createdAt.toISOString(),
        performedByUser: entry.performedByUser
          ? {
              id: entry.performedByUser.id,
              nombre: entry.performedByUser.nombre,
              apellido: entry.performedByUser.apellido,
              email: entry.performedByUser.email,
            }
          : null,
        metadataJson: entry.metadataJson ?? null,
      })),
      auditHistory: technicalAuditHistory.map((entry) => ({
        id: entry.id,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        createdAt: entry.createdAt.toISOString(),
        ip: entry.ip,
        userAgent: entry.userAgent,
        actorUser: entry.actorUser
          ? {
              id: entry.actorUser.id,
              nombre: entry.actorUser.nombre,
              apellido: entry.actorUser.apellido,
              email: entry.actorUser.email,
            }
          : null,
        metadataJson: entry.metadataJson ?? null,
      })),
      effectiveAccess,
      activeBenefitAssignment,
      benefitHistory,
    };
  });

  app.put('/system/accounts/:accountId/plan', systemAccess, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();

    if (!accountId) {
      return reply.badRequest('Falta la cuenta a actualizar.');
    }

    const input = updateAccountRealPlanSchema.parse(request.body ?? {});
    const account = await prisma.cuenta.findUnique({
      where: { id: accountId },
      include: {
        subscription: true,
      },
    });

    if (!account) {
      return reply.notFound('No encontramos la cuenta solicitada.');
    }

    if (account.plan === input.targetPlan && !input.revokeActiveOverlay) {
      return reply.badRequest('El plan real ya coincide con el seleccionado.');
    }

    const targetPlanSnapshot = await resolvePlanCommercialSnapshot(
      prisma,
      input.targetPlan,
      new Date(),
      resolveSubscriptionBillingCycle(account.subscription),
    );

    const activeAssignment = input.revokeActiveOverlay
      ? await prisma.benefitAssignment.findFirst({
          where: {
            accountId,
            status: 'ACTIVE',
            accessOverlay: {
              is: {
                status: 'ACTIVE',
              },
            },
          },
          orderBy: [
            { startsAt: 'desc' },
            { createdAt: 'desc' },
          ],
          select: {
            id: true,
            accessOverlay: {
              select: {
                id: true,
              },
            },
          },
        })
      : null;

    const updated = await prisma.$transaction(async (tx) => {
      const updatedAccount = await tx.cuenta.update({
        where: { id: accountId },
        data: {
          plan: input.targetPlan,
        },
        select: {
          id: true,
          plan: true,
        },
      });

      if (account.subscription) {
        await tx.accountSubscription.update({
          where: { accountId },
          data: {
            plan: input.targetPlan,
            planCatalogId: targetPlanSnapshot.planId,
            changeStatus: 'NONE',
            pendingPlan: null,
            changeEffectiveAt: null,
            changeReason: input.reason,
            planPriceAtSubscription: targetPlanSnapshot.amount,
            planCurrencyAtSubscription: targetPlanSnapshot.currency,
            recurringAmount: targetPlanSnapshot.amount,
            recurringCurrency: targetPlanSnapshot.currency,
          },
        });

        await recordSubscriptionEvent(tx, {
          accountId,
          subscriptionId: account.subscription.id,
          eventType: compareAccountPlanRank(input.targetPlan, account.plan) >= 0 ? 'PLAN_UPGRADED' : 'PLAN_DOWNGRADED_APPLIED',
          fromPlanCode: account.plan,
          toPlanCode: input.targetPlan,
          amount: targetPlanSnapshot.amount,
          currency: targetPlanSnapshot.currency,
          provider: account.subscription.provider,
          providerReferenceId: account.subscription.providerReferenceId,
          performedByUserId: request.authUser!.id,
          metadataJson: {
            source: 'SYSTEM_SUPERADMIN',
            reason: input.reason,
            revokeActiveOverlay: input.revokeActiveOverlay,
          },
        });
      }

      if (activeAssignment?.id) {
        await tx.benefitAssignment.update({
          where: { id: activeAssignment.id },
          data: {
            status: 'REVOKED',
            revokedAt: new Date(),
            revokedByUserId: request.authUser!.id,
            revokeReason: `Revocado al actualizar plan real. ${input.reason}`,
            accessOverlay: activeAssignment.accessOverlay
              ? {
                  update: {
                    status: 'REVOKED',
                    revokedAt: new Date(),
                  },
                }
              : undefined,
          },
        });
      }

      return updatedAccount;
    });

    const meta = extractRequestMetadata(request);
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'SYSTEM_ACCOUNT_REAL_PLAN_UPDATED',
        entityType: 'Cuenta',
        entityId: updated.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadataJson: {
          accountId: updated.id,
          previousPlan: account.plan,
          nextPlan: input.targetPlan,
          reason: input.reason,
          revokeActiveOverlay: input.revokeActiveOverlay,
          revokedBenefitAssignmentId: activeAssignment?.id ?? null,
        },
      },
    });

    return {
      accountId: updated.id,
      realPlan: updated.plan,
      revokeActiveOverlay: input.revokeActiveOverlay,
      revokedBenefitAssignmentId: activeAssignment?.id ?? null,
    };
  });

  app.post('/system/accounts/:accountId/change-plan', systemAccess, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();

    if (!accountId) {
      return reply.badRequest('Falta la cuenta a actualizar.');
    }

    const input = systemAccountRealPlanChangeSchema.parse(request.body ?? {});
    const result = await applySystemAccountRealPlanChange({
      accountId,
      targetPlan: input.targetPlan,
      mode: input.mode,
      reason: input.reason,
      revokeActiveOverlay: input.revokeActiveOverlay,
      actorUserId: request.authUser!.id,
      request,
    });

    if (result.kind === 'not-found') {
      return reply.notFound('No encontramos la cuenta solicitada.');
    }

    if (result.kind === 'invalid-mode' || result.kind === 'invalid-plan') {
      return reply.badRequest(result.message);
    }

    if (result.kind === 'conflict') {
      return reply.conflict(result.message);
    }

    return result.data;
  });

  app.post('/system/accounts/:accountId/impersonation/start', systemAccess, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();
    if (!accountId) {
      return reply.badRequest('Falta la cuenta a impersonar.');
    }

    const account = await prisma.cuenta.findUnique({
      where: { id: accountId },
      include: {
        owner: { select: { id: true } },
        barberias: {
          where: { activa: true },
          orderBy: { createdAt: 'asc' },
          select: { id: true, nombre: true, activa: true },
          take: 1,
        },
      },
    });

    if (!account?.owner) {
      return reply.notFound('No encontramos la cuenta solicitada para impersonar.');
    }

    const user = await findUserForAuth({ id: request.authUser!.id });
    if (!user) {
      return reply.notFound('No encontramos el usuario superadmin actual.');
    }

    const targetBarberiaId = account.barberias[0]?.id ?? null;
    const visibleBarberias = account.barberias.map((item) => ({
      id: item.id,
      nombre: item.nombre,
      activa: item.activa,
      rol: 'OWNER' as const,
    }));

    const impersonation = {
      active: true,
      targetAccountId: account.id,
      targetBarberiaId,
      targetOwnerUserId: account.owner.id,
      targetBusinessName: account.businessName,
      sourceBarberiaId: request.authUser?.barberiaId ?? null,
      sourceSucursalId: request.authUser?.sucursalId ?? null,
    };

    const session = await serializeSession(
      app,
      user,
      targetBarberiaId,
      null,
      visibleBarberias,
      { impersonation },
    );

    const meta = extractRequestMetadata(request);
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'SUPERADMIN_IMPERSONATION_STARTED',
        entityType: 'Cuenta',
        entityId: account.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadataJson: {
          targetAccountId: account.id,
          targetBarberiaId,
          targetOwnerUserId: account.owner.id,
          sourceBarberiaId: request.authUser?.barberiaId ?? null,
          sourceSucursalId: request.authUser?.sucursalId ?? null,
        },
      },
    });

    return session;
  });

  app.post('/system/impersonation/stop', systemAccess, async (request, reply) => {
    const activeImpersonation = request.authUser?.impersonation;
    if (!activeImpersonation?.active) {
      return reply.badRequest('No hay una impersonación activa.');
    }

    const user = await findUserForAuth({ id: request.authUser!.id });
    if (!user) {
      return reply.notFound('No encontramos el usuario superadmin actual.');
    }

    const visibleBarberias = await prisma.barberia.findMany({
      where: { activa: true },
      orderBy: { createdAt: 'asc' },
      select: { id: true, nombre: true, activa: true },
    });

    const session = await serializeSession(
      app,
      user,
      activeImpersonation.sourceBarberiaId ?? null,
      activeImpersonation.sourceSucursalId ?? null,
      visibleBarberias.map((item) => ({ ...item, rol: 'ADMINISTRATOR' })),
      { impersonation: null },
    );

    const meta = extractRequestMetadata(request);
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'SUPERADMIN_IMPERSONATION_ENDED',
        entityType: 'Cuenta',
        entityId: activeImpersonation.targetAccountId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadataJson: {
          targetAccountId: activeImpersonation.targetAccountId,
          targetBarberiaId: activeImpersonation.targetBarberiaId,
          targetOwnerUserId: activeImpersonation.targetOwnerUserId,
          restoredBarberiaId: activeImpersonation.sourceBarberiaId ?? null,
          restoredSucursalId: activeImpersonation.sourceSucursalId ?? null,
        },
      },
    });

    return session;
  });

  app.post('/system/accounts/:accountId/deactivate', systemAccess, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();
    if (!accountId) {
      return reply.badRequest('Falta la cuenta a desactivar.');
    }

    const input = deactivateAccountSchema.parse(request.body ?? {});
    const account = await prisma.cuenta.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        isActive: true,
        deletedAt: true,
        deletionReason: true,
      },
    });

    if (!account) {
      return reply.notFound('No encontramos la cuenta a desactivar.');
    }

    if (account.deletedAt) {
      return reply.badRequest('La cuenta ya fue eliminada y primero debe restaurarse.');
    }

    if (!account.isActive) {
      return reply.badRequest('La cuenta ya está desactivada.');
    }

    const updated = await prisma.cuenta.update({
      where: { id: accountId },
      data: {
        isActive: false,
        deletionReason: input.reason,
      },
      select: {
        id: true,
        isActive: true,
        deletedAt: true,
        deletionReason: true,
      },
    });

    const meta = extractRequestMetadata(request);
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'SYSTEM_ACCOUNT_DEACTIVATED',
        entityType: 'Cuenta',
        entityId: updated.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadataJson: {
          accountId: updated.id,
          reason: input.reason,
        },
      },
    });

    return {
      accountId: updated.id,
      isActive: updated.isActive,
      deletedAt: updated.deletedAt?.toISOString() ?? null,
      deletionReason: updated.deletionReason,
    };
  });

  app.post('/system/accounts/:accountId/soft-delete', systemAccess, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();
    if (!accountId) {
      return reply.badRequest('Falta la cuenta a eliminar.');
    }

    const input = softDeleteAccountSchema.parse(request.body ?? {});
    const account = await prisma.cuenta.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        isActive: true,
        deletedAt: true,
      },
    });

    if (!account) {
      return reply.notFound('No encontramos la cuenta a eliminar.');
    }

    if (account.deletedAt) {
      return reply.badRequest('La cuenta ya fue eliminada.');
    }

    if (account.isActive) {
      return reply.badRequest('Primero desactivá la cuenta antes de eliminarla.');
    }

    const deletedAt = new Date();
    const updated = await prisma.cuenta.update({
      where: { id: accountId },
      data: {
        isActive: false,
        deletedAt,
        deletedBy: request.authUser!.id,
        deletionReason: input.reason,
        deletionRequestedAt: deletedAt,
        deletionSource: 'SUPERADMIN',
        canBeRestored: true,
      },
      select: {
        id: true,
        isActive: true,
        deletedAt: true,
        deletionReason: true,
      },
    });

    const meta = extractRequestMetadata(request);
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'SYSTEM_ACCOUNT_SOFT_DELETED',
        entityType: 'Cuenta',
        entityId: updated.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadataJson: {
          accountId: updated.id,
          reason: input.reason,
          deletedAt: updated.deletedAt?.toISOString() ?? null,
        },
      },
    });

    return {
      accountId: updated.id,
      isActive: updated.isActive,
      deletedAt: updated.deletedAt?.toISOString() ?? null,
      deletionReason: updated.deletionReason,
    };
  });

  app.post('/system/accounts/:accountId/restore', systemAccess, async (request, reply) => {
    const params = request.params as { accountId?: string };
    const accountId = params.accountId?.trim();
    if (!accountId) {
      return reply.badRequest('Falta la cuenta a restaurar.');
    }

    const input = restoreAccountSchema.parse(request.body ?? {});
    const account = await prisma.cuenta.findUnique({
      where: { id: accountId },
      include: { subscription: true },
    });

    if (!account) {
      return reply.notFound('No encontramos la cuenta a restaurar.');
    }

    const targetPlan = input.targetPlan ?? account.plan;

    const restored = await prisma.$transaction(async (tx) => {
      const updatedAccount = await tx.cuenta.update({
        where: { id: accountId },
        data: {
          isActive: true,
          plan: targetPlan,
          deletedAt: null,
          deletedBy: null,
          deletionReason: null,
          deletionRequestedAt: null,
          deletionSource: null,
          canBeRestored: true,
        },
      });

      if (account.subscription) {
        await tx.accountSubscription.update({
          where: { accountId },
          data: {
            plan: targetPlan,
            status: input.restoreSubscription ? 'TRIAL' : account.subscription.status,
            changeStatus: 'NONE',
            pendingPlan: null,
            changeEffectiveAt: null,
            cancelAtPeriodEnd: false,
            pausedAt: null,
            pauseRequestedAt: null,
            cancelledAt: input.restoreSubscription ? null : account.subscription.cancelledAt,
            lastProviderStatus: 'restored_by_superadmin',
          },
        });

        await recordSubscriptionEvent(tx, {
          accountId,
          subscriptionId: account.subscription.id,
          eventType: 'REACTIVATED_BY_SUPERADMIN',
          fromPlanCode: account.plan,
          toPlanCode: targetPlan,
          performedByUserId: request.authUser!.id,
          metadataJson: { restoreSubscription: input.restoreSubscription },
        });
      }

      return updatedAccount;
    });

    const meta = extractRequestMetadata(request);
    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: 'SYSTEM_ACCOUNT_RESTORED',
        entityType: 'Cuenta',
        entityId: restored.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadataJson: {
          accountId: restored.id,
          targetPlan,
          restoreSubscription: input.restoreSubscription,
        },
      },
    });

    return {
      accountId: restored.id,
      plan: restored.plan,
      isActive: restored.isActive,
    };
  });
}