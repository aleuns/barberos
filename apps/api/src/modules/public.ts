import { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { hasAccountFeature, landingSlugSchema } from '@barberia/shared';
import { getPublicAccountBySlug } from '../lib/account';
import { calculateBookingSummary, resolveProfessionalServiceIds, splitFullName, suggestAvailableSlots, toMinutes } from '../lib/public-booking';
import { consumePublicRateLimit } from '../lib/public-rate-limit';
import { sendMail } from '../lib/mail';
import { prisma } from '../lib/prisma';

type WeeklyAvailability = Record<number, Array<{ start: string; end: string }>>;

const contactLeadSchema = z.object({
  fullName: z.string().trim().min(2),
  barbershopName: z.string().trim().min(2),
  city: z.string().trim().min(2),
  whatsapp: z.string().trim().min(6),
  email: z.string().trim().email(),
  barbersCount: z.string().trim().min(1),
  locationsCount: z.string().trim().min(1),
  message: z.string().trim().optional().default(''),
});

const publicAvailabilityQuerySchema = z.object({
  sucursalId: z.string().cuid().optional(),
  professionalId: z.string().cuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  serviceIds: z.array(z.string().cuid()).min(1),
});

const publicBookingSchema = z.object({
  sucursalId: z.string().cuid().optional(),
  professionalId: z.string().cuid(),
  serviceIds: z.array(z.string().cuid()).min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  horaInicio: z.string().regex(/^\d{2}:\d{2}$/),
  customer: z.object({
    fullName: z.string().trim().min(2),
    phone: z.string().trim().min(6),
    email: z.string().trim().email().optional().or(z.literal('')),
    note: z.string().trim().max(500).optional().or(z.literal('')),
  }),
});

function normalizeServiceIds(value: unknown) {
  if (Array.isArray(value)) {
    return value.flatMap((item) => String(item).split(',')).map((item) => item.trim()).filter(Boolean);
  }

  if (typeof value === 'string') {
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }

  return [];
}

function toDayStart(value: string) {
  return new Date(`${value}T00:00:00`);
}

function toDayEnd(value: string) {
  return new Date(`${value}T23:59:59.999`);
}

function getPublicClientKey(request: { headers: Record<string, string | string[] | undefined>; ip: string }, scope: string) {
  const forwarded = request.headers['x-forwarded-for'];
  const forwardedValue = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const rawIp = forwardedValue?.split(',')[0]?.trim() || request.ip || 'unknown';
  return `${scope}:${rawIp}`;
}

async function loadLandingContext(slug: string) {
  return prisma.landingConfig.findUnique({
    where: { slug },
    include: {
      barberia: {
        include: {
          cuenta: {
            include: {
              branding: true,
            },
          },
          sucursales: {
            where: { activa: true },
            orderBy: { createdAt: 'asc' },
          },
          servicios: {
            where: { activo: true },
            orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }],
          },
          barberos: {
            where: { activo: true },
            orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
            include: {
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
              sucursal: {
                select: {
                  id: true,
                  nombre: true,
                },
              },
            },
          },
        },
      },
    },
  });
}

type LoadedLanding = NonNullable<Awaited<ReturnType<typeof loadLandingContext>>>;

function isPublishedLanding(landing: Awaited<ReturnType<typeof loadLandingContext>> | null): landing is LoadedLanding {
  if (!landing || !landing.enabled || !landing.barberia.activa || !landing.barberia.cuenta || !landing.barberia.cuenta.isActive) {
    return false;
  }

  return true;
}

function hasPublishedLandingAccess(landing: Awaited<ReturnType<typeof loadLandingContext>> | null): landing is LoadedLanding {
  if (!isPublishedLanding(landing)) {
    return false;
  }

  return hasAccountFeature(landing.barberia.cuenta!.plan, 'ACCOUNT_LANDING');
}

