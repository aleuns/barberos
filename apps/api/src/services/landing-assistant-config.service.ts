import { landingAssistantPlatformConfigSchema, landingAssistantPublicConfigSchema } from '@barberos/shared';
import { systemSettingsService } from './system-settings.service';

export const landingAssistantConfigSettingKey = 'landingAssistant.config';

const DEFAULT_PLATFORM_CONFIG = landingAssistantPlatformConfigSchema.parse({});

function sanitizeLegacyAssistantAssetUrl(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  if (/^https?:\/\/\/uploads\//i.test(value)) {
    const uploadIndex = value.indexOf('/uploads/');
    return uploadIndex >= 0 ? value.slice(uploadIndex) : value;
  }

  return value;
}

function sanitizeLegacyLandingAssistantConfig(input: unknown) {
  const parsed = landingAssistantPlatformConfigSchema.parse(input);

  return landingAssistantPlatformConfigSchema.parse({
    ...parsed,
    assets: Object.fromEntries(
      Object.entries(parsed.assets).map(([key, value]) => [key, sanitizeLegacyAssistantAssetUrl(value)]),
    ),
  });
}

export async function getLandingAssistantPlatformConfig() {
  const record = await systemSettingsService.getSetting(landingAssistantConfigSettingKey, 'global');
  if (!record?.value) {
    return DEFAULT_PLATFORM_CONFIG;
  }

  try {
    const parsed = JSON.parse(record.value) as unknown;
    return sanitizeLegacyLandingAssistantConfig(parsed);
  } catch {
    return DEFAULT_PLATFORM_CONFIG;
  }
}

export async function updateLandingAssistantPlatformConfig(input: {
  config: unknown;
  actorUserId?: string | null;
}) {
  const config = sanitizeLegacyLandingAssistantConfig(input.config);
  await systemSettingsService.setSetting({
    key: landingAssistantConfigSettingKey,
    environment: 'global',
    category: 'LANDING_ASSISTANT',
    value: JSON.stringify(config),
    updatedByUserId: input.actorUserId ?? null,
  });
  return config;
}

export function buildLandingAssistantPublicConfig(input: {
  platformConfig: Awaited<ReturnType<typeof getLandingAssistantPlatformConfig>>;
  ownerEnabled: boolean;
  accentColor?: string | null;
}) {
  const enabled = input.platformConfig.assistantEnabledGlobally && input.ownerEnabled;

  return landingAssistantPublicConfigSchema.parse({
    enabled,
    assistantName: input.platformConfig.assistantName,
    welcomeMessage: input.platformConfig.welcomeMessage,
    collapsedHelpText: input.platformConfig.collapsedTooltip,
    handoffEnabled: input.platformConfig.handoffEnabledByDefault,
    askPhoneBeforeHandoff: input.platformConfig.askPhoneBeforeHandoff,
    defaultPrimaryOptions: input.platformConfig.defaultPrimaryOptions,
    accentColor: input.platformConfig.accentColor ?? input.accentColor ?? null,
    assets: input.platformConfig.assets,
  });
}
