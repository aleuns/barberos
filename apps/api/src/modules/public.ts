import { FastifyInstance, FastifyReply, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  landingSlugSchema,
  resolvePublicMarketingSite,
  resolvePublicMarketingSiteById,
  publicBookingAvailabilityQuerySchema,
  publicBookingConfirmationSchema,
  publicBookingHoldCreateSchema,
  publicBookingRequestCreateSchema,
  publicWhatsappLeadCreateSchema,
  isValidWhatsappPhone,
} from '@barberos/shared';
import { getPublicAccountBySlug } from '../lib/account';
import { consumePublicRateLimit } from '../lib/public-rate-limit';
import { sendMail } from '../lib/mail';
import {
  createPublicBookingHold,
  createPublicPendingBooking,
  createPublicBookingRequest,
  createPublicWhatsappLead,
  confirmPublicAutoBooking,
  getPublicAvailability,
  hasPublishedLandingAccess,
  isPublishedLanding,
  isPublicBookingEnabled,
  loadPublicLandingContext,
  serializePublicLanding,
} from '../services/public-booking';
import { appendLandingAssistantMessage, createOrRecoverLandingAssistantConversation, getLandingAssistantConversation, requestLandingAssistantHandoff } from '../services/landing-assistant.service';
import {
  cancelPublicBookingFromCustomerPortal,
  confirmPublicBookingCustomerPortal,
  getPublicBookingCustomerPortal,
  PublicBookingCustomerPortalError,
  requestPublicBookingCustomerChange,
} from '../services/public-booking-access';
import { previewBenefitCode } from '../services/benefit-codes.service';
import { buildPublicSitemapXml, getPublicSpecialtyBySlug, listPublicSpecialtyAreas, listPublicSpecialtySitemapItems } from '../services/specialty.service';
import { getPublicContactEmail, getSitemapBaseUrl } from '../lib/public-urls';

const contactLeadSchema = z.object({
  fullName: z.string().trim().min(2),
  barbershopName: z.string().trim().min(2),
  city: z.string().trim().min(2),
  whatsapp: z.string().trim().refine(isValidWhatsappPhone, 'Ingresá un número de WhatsApp válido.'),
  email: z.string().trim().email(),
  barbersCount: z.string().trim().min(1),
  locationsCount: z.string().trim().min(1),
  message: z.string().trim().optional().default(''),
});

const publicBookingAccessTokenParamsSchema = z.object({
  token: z.string().trim().min(20).max(512),
});

const publicBookingCustomerChangeRequestSchema = z.object({
  message: z.string().trim().max(1000).optional().default(''),
  requestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')).nullable(),
  requestedTime: z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal('')).nullable(),
  confirmCancellation: z.boolean().optional().default(false),
});

const publicLandingAssistantConversationCreateSchema = z.object({
  sessionId: z.string().trim().min(8).max(128).optional().nullable(),
});

const publicLandingAssistantConversationParamsSchema = z.object({
  slug: z.string().trim().min(1),
  conversationId: z.string().trim().min(1),
});

const publicLandingAssistantConversationQuerySchema = z.object({
  sessionToken: z.string().trim().min(16),
});

const publicLandingAssistantConversationMessageSchema = z.object({
  sessionToken: z.string().trim().min(16),
  text: z.string().trim().min(1).max(2000),
});

const publicLandingAssistantConversationHandoffSchema = z.object({
  sessionToken: z.string().trim().min(16),
  visitorName: z.string().trim().min(1).max(120).optional().nullable(),
  visitorPhone: z.string().trim().min(3).max(64).optional().nullable(),
  reason: z.string().trim().min(1).max(500).optional().nullable(),
});

function getPublicClientKey(request: { headers: Record<string, string | string[] | undefined>; ip: string }, scope: string) {
  const forwarded = request.headers['x-forwarded-for'];
  const forwardedValue = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const rawIp = forwardedValue?.split(',')[0]?.trim() || request.ip || 'unknown';
  return `${scope}:${rawIp}`;
}

function sendPublicBookingPortalError(reply: FastifyReply, error: unknown) {
  if (error instanceof PublicBookingCustomerPortalError) {
    return reply.code(error.statusCode).send({
      message: error.message,
    });
  }

  return reply.code(400).send({
    message: error instanceof Error ? error.message : 'No pudimos procesar la acción pública.',
  });
}

function isPublicPhoneValidationMessage(error: unknown): error is Error {
  return error instanceof Error && error.message.startsWith('No pude reconocer ese teléfono.');
}