function serializeLanding(landing: LoadedLanding) {
  const account = landing.barberia.cuenta!;
  const services = landing.barberia.servicios.map((service) => ({
    serviceId: service.id,
    name: service.nombre,
    category: service.categoria,
    description: service.descripcion,
    durationMinutes: service.duracionMinutos,
    publicPrice: service.precio,
    imageUrl: null,
    active: service.activo,
  }));
  const allActiveServiceIds = services.map((service) => service.serviceId);
  const categories = [...new Set(services.map((service) => service.category))];
  const mainBranch = landing.barberia.sucursales[0] ?? null;
  const branches = landing.barberia.sucursales.map((branch) => ({
    sucursalId: branch.id,
    name: branch.nombre,
    address: branch.direccion,
    phone: branch.telefono,
    active: branch.activa,
  }));

  return {
    account: {
      id: account.id,
      name: account.businessName,
      slug: account.slug,
      publicSlug: landing.slug,
      plan: account.plan,
      publicBookingEnabled: hasAccountFeature(account.plan, 'PUBLIC_BOOKING'),
      bookingPath: `/turnos/${account.slug}`,
    },
    landing: {
      title: landing.title ?? landing.barberia.nombre,
      subtitle: landing.subtitle ?? account.branding?.welcomeText ?? null,
      bannerImageUrl: landing.bannerImageUrl,
      bannerPhrase: landing.bannerPhrase,
      aboutText: landing.aboutText,
      primaryColor: landing.primaryColor ?? account.branding?.primaryColor ?? null,
      socialLinks: {
        instagram: landing.instagramUrl,
        facebook: landing.facebookUrl,
        tiktok: landing.tiktokUrl,
        website: landing.websiteUrl,
        whatsapp: landing.whatsapp,
      },
      contact: {
        email: landing.publicEmail,
        phone: landing.publicPhone ?? landing.barberia.telefono,
        address: landing.address ?? landing.barberia.direccion ?? mainBranch?.direccion ?? null,
        city: landing.city ?? landing.barberia.ciudad ?? null,
        province: landing.province ?? landing.barberia.provincia ?? null,
        branchName: mainBranch?.nombre ?? null,
      },
    },
    branches,
    categories,
    services,
    professionals: landing.barberia.barberos.map((professional) => ({
      professionalId: professional.id,
      sucursalId: professional.sucursalId,
      sucursalName: professional.sucursal.nombre,
      displayName: `${professional.nombre} ${professional.apellido}`.trim(),
      publicRole: professional.publicRole ?? 'Profesional',
      bioShort: professional.bioShort,
      photoUrl: professional.fotoUrl,
      activeForPublicBooking: professional.activeForPublicBooking,
      serviceIds: resolveProfessionalServiceIds(professional.professionalServices.map((assignment) => assignment.serviceId), allActiveServiceIds),
    })),
  };
}

function assertPublicBookingEnabled(landing: LoadedLanding) {
  return hasAccountFeature(landing.barberia.cuenta!.plan, 'PUBLIC_BOOKING');
}

function resolveSelectedBranch(landing: LoadedLanding, sucursalId?: string | null) {
  const activeBranches = landing.barberia.sucursales;
  const requiresExplicitBranch = landing.barberia.cuenta!.plan === 'MULTI_BRANCH' && activeBranches.length > 1;

  if (!sucursalId) {
    if (requiresExplicitBranch) {
      throw new Error('Debes elegir una Sucursal para continuar con la reserva.');
    }

    const fallbackBranch = activeBranches[0] ?? null;
    if (!fallbackBranch) {
      throw new Error('La landing no tiene una Sucursal activa para recibir reservas.');
    }

    return fallbackBranch;
  }

  const branch = activeBranches.find((item) => item.id === sucursalId) ?? null;
  if (!branch) {
    throw new Error('La Sucursal elegida no está disponible para la landing pública.');
  }

  return branch;
}

function buildProfessionalAvailability(landing: LoadedLanding, professionalId: string): WeeklyAvailability | undefined {
  const professional = landing.barberia.barberos.find((item) => item.id === professionalId);
  if (!professional || professional.publicAvailability.length === 0) {
    return undefined;
  }

  return professional.publicAvailability.reduce<WeeklyAvailability>((schedule, range) => {
    schedule[range.dayOfWeek] = [...(schedule[range.dayOfWeek] ?? []), {
      start: range.startTime,
      end: range.endTime,
    }];
    return schedule;
  }, {});
}

function resolveProfessionalSelection(landing: LoadedLanding, professionalId: string, serviceIds: string[], sucursalId?: string | null) {
  const serialized = serializeLanding(landing);
  const professional = serialized.professionals.find((item) => item.professionalId === professionalId);
  const professionalSource = landing.barberia.barberos.find((item) => item.id === professionalId);
  if (!professional || !professional.activeForPublicBooking) {
    throw new Error('Profesional no disponible para reservas públicas.');
  }

  if (!professionalSource) {
    throw new Error('Profesional no encontrado para la landing pública.');
  }

  if (sucursalId && professionalSource.sucursalId !== sucursalId) {
    throw new Error('El profesional elegido no atiende en la Sucursal seleccionada.');
  }

  const selectedServices = serialized.services.filter((service) => serviceIds.includes(service.serviceId));
  if (selectedServices.length !== serviceIds.length) {
    throw new Error('Uno o más servicios seleccionados no existen o no están activos.');
  }

  if (selectedServices.some((service) => !professional.serviceIds.includes(service.serviceId))) {
    throw new Error('Uno o más servicios no están disponibles para el profesional elegido.');
  }

  return { serialized, professional, professionalSource, selectedServices };
}

