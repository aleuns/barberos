import { buildMarketingLandingPath } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { getPublicMarketingUrl } from '../lib/public-urls';
import type { MarketingOutreachChannelValue, MarketingOutreachQueueStatusValue } from './marketing-discovery.service';

function normalizeMarketingUtmMedium(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed.toLowerCase() : null;
}

function buildMarketingShareLink(input: {
  landingPath?: string | null;
  benefitCode?: string | null;
  campaignCode?: string | null;
  prospectId?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
}) {
  const marketingSiteOrigin = getPublicMarketingUrl();
  const sharePath = buildMarketingLandingPath({
    landingPath: input.landingPath,
    benefitCode: input.benefitCode ?? undefined,
    campaignCode: input.campaignCode ?? undefined,
    prospectId: input.prospectId ?? undefined,
    utmSource: input.utmSource ?? undefined,
    utmMedium: normalizeMarketingUtmMedium(input.utmMedium) ?? undefined,
    utmCampaign: input.utmCampaign ?? undefined,
  });

  return `${marketingSiteOrigin}${sharePath.startsWith('/') ? sharePath : `/${sharePath}`}`;
}

function renderTemplateBody(templateBody: string, variables: Record<string, string>) {
  return templateBody.replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (_, key) => variables[key] ?? '');
}

export type RenderedMarketingOutreachQueueItem = {
  id: string;
  queueItemId: string;
  prospectId: string;
  businessName: string;
  city: string | null;
  province: string | null;
  channel: MarketingOutreachChannelValue;
  status: MarketingOutreachQueueStatusValue;
  contactValue: string;
  queuedAt: Date;
  processingAt: Date | null;
  sentAt: Date | null;
  failedAt: Date | null;
  cancelledAt: Date | null;
  errorMessage: string | null;
  campaignCode: string | null;
  benefitCode: string | null;
  shareLink: string;
  renderedMessage: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  prospect: {
    id: string;
    fullName: string;
    businessName: string | null;
    source: string;
    status: string;
    whatsapp: string | null;
    phone: string | null;
    instagram: string | null;
    email: string | null;
  };
  campaign: {
    id: string;
    code: string;
    name: string;
    status: string;
  } | null;
  queueItem: {
    id: string;
    channel: MarketingOutreachChannelValue;
    status: MarketingOutreachQueueStatusValue;
    priority: number;
    contactValue: string;
    queuedAt: Date;
    processingAt: Date | null;
    sentAt: Date | null;
    failedAt: Date | null;
    cancelledAt: Date | null;
    errorMessage: string | null;
    messageTemplateId: string | null;
  };
  template: {
    id: string;
    code: string;
    name: string;
    subjectTemplate: string | null;
    bodyTemplate: string;
  };
  cityRecord: {
    id: string;
    name: string;
    province: {
      id: string;
      name: string;
      slug: string;
    };
  };
};

type RenderableQueueRecord = Awaited<ReturnType<typeof prisma.marketingOutreachQueueItem.findMany>>[number];

type MarketingMessageTemplateRecord = {
  id: string;
  code: string;
  name: string;
  subjectTemplate: string | null;
  bodyTemplate: string;
};

export function resolveMarketingOutreachTemplate(input: {
  explicitTemplate?: MarketingMessageTemplateRecord | null;
  defaultTemplate?: MarketingMessageTemplateRecord | null;
}) {
  const template = input.explicitTemplate ?? input.defaultTemplate ?? null;

  if (!template) {
    const error = new Error('TEMPLATE_NOT_FOUND');
    (error as Error & { statusCode?: number }).statusCode = 409;
    throw error;
  }

  return template;
}

