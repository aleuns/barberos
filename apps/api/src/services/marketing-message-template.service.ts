import { MarketingOutreachChannel, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

export const ALLOWED_MARKETING_TEMPLATE_VARIABLES = [
  'businessName',
  'city',
  'province',
  'campaignName',
  'benefitCode',
  'shareLink',
] as const;

const allowedVariableSet = new Set<string>(ALLOWED_MARKETING_TEMPLATE_VARIABLES);

export type MarketingMessageTemplateVariable = (typeof ALLOWED_MARKETING_TEMPLATE_VARIABLES)[number];

export function normalizeMarketingMessageTemplateCode(value: string) {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function collectMarketingTemplateVariables(value: string) {
  return Array.from(value.matchAll(/{{\s*([a-zA-Z0-9_]+)\s*}}/g)).map((match) => match[1] ?? '').filter(Boolean);
}

export function validateMarketingTemplateVariables(input: { subjectTemplate?: string | null; bodyTemplate: string }) {
  const variables = [
    ...collectMarketingTemplateVariables(input.subjectTemplate ?? ''),
    ...collectMarketingTemplateVariables(input.bodyTemplate),
  ];
  const invalidVariables = Array.from(new Set(variables.filter((variable) => !allowedVariableSet.has(variable)))).sort();
  return {
    valid: invalidVariables.length === 0,
    invalidVariables,
  };
}

export async function listMarketingMessageTemplates() {
  return prisma.marketingMessageTemplate.findMany({
    orderBy: [
      { channel: 'asc' },
      { isDefault: 'desc' },
      { active: 'desc' },
      { createdAt: 'asc' },
    ],
  });
}

async function clearOtherDefaults(tx: Prisma.TransactionClient, input: { channel: MarketingOutreachChannel; excludeId?: string }) {
  await tx.marketingMessageTemplate.updateMany({
    where: {
      channel: input.channel,
      isDefault: true,
      ...(input.excludeId ? { NOT: { id: input.excludeId } } : {}),
    },
    data: {
      isDefault: false,
    },
  });
}

export async function createMarketingMessageTemplate(input: {
  code: string;
  name: string;
  channel: MarketingOutreachChannel;
  active: boolean;
  isDefault: boolean;
  subjectTemplate?: string | null;
  bodyTemplate: string;
  notes?: string | null;
}) {
  const code = normalizeMarketingMessageTemplateCode(input.code);
  if (!code) {
    const error = new Error('INVALID_TEMPLATE_CODE');
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }

  if (!input.bodyTemplate.trim()) {
    const error = new Error('BODY_TEMPLATE_REQUIRED');
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }

  const validation = validateMarketingTemplateVariables({
    subjectTemplate: input.subjectTemplate ?? null,
    bodyTemplate: input.bodyTemplate,
  });
  if (!validation.valid) {
    const error = new Error(`INVALID_TEMPLATE_VARIABLES:${validation.invalidVariables.join(',')}`);
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }

  return prisma.$transaction(async (tx) => {
    if (input.isDefault) {
      await clearOtherDefaults(tx, { channel: input.channel });
    }

    return tx.marketingMessageTemplate.create({
      data: {
        code,
        name: input.name.trim(),
        channel: input.channel,
        active: input.active,
        isDefault: input.isDefault,
        subjectTemplate: input.subjectTemplate?.trim() || null,
        bodyTemplate: input.bodyTemplate.trim(),
        notes: input.notes?.trim() || null,
      },
    });
  });
}

export async function updateMarketingMessageTemplate(input: {
  templateId: string;
  code?: string;
  name?: string;
  channel?: MarketingOutreachChannel;
  active?: boolean;
  isDefault?: boolean;
  subjectTemplate?: string | null;
  bodyTemplate?: string;
  notes?: string | null;
}) {
  const current = await prisma.marketingMessageTemplate.findUnique({
    where: { id: input.templateId },
  });

  if (!current) {
    const error = new Error('TEMPLATE_NOT_FOUND');
    (error as Error & { statusCode?: number }).statusCode = 404;
    throw error;
  }

  const nextCode = input.code === undefined ? current.code : normalizeMarketingMessageTemplateCode(input.code);
  if (!nextCode) {
    const error = new Error('INVALID_TEMPLATE_CODE');
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }

  const nextBodyTemplate = input.bodyTemplate === undefined ? current.bodyTemplate : input.bodyTemplate.trim();
  if (!nextBodyTemplate) {
    const error = new Error('BODY_TEMPLATE_REQUIRED');
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }

  const nextSubjectTemplate = input.subjectTemplate === undefined ? current.subjectTemplate : (input.subjectTemplate?.trim() || null);
  const validation = validateMarketingTemplateVariables({
    subjectTemplate: nextSubjectTemplate,
    bodyTemplate: nextBodyTemplate,
  });
  if (!validation.valid) {
    const error = new Error(`INVALID_TEMPLATE_VARIABLES:${validation.invalidVariables.join(',')}`);
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }

  const nextChannel = input.channel ?? current.channel;
  const nextIsDefault = input.isDefault ?? current.isDefault;

  return prisma.$transaction(async (tx) => {
    if (nextIsDefault) {
      await clearOtherDefaults(tx, { channel: nextChannel, excludeId: current.id });
    }

    return tx.marketingMessageTemplate.update({
      where: { id: current.id },
      data: {
        code: nextCode,
        name: input.name === undefined ? current.name : input.name.trim(),
        channel: nextChannel,
        active: input.active ?? current.active,
        isDefault: nextIsDefault,
        subjectTemplate: nextSubjectTemplate,
        bodyTemplate: nextBodyTemplate,
        notes: input.notes === undefined ? current.notes : (input.notes?.trim() || null),
      },
    });
  });
}
