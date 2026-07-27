import { z } from 'zod';

export const servicePresetItemSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(2),
  durationMinutes: z.number().int().min(15).max(480),
  category: z.string().trim().min(1).optional(),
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
    id: 'barberia-v2',
    version: 2,
    areaSlug: 'estetica-y-bienestar',
    specialtySlug: 'barberia',
    services: [
      { key: 'corte-clasico', name: 'Corte clásico', durationMinutes: 30, category: 'Cortes' },
      { key: 'corte-fade', name: 'Corte fade', durationMinutes: 45, category: 'Cortes' },
      { key: 'arreglo-de-barba', name: 'Arreglo de barba', durationMinutes: 30, category: 'Barba' },
      { key: 'perfilado-de-barba', name: 'Perfilado de barba', durationMinutes: 20, category: 'Barba' },
      { key: 'corte-y-barba', name: 'Corte + barba', durationMinutes: 60, category: 'Combos' },
      { key: 'lavado-y-peinado', name: 'Lavado y peinado', durationMinutes: 20, category: 'Tratamientos' },
    ],
  }),
  defineServicePreset({
    id: 'peluqueria-v1',
    version: 1,
    areaSlug: 'estetica-y-bienestar',
    specialtySlug: 'peluqueria',
    services: [
      { key: 'corte-de-cabello', name: 'Corte de cabello', durationMinutes: 45, category: 'Cortes' },
      { key: 'corte-y-brushing', name: 'Corte y brushing', durationMinutes: 60, category: 'Cortes' },
      { key: 'brushing', name: 'Brushing', durationMinutes: 45, category: 'Peinados' },
      { key: 'color-raiz', name: 'Color raíz', durationMinutes: 90, category: 'Color' },
      { key: 'color-completo', name: 'Color completo', durationMinutes: 120, category: 'Color' },
      { key: 'nutricion-capilar', name: 'Nutrición capilar', durationMinutes: 60, category: 'Tratamientos' },
      { key: 'tratamiento-de-keratina', name: 'Tratamiento de keratina', durationMinutes: 120, category: 'Tratamientos' },
    ],
  }),
  defineServicePreset({
    id: 'manicuria-y-unas-v1',
    version: 1,
    areaSlug: 'estetica-y-bienestar',
    specialtySlug: 'manicuria-y-unas',
    services: [
      { key: 'manicura-tradicional', name: 'Manicura tradicional', durationMinutes: 45, category: 'Manicura' },
      { key: 'esmaltado-semipermanente', name: 'Esmaltado semipermanente', durationMinutes: 60, category: 'Semipermanente' },
      { key: 'kapping-gel', name: 'Kapping gel', durationMinutes: 75, category: 'Esculpidas' },
      { key: 'unas-esculpidas', name: 'Uñas esculpidas', durationMinutes: 120, category: 'Esculpidas' },
      { key: 'service-de-unas', name: 'Service de uñas', durationMinutes: 90, category: 'Esculpidas' },
      { key: 'nail-art-simple', name: 'Nail art simple', durationMinutes: 30, category: 'Nail art' },
    ],
  }),
  defineServicePreset({
    id: 'pedicuria-v1',
    version: 1,
    areaSlug: 'estetica-y-bienestar',
    specialtySlug: 'pedicuria',
    services: [
      { key: 'pedicura-tradicional', name: 'Pedicura tradicional', durationMinutes: 60, category: 'Pedicura' },
      { key: 'pedicura-con-esmaltado', name: 'Pedicura con esmaltado', durationMinutes: 75, category: 'Pedicura' },
      { key: 'semipermanente-en-pies', name: 'Semipermanente en pies', durationMinutes: 60, category: 'Semipermanente' },
      { key: 'belleza-de-pies', name: 'Belleza de pies', durationMinutes: 60, category: 'Pedicura' },
      { key: 'spa-de-pies', name: 'Spa de pies', durationMinutes: 75, category: 'Spa' },
    ],
  }),
  defineServicePreset({
    id: 'pestanas-y-cejas-v1',
    version: 1,
    areaSlug: 'estetica-y-bienestar',
    specialtySlug: 'pestanas-y-cejas',
    services: [
      { key: 'perfilado-de-cejas', name: 'Perfilado de cejas', durationMinutes: 30, category: 'Cejas' },
      { key: 'diseno-de-cejas', name: 'Diseño de cejas', durationMinutes: 45, category: 'Diseño' },
      { key: 'laminado-de-cejas', name: 'Laminado de cejas', durationMinutes: 60, category: 'Cejas' },
      { key: 'lifting-de-pestanas', name: 'Lifting de pestañas', durationMinutes: 75, category: 'Lifting' },
      { key: 'tinte-de-pestanas', name: 'Tinte de pestañas', durationMinutes: 30, category: 'Pestañas' },
      { key: 'extensiones-de-pestanas', name: 'Extensiones de pestañas', durationMinutes: 120, category: 'Pestañas' },
    ],
  }),
  defineServicePreset({
    id: 'depilacion-con-cera-v1',
    version: 1,
    areaSlug: 'estetica-y-bienestar',
    specialtySlug: 'depilacion-con-cera',
    services: [
      { key: 'depilacion-facial', name: 'Depilación facial', durationMinutes: 30, category: 'Facial' },
      { key: 'bozo', name: 'Bozo', durationMinutes: 15, category: 'Facial' },
      { key: 'axilas', name: 'Axilas', durationMinutes: 20, category: 'Corporal' },
      { key: 'media-pierna', name: 'Media pierna', durationMinutes: 30, category: 'Corporal' },
      { key: 'pierna-completa', name: 'Pierna completa', durationMinutes: 60, category: 'Corporal' },
      { key: 'cavado', name: 'Cavado', durationMinutes: 30, category: 'Corporal' },
      { key: 'cuerpo-completo', name: 'Cuerpo completo', durationMinutes: 120, category: 'Zonas combinadas' },
    ],
  }),
  defineServicePreset({
    id: 'estetica-v1',
    version: 1,
    areaSlug: 'estetica-y-bienestar',
    specialtySlug: 'estetica',
    services: [
      { key: 'limpieza-facial', name: 'Limpieza facial', durationMinutes: 60, category: 'Facial' },
      { key: 'limpieza-facial-profunda', name: 'Limpieza facial profunda', durationMinutes: 90, category: 'Facial' },
      { key: 'peeling', name: 'Peeling', durationMinutes: 45, category: 'Tratamientos' },
      { key: 'radiofrecuencia-facial', name: 'Radiofrecuencia facial', durationMinutes: 60, category: 'Aparatología' },
      { key: 'tratamiento-corporal', name: 'Tratamiento corporal', durationMinutes: 60, category: 'Corporal' },
      { key: 'drenaje-estetico', name: 'Drenaje estético', durationMinutes: 60, category: 'Tratamientos' },
    ],
  }),
  defineServicePreset({
    id: 'cosmetologia-v1',
    version: 1,
    areaSlug: 'estetica-y-bienestar',
    specialtySlug: 'cosmetologia',
    services: [
      { key: 'evaluacion-cosmetologica', name: 'Evaluación cosmetológica', durationMinutes: 45, category: 'Consulta' },
      { key: 'higiene-facial', name: 'Higiene facial', durationMinutes: 60, category: 'Facial' },
      { key: 'tratamiento-antiage', name: 'Tratamiento antiage', durationMinutes: 75, category: 'Tratamientos' },
      { key: 'tratamiento-para-acne', name: 'Tratamiento para acné', durationMinutes: 75, category: 'Tratamientos' },
      { key: 'hidratacion-facial', name: 'Hidratación facial', durationMinutes: 60, category: 'Facial' },
      { key: 'control-y-seguimiento', name: 'Control y seguimiento', durationMinutes: 30, category: 'Seguimiento' },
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
  const selectLatest = (presets: readonly ServicePreset[]) => presets.reduce<ServicePreset | undefined>(
    (latest, preset) => (!latest || preset.version > latest.version ? preset : latest),
    undefined,
  );
  const specialtyPreset = input.specialtySlug
    ? selectLatest(servicePresets.filter((preset) => preset.specialtySlug === input.specialtySlug))
    : undefined;
  const areaPreset = selectLatest(servicePresets.filter(
    (preset) => preset.specialtySlug === null && preset.areaSlug === input.areaSlug,
  ));

  return specialtyPreset ?? areaPreset ?? servicePresets[0];
}

export function findServicePreset(presetId: string, presetVersion: number): ServicePreset | null {
  return servicePresets.find((preset) => preset.id === presetId && preset.version === presetVersion) ?? null;
}

export function getServicePresetApplicationKey(presetId: string, serviceKey: string) {
  return `${presetId}:${serviceKey}`;
}
