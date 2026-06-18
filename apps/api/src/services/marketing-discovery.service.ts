import { MarketingCityDiscoveryStatus, MarketingCityOutreachStatus, MarketingDiscoveryRunMode, MarketingDiscoveryRunStatus, Prisma } from '@prisma/client';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import { normalizePhone } from '../lib/phone';
import { buildDiscoveryQueries, getMarketingDiscoveryQueryConfig } from './marketing-discovery-query.service';
import { runGooglePlacesMarketingDiscovery } from './marketing-discovery-google-places.service';
import { runMockMarketingDiscovery } from './marketing-discovery-mock.service';
import type { MarketingDiscoveryCandidate } from './marketing-discovery-mock.service';
import { findDuplicateMarketingProspect } from './marketing-prospect-dedupe.service';

type RunDiscoveryInput = {
  cityId: string;
  campaignId?: string | null;
  benefitCodeId?: string | null;
  messageTemplateId?: string | null;
  messageTemplateIdsByChannel?: Partial<Record<MarketingOutreachChannelValue, string | null>>;
  createOutreachQueue?: boolean;
  force?: boolean;
  reason?: string | null;
  requestedByUserId?: string | null;
};

export type MarketingDiscoveryProvider = 'MOCK' | 'GOOGLE_PLACES';
export type MarketingOutreachChannelValue = 'WHATSAPP' | 'PHONE' | 'INSTAGRAM' | 'EMAIL';
export type MarketingOutreachQueueStatusValue = 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED' | 'SKIPPED' | 'CANCELLED';

async function resolveDiscoveryMessageTemplates(input: {
  messageTemplateId?: string | null;
  messageTemplateIdsByChannel?: Partial<Record<MarketingOutreachChannelValue, string | null>>;
}) {
  const entries = new Map<MarketingOutreachChannelValue, string>();

  for (const channel of ['WHATSAPP', 'PHONE', 'INSTAGRAM', 'EMAIL'] as const) {
    const templateId = input.messageTemplateIdsByChannel?.[channel]?.trim();
    if (templateId) {
      entries.set(channel, templateId);
    }
  }

  const fallbackTemplateId = input.messageTemplateId?.trim();
  const templateIds = Array.from(new Set([fallbackTemplateId, ...entries.values()].filter(Boolean) as string[]));
  if (templateIds.length === 0) {
    return {
      fallbackTemplateId: null,
      perChannel: new Map<MarketingOutreachChannelValue, string>(),
    };
  }

  const templates = await prisma.marketingMessageTemplate.findMany({
    where: {
      id: { in: templateIds },
    },
    select: {
      id: true,
      channel: true,
      active: true,
    },
  });

  const templateMap = new Map(templates.map((template) => [template.id, template]));

  for (const templateId of templateIds) {
    const template = templateMap.get(templateId);
    if (!template || !template.active) {
      const error = new Error('TEMPLATE_NOT_FOUND');
      (error as Error & { statusCode?: number }).statusCode = 404;
      throw error;
    }
  }

  for (const [channel, templateId] of entries.entries()) {
    const template = templateMap.get(templateId);
    if (!template || template.channel !== channel) {
      const error = new Error('TEMPLATE_CHANNEL_MISMATCH');
      (error as Error & { statusCode?: number }).statusCode = 400;
      throw error;
    }
  }

  return {
    fallbackTemplateId: fallbackTemplateId ?? null,
    perChannel: entries,
  };
}

export function resolveMarketingDiscoveryProvider(): MarketingDiscoveryProvider {
  return env.MARKETING_DISCOVERY_PROVIDER === 'GOOGLE_PLACES' ? 'GOOGLE_PLACES' : 'MOCK';
}

export async function runMarketingDiscoveryProvider(input: {
  cityName: string;
  provinceName: string;
  latitude?: number | null;
  longitude?: number | null;
  queries: Awaited<ReturnType<typeof buildDiscoveryQueries>>;
}): Promise<{ provider: MarketingDiscoveryProvider; candidates: MarketingDiscoveryCandidate[] }> {
  const provider = resolveMarketingDiscoveryProvider();
  const candidates = provider === 'GOOGLE_PLACES'
    ? await runGooglePlacesMarketingDiscovery({
      cityName: input.cityName,
      provinceName: input.provinceName,
      queries: input.queries,
    })
    : await runMockMarketingDiscovery({
      cityName: input.cityName,
      provinceName: input.provinceName,
      latitude: input.latitude,
      longitude: input.longitude,
      queries: input.queries,
    });

  return { provider, candidates };
}

function hasAnyContact(input: {
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  instagram?: string | null;
}) {
  return Boolean(
    normalizePhone(input.phone)
    || normalizePhone(input.whatsapp)
    || input.email?.trim()
    || input.instagram?.trim(),
  );
}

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
  const normalized = value?.trim().replace(/\/$/, '');
  return normalized || null;
}

