import { buildRegisterPath, type AccountPlan } from '@barberos/shared';
import { appRegisterUrl } from './config';

export const landingCommercialBenefitCode = 'LANDING30';

export function buildCommercialRegisterHref(
  options?: {
    referralCode?: string | null;
    plan?: AccountPlan;
    baseUrl?: string;
  },
) {
  const registerUrl = new URL(buildRegisterPath({
    plan: options?.plan ?? 'PROFESSIONAL',
    referralCode: options?.referralCode,
    benefitCode: landingCommercialBenefitCode,
  }), options?.baseUrl ?? appRegisterUrl);

  return registerUrl.toString();
}