function resolveRequestMarketingSite(request: FastifyRequest) {
  const rawSiteId = (request.query as { site?: unknown } | undefined)?.site;
  const requestedSite = typeof rawSiteId === 'string'
    ? resolvePublicMarketingSiteById(rawSiteId)
    : null;

  return requestedSite ?? resolvePublicMarketingSite(request.hostname);
}

function getPublicSpecialtyScope(request: FastifyRequest, options?: { sitemap?: boolean }) {
  const site = resolveRequestMarketingSite(request);
  const areaSlugs = options?.sitemap && site.id === 'main'
    ? []
    : site.specialtyAreaSlugs ?? undefined;

  return { site, scope: { areaSlugs } };
}

export async function registerPublicRoutes(app: FastifyInstance) {
  app.get('/public/specialty-areas', async (request) => {
    const { scope } = getPublicSpecialtyScope(request);
    return {
      items: await listPublicSpecialtyAreas(scope),
    };
  });

  app.get('/public/specialties/:slug', async (request, reply) => {
    const params = request.params as { slug?: string };
    const slug = params.slug?.trim();

    if (!slug) {
      return reply.notFound('Especialidad no encontrada');
    }

    const { scope } = getPublicSpecialtyScope(request);
    const specialty = await getPublicSpecialtyBySlug(slug, scope);
    if (!specialty) {
      return reply.notFound('Especialidad no encontrada');
    }

    return { specialty };
  });

  app.get('/public/sitemap.xml', async (request, reply) => {
    const { site, scope } = getPublicSpecialtyScope(request, { sitemap: true });
    const items = await listPublicSpecialtySitemapItems(scope);
    const sitemap = buildPublicSitemapXml(items, getSitemapBaseUrl(request.hostname, site.id));
    reply.header('content-type', 'application/xml; charset=utf-8');
    return reply.send(sitemap);
  });

  app.get('/public/benefit-codes/:code/preview', async (request) => {
    const params = request.params as { code?: string };
    return previewBenefitCode(params.code ?? '');
  });

  app.get('/public/accounts/:slug', async (request, reply) => {
    const params = request.params as { slug: string };
    const account = await getPublicAccountBySlug(params.slug);

    if (!account) {
      return reply.notFound('Cuenta no encontrada');
    }

    return { account };
  });

  app.post('/public/contact', async (request, reply) => {
    const rateLimit = consumePublicRateLimit('contact', getPublicClientKey(request, 'contact'));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Recibimos demasiados intentos desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const input = contactLeadSchema.parse(request.body ?? {});

    const text = [
      'Nuevo contacto desde la landing de TurnoGestor',
      '',
      `Nombre: ${input.fullName}`,
      `Negocio o consultorio: ${input.barbershopName}`,
      `Ciudad: ${input.city}`,
      `WhatsApp: ${input.whatsapp}`,
      `Email: ${input.email}`,
      `Cantidad de profesionales: ${input.barbersCount}`,
      `Cantidad de sucursales o consultorios: ${input.locationsCount}`,
      '',
      'Mensaje:',
      input.message || 'Sin mensaje adicional.',
    ].join('\n');

    await sendMail({
      to: getPublicContactEmail(),
      subject: `Nuevo lead landing: ${input.barbershopName}`,
      text,
      html: `
        <h2>Nuevo contacto desde la landing de TurnoGestor</h2>
        <p><strong>Nombre:</strong> ${input.fullName}</p>
        <p><strong>Negocio o consultorio:</strong> ${input.barbershopName}</p>
        <p><strong>Ciudad:</strong> ${input.city}</p>
        <p><strong>WhatsApp:</strong> ${input.whatsapp}</p>
        <p><strong>Email:</strong> ${input.email}</p>
        <p><strong>Cantidad de profesionales:</strong> ${input.barbersCount}</p>
        <p><strong>Cantidad de sucursales o consultorios:</strong> ${input.locationsCount}</p>
        <p><strong>Mensaje:</strong></p>
        <p>${input.message || 'Sin mensaje adicional.'}</p>
      `,
    });

    return reply.send({ ok: true });
  });

  app.get('/public/landing/by-slug/:slug', async (request, reply) => {
    const params = request.params as { slug?: string };
    const parsedSlug = landingSlugSchema.safeParse(params.slug ?? '');

    if (!parsedSlug.success) {
      return reply.notFound('Landing no encontrada');
    }

    const landing = await loadPublicLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    if (!await hasPublishedLandingAccess(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    return serializePublicLanding(landing);
  });

  app.post('/public/landing/by-slug/:slug/assistant/conversations', async (request, reply) => {
    const params = request.params as { slug?: string };
    const parsedSlug = landingSlugSchema.safeParse(params.slug ?? '');

    if (!parsedSlug.success) {
      return reply.notFound('Landing no encontrada');
    }

    const rateLimit = consumePublicRateLimit('landing-assistant-create', getPublicClientKey(request, parsedSlug.data));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiados intentos de abrir el asistente desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const input = publicLandingAssistantConversationCreateSchema.parse(request.body ?? {});
    const landing = await loadPublicLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    try {
      const conversation = await createOrRecoverLandingAssistantConversation({
        landing,
        sessionId: input.sessionId ?? null,
      });
      return reply.code(201).send(conversation);
    } catch (error) {
      if (error instanceof Error && error.name === 'LANDING_ASSISTANT_DISABLED') {
        return reply.code(403).send({ message: 'El asistente de esta landing no está habilitado.' });
      }

      throw error;
    }
  });

  app.get('/public/landing/by-slug/:slug/assistant/conversations/:conversationId', async (request, reply) => {
    const params = publicLandingAssistantConversationParamsSchema.parse(request.params ?? {});
    const query = publicLandingAssistantConversationQuerySchema.parse(request.query ?? {});
    const parsedSlug = landingSlugSchema.safeParse(params.slug ?? '');

    if (!parsedSlug.success) {
      return reply.notFound('Landing no encontrada');
    }

    const landing = await loadPublicLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    try {
      return await getLandingAssistantConversation({
        landing,
        conversationId: params.conversationId,
        sessionToken: query.sessionToken,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'LANDING_ASSISTANT_SESSION_EXPIRED') {
        return reply.code(410).send({ message: 'La sesión pública del asistente ya expiró.' });
      }

      if (error instanceof Error && error.name === 'LANDING_ASSISTANT_FORBIDDEN') {
        return reply.code(403).send({ message: 'No pudimos validar la sesión pública del asistente.' });
      }

      throw error;
    }
  });

  app.post('/public/landing/by-slug/:slug/assistant/conversations/:conversationId/messages', async (request, reply) => {
    const params = publicLandingAssistantConversationParamsSchema.parse(request.params ?? {});
    const input = publicLandingAssistantConversationMessageSchema.parse(request.body ?? {});
    const parsedSlug = landingSlugSchema.safeParse(params.slug ?? '');

    if (!parsedSlug.success) {
      return reply.notFound('Landing no encontrada');
    }

    const rateLimit = consumePublicRateLimit('landing-assistant-messages', getPublicClientKey(request, parsedSlug.data));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiados mensajes desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const landing = await loadPublicLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    try {
      return await appendLandingAssistantMessage({
        landing,
        conversationId: params.conversationId,
        sessionToken: input.sessionToken,
        text: input.text,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'LANDING_ASSISTANT_SESSION_EXPIRED') {
        return reply.code(410).send({ message: 'La sesión pública del asistente ya expiró.' });
      }

      if (error instanceof Error && error.name === 'LANDING_ASSISTANT_FORBIDDEN') {
        return reply.code(403).send({ message: 'No pudimos validar la sesión pública del asistente.' });
      }

      throw error;
    }
  });

  app.post('/public/landing/by-slug/:slug/assistant/conversations/:conversationId/handoff', async (request, reply) => {
    const params = publicLandingAssistantConversationParamsSchema.parse(request.params ?? {});
    const input = publicLandingAssistantConversationHandoffSchema.parse(request.body ?? {});
    const parsedSlug = landingSlugSchema.safeParse(params.slug ?? '');

    if (!parsedSlug.success) {
      return reply.notFound('Landing no encontrada');
    }

    const rateLimit = consumePublicRateLimit('landing-assistant-messages', getPublicClientKey(request, parsedSlug.data));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiados mensajes desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const landing = await loadPublicLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    try {
      return await requestLandingAssistantHandoff({
        landing,
        conversationId: params.conversationId,
        sessionToken: input.sessionToken,
        visitorName: input.visitorName ?? null,
        visitorPhone: input.visitorPhone ?? null,
        reason: input.reason ?? null,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'LANDING_ASSISTANT_SESSION_EXPIRED') {
        return reply.code(410).send({ message: 'La sesión pública del asistente ya expiró.' });
      }

      if (error instanceof Error && error.name === 'LANDING_ASSISTANT_FORBIDDEN') {
        return reply.code(403).send({ message: 'No pudimos validar la sesión pública del asistente.' });
      }

      throw error;
    }
  });

  app.get('/public/landing/by-slug/:slug/availability', async (request, reply) => {
    const params = request.params as { slug?: string };
    const parsedSlug = landingSlugSchema.safeParse(params.slug ?? '');

    if (!parsedSlug.success) {
      return reply.notFound('Landing no encontrada');
    }

    const rateLimit = consumePublicRateLimit('availability', getPublicClientKey(request, parsedSlug.data));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiadas consultas de disponibilidad desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const input = publicBookingAvailabilityQuerySchema.parse(request.query ?? {});
    const landing = await loadPublicLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    if (!await isPublicBookingEnabled(landing)) {
      return reply.forbidden('La landing no tiene reservas públicas habilitadas.');
    }

    try {
      const availability = await getPublicAvailability({
        landing,
        date: input.date,
        serviceId: input.serviceId,
        serviceIds: input.serviceIds,
        sucursalId: input.sucursalId,
        barberId: input.barberId,
        anyBarber: input.anyBarber,
      });

      return {
        mode: availability.mode,
        branch: {
          sucursalId: availability.branch.id,
          name: availability.branch.nombre,
        },
        service: availability.service,
        services: availability.services,
        totalDurationMinutes: availability.totalDurationMinutes,
        totalEstimatedPrice: availability.totalEstimatedPrice,
        professionals: availability.professionals,
        slots: availability.slots,
        settings: availability.settings,
      };
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No pudimos obtener disponibilidad pública.');
    }
  });

  app.post('/public/landing/by-slug/:slug/booking-holds', async (request, reply) => {
    const params = request.params as { slug?: string };
    const parsedSlug = landingSlugSchema.safeParse(params.slug ?? '');

    if (!parsedSlug.success) {
      return reply.notFound('Landing no encontrada');
    }

    const rateLimit = consumePublicRateLimit('booking-holds', getPublicClientKey(request, parsedSlug.data));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiados intentos de reserva desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const input = publicBookingHoldCreateSchema.parse(request.body ?? {});
    const landing = await loadPublicLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    if (!await isPublicBookingEnabled(landing)) {
      return reply.forbidden('La landing no tiene reservas públicas habilitadas.');
    }

    try {
      const hold = await createPublicBookingHold({
        landing,
        serviceId: input.serviceId,
        serviceIds: input.serviceIds,
        sucursalId: input.sucursalId,
        barberId: input.barberId,
        startsAt: new Date(input.startsAt),
        anyBarber: input.anyBarber,
      });

      return reply.code(201).send({
        hold: {
          id: hold.hold.id,
          expiresAt: hold.hold.expiresAt,
          startsAt: hold.hold.startsAt,
          endsAt: hold.hold.endsAt,
        },
        branch: {
          sucursalId: hold.branch.id,
          name: hold.branch.nombre,
        },
        service: hold.service,
        services: hold.services,
        totalDurationMinutes: hold.totalDurationMinutes,
        totalEstimatedPrice: hold.totalEstimatedPrice,
        professional: hold.professional,
        settings: hold.settings,
      });
    } catch (error) {
      return reply.conflict(error instanceof Error ? error.message : 'No pudimos generar la reserva temporal.');
    }
  });

  app.post('/public/landing/by-slug/:slug/bookings', async (request, reply) => {
    const params = request.params as { slug?: string };
    const parsedSlug = landingSlugSchema.safeParse(params.slug ?? '');

    if (!parsedSlug.success) {
      return reply.notFound('Landing no encontrada');
    }

    const rateLimit = consumePublicRateLimit('bookings', getPublicClientKey(request, parsedSlug.data));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiados intentos de reserva desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const rawInput = request.body ?? {};
    const isHoldConfirmation = typeof rawInput === 'object' && rawInput !== null && 'holdId' in rawInput;
    const landing = await loadPublicLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    if (!await isPublicBookingEnabled(landing)) {
      return reply.forbidden('La landing no tiene reservas públicas habilitadas.');
    }

    try {
      if (!isHoldConfirmation) {
        const input = publicBookingRequestCreateSchema.parse(rawInput);
        const booking = await createPublicPendingBooking({
          landing,
          serviceId: input.serviceId,
          serviceIds: input.serviceIds,
          sucursalId: input.sucursalId,
          barberId: input.barberId,
          requestedStartsAt: new Date(input.requestedStartsAt),
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          customerEmail: input.customerEmail || null,
          message: input.message || null,
          acceptsTransactionalNotifications: input.acceptsTransactionalNotifications,
          acceptsMarketingNotifications: input.acceptsMarketingNotifications,
          preferredChannel: input.preferredChannel ?? null,
          anyBarber: input.anyBarber,
        });

        return reply.code(201).send({
          customer: {
            id: booking.result.cliente.id,
            fullName: `${booking.result.cliente.nombre} ${booking.result.cliente.apellido}`.trim(),
            phone: booking.result.cliente.telefono,
            email: booking.result.cliente.email,
          },
          branch: {
            sucursalId: booking.availability.branch.id,
            name: booking.availability.branch.nombre,
          },
          service: booking.availability.service,
          turno: {
            id: booking.result.turno.id,
            date: booking.result.turno.fecha,
            horaInicio: booking.result.turno.horaInicio,
            horaFin: booking.result.turno.horaFin,
            servicioPrincipalId: booking.result.turno.servicioId,
            estado: booking.result.turno.estado,
          },
          sale: null,
        });
      }

      const input = publicBookingConfirmationSchema.parse(rawInput);
      const booking = await confirmPublicAutoBooking({
        landing,
        holdId: input.holdId,
        serviceId: input.serviceId,
        serviceIds: input.serviceIds,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        customerEmail: input.customerEmail || null,
        acceptsTransactionalNotifications: input.acceptsTransactionalNotifications,
        acceptsMarketingNotifications: input.acceptsMarketingNotifications,
        preferredChannel: input.preferredChannel ?? null,
      });

      return reply.code(201).send({
        customer: {
          id: booking.result.cliente.id,
          fullName: `${booking.result.cliente.nombre} ${booking.result.cliente.apellido}`.trim(),
          phone: booking.result.cliente.telefono,
          email: booking.result.cliente.email,
        },
        branch: {
          sucursalId: booking.branch.id,
          name: booking.branch.nombre,
        },
        professional: {
          professionalId: booking.hold.barberId,
          displayName: `${booking.hold.barber.nombre} ${booking.hold.barber.apellido}`.trim(),
        },
        service: booking.service,
        turno: {
          id: booking.result.turno.id,
          date: booking.result.turno.fecha,
          horaInicio: booking.result.turno.horaInicio,
          horaFin: booking.result.turno.horaFin,
          servicioPrincipalId: booking.result.turno.servicioId,
        },
        sale: booking.result.venta
          ? {
              id: booking.result.venta.id,
              estado: booking.result.venta.estado,
              total: booking.result.venta.total,
              items: booking.result.venta.items.length,
            }
          : null,
      });
    } catch (error) {
      if (isPublicPhoneValidationMessage(error)) {
        return reply.badRequest(error.message);
      }
      return reply.conflict(error instanceof Error ? error.message : 'No pudimos confirmar la reserva pública.');
    }
  });

  app.post('/public/landing/by-slug/:slug/booking-requests', async (request, reply) => {
    const params = request.params as { slug?: string };
    const parsedSlug = landingSlugSchema.safeParse(params.slug ?? '');

    if (!parsedSlug.success) {
      return reply.notFound('Landing no encontrada');
    }

    const rateLimit = consumePublicRateLimit('booking-requests', getPublicClientKey(request, parsedSlug.data));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiadas solicitudes desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const input = publicBookingRequestCreateSchema.parse(request.body ?? {});
    const landing = await loadPublicLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    if (!await isPublicBookingEnabled(landing)) {
      return reply.forbidden('La landing no tiene reservas públicas habilitadas.');
    }

    try {
      const result = await createPublicBookingRequest({
        landing,
        serviceId: input.serviceId,
        serviceIds: input.serviceIds,
        sucursalId: input.sucursalId,
        barberId: input.barberId,
        requestedStartsAt: new Date(input.requestedStartsAt),
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        customerEmail: input.customerEmail || null,
        message: input.message || null,
        acceptsTransactionalNotifications: input.acceptsTransactionalNotifications,
        acceptsMarketingNotifications: input.acceptsMarketingNotifications,
        preferredChannel: input.preferredChannel ?? null,
        anyBarber: input.anyBarber,
      });

      return reply.code(201).send({
        request: {
          id: result.request.id,
          customerName: result.request.customerName,
          status: result.request.status,
          requestedStartsAt: result.request.requestedStartsAt,
          requestedEndsAt: result.request.requestedEndsAt,
          publicRef: result.request.publicRef,
          publicRefExpiresAt: result.request.publicRefExpiresAt,
          whatsappHandoffStatus: result.request.whatsappHandoffStatus,
        },
        branch: {
          sucursalId: result.availability.branch.id,
          name: result.availability.branch.nombre,
        },
        service: result.availability.service,
        services: result.availability.services,
        handoff: result.handoff,
      });
    } catch (error) {
      if (isPublicPhoneValidationMessage(error)) {
        return reply.badRequest(error.message);
      }
      return reply.conflict(error instanceof Error ? error.message : 'No pudimos registrar la solicitud de turno.');
    }
  });

  app.get('/public/booking-access/:token', async (request, reply) => {
    const rateLimit = consumePublicRateLimit('booking-access:get', getPublicClientKey(request, 'booking-access:get'));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiados accesos recientes desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const params = publicBookingAccessTokenParamsSchema.parse(request.params ?? {});

    try {
      return await getPublicBookingCustomerPortal(params.token);
    } catch (error) {
      return sendPublicBookingPortalError(reply, error);
    }
  });

  app.post('/public/booking-access/:token/confirm', async (request, reply) => {
    const rateLimit = consumePublicRateLimit('booking-access:confirm', getPublicClientKey(request, 'booking-access:confirm'));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiados intentos recientes desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const params = publicBookingAccessTokenParamsSchema.parse(request.params ?? {});

    try {
      return await confirmPublicBookingCustomerPortal(params.token);
    } catch (error) {
      return sendPublicBookingPortalError(reply, error);
    }
  });

  app.post('/public/booking-access/:token/request-change', async (request, reply) => {
    const rateLimit = consumePublicRateLimit('booking-access:request-change', getPublicClientKey(request, 'booking-access:request-change'));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiados intentos recientes desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const params = publicBookingAccessTokenParamsSchema.parse(request.params ?? {});
    const input = publicBookingCustomerChangeRequestSchema.parse(request.body ?? {});

    try {
      return await requestPublicBookingCustomerChange(params.token, {
        message: input.message,
        requestedDate: input.requestedDate?.trim() || null,
        requestedTime: input.requestedTime?.trim() || null,
        confirmCancellation: input.confirmCancellation,
      });
    } catch (error) {
      return sendPublicBookingPortalError(reply, error);
    }
  });

  app.post('/public/booking-access/:token/cancel', async (request, reply) => {
    const rateLimit = consumePublicRateLimit('booking-access:cancel', getPublicClientKey(request, 'booking-access:cancel'));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiados intentos recientes desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const params = publicBookingAccessTokenParamsSchema.parse(request.params ?? {});

    try {
      return await cancelPublicBookingFromCustomerPortal(params.token);
    } catch (error) {
      return sendPublicBookingPortalError(reply, error);
    }
  });

  app.post('/public/landing/by-slug/:slug/whatsapp-leads', async (request, reply) => {
    const params = request.params as { slug?: string };
    const parsedSlug = landingSlugSchema.safeParse(params.slug ?? '');

    if (!parsedSlug.success) {
      return reply.notFound('Landing no encontrada');
    }

    const rateLimit = consumePublicRateLimit('whatsapp-leads', getPublicClientKey(request, parsedSlug.data));
    if (!rateLimit.allowed) {
      reply.header('Retry-After', rateLimit.retryAfterSeconds);
      return reply.code(429).send({
        error: 'RATE_LIMITED',
        message: 'Hay demasiados intentos desde esta conexión. Intentá nuevamente en unos minutos.',
      });
    }

    const input = publicWhatsappLeadCreateSchema.parse(request.body ?? {});
    const landing = await loadPublicLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    try {
      const result = await createPublicWhatsappLead({
        landing,
        serviceId: input.serviceId || null,
        serviceIds: input.serviceIds,
        sucursalId: input.sucursalId || null,
        barberId: input.barberId || null,
        requestedStartsAt: input.requestedStartsAt ? new Date(input.requestedStartsAt) : null,
        customerName: input.customerName || null,
        customerPhone: input.customerPhone || null,
        customerEmail: input.customerEmail || null,
        message: input.message,
      });

      return reply.code(201).send({
        lead: {
          id: result.lead.id,
          status: result.lead.status,
          createdAt: result.lead.createdAt,
        },
      });
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No pudimos registrar el lead de WhatsApp.');
    }
  });
}
