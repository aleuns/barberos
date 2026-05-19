import { FastifyInstance } from 'fastify';
import { landingConfigSchema, professionalAvailabilityAssignmentSchema, professionalServiceAssignmentSchema } from '@barberia/shared';
import { requireAccountFeature } from '../lib/account';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';

async function loadLandingConfiguration(barberiaId: string) {
  const [config, services, professionals] = await Promise.all([
    prisma.landingConfig.findUnique({ where: { barberiaId } }),
    prisma.servicio.findMany({
      where: { barberiaId, activo: true },
      orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }],
      select: {
        id: true,
        nombre: true,
        categoria: true,
        duracionMinutos: true,
        precio: true,
        descripcion: true,
      },
    }),
    prisma.barbero.findMany({
      where: { barberiaId, activo: true },
      orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
      select: {
        id: true,
        nombre: true,
        apellido: true,
        fotoUrl: true,
        publicRole: true,
        bioShort: true,
        activeForPublicBooking: true,
        professionalServices: {
          select: { serviceId: true },
        },
        publicAvailability: {
          select: {
            dayOfWeek: true,
            startTime: true,
            endTime: true,
          },
          orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
        },
      },
    }),
  ]);

  return {
    config: config
      ? {
          landingEnabled: config.enabled,
          landingSlug: config.slug,
          landingTitle: config.title,
          landingSubtitle: config.subtitle,
          landingBannerImageUrl: config.bannerImageUrl,
          landingBannerPhrase: config.bannerPhrase,
          landingAboutText: config.aboutText,
          landingPrimaryColor: config.primaryColor,
          landingWhatsapp: config.whatsapp,
          landingInstagram: config.instagramUrl,
          landingFacebook: config.facebookUrl,
          landingTiktok: config.tiktokUrl,
          landingWebsite: config.websiteUrl,
          landingEmail: config.publicEmail,
          landingPhone: config.publicPhone,
          landingAddress: config.address,
          landingCity: config.city,
          landingProvince: config.province,
        }
      : null,
    services: services.map((service) => ({
      id: service.id,
      name: service.nombre,
      category: service.categoria,
      durationMinutes: service.duracionMinutos,
      publicPrice: service.precio,
      description: service.descripcion,
    })),
    professionals: professionals.map((professional) => ({
      id: professional.id,
      displayName: `${professional.nombre} ${professional.apellido}`.trim(),
      photoUrl: professional.fotoUrl,
      publicRole: professional.publicRole,
      bioShort: professional.bioShort,
      activeForPublicBooking: professional.activeForPublicBooking,
      serviceIds: professional.professionalServices.map((assignment) => assignment.serviceId),
      availability: professional.publicAvailability,
    })),
  };
}