async function findOrCreateLandingClient(tx: Prisma.TransactionClient, params: {
  barberiaId: string;
  sucursalId: string;
  accountId: string;
  fullName: string;
  phone: string;
  email?: string | null;
  note?: string | null;
}) {
  const email = params.email?.trim() || null;
  const phone = params.phone.trim();
  const { nombre, apellido } = splitFullName(params.fullName);

  const existing = await tx.cliente.findFirst({
    where: {
      barberiaId: params.barberiaId,
      activo: true,
      OR: [
        { telefono: phone },
        email ? { email } : undefined,
      ].filter(Boolean) as Array<{ telefono: string } | { email: string }>,
    },
    orderBy: { updatedAt: 'desc' },
  });

  if (existing) {
    return tx.cliente.update({
      where: { id: existing.id },
      data: {
        nombre: existing.nombre || nombre,
        apellido: existing.apellido || apellido,
        telefono: phone,
        email: email ?? existing.email,
        observaciones: params.note || existing.observaciones,
      },
    });
  }

  return tx.cliente.create({
    data: {
      cuentaId: params.accountId,
      barberiaId: params.barberiaId,
      sucursalId: params.sucursalId,
      nombre,
      apellido,
      telefono: phone,
      email,
      observaciones: params.note || null,
    },
  });
}

