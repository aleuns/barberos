import { Prisma } from '@prisma/client';
import {
  getServicePresetApplicationKey,
  resolveServicePreset,
  type ApplyServicePresetInput,
  type ApplyServicePresetResult,
} from '@barberos/shared';
import { prisma } from '../lib/prisma';

const MAX_TRANSACTION_ATTEMPTS = 3;
const DEFAULT_PRESET_CATEGORY = 'Servicios sugeridos';

export class ServicePresetApplicationError extends Error {
  constructor(
    readonly code: 'ACCOUNT_REQUIRED' | 'PRESET_NOT_CURRENT',
    message: string,
  ) {
    super(message);
  }
}

function normalizeServiceName(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('es-AR');
}

function isRetryableTransactionError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError
    && (error.code === 'P2034' || error.code === 'P2002');
}

async function applyInTransaction(input: {
  barberiaId: string;
  accountId: string | null;
  confirmedByUserId: string;
  request: ApplyServicePresetInput;
}): Promise<ApplyServicePresetResult> {
  return prisma.$transaction(async (tx) => {
    const barberia = await tx.barberia.findFirst({
      where: {
        id: input.barberiaId,
        ...(input.accountId ? { cuentaId: input.accountId } : {}),
      },
      select: {
        cuenta: {
          select: {
            id: true,
            primarySpecialty: {
              select: {
                slug: true,
                area: { select: { slug: true } },
              },
            },
          },
        },
      },
    });

    if (!barberia?.cuenta) {
      throw new ServicePresetApplicationError(
        'ACCOUNT_REQUIRED',
        'La Sucursal activa debe pertenecer a una cuenta para aplicar presets.',
      );
    }

    const specialtySlug = barberia.cuenta.primarySpecialty?.slug ?? null;
    const areaSlug = barberia.cuenta.primarySpecialty?.area.slug ?? null;
    const preset = resolveServicePreset({ areaSlug, specialtySlug });

    if (preset.id !== input.request.presetId || preset.version !== input.request.presetVersion) {
      throw new ServicePresetApplicationError(
        'PRESET_NOT_CURRENT',
        'El preset confirmado ya no coincide con la especialidad activa. Actualizá la propuesta antes de confirmar.',
      );
    }

    const application = await tx.servicePresetApplication.create({
      data: {
        barberiaId: input.barberiaId,
        accountId: barberia.cuenta.id,
        presetId: preset.id,
        presetVersion: preset.version,
        areaSlug,
        specialtySlug,
        confirmedByUserId: input.confirmedByUserId,
      },
    });

    const currentServices = await tx.servicio.findMany({
      where: { barberiaId: input.barberiaId },
      select: {
        id: true,
        nombre: true,
        presetSourceKey: true,
      },
    });
    const serviceBySourceKey = new Map(
      currentServices
        .filter((service) => service.presetSourceKey)
        .map((service) => [service.presetSourceKey as string, service]),
    );
    const serviceByNormalizedName = new Map(
      currentServices.map((service) => [normalizeServiceName(service.nombre), service]),
    );

    const created: ApplyServicePresetResult['created'] = [];
    const existing: ApplyServicePresetResult['existing'] = [];
    const skipped: ApplyServicePresetResult['skipped'] = [];

    for (const presetService of preset.services) {
      const sourceKey = getServicePresetApplicationKey(preset.id, presetService.key);
      const serviceFromPreset = serviceBySourceKey.get(sourceKey);

      if (serviceFromPreset) {
        const result = {
          presetServiceKey: presetService.key,
          sourceKey,
          serviceName: presetService.name,
          serviceId: serviceFromPreset.id,
        };
        existing.push(result);
        await tx.servicePresetApplicationItem.create({
          data: {
            applicationId: application.id,
            presetServiceKey: presetService.key,
            sourceKey,
            serviceName: presetService.name,
            outcome: 'EXISTING',
            serviceId: serviceFromPreset.id,
          },
        });
        continue;
      }

      const serviceWithSameName = serviceByNormalizedName.get(normalizeServiceName(presetService.name));
      if (serviceWithSameName) {
        const result = {
          presetServiceKey: presetService.key,
          sourceKey,
          serviceName: presetService.name,
          serviceId: serviceWithSameName.id,
          reason: 'NAME_CONFLICT' as const,
        };
        skipped.push(result);
        await tx.servicePresetApplicationItem.create({
          data: {
            applicationId: application.id,
            presetServiceKey: presetService.key,
            sourceKey,
            serviceName: presetService.name,
            outcome: 'SKIPPED',
            serviceId: serviceWithSameName.id,
            reason: result.reason,
          },
        });
        continue;
      }

      const service = await tx.servicio.create({
        data: {
          barberiaId: input.barberiaId,
          nombre: presetService.name,
          categoria: presetService.category ?? DEFAULT_PRESET_CATEGORY,
          duracionMinutos: presetService.durationMinutes,
          precio: 0,
          presetSourceKey: sourceKey,
        },
      });
      const result = {
        presetServiceKey: presetService.key,
        sourceKey,
        serviceName: presetService.name,
        serviceId: service.id,
      };
      created.push(result);
      serviceBySourceKey.set(sourceKey, service);
      serviceByNormalizedName.set(normalizeServiceName(service.nombre), service);
      await tx.servicePresetApplicationItem.create({
        data: {
          applicationId: application.id,
          presetServiceKey: presetService.key,
          sourceKey,
          serviceName: presetService.name,
          outcome: 'CREATED',
          serviceId: service.id,
        },
      });
    }

    return {
      application: {
        id: application.id,
        presetId: application.presetId,
        presetVersion: application.presetVersion,
        accountId: application.accountId,
        confirmedByUserId: application.confirmedByUserId,
        confirmedAt: application.confirmedAt.toISOString(),
      },
      created,
      existing,
      skipped,
      counts: {
        created: created.length,
        existing: existing.length,
        skipped: skipped.length,
      },
    };
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  });
}

export async function applyServicePreset(input: {
  barberiaId: string;
  accountId: string | null;
  confirmedByUserId: string;
  request: ApplyServicePresetInput;
}) {
  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    try {
      return await applyInTransaction(input);
    } catch (error) {
      if (!isRetryableTransactionError(error) || attempt === MAX_TRANSACTION_ATTEMPTS) {
        throw error;
      }
    }
  }

  throw new Error('No se pudo aplicar el preset dentro de una transacción.');
}