export async function registerLandingRoutes(app: FastifyInstance) {
  const landingAccess = [requireAuth, requireTenant, requirePermission('settings')];

  app.get('/landing-config', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no permite publicar una landing propia.');
    if (denied) {
      return denied;
    }

    return loadLandingConfiguration(request.tenant!.barberiaId);
  });

  app.put('/landing-config', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no permite publicar una landing propia.');
    if (denied) {
      return denied;
    }

    const input = landingConfigSchema.parse(request.body ?? {});
    const existing = await prisma.landingConfig.findUnique({ where: { slug: input.landingSlug } });
    if (existing && existing.barberiaId !== request.tenant!.barberiaId) {
      return reply.conflict('El slug elegido ya está en uso.');
    }

    const saved = await prisma.landingConfig.upsert({
      where: { barberiaId: request.tenant!.barberiaId },
      create: {
        barberiaId: request.tenant!.barberiaId,
        enabled: input.landingEnabled,
        slug: input.landingSlug,
        title: input.landingTitle || null,
        subtitle: input.landingSubtitle || null,
        bannerImageUrl: input.landingBannerImageUrl || null,
        bannerPhrase: input.landingBannerPhrase || null,
        aboutText: input.landingAboutText || null,
        primaryColor: input.landingPrimaryColor || null,
        whatsapp: input.landingWhatsapp || null,
        instagramUrl: input.landingInstagram || null,
        facebookUrl: input.landingFacebook || null,
        tiktokUrl: input.landingTiktok || null,
        websiteUrl: input.landingWebsite || null,
        publicEmail: input.landingEmail || null,
        publicPhone: input.landingPhone || null,
        address: input.landingAddress || null,
        city: input.landingCity || null,
        province: input.landingProvince || null,
      },
      update: {
        enabled: input.landingEnabled,
        slug: input.landingSlug,
        title: input.landingTitle || null,
        subtitle: input.landingSubtitle || null,
        bannerImageUrl: input.landingBannerImageUrl || null,
        bannerPhrase: input.landingBannerPhrase || null,
        aboutText: input.landingAboutText || null,
        primaryColor: input.landingPrimaryColor || null,
        whatsapp: input.landingWhatsapp || null,
        instagramUrl: input.landingInstagram || null,
        facebookUrl: input.landingFacebook || null,
        tiktokUrl: input.landingTiktok || null,
        websiteUrl: input.landingWebsite || null,
        publicEmail: input.landingEmail || null,
        publicPhone: input.landingPhone || null,
        address: input.landingAddress || null,
        city: input.landingCity || null,
        province: input.landingProvince || null,
      },
    });

    return {
      item: {
        id: saved.id,
        slug: saved.slug,
        enabled: saved.enabled,
      },
    };
  });

  app.put('/landing-config/professional-services/:professionalId', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PROFESSIONAL_SERVICE_ASSIGNMENT', 'Tu plan actual no permite asociar servicios a profesionales para la landing.');
    if (denied) {
      return denied;
    }

    const params = request.params as { professionalId?: string };
    const input = professionalServiceAssignmentSchema.parse({
      ...(request.body as object ?? {}),
      professionalId: params.professionalId,
    });

    const professional = await prisma.barbero.findFirst({
      where: {
        id: input.professionalId,
        barberiaId: request.tenant!.barberiaId,
        activo: true,
      },
      select: { id: true },
    });

    if (!professional) {
      return reply.notFound('Profesional no encontrado.');
    }

    if (input.serviceIds.length > 0) {
      const validServices = await prisma.servicio.count({
        where: {
          barberiaId: request.tenant!.barberiaId,
          activo: true,
          id: { in: input.serviceIds },
        },
      });

      if (validServices !== input.serviceIds.length) {
        return reply.badRequest('Uno o más servicios no pertenecen a la barbería activa.');
      }
    }

    await prisma.$transaction([
      prisma.professionalService.deleteMany({
        where: {
          barberiaId: request.tenant!.barberiaId,
          professionalId: input.professionalId,
        },
      }),
      ...input.serviceIds.map((serviceId) => prisma.professionalService.create({
        data: {
          barberiaId: request.tenant!.barberiaId,
          professionalId: input.professionalId,
          serviceId,
        },
      })),
    ]);

    return {
      ok: true,
      professionalId: input.professionalId,
      serviceIds: input.serviceIds,
    };
  });

  app.put('/landing-config/professional-availability/:professionalId', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite configurar disponibilidad pública por profesional.');
    if (denied) {
      return denied;
    }

    const params = request.params as { professionalId?: string };
    const input = professionalAvailabilityAssignmentSchema.parse({
      ...(request.body as object ?? {}),
      professionalId: params.professionalId,
    });

    const professional = await prisma.barbero.findFirst({
      where: {
        id: input.professionalId,
        barberiaId: request.tenant!.barberiaId,
        activo: true,
      },
      select: { id: true },
    });

    if (!professional) {
      return reply.notFound('Profesional no encontrado.');
    }

    const invalidRange = input.availability.find((range) => range.startTime >= range.endTime);
    if (invalidRange) {
      return reply.badRequest('Cada franja horaria debe tener una hora de inicio menor que la de fin.');
    }

    await prisma.$transaction([
      prisma.professionalAvailability.deleteMany({
        where: {
          barberiaId: request.tenant!.barberiaId,
          professionalId: input.professionalId,
        },
      }),
      ...input.availability.map((range) => prisma.professionalAvailability.create({
        data: {
          barberiaId: request.tenant!.barberiaId,
          professionalId: input.professionalId,
          dayOfWeek: range.dayOfWeek,
          startTime: range.startTime,
          endTime: range.endTime,
        },
      })),
    ]);

    return {
      ok: true,
      professionalId: input.professionalId,
      availability: input.availability,
    };
  });
}