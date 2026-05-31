import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

const BENEFIT_CODE_PATTERN = /^[A-Z0-9_-]{4,40}$/;

type BenefitCodeValidationTarget = {
  codeId?: string;
  code?: string;
};

type ApplyBenefitCodeToAccountInput = {
  codeId?: string;
  code?: string;
  accountId: string;
  createdByUserId: string;
  reason: string;
  source: string;
};

export type BenefitCodePreviewInvalidReason = 'EXPIRED' | 'NOT_FOUND' | 'INACTIVE' | 'MAX_USES_REACHED' | 'NOT_STARTED' | 'INVALID_FORMAT';

export class BenefitCodeValidationError extends Error {
  statusCode: number;
  reason: BenefitCodePreviewInvalidReason | 'ACCOUNT_NOT_FOUND' | 'DUPLICATE_ACCOUNT_APPLICATION' | 'TEMPLATE_REQUIRES_DURATION' | 'CONFLICTING_OVERLAY' | 'MISSING_TARGET';

  constructor(message: string, statusCode = 400, reason: BenefitCodeValidationError['reason'] = 'INVALID_FORMAT') {
    super(message);
    this.name = 'BenefitCodeValidationError';
    this.statusCode = statusCode;
    this.reason = reason;
  }
}

export function normalizeBenefitCode(value: string) {
  return value.trim().toUpperCase();
}

export function isBenefitCodeFormatValid(value: string) {
  return BENEFIT_CODE_PATTERN.test(value);
}

export function validateBenefitCodeFormat(value: string) {
  const normalized = normalizeBenefitCode(value);
  if (!normalized) {
    throw new BenefitCodeValidationError('El código de beneficio no puede estar vacío.', 400, 'INVALID_FORMAT');
  }

  if (!isBenefitCodeFormatValid(normalized)) {
    throw new BenefitCodeValidationError('El código debe tener entre 4 y 40 caracteres y usar sólo letras, números, guiones o guiones bajos.', 400, 'INVALID_FORMAT');
  }

  return normalized;
}

export function addDays(date: Date, days: number) {
  return new Date(date.getTime() + (days * 24 * 60 * 60 * 1000));
}

export function getEffectiveBenefitCodeStatus(input: {
  status: 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'REVOKED';
  startsAt?: Date | null;
  expiresAt?: Date | null;
}, now = new Date()) {
  if (input.status !== 'ACTIVE') {
    return input.status;
  }

  if (input.expiresAt && now > input.expiresAt) {
    return 'EXPIRED' as const;
  }

  return 'ACTIVE' as const;
}

export function isBenefitCodeApplicableNow(input: {
  status: 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'REVOKED';
  startsAt?: Date | null;
  expiresAt?: Date | null;
}, now = new Date()) {
  if (input.status !== 'ACTIVE') {
    return false;
  }

  if (input.startsAt && now < input.startsAt) {
    return false;
  }

  if (input.expiresAt && now > input.expiresAt) {
    return false;
  }

  return true;
}

type BenefitCodeWithTemplate = Prisma.BenefitCodeGetPayload<{
  include: {
    template: true;
  };
}>;

type BenefitAssignmentWithRelations = Prisma.BenefitAssignmentGetPayload<{
  include: {
    template: true;
    benefitCode: true;
    account: {
      include: {
        owner: {
          select: {
            id: true;
            nombre: true;
            apellido: true;
            email: true;
          };
        };
      };
    };
    accessOverlay: true;
  };
}>;

async function loadBenefitCode(
  tx: Prisma.TransactionClient,
  target: BenefitCodeValidationTarget,
) {
  if (target.codeId?.trim()) {
    return tx.benefitCode.findUnique({
      where: { id: target.codeId.trim() },
      include: { template: true },
    });
  }

  if (target.code) {
    const normalizedCode = validateBenefitCodeFormat(target.code);
    return tx.benefitCode.findUnique({
      where: { code: normalizedCode },
      include: { template: true },
    });
  }

  throw new BenefitCodeValidationError('Falta identificar el código de beneficio.', 400, 'MISSING_TARGET');
}

export async function validateBenefitCode(target: BenefitCodeValidationTarget, now = new Date()) {
  return prisma.$transaction(async (tx) => validateBenefitCodeInTransaction(tx, target, now), {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  });
}

async function validateBenefitCodeInTransaction(
  tx: Prisma.TransactionClient,
  target: BenefitCodeValidationTarget,
  now = new Date(),
) {
  const benefitCode = await loadBenefitCode(tx, target);
  if (!benefitCode) {
    throw new BenefitCodeValidationError('No encontramos el código de beneficio solicitado.', 404, 'NOT_FOUND');
  }

  if (!benefitCode.template.active) {
    throw new BenefitCodeValidationError('El template asociado al código no está activo.', 409, 'INACTIVE');
  }

  if (benefitCode.status !== 'ACTIVE') {
    throw new BenefitCodeValidationError('El código de beneficio no está activo.', 409, 'INACTIVE');
  }

  if (benefitCode.startsAt && now < benefitCode.startsAt) {
    throw new BenefitCodeValidationError('El código de beneficio todavía no está vigente.', 409, 'NOT_STARTED');
  }

  if (benefitCode.expiresAt && now > benefitCode.expiresAt) {
    throw new BenefitCodeValidationError('El código de beneficio está vencido.', 409, 'EXPIRED');
  }

  if (benefitCode.maxUses !== null && benefitCode.usedCount >= benefitCode.maxUses) {
    throw new BenefitCodeValidationError('El código de beneficio ya agotó sus usos disponibles.', 409, 'MAX_USES_REACHED');
  }

  return benefitCode;
}

