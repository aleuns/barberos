import { landingAssistantPlatformConfigSchema, landingAssistantPublicConfigSchema } from '@barberos/shared';
import { systemSettingsService } from './system-settings.service';

export const landingAssistantConfigSettingKey = 'landingAssistant.config';

const DEFAULT_PLATFORM_CONFIG = landingAssistantPlatformConfigSchema.parse({});

export async function getLandingAssistantPlatformConfig() {
  const record = await systemSettingsService.getSetting(landingAssistantConfigSettingKey, 'global');
  if (!record?.value) {
    return DEFAULT_PLATFORM_CONFIG;
  }

  try {
    const parsed = JSON.parse(record.value) as unknown;
    return landingAssistantPlatformConfigSchema.parse(parsed);
  } catch {
    return DEFAULT_PLATFORM_CONFIG;
  }
}

export async function updateLandingAssistantPlatformConfig(input: {
  config: unknown;
  actorUserId?: string | null;
}) {
  const config = landingAssistantPlatformConfigSchema.parse(input.config);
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
