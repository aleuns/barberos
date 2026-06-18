import { prisma } from '../lib/prisma';
import { normalizePhone } from '../lib/phone';

function normalizeEmail(value: string | null | undefined) {
  const normalized = value?.trim().toLowerCase();
  return normalized || null;
}

function normalizeInstagram(value: string | null | undefined) {
  const normalized = value
    ?.trim()
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//, '@')
    .replace(/\/$/, '');

  return normalized || null;
}

function normalizeWebsite(value: string | null | undefined) {
  const normalized = value
    ?.trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '');

  return normalized || null;
}

export async function findDuplicateMarketingProspect(input: {
  sourceExternalId?: string | null;
  businessName?: string | null;
  geoCityId?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  instagram?: string | null;
  website?: string | null;
}) {
  const normalizedPhoneValue = normalizePhone(input.phone);
  const normalizedWhatsappValue = normalizePhone(input.whatsapp);
  const normalizedEmailValue = normalizeEmail(input.email);
  const normalizedInstagramValue = normalizeInstagram(input.instagram);
  const normalizedWebsiteValue = normalizeWebsite(input.website);

  const checks = [
    input.sourceExternalId?.trim()
      ? prisma.marketingProspect.findFirst({ where: { source: 'GOOGLE_PLACES', sourceExternalId: input.sourceExternalId.trim() } })
      : null,
    normalizedPhoneValue
      ? prisma.marketingProspect.findFirst({ where: { phone: normalizedPhoneValue } })
      : null,
    normalizedWhatsappValue
      ? prisma.marketingProspect.findFirst({ where: { whatsapp: normalizedWhatsappValue } })
      : null,
    normalizedEmailValue
      ? prisma.marketingProspect.findFirst({ where: { email: normalizedEmailValue } })
      : null,
    normalizedInstagramValue
      ? prisma.marketingProspect.findFirst({ where: { instagram: normalizedInstagramValue } })
      : null,
    normalizedWebsiteValue
      ? prisma.marketingProspect.findFirst({ where: { website: normalizedWebsiteValue } })
      : null,
    input.businessName?.trim() && input.geoCityId
      ? prisma.marketingProspect.findFirst({
        where: {
          geoCityId: input.geoCityId,
          businessName: {
            equals: input.businessName.trim(),
            mode: 'insensitive',
          },
        },
      })
      : null,
  ].filter(Boolean) as Array<Promise<Awaited<ReturnType<typeof prisma.marketingProspect.findFirst>>>>;

  for (const check of checks) {
    const found = await check;
    if (found) {
      return found;
    }
  }

  return null;
}