export function resolveOutreachQueueTarget(input: {
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  instagram?: string | null;
}): { channel: MarketingOutreachChannelValue; contactValue: string } | null {
  const whatsapp = normalizePhone(input.whatsapp);
  if (whatsapp) {
    return { channel: 'WHATSAPP', contactValue: whatsapp };
  }

  const phone = normalizePhone(input.phone);
  if (phone) {
    return { channel: 'PHONE', contactValue: phone };
  }

  const instagram = normalizeInstagram(input.instagram);
  if (instagram) {
    return { channel: 'INSTAGRAM', contactValue: instagram };
  }

  const email = normalizeEmail(input.email);
  if (email) {
    return { channel: 'EMAIL', contactValue: email };
  }

  return null;
}

export function resolveCityOutreachStatusFromQueueStatuses(statuses: MarketingOutreachQueueStatusValue[]): MarketingCityOutreachStatus {
  if (statuses.length === 0) {
    return MarketingCityOutreachStatus.NOT_STARTED;
  }

  if (statuses.some((status) => status === 'PROCESSING' || status === 'SENT')) {
    return MarketingCityOutreachStatus.CONTACTING;
  }

  if (statuses.some((status) => status === 'PENDING')) {
    return MarketingCityOutreachStatus.READY;
  }

  return MarketingCityOutreachStatus.EXHAUSTED;
}

async function syncGeoCityOutreachStatus(cityId: string) {
  const [city, queueItems] = await Promise.all([
    prisma.geoCity.findUnique({
      where: { id: cityId },
      select: {
        id: true,
        outreachStartedAt: true,
      },
    }),
    prisma.marketingOutreachQueueItem.findMany({
      where: { cityId },
      select: { status: true },
    }),
  ]);

  if (!city) {
    return null;
  }

  const status = resolveCityOutreachStatusFromQueueStatuses(queueItems.map((item) => item.status as MarketingOutreachQueueStatusValue));
  const now = new Date();

  await prisma.geoCity.update({
    where: { id: cityId },
    data: {
      outreachStatus: status,
      outreachStartedAt: status === MarketingCityOutreachStatus.CONTACTING
        ? (city.outreachStartedAt ?? now)
        : city.outreachStartedAt,
      outreachExhaustedAt: status === MarketingCityOutreachStatus.EXHAUSTED ? now : null,
    },
  });

  return status;
}