export async function previewBenefitCode(code: string) {
  try {
    const benefitCode = await validateBenefitCode({ code });

    return {
      valid: true as const,
      code: benefitCode.code,
      benefit: {
        name: benefitCode.template.name,
        description: benefitCode.template.description,
        type: benefitCode.template.kind,
        plan: benefitCode.template.effectivePlan,
        durationDays: benefitCode.template.defaultDurationDays,
        durationMonths: null,
        permanent: false,
      },
      message: 'Código válido',
    };
  } catch (error) {
    const reason = error instanceof BenefitCodeValidationError ? error.reason : 'INVALID_FORMAT';
    const message = reason === 'NOT_STARTED'
      ? 'Este código todavía no está disponible.'
      : reason === 'MAX_USES_REACHED'
        ? 'Este código ya alcanzó el máximo de usos.'
        : 'Este código no está disponible.';

    return {
      valid: false as const,
      reason,
      message,
    };
  }
}

async function findConflictingBenefitAssignment(
  tx: Prisma.TransactionClient,
  accountId: string,
  nextWindow: { startsAt: Date; endsAt: Date | null; permanent: boolean },
) {
  const candidates = await tx.benefitAssignment.findMany({
    where: {
      accountId,
      status: 'ACTIVE',
      accessOverlay: {
        is: {
          status: 'ACTIVE',
        },
      },
    },
    include: {
      accessOverlay: true,
    },
    orderBy: { startsAt: 'desc' },
    take: 20,
  });

  return candidates.find((assignment) => {
    const currentStartsAt = assignment.startsAt;
    const currentEndsAt = assignment.permanent ? null : assignment.endsAt;
    const nextStartsAt = nextWindow.startsAt;
    const nextEndsAt = nextWindow.permanent ? null : nextWindow.endsAt;

    if (currentEndsAt && currentEndsAt <= nextStartsAt) {
      return false;
    }

    if (nextEndsAt && nextEndsAt <= currentStartsAt) {
      return false;
    }

    return true;
  }) ?? null;
}

export async function applyBenefitCodeToAccount(input: ApplyBenefitCodeToAccountInput) {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const benefitCode = await validateBenefitCodeInTransaction(tx, {
      codeId: input.codeId,
      code: input.code,
    }, now);

    const account = await tx.cuenta.findUnique({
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
      throw new BenefitCodeValidationError('No encontramos la cuenta seleccionada.', 404, 'ACCOUNT_NOT_FOUND');
    }

    const duplicateApplication = await tx.benefitAssignment.findFirst({
      where: {
        accountId: account.id,
        benefitCodeId: benefitCode.id,
      },
      select: { id: true },
    });
    if (duplicateApplication) {
      throw new BenefitCodeValidationError('Este código ya fue aplicado a esta cuenta.', 409, 'DUPLICATE_ACCOUNT_APPLICATION');
    }

    if (!benefitCode.template.defaultDurationDays) {
      throw new BenefitCodeValidationError('El template asociado al código debe definir una duración por defecto para poder aplicarse.', 409, 'TEMPLATE_REQUIRES_DURATION');
    }

    const startsAt = now;
    const endsAt = addDays(startsAt, benefitCode.template.defaultDurationDays);

    if (benefitCode.template.kind === 'ACCESS_OVERLAY') {
      const conflictingAssignment = await findConflictingBenefitAssignment(tx, account.id, {
        startsAt,
        endsAt,
        permanent: false,
      });
      if (conflictingAssignment) {
        throw new BenefitCodeValidationError('La cuenta ya tiene un overlay activo aplicable. Revocalo o esperá a que venza antes de aplicar este código.', 409, 'CONFLICTING_OVERLAY');
      }
    }

    if (benefitCode.maxUses !== null) {
      const usageUpdate = await tx.benefitCode.updateMany({
        where: {
          id: benefitCode.id,
          status: 'ACTIVE',
          maxUses: benefitCode.maxUses,
          usedCount: { lt: benefitCode.maxUses },
        },
        data: {
          usedCount: {
            increment: 1,
          },
        },
      });
      if (usageUpdate.count !== 1) {
        throw new BenefitCodeValidationError('El código de beneficio ya agotó sus usos disponibles.', 409, 'MAX_USES_REACHED');
      }
    } else {
      await tx.benefitCode.update({
        where: { id: benefitCode.id },
        data: {
          usedCount: {
            increment: 1,
          },
        },
      });
    }

    const assignment = await tx.benefitAssignment.create({
      data: {
        templateId: benefitCode.benefitTemplateId,
        benefitCodeId: benefitCode.id,
        accountId: account.id,
        note: input.reason,
        startsAt,
        endsAt,
        permanent: false,
        grantedByUserId: input.createdByUserId,
        accessOverlay: benefitCode.template.kind === 'ACCESS_OVERLAY'
          ? {
            create: {
              accountId: account.id,
              displayName: benefitCode.template.name,
              reasonCode: benefitCode.code,
              accessStatus: benefitCode.template.accessStatus,
              effectivePlan: benefitCode.template.effectivePlan,
              startsAt,
              endsAt,
              permanent: false,
              metadataJson: {
                assignmentReason: input.reason,
                templateCode: benefitCode.template.code,
                templateKind: benefitCode.template.kind,
                benefitCode: benefitCode.code,
                source: input.source,
              },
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

    return {
      benefitCode,
      assignment,
    } satisfies {
      benefitCode: BenefitCodeWithTemplate;
      assignment: BenefitAssignmentWithRelations;
    };
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  });
}