export async function registerPublicRoutes(app: FastifyInstance) {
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
      'Nuevo contacto desde la landing de Barber Manager',
      '',
      `Nombre: ${input.fullName}`,
      `Barberia: ${input.barbershopName}`,
      `Ciudad: ${input.city}`,
      `WhatsApp: ${input.whatsapp}`,
      `Email: ${input.email}`,
      `Cantidad de barberos: ${input.barbersCount}`,
      `Cantidad de sucursales/barberias: ${input.locationsCount}`,
      '',
      'Mensaje:',
      input.message || 'Sin mensaje adicional.',
    ].join('\n');

    await sendMail({
      to: 'info@barberos.fashion',
      subject: `Nuevo lead landing: ${input.barbershopName}`,
      text,
      html: `
        <h2>Nuevo contacto desde la landing de Barber Manager</h2>
        <p><strong>Nombre:</strong> ${input.fullName}</p>
        <p><strong>Barberia:</strong> ${input.barbershopName}</p>
        <p><strong>Ciudad:</strong> ${input.city}</p>
        <p><strong>WhatsApp:</strong> ${input.whatsapp}</p>
        <p><strong>Email:</strong> ${input.email}</p>
        <p><strong>Cantidad de barberos:</strong> ${input.barbersCount}</p>
        <p><strong>Cantidad de sucursales/barberias:</strong> ${input.locationsCount}</p>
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

    const landing = await loadLandingContext(parsedSlug.data);
    if (!hasPublishedLandingAccess(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    return serializeLanding(landing);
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

    const query = request.query as Record<string, unknown>;
    const input = publicAvailabilityQuerySchema.parse({
      ...query,
      serviceIds: normalizeServiceIds(query.serviceIds),
    });

    const landing = await loadLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    if (!assertPublicBookingEnabled(landing)) {
      return reply.forbidden('La cuenta no tiene reservas públicas habilitadas.');
    }

    let selectedBranch;
    let professionalSelection;
    try {
      selectedBranch = resolveSelectedBranch(landing, input.sucursalId);
      professionalSelection = resolveProfessionalSelection(landing, input.professionalId, input.serviceIds, selectedBranch.id);
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No pudimos validar la reserva pública.');
    }

    const { professional, selectedServices } = professionalSelection;
    const summary = calculateBookingSummary(selectedServices);
    const turnos = await prisma.turno.findMany({
      where: {
        barberiaId: landing.barberiaId,
        sucursalId: selectedBranch.id,
        barberoId: input.professionalId,
        fecha: {
          gte: toDayStart(input.date),
          lte: toDayEnd(input.date),
        },
        estado: { notIn: ['CANCELADO', 'NO_ASISTIO'] },
      },
      select: { horaInicio: true, horaFin: true },
      orderBy: { horaInicio: 'asc' },
    });

    const slots = suggestAvailableSlots({
      date: input.date,
      totalDurationMinutes: summary.totalDurationMinutes,
      existingAppointments: turnos,
      availability: buildProfessionalAvailability(landing, input.professionalId),
    }).map((slot) => ({
      horaInicio: slot.horaInicio,
      horaFin: slot.horaFin,
    }));

    return {
      professional,
      branch: {
        sucursalId: selectedBranch.id,
        name: selectedBranch.nombre,
      },
      services: selectedServices,
      summary,
      slots,
    };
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

    const input = publicBookingSchema.parse(request.body ?? {});
    const landing = await loadLandingContext(parsedSlug.data);
    if (!isPublishedLanding(landing)) {
      return reply.notFound('Landing no encontrada');
    }

    if (!assertPublicBookingEnabled(landing)) {
      return reply.forbidden('La cuenta no tiene reservas públicas habilitadas.');
    }

    let selectedBranch;
    let professionalSelection;
    try {
      selectedBranch = resolveSelectedBranch(landing, input.sucursalId);
      professionalSelection = resolveProfessionalSelection(landing, input.professionalId, input.serviceIds, selectedBranch.id);
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No pudimos validar la reserva pública.');
    }

    const { professional, selectedServices } = professionalSelection;
    const summary = calculateBookingSummary(selectedServices);
    const suggestedSlots = suggestAvailableSlots({
      date: input.date,
      totalDurationMinutes: summary.totalDurationMinutes,
      existingAppointments: await prisma.turno.findMany({
        where: {
          barberiaId: landing.barberiaId,
          sucursalId: selectedBranch.id,
          barberoId: input.professionalId,
          fecha: {
            gte: toDayStart(input.date),
            lte: toDayEnd(input.date),
          },
          estado: { notIn: ['CANCELADO', 'NO_ASISTIO'] },
        },
        select: { horaInicio: true, horaFin: true },
      }),
      availability: buildProfessionalAvailability(landing, input.professionalId),
    });
    const selectedSlot = suggestedSlots.find((slot) => slot.horaInicio === input.horaInicio);

    if (!selectedSlot) {
      return reply.conflict('El horario elegido ya no está disponible para este profesional.');
    }

    const representativeService = selectedServices[0];
    const note = input.customer.note?.trim() || null;
    const saleObservation = [
      `Reserva pública desde landing ${parsedSlug.data}`,
      note ? `Nota cliente: ${note}` : null,
    ].filter(Boolean).join(' · ');

    const result = await prisma.$transaction(async (tx) => {
      const cliente = await findOrCreateLandingClient(tx, {
        barberiaId: landing.barberiaId,
        sucursalId: selectedBranch.id,
        accountId: landing.barberia.cuenta!.id,
        fullName: input.customer.fullName,
        phone: input.customer.phone,
        email: input.customer.email || null,
        note,
      });

      const turno = await tx.turno.create({
        data: {
          barberiaId: landing.barberiaId,
          sucursalId: selectedBranch.id,
          clienteId: cliente.id,
          barberoId: professional.professionalId,
          servicioId: representativeService.serviceId,
          fecha: new Date(`${input.date}T00:00:00`),
          horaInicio: selectedSlot.horaInicio,
          horaFin: selectedSlot.horaFin,
          estado: 'PENDIENTE',
          estadoAtencion: 'PENDIENTE',
          estadoCobro: 'PENDIENTE',
          precioEstimado: summary.totalEstimatedPrice,
          observaciones: saleObservation || null,
        },
      });

      const venta = await tx.venta.create({
        data: {
          barberiaId: landing.barberiaId,
          sucursalId: selectedBranch.id,
          clienteId: cliente.id,
          turnoId: turno.id,
          barberoId: professional.professionalId,
          fecha: new Date(`${input.date}T00:00:00`),
          estado: 'BORRADOR',
          subtotal: summary.totalEstimatedPrice,
          descuentoTotal: 0,
          total: summary.totalEstimatedPrice,
          saldoPendiente: summary.totalEstimatedPrice,
          observacion: saleObservation || null,
          items: {
            create: selectedServices.map((service) => ({
              tipoItem: 'SERVICIO',
              servicioId: service.serviceId,
              barberoId: professional.professionalId,
              descripcion: service.name,
              cantidad: 1,
              precioUnitario: service.publicPrice,
              descuento: 0,
              subtotal: service.publicPrice,
            })),
          },
        },
        include: { items: true },
      });

      return { cliente, turno, venta };
    });

    return reply.code(201).send({
      customer: {
        id: result.cliente.id,
        fullName: `${result.cliente.nombre} ${result.cliente.apellido}`.trim(),
        phone: result.cliente.telefono,
        email: result.cliente.email,
      },
      professional,
      branch: {
        sucursalId: selectedBranch.id,
        name: selectedBranch.nombre,
      },
      services: selectedServices,
      summary,
      turno: {
        id: result.turno.id,
        date: input.date,
        horaInicio: result.turno.horaInicio,
        horaFin: result.turno.horaFin,
        servicioPrincipalId: representativeService.serviceId,
      },
      sale: {
        id: result.venta.id,
        estado: result.venta.estado,
        total: result.venta.total,
        items: result.venta.items.length,
      },
    });
  });
}