import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { appointmentSettingsSchema, landingConfigSchema, professionalAvailabilityAssignmentSchema, professionalServiceAssignmentSchema, publicBookingSettingsSchema } from '@barberia/shared';
import { z } from 'zod';
import { requireAccountFeature } from '../lib/account';
import { prisma } from '../lib/prisma';
import { ensureBarberiaSettings } from '../services/public-booking';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { landingUploadsRoot, publicUploadPath, removeUpload } from '../lib/uploads';

const publicBookingRequestsQuerySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED']).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const publicBookingRequestDecisionSchema = z.object({
  forceOverlap: z.boolean().optional().default(false),
  rejectionReason: z.string().trim().max(500).optional().or(z.literal('')).nullable(),
});

const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function getImageExtension(mimeType: string) {
  switch (mimeType) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return null;
  }
}

async function ensureLandingConfigRecord(barberiaId: string) {
  const existing = await prisma.landingConfig.findUnique({ where: { barberiaId } });
  if (existing) {
    return existing;
  }

  const barberia = await prisma.barberia.findUnique({
    where: { id: barberiaId },
    select: { cuenta: { select: { slug: true } } },
  });

  return prisma.landingConfig.create({
    data: {
      barberiaId,
      slug: barberia?.cuenta?.slug ?? `landing-${barberiaId.slice(-8)}`,
      galleryItems: [],
    },
  });
}

function normalizeGalleryItems(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return [] as Array<{ imageUrl: string; title: string; subtitle: string }>;
  }

  return value
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => ({
      imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl : '',
      title: typeof item.title === 'string' ? item.title : '',
      subtitle: typeof item.subtitle === 'string' ? item.subtitle : '',
    }))
    .slice(0, 3);
}

function toDayStart(value: string) {
  return new Date(`${value}T00:00:00`);
}

function toDayEnd(value: string) {
  return new Date(`${value}T23:59:59.999`);
}

function toMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function hasOverlap(startA: string, endA: string, startB: string, endB: string) {
  return toMinutes(startA) < toMinutes(endB) && toMinutes(endA) > toMinutes(startB);
}

async function findOverlapConflicts(params: {
  barberiaId: string;
  barberoId: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
}) {
  const turnos = await prisma.turno.findMany({
    where: {
      barberiaId: params.barberiaId,
      barberoId: params.barberoId,
      fecha: { gte: toDayStart(params.fecha), lte: toDayEnd(params.fecha) },
      estado: { notIn: ['CANCELADO', 'NO_ASISTIO'] },
    },
    include: {
      cliente: { select: { nombre: true, apellido: true } },
      servicio: { select: { nombre: true } },
    },
  });

  return turnos
    .filter((turno) => hasOverlap(params.horaInicio, params.horaFin, turno.horaInicio, turno.horaFin))
    .map((turno) => ({
      id: turno.id,
      horaInicio: turno.horaInicio,
      horaFin: turno.horaFin,
      cliente: `${turno.cliente.nombre} ${turno.cliente.apellido}`.trim(),
      servicio: turno.servicio.nombre,
      estado: turno.estado,
    }));
}

