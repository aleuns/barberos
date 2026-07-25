import { z } from 'zod';

export const servicePresetItemSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(2),
  durationMinutes: z.number().int().min(15).max(480),
});

export const servicePresetSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  version: z.number().int().positive(),
  areaSlug: z.string().min(1).nullable(),
  specialtySlug: z.string().min(1).nullable(),
  services: z.array(servicePresetItemSchema),
});

export type ServicePreset = z.infer<typeof servicePresetSchema>;

export const applyServicePresetInputSchema = z.object({
  presetId: z.string().regex(/^[a-z0-9-]+$/),
  presetVersion: z.number().int().positive(),
  confirmed: z.literal(true),
});

export type ApplyServicePresetInput = z.infer<typeof applyServicePresetInputSchema>;

export const servicePresetApplicationItemResultSchema = z.object({
  presetServiceKey: z.string(),
  sourceKey: z.string(),
  serviceName: z.string(),
  serviceId: z.string().nullable(),
});

export const applyServicePresetResultSchema = z.object({
  application: z.object({
    id: z.string(),
    presetId: z.string(),
    presetVersion: z.number().int().positive(),
    accountId: z.string(),
    confirmedByUserId: z.string(),
    confirmedAt: z.string().datetime(),
  }),
  created: z.array(servicePresetApplicationItemResultSchema),
  existing: z.array(servicePresetApplicationItemResultSchema),
  skipped: z.array(servicePresetApplicationItemResultSchema.extend({
    reason: z.literal('NAME_CONFLICT'),
  })),
  counts: z.object({
    created: z.number().int().nonnegative(),
    existing: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
  }),
});

export type ApplyServicePresetResult = z.infer<typeof applyServicePresetResultSchema>;

function defineServicePreset(input: ServicePreset): ServicePreset {
  const preset = servicePresetSchema.parse(input);
  const keys = new Set(preset.services.map((service) => service.key));
  if (keys.size !== preset.services.length) {
    throw new Error(`ServicePreset ${preset.id} contiene keys duplicadas`);
  }
  return preset;
}

export const servicePresets = [
  defineServicePreset({
    id: 'general-v1',
    version: 1,
    areaSlug: null,
    specialtySlug: null,
    services: [],
  }),
  defineServicePreset({
    id: 'beauty-v1',
    version: 1,
    areaSlug: 'estetica-y-bienestar',
    specialtySlug: null,
    services: [
      { key: 'servicio-inicial', name: 'Servicio inicial', durationMinutes: 60 },
    ],
  }),
  defineServicePreset({
    id: 'barberia-v1',
    version: 1,
    areaSlug: 'estetica-y-bienestar',
    specialtySlug: 'barberia',
    services: [
      { key: 'corte', name: 'Corte', durationMinutes: 30 },
      { key: 'barba', name: 'Barba', durationMinutes: 30 },
      { key: 'corte-y-barba', name: 'Corte y barba', durationMinutes: 60 },
    ],
  }),
  defineServicePreset({
    id: 'consulta-v1',
    version: 1,
    areaSlug: 'salud',
    specialtySlug: null,
    services: [
      { key: 'consulta-inicial', name: 'Consulta inicial', durationMinutes: 45 },
      { key: 'control', name: 'Control', durationMinutes: 30 },
    ],
  }),
  defineServicePreset({
    id: 'salud-mental-v1',
    version: 1,
    areaSlug: 'salud-mental',
    specialtySlug: null,
    services: [
      { key: 'consulta-inicial', name: 'Consulta inicial', durationMinutes: 60 },
      { key: 'consulta-seguimiento', name: 'Consulta de seguimiento', durationMinutes: 50 },
    ],
  }),
  defineServicePreset({
    id: 'rehabilitacion-v1',
    version: 1,
    areaSlug: 'rehabilitacion',
    specialtySlug: null,
    services: [
      { key: 'evaluacion-inicial', name: 'Evaluación inicial', durationMinutes: 60 },
      { key: 'sesion', name: 'Sesión', durationMinutes: 45 },
    ],
  }),
  defineServicePreset({
    id: 'legal-v1',
    version: 1,
    areaSlug: 'legal',
    specialtySlug: null,
    services: [
      { key: 'consulta-inicial', name: 'Consulta inicial', durationMinutes: 60 },
      { key: 'seguimiento', name: 'Seguimiento', durationMinutes: 30 },
    ],
  }),
] as const;

export function resolveServicePreset(input: {
  areaSlug?: string | null;
  specialtySlug?: string | null;
}): ServicePreset {
  return (input.specialtySlug
    ? servicePresets.find((preset) => preset.specialtySlug === input.specialtySlug)
    : undefined)
    ?? servicePresets.find((preset) => preset.specialtySlug === null && preset.areaSlug === input.areaSlug)
    ?? servicePresets[0];
}

export function findServicePreset(presetId: string, presetVersion: number): ServicePreset | null {
  return servicePresets.find((preset) => preset.id === presetId && preset.version === presetVersion) ?? null;
}

export function getServicePresetApplicationKey(presetId: string, serviceKey: string) {
  return `${presetId}:${serviceKey}`;
}