export async function listMarketingDiscoveryRuns(input: {
  cityId?: string;
  status?: MarketingDiscoveryRunStatus;
  mode?: MarketingDiscoveryRunMode;
}) {
  return prisma.marketingDiscoveryRun.findMany({
    where: {
      cityId: input.cityId,
      status: input.status,
      mode: input.mode,
    },
    include: {
      city: {
        include: {
          province: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      },
      campaign: {
        select: {
          id: true,
          code: true,
          name: true,
          status: true,
        },
      },
    },
    orderBy: [
      { createdAt: 'desc' },
    ],
    take: 100,
  });
}

export async function listMarketingOutreachQueueItems(input: {
  cityId?: string;
  campaignId?: string;
  discoveryRunId?: string;
  status?: MarketingOutreachQueueStatusValue;
  channel?: MarketingOutreachChannelValue;
  search?: string;
}) {
  const search = input.search?.trim();

  return prisma.marketingOutreachQueueItem.findMany({
    where: {
      cityId: input.cityId,
      campaignId: input.campaignId,
      discoveryRunId: input.discoveryRunId,
      status: input.status,
      channel: input.channel,
      ...(search
        ? {
          prospect: {
            OR: [
              { businessName: { contains: search, mode: 'insensitive' } },
              { fullName: { contains: search, mode: 'insensitive' } },
            ],
          },
        }
        : {}),
    },
    include: {
      city: {
        include: {
          province: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      },
      prospect: {
        select: {
          id: true,
          fullName: true,
          businessName: true,
          source: true,
          status: true,
          whatsapp: true,
          phone: true,
          instagram: true,
          email: true,
        },
      },
      campaign: {
        select: {
          id: true,
          code: true,
          name: true,
          status: true,
        },
      },
      benefitCode: {
        select: {
          id: true,
          code: true,
        },
      },
    },
    orderBy: [
      { queuedAt: 'desc' },
    ],
    take: 200,
  });
}

export async function updateMarketingOutreachQueueItem(input: {
  itemId: string;
  status: MarketingOutreachQueueStatusValue;
  errorMessage?: string | null;
}) {
  const existing = await prisma.marketingOutreachQueueItem.findUnique({
    where: { id: input.itemId },
    include: {
      city: {
        include: {
          province: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      },
      prospect: {
        select: {
          id: true,
          fullName: true,
          businessName: true,
          source: true,
          status: true,
          whatsapp: true,
          phone: true,
          instagram: true,
          email: true,
        },
      },
      campaign: {
        select: {
          id: true,
          code: true,
          name: true,
          status: true,
        },
      },
      benefitCode: {
        select: {
          id: true,
          code: true,
        },
      },
    },
  });

  if (!existing) {
    const error = new Error('OUTREACH_QUEUE_ITEM_NOT_FOUND');
    (error as Error & { statusCode?: number }).statusCode = 404;
    throw error;
  }

  const now = new Date();
  const updated = await prisma.marketingOutreachQueueItem.update({
    where: { id: input.itemId },
    data: {
      status: input.status,
      processingAt: input.status === 'PROCESSING'
        ? (existing.processingAt ?? now)
        : input.status === 'SENT'
          ? (existing.processingAt ?? now)
          : null,
      sentAt: input.status === 'SENT' ? now : null,
      failedAt: input.status === 'FAILED' ? now : null,
      cancelledAt: input.status === 'CANCELLED' ? now : null,
      errorMessage: input.status === 'FAILED' || input.status === 'SKIPPED' || input.status === 'CANCELLED'
        ? input.errorMessage?.trim() || null
        : null,
    },
    include: {
      city: {
        include: {
          province: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      },
      prospect: {
        select: {
          id: true,
          fullName: true,
          businessName: true,
          source: true,
          status: true,
          whatsapp: true,
          phone: true,
          instagram: true,
          email: true,
        },
      },
      campaign: {
        select: {
          id: true,
          code: true,
          name: true,
          status: true,
        },
      },
      benefitCode: {
        select: {
          id: true,
          code: true,
        },
      },
    },
  });

  await syncGeoCityOutreachStatus(existing.city.id);

  return updated;
}

export async function runMarketingDiscovery(input: RunDiscoveryInput) {
  const city = await prisma.geoCity.findUnique({
    where: { id: input.cityId },
    include: {
      province: true,
    },
  });

  if (!city) {
    const error = new Error('CITY_NOT_FOUND');
    (error as Error & { statusCode?: number }).statusCode = 404;
    throw error;
  }

  if (!input.force && city.discoveryStatus !== MarketingCityDiscoveryStatus.NOT_DISCOVERED) {
    const error = new Error('CITY_ALREADY_DISCOVERED');
    (error as Error & { statusCode?: number }).statusCode = 409;
    throw error;
  }

  if (input.force && !input.reason?.trim()) {
    const error = new Error('FORCE_REASON_REQUIRED');
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }

  if (input.campaignId) {
    const campaign = await prisma.marketingCampaign.findUnique({
      where: { id: input.campaignId },
      select: { id: true },
    });

    if (!campaign) {
      const error = new Error('CAMPAIGN_NOT_FOUND');
      (error as Error & { statusCode?: number }).statusCode = 404;
      throw error;
    }
  }

  if (input.benefitCodeId) {
    const benefitCode = await prisma.benefitCode.findUnique({
      where: { id: input.benefitCodeId },
      select: { id: true },
    });

    if (!benefitCode) {
      const error = new Error('BENEFIT_CODE_NOT_FOUND');
      (error as Error & { statusCode?: number }).statusCode = 404;
      throw error;
    }
  }

  const [queryConfig, queries] = await Promise.all([
    getMarketingDiscoveryQueryConfig(),
    buildDiscoveryQueries({ cityName: city.name, provinceName: city.province.name }),
  ]);
  const messageTemplates = await resolveDiscoveryMessageTemplates({
    messageTemplateId: input.messageTemplateId,
    messageTemplateIdsByChannel: input.messageTemplateIdsByChannel,
  });
  const provider = resolveMarketingDiscoveryProvider();

  const now = new Date();
  const run = await prisma.marketingDiscoveryRun.create({
    data: {
      cityId: city.id,
      campaignId: input.campaignId ?? null,
      source: 'GOOGLE_PLACES',
      mode: input.force ? 'FORCED_REFRESH' : 'INITIAL',
      status: 'RUNNING',
      startedAt: now,
      forcedReason: input.force ? input.reason?.trim() ?? null : null,
      requestedByUserId: input.requestedByUserId ?? null,
      queryConfigJson: queryConfig as Prisma.InputJsonValue,
      metadataJson: {
        createOutreachQueue: Boolean(input.createOutreachQueue),
        benefitCodeId: input.benefitCodeId ?? null,
        messageTemplateId: input.messageTemplateId ?? null,
        messageTemplateIdsByChannel: Object.fromEntries(messageTemplates.perChannel),
        provider,
      } as Prisma.InputJsonValue,
    },
  });

  await prisma.geoCity.update({
    where: { id: city.id },
    data: {
      discoveryStatus: 'DISCOVERY_RUNNING',
    },
  });

  try {
    const { candidates } = await runMarketingDiscoveryProvider({
      cityName: city.name,
      provinceName: city.province.name,
      latitude: city.latitude,
      longitude: city.longitude,
      queries,
    });

    let prospectsCreated = 0;
    let prospectsQueued = 0;
    let duplicatesSkipped = 0;
    let noContactSkipped = 0;

    for (const candidate of candidates) {
      if (!hasAnyContact(candidate)) {
        noContactSkipped += 1;
        continue;
      }

      const duplicate = await findDuplicateMarketingProspect({
        sourceExternalId: candidate.sourceExternalId,
        businessName: candidate.businessName,
        geoCityId: city.id,
        phone: candidate.phone,
        whatsapp: candidate.whatsapp,
        email: candidate.email,
        instagram: candidate.instagram,
        website: candidate.website,
      });

      if (duplicate) {
        duplicatesSkipped += 1;
        continue;
      }

      const prospect = await prisma.marketingProspect.create({
        data: {
          campaignId: input.campaignId ?? null,
          geoCityId: city.id,
          discoveryRunId: run.id,
          source: 'GOOGLE_PLACES',
          fullName: candidate.businessName,
          businessName: candidate.businessName,
          businessType: candidate.businessType,
          city: city.name,
          province: city.province.name,
          country: city.countryCode,
          sourceExternalId: candidate.sourceExternalId,
          sourceUrl: candidate.sourceUrl,
          address: candidate.address,
          phone: normalizePhone(candidate.phone),
          whatsapp: normalizePhone(candidate.whatsapp),
          email: normalizeEmail(candidate.email),
          instagram: normalizeInstagram(candidate.instagram),
          website: normalizeWebsite(candidate.website),
          latitude: candidate.latitude,
          longitude: candidate.longitude,
          rating: candidate.rating,
          reviewsCount: candidate.reviewsCount,
          hasContact: true,
        },
      });

      if (input.createOutreachQueue) {
        const outreachTarget = resolveOutreachQueueTarget({
          phone: prospect.phone,
          whatsapp: prospect.whatsapp,
          email: prospect.email,
          instagram: prospect.instagram,
        });

        if (outreachTarget) {
          const selectedMessageTemplateId = messageTemplates.perChannel.get(outreachTarget.channel) ?? messageTemplates.fallbackTemplateId;

          await prisma.marketingOutreachQueueItem.create({
            data: {
              cityId: city.id,
              prospectId: prospect.id,
              discoveryRunId: run.id,
              campaignId: input.campaignId ?? null,
              benefitCodeId: input.benefitCodeId ?? null,
              channel: outreachTarget.channel,
              contactValue: outreachTarget.contactValue,
              messageTemplateId: selectedMessageTemplateId,
              metadataJson: {
                provider,
                source: 'GOOGLE_PLACES',
                sourceExternalId: prospect.sourceExternalId,
                sourceUrl: prospect.sourceUrl,
              } as Prisma.InputJsonValue,
            },
          });
          prospectsQueued += 1;
        }
      }

      prospectsCreated += 1;
    }

    const finishedAt = new Date();
    const updatedRun = await prisma.marketingDiscoveryRun.update({
      where: { id: run.id },
      data: {
        status: 'COMPLETED',
        finishedAt,
        totalResults: candidates.length,
        prospectsCreated,
        prospectsQueued,
        duplicatesSkipped,
        noContactSkipped,
      },
      include: {
        city: {
          include: {
            province: true,
          },
        },
        campaign: {
          select: {
            id: true,
            code: true,
            name: true,
            status: true,
          },
        },
      },
    });

    await prisma.geoCity.update({
      where: { id: city.id },
      data: {
        discoveryStatus: 'IMPORTED',
        discoveredAt: finishedAt,
        discoveryForcedAt: input.force ? finishedAt : undefined,
        discoveryRunCount: {
          increment: 1,
        },
      },
    });

    if (input.createOutreachQueue) {
      await syncGeoCityOutreachStatus(city.id);
    }

    return updatedRun;
  } catch (error) {
    const finishedAt = new Date();
    await prisma.marketingDiscoveryRun.update({
      where: { id: run.id },
      data: {
        status: 'FAILED',
        finishedAt,
        errorsCount: {
          increment: 1,
        },
        errorMessage: error instanceof Error ? error.message : 'UNKNOWN_ERROR',
      },
    });

    await prisma.geoCity.update({
      where: { id: city.id },
      data: {
        discoveryStatus: 'FAILED',
        discoveryRunCount: {
          increment: 1,
        },
      },
    });

    throw error;
  }
}