async function loadLandingConfiguration(barberiaId: string) {
  const [config, services, professionals, settings, branches] = await Promise.all([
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
        isPublicVisible: true,
        isPublicBookable: true,
        bufferAfterMinutes: true,
        requiresApproval: true,
        showPricePublicly: true,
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
        acceptsPublicBookings: true,
        publicCanChoose: true,
        maxSimultaneousAppointments: true,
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
    ensureBarberiaSettings(barberiaId),
    prisma.sucursal.findMany({
      where: { barberiaId, activa: true },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        nombre: true,
        direccion: true,
        telefono: true,
        activa: true,
        isPublicVisible: true,
        acceptsPublicBookings: true,
        publicBookingModeOverride: true,
        publicWhatsappPhone: true,
        publicAddressVisible: true,
        publicOpeningHours: true,
      },
    }),
  ]);

  return {
    config: config
      ? {
          landingEnabled: config.enabled,
          bookingEnabled: config.bookingEnabled,
          bookingMode: config.bookingMode,
          bookingWhatsapp: config.bookingWhatsapp,
          bookingWhatsappText: config.bookingWhatsappText,
          showAboutSection: config.showAboutSection,
          showPrices: config.showPrices,
          showBarbers: config.showBarbers,
          showServices: config.showServices,
          showGallery: config.showGallery,
          showAddress: config.showAddress,
          showBookingButton: config.showBookingButton,
          showWhatsappButton: config.showWhatsappButton,
          landingSlug: config.slug,
          landingTitle: config.title,
          landingSubtitle: config.subtitle,
          landingBannerImageUrl: config.bannerImageUrl,
          landingBannerPhrase: config.bannerPhrase,
          landingAboutEyebrow: config.aboutEyebrow,
          landingAboutTitle: config.aboutTitle,
          landingAboutText: config.aboutText,
          landingAboutMarca: config.aboutMarca,
          landingAboutEquipo: config.aboutEquipo,
          landingAboutTurnos: config.aboutTurnos,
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
          galleryItems: normalizeGalleryItems(config.galleryItems),
        }
      : null,
    services: services.map((service) => ({
      id: service.id,
      name: service.nombre,
      category: service.categoria,
      durationMinutes: service.duracionMinutos,
      publicPrice: service.precio,
      description: service.descripcion,
      isPublicVisible: service.isPublicVisible,
      isPublicBookable: service.isPublicBookable,
      bufferAfterMinutes: service.bufferAfterMinutes,
      requiresApproval: service.requiresApproval,
      showPricePublicly: service.showPricePublicly,
    })),
    professionals: professionals.map((professional) => ({
      id: professional.id,
      displayName: `${professional.nombre} ${professional.apellido}`.trim(),
      photoUrl: professional.fotoUrl,
      publicRole: professional.publicRole,
      bioShort: professional.bioShort,
      activeForPublicBooking: professional.activeForPublicBooking,
      acceptsPublicBookings: professional.acceptsPublicBookings,
      publicCanChoose: professional.publicCanChoose,
      maxSimultaneousAppointments: professional.maxSimultaneousAppointments,
      serviceIds: professional.professionalServices.map((assignment) => assignment.serviceId),
      availability: professional.publicAvailability,
    })),
    branches: branches.map((branch) => ({
      id: branch.id,
      name: branch.nombre,
      address: branch.direccion,
      phone: branch.telefono,
      active: branch.activa,
      isPublicVisible: branch.isPublicVisible,
      acceptsPublicBookings: branch.acceptsPublicBookings,
      publicBookingModeOverride: branch.publicBookingModeOverride,
      publicWhatsappPhone: branch.publicWhatsappPhone,
      publicAddressVisible: branch.publicAddressVisible,
      publicOpeningHours: branch.publicOpeningHours,
    })),
    appointmentSettings: {
      appointmentOverlapPolicy: settings.appointmentOverlapPolicy,
      appointmentGridIntervalMinutes: settings.appointmentGridIntervalMinutes,
      appointmentDefaultStatus: settings.appointmentDefaultStatus,
      createDraftSaleFromAppointment: settings.createDraftSaleFromAppointment,
    },
    publicBookingSettings: {
      publicBookingHoldMinutes: settings.publicBookingHoldMinutes,
      publicBookingDefaultAppointmentStatus: settings.publicBookingDefaultAppointmentStatus,
      publicBookingCreateDraftSale: settings.publicBookingCreateDraftSale,
      publicBookingAllowChooseBranch: settings.publicBookingAllowChooseBranch,
      publicBookingAllowChooseBarber: settings.publicBookingAllowChooseBarber,
      publicBookingAllowAnyBarber: settings.publicBookingAllowAnyBarber,
      publicBookingBranchMode: settings.publicBookingBranchMode,
      defaultSucursalId: settings.defaultSucursalId,
      publicRequestBlocksSlot: settings.publicRequestBlocksSlot,
      publicBookingRequirePhone: settings.publicBookingRequirePhone,
      publicBookingRequireEmail: settings.publicBookingRequireEmail,
      publicBookingRequireTransactionalConsent: settings.publicBookingRequireTransactionalConsent,
      publicBookingAskMarketingConsent: settings.publicBookingAskMarketingConsent,
    },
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
        bookingEnabled: input.bookingEnabled,
        bookingMode: input.bookingMode,
        bookingWhatsapp: input.bookingWhatsapp || null,
        bookingWhatsappText: input.bookingWhatsappText || null,
        showAboutSection: input.showAboutSection,
        showPrices: input.showPrices,
        showBarbers: input.showBarbers,
        showServices: input.showServices,
        showGallery: input.showGallery,
        showAddress: input.showAddress,
        showBookingButton: input.showBookingButton,
        showWhatsappButton: input.showWhatsappButton,
        slug: input.landingSlug,
        title: input.landingTitle || null,
        subtitle: input.landingSubtitle || null,
        bannerImageUrl: input.landingBannerImageUrl || null,
        bannerPhrase: input.landingBannerPhrase || null,
        aboutEyebrow: input.landingAboutEyebrow || null,
        aboutTitle: input.landingAboutTitle || null,
        aboutText: input.landingAboutText || null,
        aboutMarca: input.landingAboutMarca || null,
        aboutEquipo: input.landingAboutEquipo || null,
        aboutTurnos: input.landingAboutTurnos || null,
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
        galleryItems: input.galleryItems as Prisma.InputJsonValue,
      },
      update: {
        enabled: input.landingEnabled,
        bookingEnabled: input.bookingEnabled,
        bookingMode: input.bookingMode,
        bookingWhatsapp: input.bookingWhatsapp || null,
        bookingWhatsappText: input.bookingWhatsappText || null,
        showAboutSection: input.showAboutSection,
        showPrices: input.showPrices,
        showBarbers: input.showBarbers,
        showServices: input.showServices,
        showGallery: input.showGallery,
        showAddress: input.showAddress,
        showBookingButton: input.showBookingButton,
        showWhatsappButton: input.showWhatsappButton,
        slug: input.landingSlug,
        title: input.landingTitle || null,
        subtitle: input.landingSubtitle || null,
        bannerImageUrl: input.landingBannerImageUrl || null,
        bannerPhrase: input.landingBannerPhrase || null,
        aboutEyebrow: input.landingAboutEyebrow || null,
        aboutTitle: input.landingAboutTitle || null,
        aboutText: input.landingAboutText || null,
        aboutMarca: input.landingAboutMarca || null,
        aboutEquipo: input.landingAboutEquipo || null,
        aboutTurnos: input.landingAboutTurnos || null,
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
        galleryItems: input.galleryItems as Prisma.InputJsonValue,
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

  app.post('/landing-config/banner-image', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no permite publicar una landing propia.');
    if (denied) {
      return denied;
    }

    const file = await request.file();
    if (!file) {
      return reply.badRequest('Debes enviar una imagen');
    }

    if (!allowedImageTypes.has(file.mimetype)) {
      return reply.badRequest('Formato de imagen no soportado');
    }

    const extension = getImageExtension(file.mimetype);
    if (!extension) {
      return reply.badRequest('Formato de imagen no soportado');
    }

    const config = await ensureLandingConfigRecord(request.tenant!.barberiaId);
    const buffer = await file.toBuffer();
    const fileName = `${request.tenant!.barberiaId}-banner-${Date.now()}-${randomUUID()}.${extension}`;
    const absolutePath = path.join(landingUploadsRoot, fileName);
    const uploadPath = publicUploadPath('landing', fileName);

    await writeFile(absolutePath, buffer);
    if (config.bannerImageUrl) {
      await removeUpload(config.bannerImageUrl);
    }

    await prisma.landingConfig.update({
      where: { barberiaId: request.tenant!.barberiaId },
      data: { bannerImageUrl: uploadPath },
    });

    return reply.code(201).send({ imageUrl: uploadPath });
  });

  app.delete('/landing-config/banner-image', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no permite publicar una landing propia.');
    if (denied) {
      return denied;
    }

    const config = await ensureLandingConfigRecord(request.tenant!.barberiaId);
    const previousImageUrl = config.bannerImageUrl;

    await prisma.landingConfig.update({
      where: { barberiaId: request.tenant!.barberiaId },
      data: { bannerImageUrl: null },
    });

    if (previousImageUrl) {
      await removeUpload(previousImageUrl);
    }

    return { ok: true };
  });

  app.post('/landing-config/gallery/:index/image', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no permite publicar una landing propia.');
    if (denied) {
      return denied;
    }

    const params = request.params as { index?: string };
    const index = Number(params.index);
    if (!Number.isInteger(index) || index < 0 || index > 2) {
      return reply.badRequest('La posición de galería es inválida.');
    }

    const file = await request.file();
    if (!file) {
      return reply.badRequest('Debes enviar una imagen');
    }

    if (!allowedImageTypes.has(file.mimetype)) {
      return reply.badRequest('Formato de imagen no soportado');
    }

    const extension = getImageExtension(file.mimetype);
    if (!extension) {
      return reply.badRequest('Formato de imagen no soportado');
    }

    const config = await ensureLandingConfigRecord(request.tenant!.barberiaId);
    const galleryItems = normalizeGalleryItems(config.galleryItems);
    while (galleryItems.length < 3) {
      galleryItems.push({ imageUrl: '', title: '', subtitle: '' });
    }

    const previousImageUrl = galleryItems[index]?.imageUrl || null;
    const buffer = await file.toBuffer();
    const fileName = `${request.tenant!.barberiaId}-${index}-${Date.now()}-${randomUUID()}.${extension}`;
    const absolutePath = path.join(landingUploadsRoot, fileName);
    const uploadPath = publicUploadPath('landing', fileName);

    await writeFile(absolutePath, buffer);
    if (previousImageUrl) {
      await removeUpload(previousImageUrl);
    }

    galleryItems[index] = {
      ...galleryItems[index],
      imageUrl: uploadPath,
    };

    await prisma.landingConfig.update({
      where: { barberiaId: request.tenant!.barberiaId },
      data: { galleryItems: galleryItems as Prisma.InputJsonValue },
    });

    return reply.code(201).send({
      index,
      imageUrl: uploadPath,
    });
  });

  app.delete('/landing-config/gallery/:index/image', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no permite publicar una landing propia.');
    if (denied) {
      return denied;
    }

    const params = request.params as { index?: string };
    const index = Number(params.index);
    if (!Number.isInteger(index) || index < 0 || index > 2) {
      return reply.badRequest('La posición de galería es inválida.');
    }

    const config = await ensureLandingConfigRecord(request.tenant!.barberiaId);
    const galleryItems = normalizeGalleryItems(config.galleryItems);
    while (galleryItems.length < 3) {
      galleryItems.push({ imageUrl: '', title: '', subtitle: '' });
    }

    const previousImageUrl = galleryItems[index]?.imageUrl || null;
    galleryItems[index] = {
      ...galleryItems[index],
      imageUrl: '',
    };

    await prisma.landingConfig.update({
      where: { barberiaId: request.tenant!.barberiaId },
      data: { galleryItems: galleryItems as Prisma.InputJsonValue },
    });

    if (previousImageUrl) {
      await removeUpload(previousImageUrl);
    }

    return { ok: true, index };
  });

  app.get('/appointment-settings', { preHandler: landingAccess }, async (request) => {
    const settings = await ensureBarberiaSettings(request.tenant!.barberiaId);

    return {
      appointmentOverlapPolicy: settings.appointmentOverlapPolicy,
      appointmentGridIntervalMinutes: settings.appointmentGridIntervalMinutes,
      appointmentDefaultStatus: settings.appointmentDefaultStatus,
      createDraftSaleFromAppointment: settings.createDraftSaleFromAppointment,
    };
  });

  app.put('/appointment-settings', { preHandler: landingAccess }, async (request) => {
    const input = appointmentSettingsSchema.parse(request.body ?? {});
    const settings = await prisma.barberiaSettings.upsert({
      where: { barberiaId: request.tenant!.barberiaId },
      create: {
        barberiaId: request.tenant!.barberiaId,
        appointmentOverlapPolicy: input.appointmentOverlapPolicy,
        appointmentGridIntervalMinutes: input.appointmentGridIntervalMinutes,
        appointmentDefaultStatus: input.appointmentDefaultStatus,
        createDraftSaleFromAppointment: input.createDraftSaleFromAppointment,
      },
      update: {
        appointmentOverlapPolicy: input.appointmentOverlapPolicy,
        appointmentGridIntervalMinutes: input.appointmentGridIntervalMinutes,
        appointmentDefaultStatus: input.appointmentDefaultStatus,
        createDraftSaleFromAppointment: input.createDraftSaleFromAppointment,
      },
    });

    return {
      appointmentOverlapPolicy: settings.appointmentOverlapPolicy,
      appointmentGridIntervalMinutes: settings.appointmentGridIntervalMinutes,
      appointmentDefaultStatus: settings.appointmentDefaultStatus,
      createDraftSaleFromAppointment: settings.createDraftSaleFromAppointment,
    };
  });

  app.get('/public-booking-settings', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite configurar reservas públicas.');
    if (denied) {
      return denied;
    }

    const settings = await ensureBarberiaSettings(request.tenant!.barberiaId);

    return {
      publicBookingHoldMinutes: settings.publicBookingHoldMinutes,
      publicBookingDefaultAppointmentStatus: settings.publicBookingDefaultAppointmentStatus,
      publicBookingCreateDraftSale: settings.publicBookingCreateDraftSale,
      publicBookingAllowChooseBranch: settings.publicBookingAllowChooseBranch,
      publicBookingAllowChooseBarber: settings.publicBookingAllowChooseBarber,
      publicBookingAllowAnyBarber: settings.publicBookingAllowAnyBarber,
      publicBookingBranchMode: settings.publicBookingBranchMode,
      defaultSucursalId: settings.defaultSucursalId,
      publicRequestBlocksSlot: settings.publicRequestBlocksSlot,
      publicBookingRequirePhone: settings.publicBookingRequirePhone,
      publicBookingRequireEmail: settings.publicBookingRequireEmail,
      publicBookingRequireTransactionalConsent: settings.publicBookingRequireTransactionalConsent,
      publicBookingAskMarketingConsent: settings.publicBookingAskMarketingConsent,
    };
  });

  app.put('/public-booking-settings', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite configurar reservas públicas.');
    if (denied) {
      return denied;
    }

    const input = publicBookingSettingsSchema.parse(request.body ?? {});
    const settings = await prisma.barberiaSettings.upsert({
      where: { barberiaId: request.tenant!.barberiaId },
      create: {
        barberiaId: request.tenant!.barberiaId,
        publicBookingHoldMinutes: input.publicBookingHoldMinutes,
        publicBookingDefaultAppointmentStatus: input.publicBookingDefaultAppointmentStatus,
        publicBookingCreateDraftSale: input.publicBookingCreateDraftSale,
        publicBookingAllowChooseBranch: input.publicBookingAllowChooseBranch,
        publicBookingAllowChooseBarber: input.publicBookingAllowChooseBarber,
        publicBookingAllowAnyBarber: input.publicBookingAllowAnyBarber,
        publicBookingBranchMode: input.publicBookingBranchMode,
        defaultSucursalId: input.defaultSucursalId || null,
        publicRequestBlocksSlot: input.publicRequestBlocksSlot,
        publicBookingRequirePhone: input.publicBookingRequirePhone,
        publicBookingRequireEmail: input.publicBookingRequireEmail,
        publicBookingRequireTransactionalConsent: input.publicBookingRequireTransactionalConsent,
        publicBookingAskMarketingConsent: input.publicBookingAskMarketingConsent,
      },
      update: {
        publicBookingHoldMinutes: input.publicBookingHoldMinutes,
        publicBookingDefaultAppointmentStatus: input.publicBookingDefaultAppointmentStatus,
        publicBookingCreateDraftSale: input.publicBookingCreateDraftSale,
        publicBookingAllowChooseBranch: input.publicBookingAllowChooseBranch,
        publicBookingAllowChooseBarber: input.publicBookingAllowChooseBarber,
        publicBookingAllowAnyBarber: input.publicBookingAllowAnyBarber,
        publicBookingBranchMode: input.publicBookingBranchMode,
        defaultSucursalId: input.defaultSucursalId || null,
        publicRequestBlocksSlot: input.publicRequestBlocksSlot,
        publicBookingRequirePhone: input.publicBookingRequirePhone,
        publicBookingRequireEmail: input.publicBookingRequireEmail,
        publicBookingRequireTransactionalConsent: input.publicBookingRequireTransactionalConsent,
        publicBookingAskMarketingConsent: input.publicBookingAskMarketingConsent,
      },
    });

    return {
      publicBookingHoldMinutes: settings.publicBookingHoldMinutes,
      publicBookingDefaultAppointmentStatus: settings.publicBookingDefaultAppointmentStatus,
      publicBookingCreateDraftSale: settings.publicBookingCreateDraftSale,
      publicBookingAllowChooseBranch: settings.publicBookingAllowChooseBranch,
      publicBookingAllowChooseBarber: settings.publicBookingAllowChooseBarber,
      publicBookingAllowAnyBarber: settings.publicBookingAllowAnyBarber,
      publicBookingBranchMode: settings.publicBookingBranchMode,
      defaultSucursalId: settings.defaultSucursalId,
      publicRequestBlocksSlot: settings.publicRequestBlocksSlot,
      publicBookingRequirePhone: settings.publicBookingRequirePhone,
      publicBookingRequireEmail: settings.publicBookingRequireEmail,
      publicBookingRequireTransactionalConsent: settings.publicBookingRequireTransactionalConsent,
      publicBookingAskMarketingConsent: settings.publicBookingAskMarketingConsent,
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

  app.get('/public-booking-requests', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite gestionar solicitudes públicas de turnos.');
    if (denied) {
      return denied;
    }

    const query = publicBookingRequestsQuerySchema.parse(request.query ?? {});
    return prisma.publicBookingRequest.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        status: query.status,
        requestedStartsAt: query.date ? { gte: toDayStart(query.date), lte: toDayEnd(query.date) } : undefined,
      },
      include: {
        barber: { select: { id: true, nombre: true, apellido: true } },
        service: { select: { id: true, nombre: true, duracionMinutos: true, precio: true } },
        sucursal: { select: { id: true, nombre: true } },
        customer: { select: { id: true, nombre: true, apellido: true, telefono: true, email: true } },
        approvedByUser: { select: { id: true, nombre: true, apellido: true } },
      },
      orderBy: [{ requestedStartsAt: 'asc' }, { createdAt: 'asc' }],
    });
  });

  app.post('/public-booking-requests/:id/approve', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite gestionar solicitudes públicas de turnos.');
    if (denied) {
      return denied;
    }

    const params = request.params as { id: string };
    const decision = publicBookingRequestDecisionSchema.parse(request.body ?? {});
    const bookingRequest = await prisma.publicBookingRequest.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        status: 'PENDING',
      },
      include: {
        customer: true,
        service: true,
      },
    });

    if (!bookingRequest) {
      return reply.notFound('Solicitud pública no encontrada.');
    }

    if (!bookingRequest.barberId || !bookingRequest.customerId) {
      return reply.badRequest('La solicitud pública no tiene suficiente información para aprobarse.');
    }

    const approvedBarberId = bookingRequest.barberId;
    const approvedCustomerId = bookingRequest.customerId;

    const settings = await ensureBarberiaSettings(request.tenant!.barberiaId);
    const overlapConflicts = await findOverlapConflicts({
      barberiaId: request.tenant!.barberiaId,
      barberoId: bookingRequest.barberId,
      fecha: bookingRequest.requestedStartsAt.toISOString().slice(0, 10),
      horaInicio: `${String(bookingRequest.requestedStartsAt.getHours()).padStart(2, '0')}:${String(bookingRequest.requestedStartsAt.getMinutes()).padStart(2, '0')}`,
      horaFin: `${String(bookingRequest.requestedEndsAt.getHours()).padStart(2, '0')}:${String(bookingRequest.requestedEndsAt.getMinutes()).padStart(2, '0')}`,
    });

    if (settings.appointmentOverlapPolicy === 'BLOCK' && overlapConflicts.length > 0) {
      return reply.code(409).send({
        message: 'La solicitud se superpone con otros turnos y la política actual los bloquea.',
        overlapPolicy: settings.appointmentOverlapPolicy,
        conflicts: overlapConflicts,
        canForce: false,
      });
    }

    if (settings.appointmentOverlapPolicy === 'WARN' && overlapConflicts.length > 0 && !decision.forceOverlap) {
      return reply.code(409).send({
        message: 'La solicitud se superpone con otros turnos. Confirmá nuevamente para aprobar igual.',
        overlapPolicy: settings.appointmentOverlapPolicy,
        conflicts: overlapConflicts,
        canForce: true,
      });
    }

    const turno = await prisma.$transaction(async (tx) => {
      const createdTurno = await tx.turno.create({
        data: {
          barberiaId: request.tenant!.barberiaId,
          sucursalId: bookingRequest.sucursalId,
          clienteId: approvedCustomerId,
          barberoId: approvedBarberId,
          servicioId: bookingRequest.serviceId,
          fecha: new Date(`${bookingRequest.requestedStartsAt.toISOString().slice(0, 10)}T00:00:00`),
          horaInicio: `${String(bookingRequest.requestedStartsAt.getHours()).padStart(2, '0')}:${String(bookingRequest.requestedStartsAt.getMinutes()).padStart(2, '0')}`,
          horaFin: `${String(bookingRequest.requestedEndsAt.getHours()).padStart(2, '0')}:${String(bookingRequest.requestedEndsAt.getMinutes()).padStart(2, '0')}`,
          estado: settings.publicBookingDefaultAppointmentStatus,
          estadoAtencion: 'PENDIENTE',
          estadoCobro: 'PENDIENTE',
          precioEstimado: bookingRequest.service.precio,
          observaciones: bookingRequest.message || `Solicitud pública aprobada desde panel interno`,
          source: 'PUBLIC_LANDING',
        },
      });

      if (settings.publicBookingCreateDraftSale) {
        await tx.venta.create({
          data: {
            barberiaId: request.tenant!.barberiaId,
            sucursalId: bookingRequest.sucursalId,
            clienteId: approvedCustomerId,
            turnoId: createdTurno.id,
            barberoId: approvedBarberId,
            fecha: new Date(`${bookingRequest.requestedStartsAt.toISOString().slice(0, 10)}T00:00:00`),
            estado: 'BORRADOR',
            subtotal: bookingRequest.service.precio,
            descuentoTotal: 0,
            total: bookingRequest.service.precio,
            saldoPendiente: bookingRequest.service.precio,
            observacion: bookingRequest.message || 'Solicitud pública aprobada',
            items: {
              create: [{
                tipoItem: 'SERVICIO',
                servicioId: bookingRequest.serviceId,
                barberoId: approvedBarberId,
                descripcion: bookingRequest.service.nombre,
                cantidad: 1,
                precioUnitario: bookingRequest.service.precio,
                descuento: 0,
                subtotal: bookingRequest.service.precio,
              }],
            },
          },
        });
      }

      await tx.publicBookingRequest.update({
        where: { id: bookingRequest.id },
        data: {
          status: 'APPROVED',
          approvedAt: new Date(),
          approvedByUserId: request.authUser!.id,
        },
      });

      return createdTurno;
    });

    return { ok: true, turnoId: turno.id };
  });

  app.post('/public-booking-requests/:id/reject', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite gestionar solicitudes públicas de turnos.');
    if (denied) {
      return denied;
    }

    const params = request.params as { id: string };
    const decision = publicBookingRequestDecisionSchema.parse(request.body ?? {});
    const bookingRequest = await prisma.publicBookingRequest.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        status: 'PENDING',
      },
      select: { id: true },
    });

    if (!bookingRequest) {
      return reply.notFound('Solicitud pública no encontrada.');
    }

    await prisma.publicBookingRequest.update({
      where: { id: bookingRequest.id },
      data: {
        status: 'REJECTED',
        rejectedAt: new Date(),
        rejectionReason: decision.rejectionReason?.trim() || null,
      },
    });

    return { ok: true };
  });
}