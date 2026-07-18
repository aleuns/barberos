import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Prisma } from '@prisma/client';
import { FastifyInstance } from 'fastify';
import { DEFAULT_BUSINESS_TIME_ZONE, appointmentSettingsSchema, buildNaiveDateStartValue, buildUtcDateTime, formatLocalDateInputValueForTimezone, formatLocalTimeInputValueForTimezone, formatNaiveDateInputValue, formatNaiveTimeInputValue, getBusinessNowForNaiveTimestamp, landingConfigSchema, normalizeCustomerEmail, normalizeWhatsappPhone, professionalAvailabilityAssignmentSchema, professionalServiceAssignmentSchema, publicBookingSettingsSchema, resolveBookingTimezone } from '@barberos/shared';
import { z } from 'zod';
import { requireAccountFeature } from '../lib/account';
import { sendMail } from '../lib/mail';
import { prisma } from '../lib/prisma';
import { approvePublicBookingRequestToTurno, ensureBarberiaSettings } from '../services/public-booking';
import { buildPublicBookingCustomerEmail } from '../services/public-booking-customer-notifications';
import { sendAppointmentConfirmedWhatsApp } from '../services/appointment-whatsapp-notifications.service';
import { issuePublicBookingCustomerPortalToken, resolvePublicBookingReplyTo } from '../services/public-booking-access';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { parseGalleryItems } from '../lib/landing-gallery';
import { landingUploadsRoot, publicUploadPath, removeUpload } from '../lib/uploads';
import { getLandingAssistantMetrics } from '../services/landing-assistant-metrics.service';