export function renderMarketingOutreachQueueItem(input: {
  item: {
    id: string;
    channel: MarketingOutreachChannelValue;
    status: MarketingOutreachQueueStatusValue;
    priority: number;
    contactValue: string;
    queuedAt: Date;
    processingAt: Date | null;
    sentAt: Date | null;
    failedAt: Date | null;
    cancelledAt: Date | null;
    errorMessage: string | null;
    messageTemplateId: string | null;
    city: {
      id: string;
      name: string;
      province: {
        id: string;
        name: string;
        slug: string;
      };
    };
    prospect: {
      id: string;
      fullName: string;
      businessName: string | null;
      city: string | null;
      province: string | null;
      source: string;
      status: string;
      whatsapp: string | null;
      phone: string | null;
      instagram: string | null;
      email: string | null;
    };
    campaign: {
      id: string;
      code: string;
      name: string;
      status: string;
      landingPath: string | null;
      utmSource: string | null;
      utmMedium: string | null;
    } | null;
    benefitCode: {
      id: string;
      code: string;
    } | null;
  };
  template: MarketingMessageTemplateRecord;
}): RenderedMarketingOutreachQueueItem {
  const businessName = input.item.prospect.businessName || input.item.prospect.fullName;
  const campaignCode = input.item.campaign?.code ?? null;
  const benefitCode = input.item.benefitCode?.code ?? null;
  const utmSource = input.item.campaign?.utmSource ?? 'outreach_queue';
  const utmMedium = normalizeMarketingUtmMedium(input.item.campaign?.utmMedium) ?? 'manual_outreach';
  const utmCampaign = campaignCode ?? 'outreach_queue';
  const shareLink = buildMarketingShareLink({
    landingPath: input.item.campaign?.landingPath ?? '/',
    benefitCode,
    campaignCode,
    prospectId: input.item.prospect.id,
    utmSource,
    utmMedium,
    utmCampaign,
  });
  const renderedMessage = renderTemplateBody(input.template.bodyTemplate, {
    businessName,
    city: input.item.prospect.city ?? input.item.city.name,
    province: input.item.prospect.province ?? input.item.city.province.name,
    campaignName: input.item.campaign?.name ?? '',
    channel: input.item.channel,
    contactValue: input.item.contactValue,
    campaignCode: campaignCode ?? '',
    benefitCode: benefitCode ?? '',
    shareLink,
  }).trim();

  return {
    id: input.item.id,
    queueItemId: input.item.id,
    prospectId: input.item.prospect.id,
    businessName,
    city: input.item.prospect.city ?? input.item.city.name,
    province: input.item.prospect.province ?? input.item.city.province.name,
    channel: input.item.channel,
    status: input.item.status,
    contactValue: input.item.contactValue,
    queuedAt: input.item.queuedAt,
    processingAt: input.item.processingAt,
    sentAt: input.item.sentAt,
    failedAt: input.item.failedAt,
    cancelledAt: input.item.cancelledAt,
    errorMessage: input.item.errorMessage,
    campaignCode,
    benefitCode,
    shareLink,
    renderedMessage,
    utmSource,
    utmMedium,
    utmCampaign,
    prospect: input.item.prospect,
    campaign: input.item.campaign
      ? {
        id: input.item.campaign.id,
        code: input.item.campaign.code,
        name: input.item.campaign.name,
        status: input.item.campaign.status,
      }
      : null,
    queueItem: {
      id: input.item.id,
      channel: input.item.channel,
      status: input.item.status,
      priority: input.item.priority,
      contactValue: input.item.contactValue,
      queuedAt: input.item.queuedAt,
      processingAt: input.item.processingAt,
      sentAt: input.item.sentAt,
      failedAt: input.item.failedAt,
      cancelledAt: input.item.cancelledAt,
      errorMessage: input.item.errorMessage,
      messageTemplateId: input.item.messageTemplateId,
    },
    template: input.template,
    cityRecord: input.item.city,
  };
}

async function loadDefaultTemplateByChannel(channel: MarketingOutreachChannelValue) {
  return prisma.marketingMessageTemplate.findFirst({
    where: {
      channel,
      active: true,
    },
    orderBy: [
      { isDefault: 'desc' },
      { createdAt: 'asc' },
    ],
    select: {
      id: true,
      code: true,
      name: true,
      subjectTemplate: true,
      bodyTemplate: true,
    },
  });
}

async function resolveTemplateMap(items: RenderableQueueRecord[]) {
  const explicitTemplateIds = Array.from(new Set(items.map((item) => item.messageTemplateId).filter(Boolean) as string[]));
  const explicitTemplates = explicitTemplateIds.length > 0
    ? await prisma.marketingMessageTemplate.findMany({
      where: {
        id: { in: explicitTemplateIds },
        active: true,
      },
      select: {
        id: true,
        code: true,
        name: true,
        subjectTemplate: true,
        bodyTemplate: true,
        channel: true,
      },
    })
    : [];

  const explicitTemplateMap = new Map(explicitTemplates.map((template) => [template.id, template]));
  const channels = Array.from(new Set(items.map((item) => item.channel)));
  const defaultTemplates = await Promise.all(channels.map(async (channel) => [channel, await loadDefaultTemplateByChannel(channel as MarketingOutreachChannelValue)] as const));
  const defaultTemplateMap = new Map(defaultTemplates.filter((entry) => entry[1]).map(([channel, template]) => [channel, template as MarketingMessageTemplateRecord]));

  return { explicitTemplateMap, defaultTemplateMap };
}

export async function listRenderedMarketingOutreachQueueItems(input: {
  cityId?: string;
  campaignId?: string;
  discoveryRunId?: string;
  status?: MarketingOutreachQueueStatusValue;
  channel?: MarketingOutreachChannelValue;
  search?: string;
}) {
  const search = input.search?.trim();
  const items = await prisma.marketingOutreachQueueItem.findMany({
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
          city: true,
          province: true,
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
          landingPath: true,
          utmSource: true,
          utmMedium: true,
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

  const { explicitTemplateMap, defaultTemplateMap } = await resolveTemplateMap(items);

  return items.flatMap((item) => {
    const explicitTemplate = item.messageTemplateId ? explicitTemplateMap.get(item.messageTemplateId) : null;
    const template = resolveMarketingOutreachTemplate({
      explicitTemplate,
      defaultTemplate: defaultTemplateMap.get(item.channel as MarketingOutreachChannelValue),
    });

    return [renderMarketingOutreachQueueItem({
      item: {
        id: item.id,
        channel: item.channel as MarketingOutreachChannelValue,
        status: item.status as MarketingOutreachQueueStatusValue,
        priority: item.priority,
        contactValue: item.contactValue,
        queuedAt: item.queuedAt,
        processingAt: item.processingAt,
        sentAt: item.sentAt,
        failedAt: item.failedAt,
        cancelledAt: item.cancelledAt,
        errorMessage: item.errorMessage,
        messageTemplateId: item.messageTemplateId,
        city: item.city,
        prospect: item.prospect,
        campaign: item.campaign,
        benefitCode: item.benefitCode,
      },
      template,
    })];
  });
}
