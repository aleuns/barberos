import { buildRegisterPath, resolveRegisterEntry, type AccountPlan, type PublicMarketingSiteId } from '@barberos/shared';
import { appRegisterUrl, marketingSiteId } from './config';

export const landingCommercialBenefitCode = 'LANDING30';

function inferSpecialtySlugFromPathname(pathname?: string | null) {
  const normalizedPath = pathname?.trim().replace(/\/+$/, '') || '/';
  if (!normalizedPath.startsWith('/especialidades/')) {
    return undefined;
  }

  const specialtySlug = decodeURIComponent(normalizedPath.slice('/especialidades/'.length)).replace(/^\/+|\/+$/g, '');
  return specialtySlug || undefined;
}

function resolveCurrentAttribution() {
  if (typeof window === 'undefined') {
    return {
      referralCode: undefined,
      benefitCode: undefined,
      campaignCode: undefined,
      specialtySlug: undefined,
      acquisitionSiteId: undefined,
      prospectId: undefined,
      utmSource: undefined,
      utmMedium: undefined,
      utmCampaign: undefined,
      utmContent: undefined,
      utmTerm: undefined,
      fbclid: undefined,
    };
  }

  const entry = resolveRegisterEntry(window.location.search);
  const pathnameSpecialtySlug = inferSpecialtySlugFromPathname(window.location.pathname);

  return {
    referralCode: entry.referralCode || undefined,
    benefitCode: entry.benefitCode || undefined,
    campaignCode: entry.campaignCode || undefined,
    specialtySlug: entry.specialtySlug || pathnameSpecialtySlug,
    acquisitionSiteId: entry.acquisitionSiteId || undefined,
    prospectId: entry.prospectId || undefined,
    utmSource: entry.utmSource || undefined,
    utmMedium: entry.utmMedium || undefined,
    utmCampaign: entry.utmCampaign || undefined,
    utmContent: entry.utmContent || undefined,
    utmTerm: entry.utmTerm || undefined,
    fbclid: entry.fbclid || undefined,
  };
}

export function buildCommercialRegisterHref(
  options?: {
    referralCode?: string | null;
    benefitCode?: string | null;
    plan?: AccountPlan;
    baseUrl?: string;
    campaignCode?: string | null;
    areaSlug?: string | null;
    specialtySlug?: string | null;
    acquisitionSiteId?: PublicMarketingSiteId | null;
    prospectId?: string | null;
    utmSource?: string | null;
    utmMedium?: string | null;
    utmCampaign?: string | null;
    utmContent?: string | null;
    utmTerm?: string | null;
    fbclid?: string | null;
  },
) {
  const currentAttribution = resolveCurrentAttribution();
  const registerUrl = new URL(buildRegisterPath({
    plan: options?.plan ?? 'PROFESSIONAL',
    step: 'specialty',
    referralCode: options?.referralCode ?? currentAttribution.referralCode,
    benefitCode: options?.benefitCode ?? currentAttribution.benefitCode ?? landingCommercialBenefitCode,
    campaignCode: options?.campaignCode ?? currentAttribution.campaignCode,
    areaSlug: options?.areaSlug,
    specialtySlug: options?.specialtySlug ?? currentAttribution.specialtySlug,
    acquisitionSiteId: options?.acquisitionSiteId ?? currentAttribution.acquisitionSiteId ?? marketingSiteId,
    prospectId: options?.prospectId ?? currentAttribution.prospectId,
    utmSource: options?.utmSource ?? currentAttribution.utmSource,
    utmMedium: options?.utmMedium ?? currentAttribution.utmMedium,
    utmCampaign: options?.utmCampaign ?? currentAttribution.utmCampaign,
    utmContent: options?.utmContent ?? currentAttribution.utmContent,
    utmTerm: options?.utmTerm ?? currentAttribution.utmTerm,
    fbclid: options?.fbclid ?? currentAttribution.fbclid,
  }), options?.baseUrl ?? appRegisterUrl);

  return registerUrl.toString();
}