const publicBookingRequestsQuerySchema = z.object({
  status: z.enum(['ACTIVE', 'PENDING', 'WAITING_WHATSAPP_CONFIRMATION', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED']).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  sucursalId: z.string().cuid().optional(),
});

const publicBookingRequestDecisionSchema = z.object({
  forceOverlap: z.boolean().optional().default(false),
  rejectionReason: z.string().trim().max(500).optional().or(z.literal('')).nullable(),
});

const publicBookingRequestNotifySchema = z.object({
  channel: z.enum(['whatsapp', 'email']).default('whatsapp'),
});

const PUBLIC_BOOKING_NOTIFICATIONS_FROM = 'Turnos TurnoGestor <turnos@turnogestor.com>';

const publicBookingRequestUpdateSchema = z.object({
  serviceId: z.string().cuid(),
  barberId: z.string().cuid().nullable(),
  requestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  horaInicio: z.string().regex(/^\d{2}:\d{2}$/),
  horaFin: z.string().regex(/^\d{2}:\d{2}$/),
  timezone: z.string().trim().min(1).optional(),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().min(3).max(40),
  customerEmail: z.string().trim().email().optional().or(z.literal('')).nullable(),
  message: z.string().trim().max(1000).optional().or(z.literal('')).nullable(),
});

const landingAssistantMetricsQuerySchema = z.object({
  range: z.enum(['today', '7d', '30d']).default('today'),
});

const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const allowedSeedImageExtensions = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const landingSeedFolders = {
  banner: 'banner-backgrounds',
  haircuts: 'haircuts',
  barberProfiles: 'barber-profiles',
} as const;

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

function resolveLandingAssistantEnabled(value: Prisma.JsonValue | null | undefined) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  return value.enabled === true;
}

function resolveLandingSeedRoot() {
  const candidates = [
    path.resolve(process.cwd(), 'assets', 'landing-seed'),
    path.resolve(process.cwd(), '..', '..', 'assets', 'landing-seed'),
    path.resolve(__dirname, '..', '..', '..', 'assets', 'landing-seed'),
  ];

  const existing = candidates.find((candidate) => existsSync(candidate));
  return existing ?? candidates[0];
}

async function listSeedImages(folderPath: string) {
  try {
    const items = await readdir(folderPath, { withFileTypes: true });
    return items
      .filter((item) => item.isFile())
      .map((item) => path.join(folderPath, item.name))
      .filter((filePath) => allowedSeedImageExtensions.has(path.extname(filePath).toLowerCase()));
  } catch {
    return [];
  }
}

function pickRandomItem<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function pickRandomUniqueItems<T>(items: T[], count: number): T[] {
  const shuffled = [...items];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled.slice(0, count);
}

function resolveSeedExtension(sourcePath: string) {
  const extension = path.extname(sourcePath).toLowerCase();
  if (allowedSeedImageExtensions.has(extension)) {
    return extension.slice(1);
  }

  return 'jpg';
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

function toDateTimeFromDateAndTime(date: string, time: string) {
  return new Date(`${date}T${time}:00`);
}

function resolvePublicBookingRequestTimezone(input: {
  accountCountryCode?: string | null;
  barberiaPais?: string | null;
}) {
  return resolveBookingTimezone(
    { countryCode: input.accountCountryCode ?? null },
    { pais: input.barberiaPais ?? null },
    null,
    null,
  );
}

function formatLocalDateInput(value: Date) {
  return formatNaiveDateInputValue(value);
}

function formatLocalTimeInput(value: Date) {
  return formatNaiveTimeInputValue(value);
}

function formatPublicBookingRequestStatusLabel(status: string) {
  switch (status) {
    case 'PENDING':
      return 'Pendiente';
    case 'WAITING_WHATSAPP_CONFIRMATION':
      return 'Esperando WhatsApp';
    case 'APPROVED':
      return 'Aprobada';
    case 'REJECTED':
      return 'Rechazada';
    case 'CANCELLED':
      return 'Cancelada';
    case 'EXPIRED':
      return 'Expirada';
    default:
      return status;
  }
}

function buildPublicBookingNotificationPayload(input: {
  subject?: string;
  title?: string;
  intro?: string;
  businessName: string | null | undefined;
  brandLogoUrl?: string | null;
  primaryColor?: string | null;
  customerName: string;
  customerPhone: string | null;
  customerEmail?: string | null;
  replyToEmail?: string | null;
  publicPhone?: string | null;
  publicAddress?: string | null;
  branchName: string;
  serviceName: string;
  barberName?: string | null;
  startsAt: Date;
  timezone?: string;
  statusLabel?: string;
  portalUrl?: string | null;
}) {
  const timezone = input.timezone ?? DEFAULT_BUSINESS_TIME_ZONE;
  const dateLabel = formatLocalDateInputValueForTimezone(input.startsAt, timezone).split('-').reverse().join('/');
  const timeLabel = formatLocalTimeInputValueForTimezone(input.startsAt, timezone);
  const formattedDate = `${dateLabel} ${timeLabel}`;
  const businessName = input.businessName ?? 'la barbería';
  const whatsapp = normalizeWhatsappPhone(input.customerPhone);
  const subject = input.subject ?? 'Tu solicitud de turno fue actualizada';
  const title = input.title ?? 'Tu solicitud fue actualizada';
  const intro = input.intro ?? `Hola ${input.customerName}, actualizamos tu solicitud de turno en ${businessName}.`;
  const textSections = [
    intro,
    `Sucursal: ${input.branchName}`,
    `Servicio: ${input.serviceName}`,
    `Profesional: ${input.barberName ?? 'A confirmar'}`,
    `Horario propuesto: ${formattedDate}`,
    `Estado: ${input.statusLabel ?? 'Pendiente'}`,
  ];

  if (input.portalUrl) {
    textSections.push('', `Gestioná tu solicitud desde este enlace seguro: ${input.portalUrl}`);
  }

  if (input.replyToEmail) {
    textSections.push('', `Si respondés este mensaje, llegará al salón en ${input.replyToEmail}.`);
  }

  textSections.push('', 'Si necesitás cambios, también podés responder este mensaje o usar el enlace seguro.');
  const text = textSections.join('\n');
  const email = buildPublicBookingCustomerEmail({
    subject,
    title,
    intro,
    businessName,
    logoUrl: input.brandLogoUrl ?? null,
    primaryColor: input.primaryColor ?? null,
    publicPhone: input.publicPhone ?? null,
    publicEmail: input.replyToEmail ?? null,
    publicAddress: input.publicAddress ?? null,
    serviceName: input.serviceName,
    professionalName: input.barberName ?? null,
    branchName: input.branchName,
    dateLabel,
    timeLabel,
    statusLabel: input.statusLabel ?? 'Pendiente',
    portalUrl: input.portalUrl ?? null,
    replyToEmail: input.replyToEmail ?? null,
  });

  return {
    whatsappUrl: whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}` : null,
    emailUrl: input.customerEmail ? `mailto:${encodeURIComponent(input.customerEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}` : null,
    subject,
    messageText: text,
    messageHtml: email.html,
    portalUrl: input.portalUrl ?? null,
    replyToEmail: input.replyToEmail ?? null,
    replyToConfigured: Boolean(input.replyToEmail),
  };
}

function serializePublicBookingRequestTiming(input: {
  requestedStartsAt: Date;
  requestedEndsAt: Date;
  accountCountryCode?: string | null;
  barberiaPais?: string | null;
}) {
  const timezone = resolvePublicBookingRequestTimezone(input);

  return {
    timezone,
    requestedDateLocal: formatLocalDateInputValueForTimezone(input.requestedStartsAt, timezone),
    requestedStartTimeLocal: formatLocalTimeInputValueForTimezone(input.requestedStartsAt, timezone),
    requestedEndTimeLocal: formatLocalTimeInputValueForTimezone(input.requestedEndsAt, timezone),
  };
}

function isTimeAlignedToGrid(time: string, intervalMinutes: number) {
  return toMinutes(time) % intervalMinutes === 0;
}

async function deliverPublicBookingEmail(params: {
  to: string | null | undefined;
  subject: string;
  messageText: string;
  messageHtml?: string | null;
  replyTo?: string | null;
}) {
  if (!params.to) {
    return {
      attempted: false,
      sent: false,
      messageId: null as string | null,
      error: 'La solicitud no tiene email del cliente.',
      from: PUBLIC_BOOKING_NOTIFICATIONS_FROM,
      replyTo: params.replyTo ?? null,
    };
  }

  try {
    await sendMail({
      to: params.to,
      subject: params.subject,
      text: params.messageText,
      html: params.messageHtml ?? `<pre style="font-family:inherit;white-space:pre-wrap">${params.messageText}</pre>`,
      from: PUBLIC_BOOKING_NOTIFICATIONS_FROM,
      replyTo: params.replyTo ?? undefined,
    });

    return {
      attempted: true,
      sent: true,
      messageId: null as string | null,
      error: null as string | null,
      from: PUBLIC_BOOKING_NOTIFICATIONS_FROM,
      replyTo: params.replyTo ?? null,
    };
  } catch (error) {
    return {
      attempted: true,
      sent: false,
      messageId: null as string | null,
      error: error instanceof Error ? error.message : 'No se pudo enviar el email por SMTP.',
      from: PUBLIC_BOOKING_NOTIFICATIONS_FROM,
      replyTo: params.replyTo ?? null,
    };
  }
}

async function validatePublicBookingRequestReferences(params: {
  barberiaId: string;
  serviceId: string;
  barberId: string | null;
  sucursalId?: string | null;
}) {
  const [service, barber] = await Promise.all([
    prisma.servicio.findFirst({
      where: { id: params.serviceId, barberiaId: params.barberiaId, activo: true },
      select: { id: true, nombre: true, precio: true, duracionMinutos: true },
    }),
    params.barberId
      ? prisma.barbero.findFirst({
          where: {
            id: params.barberId,
            barberiaId: params.barberiaId,
            activo: true,
            ...(params.sucursalId ? { sucursalId: params.sucursalId } : {}),
          },
          include: { professionalServices: { select: { serviceId: true } } },
        })
      : Promise.resolve(null),
  ]);

  return { service, barber };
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
      where: { barberiaId, activa: true, deleted: false },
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
          bookingConfirmationMode: config.bookingConfirmationMode,
          bookingWhatsappDestination: config.bookingWhatsappDestination,
          bookingWhatsapp: config.bookingWhatsapp,
          bookingWhatsappText: config.bookingWhatsappText,
          whatsappAssistantEnabled: config.whatsappAssistantEnabled,
          landingAssistantEnabled: resolveLandingAssistantEnabled(config.assistantConfigJson),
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
          galleryItems: parseGalleryItems(config.galleryItems).slice(0, 3),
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
      publicBookingRequirePhone: settings.publicBookingRequirePhone,
      publicBookingRequireEmail: settings.publicBookingRequireEmail,
      publicBookingRequireTransactionalConsent: settings.publicBookingRequireTransactionalConsent,
      publicBookingAskMarketingConsent: settings.publicBookingAskMarketingConsent,
    },
  };
}

export async function registerLandingRoutes(app: FastifyInstance) {
  const landingAccess = [requireAuth, requireTenant, requirePermission('settings')];
  const publicBookingRequestsAccess = [requireAuth, requireTenant, requirePermission('appointments')];

  app.get('/landing-config', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no incluye Landing pública. Mejorá tu plan para publicar tu sitio y recibir reservas online.');
    if (denied) {
      return;
    }

    return loadLandingConfiguration(request.tenant!.barberiaId);
  });

  app.get('/landing/assistant/metrics', { preHandler: landingAccess }, async (request) => {
    const query = landingAssistantMetricsQuerySchema.parse(request.query ?? {});
    const tenant = request.tenant!;

    return getLandingAssistantMetrics({
      barberiaId: tenant.barberiaId,
      sucursalId: tenant.sucursalId,
      allSucursales: tenant.allSucursales,
      range: query.range,
    });
  });

  app.put('/landing-config', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no incluye Landing pública. Mejorá tu plan para publicar tu sitio y recibir reservas online.');
    if (denied) {
      return;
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
        bookingConfirmationMode: input.bookingConfirmationMode,
        bookingWhatsappDestination: input.bookingWhatsappDestination,
        bookingWhatsapp: input.bookingWhatsapp || null,
        bookingWhatsappText: input.bookingWhatsappText || null,
        whatsappAssistantEnabled: input.whatsappAssistantEnabled,
        assistantConfigJson: { enabled: input.landingAssistantEnabled } as Prisma.InputJsonValue,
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
        bookingConfirmationMode: input.bookingConfirmationMode,
        bookingWhatsappDestination: input.bookingWhatsappDestination,
        bookingWhatsapp: input.bookingWhatsapp || null,
        bookingWhatsappText: input.bookingWhatsappText || null,
        whatsappAssistantEnabled: input.whatsappAssistantEnabled,
        assistantConfigJson: { enabled: input.landingAssistantEnabled } as Prisma.InputJsonValue,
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

  app.post('/landing-config/demo-seed', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no incluye Landing pública. Mejorá tu plan para publicar tu sitio y recibir reservas online.');
    if (denied) {
      return;
    }

    if (request.tenant?.role !== 'OWNER') {
      return reply.forbidden('Solo un perfil Owner puede cargar assets demo de landing.');
    }

    const seedRoot = resolveLandingSeedRoot();
    const [bannerCandidates, haircutCandidates, barberProfileCandidates] = await Promise.all([
      listSeedImages(path.join(seedRoot, landingSeedFolders.banner)),
      listSeedImages(path.join(seedRoot, landingSeedFolders.haircuts)),
      listSeedImages(path.join(seedRoot, landingSeedFolders.barberProfiles)),
    ]);

    if (bannerCandidates.length === 0) {
      return reply.badRequest('No encontramos imágenes en assets/landing-seed/banner-backgrounds.');
    }

    const galleryPool = [...haircutCandidates, ...barberProfileCandidates];
    if (galleryPool.length < 3) {
      return reply.badRequest('Necesitas al menos 3 imágenes combinadas entre haircuts y barber-profiles.');
    }

    const selectedBanner = pickRandomItem(bannerCandidates);
    const selectedGallery = pickRandomUniqueItems(galleryPool, 3);
    const config = await ensureLandingConfigRecord(request.tenant!.barberiaId);
    const currentGalleryItems = parseGalleryItems(config.galleryItems);
    while (currentGalleryItems.length < 3) {
      currentGalleryItems.push({ imageUrl: '', title: null, subtitle: null });
    }

    const bannerExtension = resolveSeedExtension(selectedBanner);
    const bannerFileName = `${request.tenant!.barberiaId}-banner-${Date.now()}-${randomUUID()}.${bannerExtension}`;
    const bannerAbsolutePath = path.join(landingUploadsRoot, bannerFileName);
    const bannerUploadPath = publicUploadPath('landing', bannerFileName);

    await copyFile(selectedBanner, bannerAbsolutePath);
    if (config.bannerImageUrl) {
      await removeUpload(config.bannerImageUrl);
    }

    const nextGalleryItems = [...currentGalleryItems];
    for (let index = 0; index < selectedGallery.length; index += 1) {
      const sourcePath = selectedGallery[index];
      const extension = resolveSeedExtension(sourcePath);
      const fileName = `${request.tenant!.barberiaId}-${index}-${Date.now()}-${randomUUID()}.${extension}`;
      const absolutePath = path.join(landingUploadsRoot, fileName);
      const uploadPath = publicUploadPath('landing', fileName);

      await copyFile(sourcePath, absolutePath);

      const previousImageUrl = nextGalleryItems[index]?.imageUrl;
      if (previousImageUrl) {
        await removeUpload(previousImageUrl);
      }

      nextGalleryItems[index] = {
        ...nextGalleryItems[index],
        imageUrl: uploadPath,
      };
    }

    await prisma.landingConfig.update({
      where: { barberiaId: request.tenant!.barberiaId },
      data: {
        bannerImageUrl: bannerUploadPath,
        galleryItems: nextGalleryItems as Prisma.InputJsonValue,
      },
    });

    return {
      ok: true,
      bannerImageUrl: bannerUploadPath,
      galleryItems: nextGalleryItems,
    };
  });

  app.post('/landing-config/banner-image', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no incluye Landing pública. Mejorá tu plan para publicar tu sitio y recibir reservas online.');
    if (denied) {
      return;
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
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no incluye Landing pública. Mejorá tu plan para publicar tu sitio y recibir reservas online.');
    if (denied) {
      return;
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
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no incluye Landing pública. Mejorá tu plan para publicar tu sitio y recibir reservas online.');
    if (denied) {
      return;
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
    const galleryItems = parseGalleryItems(config.galleryItems);
    while (galleryItems.length < 3) {
      galleryItems.push({ imageUrl: '', title: null, subtitle: null });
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
    const denied = await requireAccountFeature(request, reply, 'ACCOUNT_LANDING', 'Tu plan actual no incluye Landing pública. Mejorá tu plan para publicar tu sitio y recibir reservas online.');
    if (denied) {
      return;
    }

    const params = request.params as { index?: string };
    const index = Number(params.index);
    if (!Number.isInteger(index) || index < 0 || index > 2) {
      return reply.badRequest('La posición de galería es inválida.');
    }

    const config = await ensureLandingConfigRecord(request.tenant!.barberiaId);
    const galleryItems = parseGalleryItems(config.galleryItems);
    while (galleryItems.length < 3) {
      galleryItems.push({ imageUrl: '', title: null, subtitle: null });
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
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no incluye Reservas públicas. Mejorá tu plan para recibir solicitudes desde tu landing.');
    if (denied) {
      return;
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
      publicBookingRequirePhone: settings.publicBookingRequirePhone,
      publicBookingRequireEmail: settings.publicBookingRequireEmail,
      publicBookingRequireTransactionalConsent: settings.publicBookingRequireTransactionalConsent,
      publicBookingAskMarketingConsent: settings.publicBookingAskMarketingConsent,
    };
  });

  app.put('/public-booking-settings', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no incluye Reservas públicas. Mejorá tu plan para recibir solicitudes desde tu landing.');
    if (denied) {
      return;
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
      publicBookingRequirePhone: settings.publicBookingRequirePhone,
      publicBookingRequireEmail: settings.publicBookingRequireEmail,
      publicBookingRequireTransactionalConsent: settings.publicBookingRequireTransactionalConsent,
      publicBookingAskMarketingConsent: settings.publicBookingAskMarketingConsent,
    };
  });

  app.put('/landing-config/professional-services/:professionalId', { preHandler: landingAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PROFESSIONAL_SERVICE_ASSIGNMENT', 'Tu plan actual no permite asociar servicios a profesionales para la landing.');
    if (denied) {
      return;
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
      return;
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

  app.get('/public-booking-requests', { preHandler: publicBookingRequestsAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite gestionar solicitudes públicas de turnos.');
    if (denied) {
      return;
    }

    const query = publicBookingRequestsQuerySchema.parse(request.query ?? {});
    const businessNow = getBusinessNowForNaiveTimestamp(new Date(), DEFAULT_BUSINESS_TIME_ZONE);
    const activePendingStatuses = ['PENDING', 'WAITING_WHATSAPP_CONFIRMATION'] as const;
    const effectiveSucursalId = request.tenant!.sucursalId ?? query.sucursalId;
    let where: Prisma.PublicBookingRequestWhereInput = {
      barberiaId: request.tenant!.barberiaId,
      sucursalId: effectiveSucursalId ?? undefined,
      barberId: request.tenant?.role === 'BARBERO' ? request.tenant.barberoId : undefined,
      requestedStartsAt: query.date ? { gte: toDayStart(query.date), lte: toDayEnd(query.date) } : undefined,
    };

    if (query.status === 'ACTIVE') {
      where = {
        ...where,
        status: { in: [...activePendingStatuses] },
        requestedEndsAt: { gte: businessNow },
      };
    } else if (query.status === 'EXPIRED') {
      where = {
        ...where,
        OR: [
          { status: 'EXPIRED' },
          {
            status: { in: [...activePendingStatuses] },
            requestedEndsAt: { lt: businessNow },
          },
        ],
      };
    } else if (query.status) {
      where = {
        ...where,
        status: query.status,
      };
    }

    return prisma.publicBookingRequest.findMany({
      where,
      include: {
        barber: { select: { id: true, nombre: true, apellido: true } },
        service: { select: { id: true, nombre: true, duracionMinutos: true, precio: true } },
        sucursal: { select: { id: true, nombre: true } },
        customer: { select: { id: true, nombre: true, apellido: true, telefono: true, email: true } },
        approvedByUser: { select: { id: true, nombre: true, apellido: true } },
        barberia: { select: { pais: true, cuenta: { select: { countryCode: true } }, settings: { select: { appointmentGridIntervalMinutes: true } } } },
      },
      orderBy: [{ requestedStartsAt: 'asc' }, { createdAt: 'asc' }],
    }).then((items) => items.map((item) => ({
      ...item,
      whatsappThreadId: item.whatsappThreadId,
      approvedTurnoId: item.approvedTurnoId,
      ...serializePublicBookingRequestTiming({
        requestedStartsAt: item.requestedStartsAt,
        requestedEndsAt: item.requestedEndsAt,
        accountCountryCode: item.barberia.cuenta?.countryCode ?? null,
        barberiaPais: item.barberia.pais,
      }),
      appointmentGridIntervalMinutes: item.barberia.settings?.appointmentGridIntervalMinutes ?? 15,
    })));
  });

  app.get('/public-booking-requests/:id', { preHandler: publicBookingRequestsAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite gestionar solicitudes públicas de turnos.');
    if (denied) {
      return;
    }

    const params = request.params as { id: string };
    const bookingRequest = await prisma.publicBookingRequest.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        barberId: request.tenant?.role === 'BARBERO' ? request.tenant.barberoId : undefined,
      },
      include: {
        barberia: {
          select: {
            id: true,
            nombre: true,
            pais: true,
            cuenta: { select: { businessName: true, countryCode: true } },
            landingConfig: { select: { publicEmail: true } },
            settings: { select: { appointmentGridIntervalMinutes: true } },
          },
        },
        barber: { select: { id: true, nombre: true, apellido: true } },
        service: { select: { id: true, nombre: true, duracionMinutos: true, precio: true } },
        sucursal: { select: { id: true, nombre: true } },
        customer: { select: { id: true, nombre: true, apellido: true, telefono: true, email: true } },
      },
    });

    if (!bookingRequest) {
      return reply.notFound('Solicitud pública no encontrada.');
    }

    return {
      ...bookingRequest,
      whatsappThreadId: bookingRequest.whatsappThreadId,
      approvedTurnoId: bookingRequest.approvedTurnoId,
      ...serializePublicBookingRequestTiming({
        requestedStartsAt: bookingRequest.requestedStartsAt,
        requestedEndsAt: bookingRequest.requestedEndsAt,
        accountCountryCode: bookingRequest.barberia.cuenta?.countryCode ?? null,
        barberiaPais: bookingRequest.barberia.pais,
      }),
      appointmentGridIntervalMinutes: bookingRequest.barberia.settings?.appointmentGridIntervalMinutes ?? 15,
      notification: buildPublicBookingNotificationPayload({
        businessName: bookingRequest.barberia.cuenta?.businessName,
        customerName: bookingRequest.customerName,
        customerPhone: bookingRequest.customerPhone,
        customerEmail: bookingRequest.customerEmail,
        replyToEmail: bookingRequest.barberia.landingConfig?.publicEmail ?? null,
        branchName: bookingRequest.sucursal.nombre,
        serviceName: bookingRequest.service.nombre,
        barberName: bookingRequest.barber ? `${bookingRequest.barber.nombre} ${bookingRequest.barber.apellido}` : null,
        startsAt: bookingRequest.requestedStartsAt,
        timezone: resolvePublicBookingRequestTimezone({
          accountCountryCode: bookingRequest.barberia.cuenta?.countryCode ?? null,
          barberiaPais: bookingRequest.barberia.pais,
        }),
        statusLabel: formatPublicBookingRequestStatusLabel(bookingRequest.status),
      }),
    };
  });

  app.patch('/public-booking-requests/:id', { preHandler: publicBookingRequestsAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite gestionar solicitudes públicas de turnos.');
    if (denied) {
      return;
    }

    const params = request.params as { id: string };
    const input = publicBookingRequestUpdateSchema.parse(request.body ?? {});
    const bookingRequest = await prisma.publicBookingRequest.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        barberId: request.tenant?.role === 'BARBERO' ? request.tenant.barberoId : undefined,
      },
      include: {
        sucursal: { select: { id: true, nombre: true } },
        barberia: {
          select: {
            pais: true,
            cuenta: { select: { businessName: true, countryCode: true } },
            landingConfig: { select: { publicEmail: true } },
            settings: { select: { appointmentGridIntervalMinutes: true } },
          },
        },
      },
    });

    if (!bookingRequest) {
      return reply.notFound('No encontramos esta solicitud. Volvé al listado y abrila nuevamente.');
    }

    if (!['PENDING', 'WAITING_WHATSAPP_CONFIRMATION'].includes(bookingRequest.status)) {
      return reply.badRequest('Esta solicitud ya no se puede editar porque ya fue resuelta.');
    }

    if (request.tenant?.role === 'BARBERO' && input.barberId && input.barberId !== request.tenant.barberoId) {
      return reply.forbidden('Como barbero sólo podés operar sobre tus propias solicitudes.');
    }

    const appointmentGridIntervalMinutes = Math.max(1, bookingRequest.barberia.settings?.appointmentGridIntervalMinutes ?? 15);

    if (!isTimeAlignedToGrid(input.horaInicio, appointmentGridIntervalMinutes) || !isTimeAlignedToGrid(input.horaFin, appointmentGridIntervalMinutes)) {
      return reply.badRequest(`El horario debe estar alineado a intervalos de ${appointmentGridIntervalMinutes} minutos.`);
    }

    if (toMinutes(input.horaFin) <= toMinutes(input.horaInicio)) {
      return reply.badRequest('La hora de fin debe ser mayor a la hora de inicio.');
    }

    const { service, barber } = await validatePublicBookingRequestReferences({
      barberiaId: request.tenant!.barberiaId,
      serviceId: input.serviceId,
      barberId: input.barberId,
      sucursalId: bookingRequest.sucursal.id,
    });

    if (!service) {
      return reply.badRequest('Debes seleccionar un servicio válido de esta barbería.');
    }

    if (input.barberId && !barber) {
      return reply.badRequest('El profesional seleccionado no atiende en la sucursal de esta solicitud.');
    }

    if (barber && !barber.professionalServices.some((item) => item.serviceId === service.id)) {
      return reply.badRequest('El servicio seleccionado no está disponible para este profesional.');
    }

    const requestTimezone = input.timezone?.trim() || resolvePublicBookingRequestTimezone({
      accountCountryCode: bookingRequest.barberia.cuenta?.countryCode ?? null,
      barberiaPais: bookingRequest.barberia.pais,
    });
    const requestedStartsAt = buildUtcDateTime(input.requestedDate, input.horaInicio, requestTimezone);
    const requestedEndsAt = buildUtcDateTime(input.requestedDate, input.horaFin, requestTimezone);
    const normalizedCustomerEmail = normalizeCustomerEmail(input.customerEmail);
    const hasRelevantChange = bookingRequest.serviceId !== service.id
      || bookingRequest.barberId !== (input.barberId ?? null)
      || bookingRequest.customerName !== input.customerName
      || bookingRequest.customerPhone !== input.customerPhone
      || (bookingRequest.customerEmail ?? null) !== normalizedCustomerEmail
      || (bookingRequest.message ?? null) !== (input.message?.trim() || null)
      || bookingRequest.requestedStartsAt.getTime() !== requestedStartsAt.getTime()
      || bookingRequest.requestedEndsAt.getTime() !== requestedEndsAt.getTime();

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.publicBookingRequest.update({
        where: { id: bookingRequest.id },
        data: {
          serviceId: service.id,
          barberId: input.barberId,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          customerEmail: normalizedCustomerEmail,
          message: input.message?.trim() || null,
          requestedStartsAt,
          requestedEndsAt,
        },
        include: {
          barberia: {
            select: {
              id: true,
              nombre: true,
              pais: true,
              cuenta: { select: { businessName: true, countryCode: true, branding: { select: { logoUrl: true, primaryColor: true, businessName: true } } } },
              landingConfig: { select: { publicEmail: true, publicPhone: true, address: true, city: true, province: true, primaryColor: true } },
              settings: { select: { appointmentGridIntervalMinutes: true } },
            },
          },
          barber: { select: { id: true, nombre: true, apellido: true } },
          service: { select: { id: true, nombre: true, duracionMinutos: true, precio: true } },
          sucursal: { select: { id: true, nombre: true } },
          customer: { select: { id: true, nombre: true, apellido: true, telefono: true, email: true } },
        },
      });

      if (saved.customerId) {
        await tx.cliente.update({
          where: { id: saved.customerId },
          data: {
            email: normalizedCustomerEmail ?? undefined,
          },
        });
      }

      return saved;
    });

    const issuedPortalToken = hasRelevantChange
      ? await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
        barberiaId: updated.barberia.id,
        publicBookingRequestId: updated.id,
        metadata: {
          issuedFrom: 'INTERNAL_UPDATE',
        },
      }))
      : null;

    const replyTo = resolvePublicBookingReplyTo({
      publicEmail: updated.barberia.landingConfig?.publicEmail ?? null,
      businessName: updated.barberia.cuenta?.businessName ?? updated.barberia.nombre,
    });
    const timing = serializePublicBookingRequestTiming({
      requestedStartsAt: updated.requestedStartsAt,
      requestedEndsAt: updated.requestedEndsAt,
      accountCountryCode: updated.barberia.cuenta?.countryCode ?? null,
      barberiaPais: updated.barberia.pais,
    });
    const notificationPayload = buildPublicBookingNotificationPayload({
      businessName: updated.barberia.cuenta?.businessName,
      brandLogoUrl: updated.barberia.cuenta?.branding?.logoUrl ?? null,
      primaryColor: updated.barberia.landingConfig?.primaryColor ?? updated.barberia.cuenta?.branding?.primaryColor ?? null,
      customerName: updated.customerName,
      customerPhone: updated.customerPhone,
      customerEmail: updated.customerEmail,
      replyToEmail: updated.barberia.landingConfig?.publicEmail ?? null,
      publicPhone: updated.barberia.landingConfig?.publicPhone ?? null,
      publicAddress: [updated.barberia.landingConfig?.address, updated.barberia.landingConfig?.city, updated.barberia.landingConfig?.province].filter(Boolean).join(', ') || null,
      branchName: updated.sucursal.nombre,
      serviceName: updated.service.nombre,
      barberName: updated.barber ? `${updated.barber.nombre} ${updated.barber.apellido}` : null,
      startsAt: updated.requestedStartsAt,
      timezone: timing.timezone,
      statusLabel: formatPublicBookingRequestStatusLabel(updated.status),
      portalUrl: issuedPortalToken?.portalUrl ?? null,
    });

    let emailDelivery: Awaited<ReturnType<typeof deliverPublicBookingEmail>> | null = null;
    let updateWarning: string | null = null;

    if (hasRelevantChange) {
      if (updated.customerEmail) {
        emailDelivery = await deliverPublicBookingEmail({
          to: updated.customerEmail,
          subject: notificationPayload.subject,
          messageText: notificationPayload.messageText,
          messageHtml: notificationPayload.messageHtml,
          replyTo,
        });

        if (emailDelivery.sent) {
          await prisma.publicBookingRequest.update({
            where: { id: updated.id },
            data: { publicLastEmailSentAt: new Date() },
          });
        }
      } else {
        updateWarning = 'La solicitud se modificó, pero no se pudo enviar email porque el cliente no dejó correo.';
      }
    }

    return {
      ...updated,
      ...timing,
      appointmentGridIntervalMinutes: updated.barberia.settings?.appointmentGridIntervalMinutes ?? appointmentGridIntervalMinutes,
      notification: notificationPayload,
      updateWarning,
      updateEmailDelivery: emailDelivery,
    };
  });

  app.post('/public-booking-requests/:id/notify', { preHandler: publicBookingRequestsAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite gestionar solicitudes públicas de turnos.');
    if (denied) {
      return;
    }

    const params = request.params as { id: string };
    const input = publicBookingRequestNotifySchema.parse(request.body ?? {});
    const bookingRequest = await prisma.publicBookingRequest.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        barberId: request.tenant?.role === 'BARBERO' ? request.tenant.barberoId : undefined,
      },
      include: {
        barberia: {
          select: {
            id: true,
            nombre: true,
            cuenta: { select: { businessName: true, branding: { select: { logoUrl: true, primaryColor: true, businessName: true } } } },
            landingConfig: { select: { publicEmail: true, publicPhone: true, address: true, city: true, province: true, primaryColor: true } },
          },
        },
        barber: { select: { id: true, nombre: true, apellido: true } },
        service: { select: { id: true, nombre: true } },
        sucursal: { select: { id: true, nombre: true } },
      },
    });

    if (!bookingRequest) {
      return reply.notFound('Solicitud pública no encontrada.');
    }

    const issuedPortalToken = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: bookingRequest.barberiaId,
      publicBookingRequestId: bookingRequest.id,
      metadata: {
        issuedFrom: 'INTERNAL_NOTIFY',
      },
    }));

    const replyToEmail = bookingRequest.barberia.landingConfig?.publicEmail ?? null;
    const notificationPayload = buildPublicBookingNotificationPayload({
      businessName: bookingRequest.barberia.cuenta?.businessName,
      brandLogoUrl: bookingRequest.barberia.cuenta?.branding?.logoUrl ?? null,
      primaryColor: bookingRequest.barberia.landingConfig?.primaryColor ?? bookingRequest.barberia.cuenta?.branding?.primaryColor ?? null,
      customerName: bookingRequest.customerName,
      customerPhone: bookingRequest.customerPhone,
      customerEmail: bookingRequest.customerEmail,
      replyToEmail,
      publicPhone: bookingRequest.barberia.landingConfig?.publicPhone ?? null,
      publicAddress: [bookingRequest.barberia.landingConfig?.address, bookingRequest.barberia.landingConfig?.city, bookingRequest.barberia.landingConfig?.province].filter(Boolean).join(', ') || null,
      branchName: bookingRequest.sucursal.nombre,
      serviceName: bookingRequest.service.nombre,
      barberName: bookingRequest.barber ? `${bookingRequest.barber.nombre} ${bookingRequest.barber.apellido}` : null,
      startsAt: bookingRequest.requestedStartsAt,
      portalUrl: issuedPortalToken.portalUrl,
    });

    if (input.channel === 'whatsapp') {
      await prisma.technicalAuditLog.create({
        data: {
          actorUserId: request.authUser!.id,
          action: 'PUBLIC_BOOKING_REQUEST_NOTIFY_WHATSAPP_PREPARED',
          entityType: 'PublicBookingRequest',
          entityId: bookingRequest.id,
          metadataJson: {
            hasWhatsappTarget: Boolean(notificationPayload.whatsappUrl),
            customerPortalIncluded: Boolean(notificationPayload.portalUrl),
          },
        },
      });

      return {
        ok: true,
        channel: 'whatsapp',
        sent: false,
        message: notificationPayload.whatsappUrl
          ? 'WhatsApp listo para envío manual.'
          : 'No hay teléfono válido para WhatsApp.',
        notification: notificationPayload,
      };
    }

    const replyTo = resolvePublicBookingReplyTo({
      publicEmail: replyToEmail,
      businessName: bookingRequest.barberia.cuenta?.businessName ?? bookingRequest.barberia.nombre,
    });
    const emailDelivery = await deliverPublicBookingEmail({
      to: bookingRequest.customerEmail,
      subject: notificationPayload.subject,
      messageText: notificationPayload.messageText,
      messageHtml: notificationPayload.messageHtml,
      replyTo,
    });

    if (emailDelivery.sent) {
      await prisma.publicBookingRequest.update({
        where: { id: bookingRequest.id },
        data: {
          publicLastEmailSentAt: new Date(),
        },
      });
    }

    await prisma.technicalAuditLog.create({
      data: {
        actorUserId: request.authUser!.id,
        action: emailDelivery.sent ? 'PUBLIC_BOOKING_REQUEST_EMAIL_RESEND_SENT' : 'PUBLIC_BOOKING_REQUEST_EMAIL_RESEND_FAILED',
        entityType: 'PublicBookingRequest',
        entityId: bookingRequest.id,
        metadataJson: {
          attempted: emailDelivery.attempted,
          sent: emailDelivery.sent,
          messageId: emailDelivery.messageId,
          error: emailDelivery.error,
          from: emailDelivery.from,
          replyTo: emailDelivery.replyTo,
          customerPortalIncluded: Boolean(notificationPayload.portalUrl),
        },
      },
    });

    return {
      ok: emailDelivery.sent,
      channel: 'email',
      sent: emailDelivery.sent,
      messageId: emailDelivery.messageId,
      error: emailDelivery.error,
      from: emailDelivery.from,
      replyTo: emailDelivery.replyTo,
      notification: notificationPayload,
    };
  });

  app.post('/public-booking-requests/:id/approve', { preHandler: publicBookingRequestsAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite gestionar solicitudes públicas de turnos.');
    if (denied) {
      return;
    }

    const params = request.params as { id: string };
    const decision = publicBookingRequestDecisionSchema.parse(request.body ?? {});
    const bookingRequest = await prisma.publicBookingRequest.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        barberId: request.tenant?.role === 'BARBERO' ? request.tenant.barberoId : undefined,
      },
      include: {
        customer: true,
        service: true,
        barberia: { select: { id: true, nombre: true, cuenta: { select: { businessName: true, branding: { select: { logoUrl: true, primaryColor: true, businessName: true } } } }, landingConfig: { select: { slug: true, publicEmail: true, publicPhone: true, address: true, city: true, province: true, primaryColor: true } } } },
        barber: { select: { id: true, nombre: true, apellido: true } },
        sucursal: { select: { id: true, nombre: true } },
      },
    });

    if (!bookingRequest) {
      return reply.notFound('No encontramos esta solicitud. Volvé al listado y abrila nuevamente.');
    }

    if (!['PENDING', 'WAITING_WHATSAPP_CONFIRMATION'].includes(bookingRequest.status)) {
      return reply.badRequest('Esta solicitud ya no se puede aprobar porque ya fue resuelta.');
    }

    if (!bookingRequest.barberId || !bookingRequest.customerId) {
      return reply.badRequest('La solicitud pública no tiene suficiente información para aprobarse.');
    }

    const approval = await approvePublicBookingRequestToTurno({
      requestId: bookingRequest.id,
      barberiaId: request.tenant!.barberiaId,
      approvedByUserId: request.authUser!.id,
      forceOverlap: decision.forceOverlap,
      auditAction: 'PUBLIC_BOOKING_REQUEST_APPROVED_AND_TURNO_CREATED',
    });

    if (!approval.ok) {
      if (approval.code === 'OVERLAP_BLOCKED' || approval.code === 'OVERLAP_WARNING') {
        return reply.code(409).send({
          message: approval.overlapPolicy === 'WARN'
            ? 'La solicitud pública entra en conflicto con otro turno y requiere confirmación adicional para aprobarla.'
            : 'No se puede aprobar esta solicitud porque el horario ya está ocupado y la política actual no permite sobreturnos.',
          overlapPolicy: approval.overlapPolicy,
          conflicts: approval.conflicts,
          canForce: approval.canForce,
        });
      }

      return reply.badRequest(approval.message);
    }

    void sendAppointmentConfirmedWhatsApp({
      turnoId: approval.turno.id,
      barberiaId: request.tenant!.barberiaId,
      cuentaId: request.tenant!.accountId,
      requestedByUserId: request.authUser!.id,
    }).catch(() => undefined);

    const issuedPortalToken = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: bookingRequest.barberia.id,
      publicBookingRequestId: bookingRequest.id,
      metadata: {
        issuedFrom: 'REQUEST_APPROVED',
        turnoId: approval.turno.id,
      },
    }));

    const replyTo = resolvePublicBookingReplyTo({
      publicEmail: bookingRequest.barberia.landingConfig?.publicEmail ?? null,
      businessName: bookingRequest.barberia.cuenta?.businessName ?? bookingRequest.barberia.nombre,
    });

    const approvalNotification = buildPublicBookingNotificationPayload({
      subject: 'Tu turno fue confirmado',
      title: 'Tu turno fue confirmado',
      intro: `Hola ${bookingRequest.customerName}, confirmamos tu turno en ${bookingRequest.barberia.cuenta?.businessName ?? bookingRequest.barberia.nombre}.`,
      businessName: bookingRequest.barberia.cuenta?.businessName,
      brandLogoUrl: bookingRequest.barberia.cuenta?.branding?.logoUrl ?? null,
      primaryColor: bookingRequest.barberia.landingConfig?.primaryColor ?? bookingRequest.barberia.cuenta?.branding?.primaryColor ?? null,
      customerName: bookingRequest.customerName,
      customerPhone: bookingRequest.customerPhone,
      customerEmail: bookingRequest.customerEmail,
      replyToEmail: bookingRequest.barberia.landingConfig?.publicEmail ?? null,
      publicPhone: bookingRequest.barberia.landingConfig?.publicPhone ?? null,
      publicAddress: [bookingRequest.barberia.landingConfig?.address, bookingRequest.barberia.landingConfig?.city, bookingRequest.barberia.landingConfig?.province].filter(Boolean).join(', ') || null,
      branchName: bookingRequest.sucursal.nombre,
      serviceName: bookingRequest.service.nombre,
      barberName: bookingRequest.barber ? `${bookingRequest.barber.nombre} ${bookingRequest.barber.apellido}` : null,
      startsAt: bookingRequest.requestedStartsAt,
      statusLabel: 'Aprobada',
      portalUrl: issuedPortalToken.portalUrl,
    });

    if (bookingRequest.customerEmail) {
      const emailDelivery = await deliverPublicBookingEmail({
        to: bookingRequest.customerEmail,
        subject: approvalNotification.subject,
        messageText: approvalNotification.messageText,
        messageHtml: approvalNotification.messageHtml,
        replyTo,
      });

      if (emailDelivery.sent) {
        await prisma.publicBookingRequest.update({
          where: { id: bookingRequest.id },
          data: { publicLastEmailSentAt: new Date() },
        });
      }
    }

    return {
      ok: true,
      turnoId: approval.turno.id,
      turnSave: {
        success: true,
        message: 'La solicitud fue aprobada y el turno se guardó correctamente.',
      },
      request: {
        id: bookingRequest.id,
        status: 'APPROVED',
      },
    };
  });

  app.post('/public-booking-requests/:id/reject', { preHandler: publicBookingRequestsAccess }, async (request, reply) => {
    const denied = await requireAccountFeature(request, reply, 'PUBLIC_BOOKING', 'Tu plan actual no permite gestionar solicitudes públicas de turnos.');
    if (denied) {
      return;
    }

    const params = request.params as { id: string };
    const decision = publicBookingRequestDecisionSchema.parse(request.body ?? {});
    const bookingRequest = await prisma.publicBookingRequest.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        barberId: request.tenant?.role === 'BARBERO' ? request.tenant.barberoId : undefined,
      },
      include: {
        service: true,
        barber: { select: { id: true, nombre: true, apellido: true } },
        sucursal: { select: { id: true, nombre: true } },
        barberia: { select: { id: true, nombre: true, cuenta: { select: { businessName: true, branding: { select: { logoUrl: true, primaryColor: true, businessName: true } } } }, landingConfig: { select: { slug: true, publicEmail: true, publicPhone: true, address: true, city: true, province: true, primaryColor: true } } } },
      },
    });

    if (!bookingRequest) {
      return reply.notFound('No encontramos esta solicitud. Volvé al listado y abrila nuevamente.');
    }

    const currentRequest = await prisma.publicBookingRequest.findUnique({
      where: { id: bookingRequest.id },
      select: { status: true },
    });

    if (!currentRequest || !['PENDING', 'WAITING_WHATSAPP_CONFIRMATION'].includes(currentRequest.status)) {
      return reply.badRequest('Esta solicitud ya no se puede rechazar porque ya fue resuelta.');
    }

    await prisma.publicBookingRequest.update({
      where: { id: bookingRequest.id },
      data: {
        status: 'REJECTED',
        rejectedAt: new Date(),
        rejectionReason: decision.rejectionReason?.trim() || null,
      },
    });

    const issuedPortalToken = await prisma.$transaction((tx) => issuePublicBookingCustomerPortalToken(tx, {
      barberiaId: bookingRequest.barberia.id,
      publicBookingRequestId: bookingRequest.id,
      metadata: {
        issuedFrom: 'REQUEST_REJECTED',
      },
    }));

    if (bookingRequest.customerEmail) {
      const replyTo = resolvePublicBookingReplyTo({
        publicEmail: bookingRequest.barberia.landingConfig?.publicEmail ?? null,
        businessName: bookingRequest.barberia.cuenta?.businessName ?? bookingRequest.barberia.nombre,
      });
      const rejectionNotification = buildPublicBookingNotificationPayload({
        subject: 'No pudimos confirmar tu solicitud',
        title: 'No pudimos confirmar tu solicitud',
        intro: `Hola ${bookingRequest.customerName}, no pudimos confirmar la solicitud que habías hecho en ${bookingRequest.barberia.cuenta?.businessName ?? bookingRequest.barberia.nombre}.`,
        businessName: bookingRequest.barberia.cuenta?.businessName,
        brandLogoUrl: bookingRequest.barberia.cuenta?.branding?.logoUrl ?? null,
        primaryColor: bookingRequest.barberia.landingConfig?.primaryColor ?? bookingRequest.barberia.cuenta?.branding?.primaryColor ?? null,
        customerName: bookingRequest.customerName,
        customerPhone: bookingRequest.customerPhone,
        customerEmail: bookingRequest.customerEmail,
        replyToEmail: bookingRequest.barberia.landingConfig?.publicEmail ?? null,
        publicPhone: bookingRequest.barberia.landingConfig?.publicPhone ?? null,
        publicAddress: [bookingRequest.barberia.landingConfig?.address, bookingRequest.barberia.landingConfig?.city, bookingRequest.barberia.landingConfig?.province].filter(Boolean).join(', ') || null,
        branchName: bookingRequest.sucursal.nombre,
        serviceName: bookingRequest.service.nombre,
        barberName: bookingRequest.barber ? `${bookingRequest.barber.nombre} ${bookingRequest.barber.apellido}` : null,
        startsAt: bookingRequest.requestedStartsAt,
        statusLabel: 'Rechazada',
        portalUrl: issuedPortalToken.portalUrl,
      });

      const emailDelivery = await deliverPublicBookingEmail({
        to: bookingRequest.customerEmail,
        subject: rejectionNotification.subject,
        messageText: rejectionNotification.messageText,
        messageHtml: rejectionNotification.messageHtml,
        replyTo,
      });

      if (emailDelivery.sent) {
        await prisma.publicBookingRequest.update({
          where: { id: bookingRequest.id },
          data: { publicLastEmailSentAt: new Date() },
        });
      }
    }

    return { ok: true };
  });
}