import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { barberoSchema, isValidWhatsappPhone, professionalAvailabilityAssignmentSchema, professionalServiceAssignmentSchema } from '@barberos/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { resolveAccountEntitlements, resolveTenantAccount, sendPlanLimitReached } from '../lib/account';
import { DEFAULT_PUBLIC_BOOKING_AVAILABILITY, resolveProfessionalServiceIds } from '../lib/public-booking';
import { issueUserAccessSetupEmail } from '../lib/user-access-setup';
import { requireAuth } from '../middlewares/auth';
import { requireAnyPermission, requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { barberUploadsRoot, publicUploadPath, removeUpload } from '../lib/uploads';
import { createBarberAccess, getActiveBarberAccessForBarber, revokeBarberAccess } from '../services/barber-access';
import {
  buildBarberInvitationUrl,
  createBarberInvitation,
  deliverBarberInvitation,
  type BarberInvitationDeliveryChannel,
  resendBarberInvitation,
  revokeBarberInvitation,
} from '../services/barber-invitations';

const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const invitationDeliveryChannelSchema = z.enum(['EMAIL', 'WHATSAPP']);
const invitationChannelsSchema = z.array(invitationDeliveryChannelSchema).min(1).max(2)
  .transform((channels) => [...new Set(channels)] as BarberInvitationDeliveryChannel[]);

const createBarberoAccessSchema = z.object({
  sendActivationEmail: z.boolean().optional().default(true),
}).strict();

const createBarberoInvitationSchema = z.object({
  email: z.string().trim().email('Ingresá un email válido.').optional(),
  channels: invitationChannelsSchema.optional(),
}).strict();

const resendBarberoInvitationSchema = z.object({
  email: z.string().trim().email('Ingresá un email válido.').optional(),
  channels: invitationChannelsSchema.optional(),
}).strict();

const revokeBarberoInvitationSchema = z.object({
  reason: z.string().trim().min(1).max(160).optional(),
}).strict();

const revokeBarberoAccessSchema = z.object({
  reason: z.string().trim().min(1).max(160).optional(),
}).strict();

const changeBarberoAccessEmailSchema = z.object({
  email: z.string().trim().email('Ingresá un email válido.'),
  confirmRevokeActiveAccess: z.boolean().optional().default(false),
  channels: invitationChannelsSchema.optional(),
}).strict();

const createBarberoSchema = barberoSchema.extend({
  invitationChannels: invitationChannelsSchema.optional(),
});

const optionalProfileTextSchema = z.string().trim().max(240).optional().or(z.literal('')).nullable();
const optionalProfileUrlSchema = z.string().trim().url().optional().or(z.literal('')).nullable();

const professionalProfileUpdateSchema = z.object({
  nombre: z.string().trim().min(2),
  apellido: z.string().trim().min(2),
  telefono: z.string().trim().refine(isValidWhatsappPhone, 'Ingresá un número de WhatsApp válido.'),
  email: z.string().trim().email().optional().or(z.literal('')).nullable(),
  publicRole: z.string().trim().max(120).optional().or(z.literal('')).nullable(),
  bioShort: optionalProfileTextSchema,
  especialidades: optionalProfileTextSchema,
  instagramUrl: optionalProfileUrlSchema,
  facebookUrl: optionalProfileUrlSchema,
  tiktokUrl: optionalProfileUrlSchema,
}).strict();

function normalizeOptionalString(value?: string | null) {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function resolveInvitationChannels(requested?: BarberInvitationDeliveryChannel[] | null) {
  return requested && requested.length > 0 ? requested : ['EMAIL', 'WHATSAPP'] as BarberInvitationDeliveryChannel[];
}

function serializeProfessionalProfile(input: {
  id: string;
  nombre: string;
  apellido: string;
  telefono: string;
  email: string | null;
  fotoUrl: string | null;
  fotoMimeType: string | null;
  fotoUpdatedAt: Date | null;
  colorCalendario: string;
  porcentajeComision: number;
  publicRole: string | null;
  bioShort: string | null;
  especialidades: string | null;
  instagramUrl: string | null;
  facebookUrl: string | null;
  tiktokUrl: string | null;
  professionalServices: Array<{ serviceId: string }>;
}) {
  return {
    id: input.id,
    nombre: input.nombre,
    apellido: input.apellido,
    telefono: input.telefono,
    email: input.email,
    fotoUrl: input.fotoUrl,
    fotoMimeType: input.fotoMimeType,
    fotoUpdatedAt: input.fotoUpdatedAt?.toISOString() ?? null,
    colorCalendario: input.colorCalendario,
    porcentajeComision: input.porcentajeComision,
    publicRole: input.publicRole,
    bioShort: input.bioShort,
    especialidades: input.especialidades,
    instagramUrl: input.instagramUrl,
    facebookUrl: input.facebookUrl,
    tiktokUrl: input.tiktokUrl,
    serviceIds: input.professionalServices.map((assignment) => assignment.serviceId),
  };
}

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

function parsePublicOpeningHours(publicOpeningHours: unknown) {
  if (!publicOpeningHours || typeof publicOpeningHours !== 'object' || Array.isArray(publicOpeningHours)) {
    return null;
  }

  const schedule = Object.entries(publicOpeningHours as Record<string, unknown>).flatMap(([dayOfWeek, entries]) => {
    if (!Array.isArray(entries)) {
      return [];
    }

    return entries.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') {
        return [];
      }

      const candidate = entry as Record<string, unknown>;
      if (typeof candidate.start !== 'string' || typeof candidate.end !== 'string') {
        return [];
      }

      return [{
        dayOfWeek: Number(dayOfWeek),
        startTime: candidate.start,
        endTime: candidate.end,
      }];
    });
  });

  return schedule.length > 0 ? schedule : null;
}

function isBarberAccessConflictError(error: unknown): error is Error {
  return error instanceof Error && error.name === 'BarberAccessConflictError';
}

function isBarberInvitationError(error: unknown): error is Error {
  return error instanceof Error && error.name.startsWith('BarberInvitation');
}

function isBarberStorageUnavailable(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }

  if (!['P2021', 'P2022'].includes(error.code)) {
    return false;
  }

  const details = `${error.message} ${JSON.stringify(error.meta ?? {})}`;
  return details.includes('Barbero')
    || details.includes('ProfessionalAvailability')
    || details.includes('ProfessionalService')
    || details.includes('BarberAccess')
    || details.includes('BarberInvitation')
    || details.includes('Sucursal')
    || details.includes('publicOpeningHours');
}

const modernBarberListSelect = {
  id: true,
  usuarioId: true,
  nombre: true,
  apellido: true,
  telefono: true,
  email: true,
  fotoUrl: true,
  colorCalendario: true,
  porcentajeComision: true,
  publicRole: true,
  bioShort: true,
  observaciones: true,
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
  barberAccesses: {
    orderBy: [{ createdAt: 'desc' }],
    select: { userId: true, status: true },
  },
  barberInvitations: {
    orderBy: [{ createdAt: 'desc' }],
    select: {
      id: true,
      email: true,
      status: true,
      expiresAt: true,
      lastSentAt: true,
      createdAt: true,
    },
  },
  sucursal: {
    select: {
      publicOpeningHours: true,
    },
  },
} satisfies Prisma.BarberoSelect;

const legacyBarberListSelect = {
  id: true,
  usuarioId: true,
  nombre: true,
  apellido: true,
  telefono: true,
  email: true,
  fotoUrl: true,
  colorCalendario: true,
  porcentajeComision: true,
} satisfies Prisma.BarberoSelect;

function replyBarberInvitationError(reply: any, error: Error) {
  if (error.name === 'BarberInvitationNotFoundError') {
    return reply.notFound(error.message);
  }

  if (error.name === 'BarberInvitationExpiredError' || error.name === 'BarberInvitationInvalidError') {
    return reply.badRequest(error.message);
  }

  return reply.conflict(error.message);
}

function serializeBarberInvitation(input: {
  id: string;
  email: string;
  status: string;
  expiresAt: Date;
  lastSentAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: input.id,
    email: input.email,
    status: input.status,
    expiresAt: input.expiresAt.toISOString(),
    lastSentAt: input.lastSentAt?.toISOString() ?? null,
    createdAt: input.createdAt.toISOString(),
  };
}

function resolveAssociatedUserId(input: {
  legacyUserId?: string | null;
  barberAccesses: Array<{ userId: string; status: string }>;
  latestInvitation?: { status: string } | null;
}) {
  const activeAccess = input.barberAccesses.find((access) => access.status === 'ACTIVE');

  if (activeAccess?.userId) {
    return activeAccess.userId;
  }

  if (input.barberAccesses.length > 0 || input.latestInvitation) {
    return null;
  }

  return input.legacyUserId ?? null;
}

function resolveAccessStatus(input: {
  associatedUserId: string | null;
  latestAccess?: { status: string } | null;
  latestInvitation?: { status: string; expiresAt: Date } | null;
}) {
  if (input.associatedUserId) {
    return 'LINKED';
  }

  if (
    input.latestInvitation?.status === 'PENDING'
    && input.latestInvitation.expiresAt.getTime() > Date.now()
  ) {
    return 'PENDING_INVITATION';
  }

  if (
    input.latestInvitation?.status === 'EXPIRED'
    || (
      input.latestInvitation?.status === 'PENDING'
      && input.latestInvitation.expiresAt.getTime() <= Date.now()
    )
  ) {
    return 'EXPIRED_INVITATION';
  }

  if (input.latestInvitation?.status === 'REVOKED') {
    return 'REVOKED_INVITATION';
  }

  if (input.latestAccess?.status === 'REVOKED') {
    return 'REVOKED_ACCESS';
  }

  return 'NO_ACCESS';
}

function serializeBarberAccessSummary(input: {
  legacyUserId?: string | null;
  barberAccesses: Array<{ userId: string; status: string }>;
  latestAccess?: { status: string } | null;
  latestInvitation?: {
    id: string;
    email: string;
    status: string;
    expiresAt: Date;
    lastSentAt: Date | null;
    createdAt: Date;
  } | null;
}) {
  const usuarioId = resolveAssociatedUserId({
    legacyUserId: input.legacyUserId,
    barberAccesses: input.barberAccesses,
    latestInvitation: input.latestInvitation,
  });
  const pendingInvitation = input.latestInvitation?.status === 'PENDING' && input.latestInvitation.expiresAt.getTime() > Date.now()
    ? serializeBarberInvitation(input.latestInvitation)
    : null;

  return {
    usuarioId,
    accessEmail: input.latestInvitation?.email ?? null,
    accessStatus: resolveAccessStatus({
      associatedUserId: usuarioId,
      latestAccess: input.latestAccess,
      latestInvitation: input.latestInvitation,
    }),
    pendingInvitation,
  };
}

export async function registerBarberoRoutes(app: FastifyInstance) {
  const barberAccess = [requireAuth, requireTenant, requirePermission('barbers')];
  const barberLookupAccess = [requireAuth, requireTenant, requireAnyPermission(['barbers', 'appointments', 'sales'])];
  const barberSelfAccess = [requireAuth, requireTenant];

  async function ensureBarberoAccessUser(db: Prisma.TransactionClient | typeof prisma, input: {
    barberiaId: string;
    email: string;
    nombre: string;
    apellido: string;
    currentUserId?: string | null;
  }) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existingUser = input.currentUserId
      ? await db.usuario.findUnique({
          where: { id: input.currentUserId },
          select: {
            id: true,
            email: true,
            nombre: true,
            platformRole: true,
          },
        })
      : await db.usuario.findFirst({
          where: {
            email: {
              equals: normalizedEmail,
              mode: 'insensitive',
            },
          },
          select: {
            id: true,
            email: true,
            nombre: true,
            platformRole: true,
          },
        });

    if (existingUser?.platformRole === 'SUPERADMIN') {
      throw app.httpErrors.forbidden('Los roles de plataforma sólo pueden ser gestionados por Superadmin.');
    }

    const currentUser = existingUser ?? await db.usuario.create({
      data: {
        nombre: input.nombre,
        apellido: input.apellido,
        email: normalizedEmail,
        passwordHash: await bcrypt.hash(randomUUID(), 10),
        platformRole: 'USER',
      },
      select: {
        id: true,
        email: true,
        nombre: true,
        platformRole: true,
      },
    });

    const existingMembership = await db.usuarioBarberia.findUnique({
      where: {
        usuarioId_barberiaId: {
          usuarioId: currentUser.id,
          barberiaId: input.barberiaId,
        },
      },
      select: {
        id: true,
        rol: true,
        activo: true,
      },
    });

    if (existingMembership && existingMembership.rol !== 'BARBERO') {
      throw app.httpErrors.conflict('El usuario ya pertenece a la barbería activa con otro rol. Corrígelo desde Usuarios.');
    }

    if (!existingMembership) {
      await db.usuarioBarberia.create({
        data: {
          usuarioId: currentUser.id,
          barberiaId: input.barberiaId,
          rol: 'BARBERO',
          activo: true,
        },
      });
    } else if (!existingMembership.activo) {
      await db.usuarioBarberia.update({
        where: { id: existingMembership.id },
        data: { activo: true },
      });
    }

    return currentUser;
  }

  function requireConcreteSucursal(reply: any, sucursalId: string | null) {
    if (sucursalId) {
      return sucursalId;
    }

    reply.badRequest('Debes seleccionar una sucursal concreta para gestionar barberos.');
    return null;
  }

  async function requireSelfProfessionalProfile(request: any, reply: any) {
    if (request.tenant?.role !== 'BARBERO' || !request.tenant?.barberoId) {
      reply.forbidden('Este recurso está disponible sólo para perfiles profesionales vinculados.');
      return null;
    }

    const barbero = await prisma.barbero.findFirst({
      where: {
        id: request.tenant.barberoId,
        barberiaId: request.tenant.barberiaId,
        activo: true,
      },
      include: {
        professionalServices: {
          select: { serviceId: true },
        },
      },
    });

    if (!barbero) {
      reply.notFound('No encontramos un perfil profesional activo para esta barbería.');
      return null;
    }

    return barbero;
  }

  app.get('/me/professional-profile', { preHandler: barberSelfAccess }, async (request, reply) => {
    const barbero = await requireSelfProfessionalProfile(request, reply);
    if (!barbero) {
      return;
    }

    return serializeProfessionalProfile(barbero);
  });

  app.put('/me/professional-profile', { preHandler: barberSelfAccess }, async (request, reply) => {
    const barbero = await requireSelfProfessionalProfile(request, reply);
    if (!barbero) {
      return;
    }

    const input = professionalProfileUpdateSchema.parse(request.body);

    const updated = await prisma.barbero.update({
      where: { id: barbero.id },
      data: {
        nombre: input.nombre.trim(),
        apellido: input.apellido.trim(),
        telefono: input.telefono.trim(),
        email: normalizeOptionalString(input.email),
        publicRole: normalizeOptionalString(input.publicRole),
        bioShort: normalizeOptionalString(input.bioShort),
        especialidades: normalizeOptionalString(input.especialidades),
        instagramUrl: normalizeOptionalString(input.instagramUrl),
        facebookUrl: normalizeOptionalString(input.facebookUrl),
        tiktokUrl: normalizeOptionalString(input.tiktokUrl),
      },
      include: {
        professionalServices: {
          select: { serviceId: true },
        },
      },
    });

    return serializeProfessionalProfile(updated);
  });

  app.post('/me/professional-profile/foto', { preHandler: barberSelfAccess }, async (request, reply) => {
    const barbero = await requireSelfProfessionalProfile(request, reply);
    if (!barbero) {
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

    const buffer = await file.toBuffer();
    const fileName = `${barbero.id}-${Date.now()}-${randomUUID()}.${extension}`;
    const absolutePath = path.join(barberUploadsRoot, fileName);
    const uploadPath = publicUploadPath('barberos', fileName);

    await writeFile(absolutePath, buffer);
    await removeUpload(barbero.fotoUrl);

    const updated = await prisma.barbero.update({
      where: { id: barbero.id },
      data: {
        fotoUrl: uploadPath,
        fotoMimeType: file.mimetype,
        fotoUpdatedAt: new Date(),
      },
      include: {
        professionalServices: {
          select: { serviceId: true },
        },
      },
    });

    return reply.code(201).send(serializeProfessionalProfile(updated));
  });

  app.delete('/me/professional-profile/foto', { preHandler: barberSelfAccess }, async (request, reply) => {
    const barbero = await requireSelfProfessionalProfile(request, reply);
    if (!barbero) {
      return;
    }

    await removeUpload(barbero.fotoUrl);

    const updated = await prisma.barbero.update({
      where: { id: barbero.id },
      data: {
        fotoUrl: null,
        fotoMimeType: null,
        fotoUpdatedAt: new Date(),
      },
      include: {
        professionalServices: {
          select: { serviceId: true },
        },
      },
    });

    return serializeProfessionalProfile(updated);
  });

  app.get('/barberos', { preHandler: barberLookupAccess }, async (request) => {
    const query = request.query as { sucursalId?: string };
    const scopedSucursalId = request.tenant!.role === 'BARBERO'
      ? request.tenant!.sucursalId
      : query.sucursalId?.trim() || request.tenant!.sucursalId;
    const barberWhere = {
      barberiaId: request.tenant!.barberiaId,
      ...(scopedSucursalId ? { sucursalId: scopedSucursalId } : {}),
      activo: true,
      id: request.tenant!.role === 'BARBERO' ? request.tenant!.barberoId ?? '__missing_barbero__' : undefined,
    };

    let barberos: Array<any>;
    let activeServices: Array<{ id: string }>;

    try {
      [barberos, activeServices] = await Promise.all([
        prisma.barbero.findMany({
          where: barberWhere,
          orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
          select: modernBarberListSelect,
        }),
        prisma.servicio.findMany({
          where: {
            barberiaId: request.tenant!.barberiaId,
            activo: true,
          },
          select: { id: true },
        }),
      ]);
    } catch (error) {
      if (!isBarberStorageUnavailable(error)) {
        throw error;
      }

      [barberos, activeServices] = await Promise.all([
        prisma.barbero.findMany({
          where: barberWhere,
          orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
          select: legacyBarberListSelect,
        }),
        prisma.servicio.findMany({
          where: {
            barberiaId: request.tenant!.barberiaId,
            activo: true,
          },
          select: { id: true },
        }).catch(() => []),
      ]);
    }

    const activeServiceIds = activeServices.map((service) => service.id);

    return barberos.map(({ professionalServices, publicAvailability, sucursal, barberAccesses, barberInvitations, ...barbero }) => {
      const accessSummary = serializeBarberAccessSummary({
        legacyUserId: barbero.usuarioId,
        barberAccesses: barberAccesses ?? [],
        latestAccess: barberAccesses?.[0] ?? null,
        latestInvitation: barberInvitations?.[0] ?? null,
      });

      return {
        ...barbero,
        ...accessSummary,
        serviceIds: resolveProfessionalServiceIds(
          (professionalServices ?? []).map((assignment: { serviceId: string }) => assignment.serviceId),
          activeServiceIds,
        ),
        availability: (publicAvailability ?? []).length > 0
          ? publicAvailability
          : parsePublicOpeningHours(sucursal?.publicOpeningHours) ?? Object.entries(DEFAULT_PUBLIC_BOOKING_AVAILABILITY).flatMap(([dayOfWeek, ranges]) =>
              ranges.map((range) => ({
                dayOfWeek: Number(dayOfWeek),
                startTime: range.start,
                endTime: range.end,
              }))),
        publicRole: barbero.publicRole ?? null,
        bioShort: barbero.bioShort ?? null,
        observaciones: barbero.observaciones ?? null,
      };
    });
  });

  app.post('/barberos', { preHandler: barberAccess }, async (request, reply) => {
    const input = createBarberoSchema.parse(request.body);
    const account = await resolveTenantAccount(request);
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    if (account?.plan) {
      const count = await prisma.barbero.count({
        where: account.id ? { cuentaId: account.id, activo: true } : { barberiaId: request.tenant!.barberiaId, activo: true },
      });

      const entitlements = account.id ? await resolveAccountEntitlements(account.id) : null;
      const limit = entitlements?.limits.barbers ?? null;
      if (entitlements && limit !== null && count >= limit) {
        return sendPlanLimitReached(reply, {
          entitlements,
          limitKey: 'barbers',
          currentUsage: count,
          limit,
          message: 'Llegaste al límite de profesionales de tu plan. Mejorá tu plan para agregar más.',
        });
      }
    }

    const normalizedEmail = input.email?.trim().toLowerCase() || null;
    const normalizedAccessEmail = input.accessEmail?.trim().toLowerCase() || normalizedEmail;

    if (input.createUserAccess && !normalizedAccessEmail) {
      return reply.code(422).send({
        error: 'REQUEST_ERROR',
        message: 'Debes indicar un email para invitar al profesional.',
      });
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const barbero = await tx.barbero.create({
          data: {
            usuarioId: null,
            cuentaId: account?.id ?? null,
            barberiaId: request.tenant!.barberiaId,
            sucursalId: activeSucursalId,
            nombre: input.nombre,
            apellido: input.apellido,
            telefono: input.telefono,
            email: normalizedEmail,
            fotoUrl: input.fotoUrl || null,
            fotoMimeType: input.fotoMimeType || null,
            fotoUpdatedAt: input.fotoUrl ? new Date() : null,
            colorCalendario: input.colorCalendario,
            porcentajeComision: input.porcentajeComision,
            publicRole: input.publicRole || null,
            bioShort: input.bioShort || null,
            observaciones: input.observaciones || null,
          },
        });

        let invitationResult: {
          invitation: {
            id: string;
            email: string;
            status: string;
            expiresAt: Date;
            lastSentAt: Date | null;
            createdAt: Date;
          };
          rawToken: string;
        } | null = null;

        if (input.createUserAccess && normalizedAccessEmail) {
          invitationResult = await createBarberInvitation(tx, {
            cuentaId: account?.id ?? null,
            barberiaId: request.tenant!.barberiaId,
            sucursalId: activeSucursalId,
            barberId: barbero.id,
            email: normalizedAccessEmail,
            invitedByUserId: request.authUser!.id,
            actorUserId: request.authUser?.id ?? null,
          });
        }

        return {
          barbero,
          invitationResult,
        };
      });

      const delivery = result.invitationResult && input.sendActivationEmail
        ? await deliverBarberInvitation({
            invitationId: result.invitationResult.invitation.id,
            email: result.invitationResult.invitation.email,
            phone: result.barbero.telefono,
            nombre: `${result.barbero.nombre} ${result.barbero.apellido}`.trim(),
            rawToken: result.invitationResult.rawToken,
            expiresAt: result.invitationResult.invitation.expiresAt,
            requestedChannels: resolveInvitationChannels(input.invitationChannels),
            requestedByUserId: request.authUser?.id ?? null,
            actorUserId: request.authUser?.id ?? null,
            barberoId: result.barbero.id,
            cuentaId: result.barbero.cuentaId ?? null,
            barberiaId: request.tenant!.barberiaId,
            sucursalId: result.barbero.sucursalId,
          })
        : null;

      const accessSummary = serializeBarberAccessSummary({
        legacyUserId: null,
        barberAccesses: [],
        latestAccess: null,
        latestInvitation: result.invitationResult?.invitation ?? null,
      });

      return reply.code(201).send({
        ...result.barbero,
        ...accessSummary,
        invitationCreated: Boolean(result.invitationResult),
        invitation: result.invitationResult ? serializeBarberInvitation(result.invitationResult.invitation) : null,
        invitationDelivery: delivery,
      });
    } catch (error) {
      if (isBarberInvitationError(error)) {
        return replyBarberInvitationError(reply, error);
      }

      if (isBarberAccessConflictError(error)) {
        return reply.conflict(error.message);
      }

      throw error;
    }
  });

  app.post('/barberos/:id/access', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = createBarberoAccessSchema.parse(request.body);
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    const barbero = await prisma.barbero.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
        activo: true,
      },
      select: {
        id: true,
        cuentaId: true,
        sucursalId: true,
        nombre: true,
        apellido: true,
        email: true,
        barberAccesses: {
          where: { status: 'ACTIVE' },
          orderBy: [{ activatedAt: 'asc' }, { createdAt: 'asc' }],
          select: { userId: true },
        },
      },
    });

    if (!barbero) {
      return reply.notFound('Barbero no encontrado');
    }

    if (!barbero.email?.trim()) {
      return reply.code(422).send({
        error: 'REQUEST_ERROR',
        message: 'Debes indicar un email para crear acceso al barbero.',
      });
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const currentLinkedUserId = barbero.barberAccesses[0]?.userId ?? null;

        const accessUser = await ensureBarberoAccessUser(tx, {
          barberiaId: request.tenant!.barberiaId,
          email: barbero.email!,
          nombre: barbero.nombre,
          apellido: barbero.apellido,
          currentUserId: currentLinkedUserId,
        });

        await createBarberAccess(tx, {
          cuentaId: barbero.cuentaId ?? null,
          barberiaId: request.tenant!.barberiaId,
          sucursalId: barbero.sucursalId ?? activeSucursalId,
          barberId: barbero.id,
          userId: accessUser.id,
          source: 'MANUAL_LINK',
          linkedByUserId: request.authUser?.id ?? null,
          actorUserId: request.authUser?.id ?? null,
        });

        return {
          accessUser,
          accessCreated: barbero.barberAccesses[0]?.userId !== accessUser.id,
        };
      });

      if (input.sendActivationEmail) {
        await issueUserAccessSetupEmail({
          userId: result.accessUser.id,
          email: result.accessUser.email,
          nombre: result.accessUser.nombre,
          reason: 'activation',
        });
      }

      return {
        ok: true,
        userId: result.accessUser.id,
        accessCreated: result.accessCreated,
        activationEmailSent: input.sendActivationEmail,
      };
    } catch (error) {
      if (isBarberAccessConflictError(error)) {
        return reply.conflict(error.message);
      }

      throw error;
    }
  });

  app.post('/barberos/:id/access/revoke', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = revokeBarberoAccessSchema.parse(request.body ?? {});
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    const barbero = await prisma.barbero.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
        activo: true,
      },
      select: { id: true },
    });

    if (!barbero) {
      return reply.notFound('Barbero no encontrado');
    }

    const activeAccess = await getActiveBarberAccessForBarber(prisma, {
      barberId: barbero.id,
    });

    if (!activeAccess) {
      return reply.conflict('El profesional no tiene un acceso activo para revocar.');
    }

    const revoked = await prisma.$transaction((tx) => revokeBarberAccess(tx, {
      accessId: activeAccess.id,
      actorUserId: request.authUser?.id ?? null,
      revokeReason: input.reason ?? 'BARBER_ROUTE_ACCESS_REVOKED',
    }));

    return {
      ok: true,
      revokedAccessId: revoked.id,
      userId: revoked.userId,
    };
  });

  app.post('/barberos/:id/access/change-email', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = changeBarberoAccessEmailSchema.parse(request.body ?? {});
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    const barbero = await prisma.barbero.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
        activo: true,
      },
      select: {
        id: true,
        cuentaId: true,
        sucursalId: true,
        nombre: true,
        apellido: true,
        telefono: true,
      },
    });

    if (!barbero) {
      return reply.notFound('Barbero no encontrado');
    }

    const activeAccess = await getActiveBarberAccessForBarber(prisma, {
      barberId: barbero.id,
    });

    if (activeAccess && !input.confirmRevokeActiveAccess) {
      return reply.code(409).send({
        error: 'REQUEST_ERROR',
        message: 'Esto revocará el acceso actual y enviará una nueva invitación al nuevo correo. El usuario anterior no será eliminado.',
        requiresConfirmation: true,
      });
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        if (activeAccess) {
          await revokeBarberAccess(tx, {
            accessId: activeAccess.id,
            actorUserId: request.authUser?.id ?? null,
            revokeReason: 'ACCESS_EMAIL_CHANGED',
          });
        }

        const latestInvitation = await tx.barberInvitation.findFirst({
          where: { barberId: barbero.id },
          orderBy: [{ createdAt: 'desc' }],
          select: { id: true },
        });

        const invitationResult = latestInvitation
          ? await resendBarberInvitation(tx, {
              barberId: barbero.id,
              actorUserId: request.authUser!.id,
              email: input.email,
            })
          : await createBarberInvitation(tx, {
              cuentaId: barbero.cuentaId ?? null,
              barberiaId: request.tenant!.barberiaId,
              sucursalId: barbero.sucursalId ?? activeSucursalId,
              barberId: barbero.id,
              email: input.email,
              invitedByUserId: request.authUser!.id,
              actorUserId: request.authUser?.id ?? null,
            });

        await tx.technicalAuditLog.create({
          data: {
            actorUserId: request.authUser?.id ?? null,
            action: 'PROFESSIONAL_ACCESS_EMAIL_CHANGED',
            entityType: 'PROFESSIONAL_ACCESS',
            entityId: barbero.id,
            metadataJson: {
              barberId: barbero.id,
              barberiaId: request.tenant!.barberiaId,
              cuentaId: barbero.cuentaId ?? null,
              newEmail: input.email.trim().toLowerCase(),
              revokedActiveAccessId: activeAccess?.id ?? null,
            },
          },
        });

        return invitationResult;
      });

      const delivery = await deliverBarberInvitation({
        invitationId: result.invitation.id,
        email: result.invitation.email,
        phone: barbero.telefono,
        nombre: `${barbero.nombre} ${barbero.apellido}`.trim(),
        rawToken: result.rawToken,
        expiresAt: result.invitation.expiresAt,
        requestedChannels: resolveInvitationChannels(input.channels),
        requestedByUserId: request.authUser?.id ?? null,
        actorUserId: request.authUser?.id ?? null,
        barberoId: barbero.id,
        cuentaId: barbero.cuentaId ?? null,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: barbero.sucursalId ?? activeSucursalId,
      });

      return reply.code(200).send({
        ok: true,
        accessStatus: 'PENDING_INVITATION',
        invitation: serializeBarberInvitation(result.invitation),
        invitationDelivery: delivery,
      });
    } catch (error) {
      if (isBarberInvitationError(error)) {
        return replyBarberInvitationError(reply, error);
      }

      if (isBarberAccessConflictError(error)) {
        return reply.conflict(error.message);
      }

      throw error;
    }
  });

  app.post('/barberos/:id/invitations', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = createBarberoInvitationSchema.parse(request.body ?? {});
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    const barbero = await prisma.barbero.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
        activo: true,
      },
      select: {
        id: true,
        cuentaId: true,
        sucursalId: true,
        nombre: true,
        apellido: true,
        email: true,
        telefono: true,
      },
    });

    if (!barbero) {
      return reply.notFound('Barbero no encontrado');
    }

    const invitationEmail = input.email?.trim() || barbero.email?.trim() || null;

    if (!invitationEmail) {
      return reply.code(422).send({
        error: 'REQUEST_ERROR',
        message: 'Debes indicar un email para invitar al profesional.',
      });
    }

    try {
      const result = await prisma.$transaction((tx) => createBarberInvitation(tx, {
        cuentaId: barbero.cuentaId,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: barbero.sucursalId,
        barberId: barbero.id,
        email: invitationEmail,
        invitedByUserId: request.authUser!.id,
        actorUserId: request.authUser!.id,
      }));

      const delivery = await deliverBarberInvitation({
        invitationId: result.invitation.id,
        email: result.invitation.email,
        phone: barbero.telefono,
        nombre: `${barbero.nombre} ${barbero.apellido}`.trim(),
        rawToken: result.rawToken,
        expiresAt: result.invitation.expiresAt,
        requestedChannels: resolveInvitationChannels(input.channels),
        requestedByUserId: request.authUser?.id ?? null,
        actorUserId: request.authUser?.id ?? null,
        barberoId: barbero.id,
        cuentaId: barbero.cuentaId,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: barbero.sucursalId,
      });

      return reply.code(201).send({
        invitation: serializeBarberInvitation(result.invitation),
        delivery,
        invitationUrl: buildBarberInvitationUrl(result.rawToken),
      });
    } catch (error) {
      if (isBarberInvitationError(error)) {
        return replyBarberInvitationError(reply, error);
      }

      throw error;
    }
  });

  app.post('/barberos/:id/invitations/resend', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = resendBarberoInvitationSchema.parse(request.body ?? {});
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    const barbero = await prisma.barbero.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
        activo: true,
      },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        email: true,
        cuentaId: true,
        sucursalId: true,
        telefono: true,
      },
    });

    if (!barbero) {
      return reply.notFound('Barbero no encontrado');
    }

    try {
      const result = await prisma.$transaction((tx) => resendBarberInvitation(tx, {
        barberId: barbero.id,
        actorUserId: request.authUser!.id,
        email: input.email?.trim() || barbero.email?.trim() || undefined,
      }));

      const delivery = await deliverBarberInvitation({
        invitationId: result.invitation.id,
        email: result.invitation.email,
        phone: barbero.telefono,
        nombre: `${barbero.nombre} ${barbero.apellido}`.trim(),
        rawToken: result.rawToken,
        expiresAt: result.invitation.expiresAt,
        requestedChannels: resolveInvitationChannels(input.channels),
        requestedByUserId: request.authUser?.id ?? null,
        actorUserId: request.authUser?.id ?? null,
        barberoId: barbero.id,
        cuentaId: barbero.cuentaId,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: barbero.sucursalId ?? activeSucursalId,
      });

      return {
        invitation: serializeBarberInvitation(result.invitation),
        delivery,
        invitationUrl: buildBarberInvitationUrl(result.rawToken),
      };
    } catch (error) {
      if (isBarberInvitationError(error)) {
        return replyBarberInvitationError(reply, error);
      }

      throw error;
    }
  });

  app.post('/barberos/:id/invitations/revoke', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = revokeBarberoInvitationSchema.parse(request.body ?? {});
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    const barbero = await prisma.barbero.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
        activo: true,
      },
      select: { id: true },
    });

    if (!barbero) {
      return reply.notFound('Barbero no encontrado');
    }

    try {
      const invitation = await prisma.$transaction((tx) => revokeBarberInvitation(tx, {
        barberId: barbero.id,
        actorUserId: request.authUser!.id,
        revokeReason: input.reason ?? null,
      }));

      return {
        ok: true,
        invitation: serializeBarberInvitation(invitation),
      };
    } catch (error) {
      if (isBarberInvitationError(error)) {
        return replyBarberInvitationError(reply, error);
      }

      throw error;
    }
  });

  app.get('/barberos/:id', { preHandler: barberLookupAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const barbero = await prisma.barbero.findFirst({
      where: {
        id: params.id,
        barberiaId: request.tenant!.barberiaId,
        ...(request.tenant!.sucursalId ? { sucursalId: request.tenant!.sucursalId } : {}),
        ...(request.tenant!.role === 'BARBERO' ? { id: request.tenant!.barberoId ?? '__missing_barbero__' } : {}),
      },
      include: {
        turnos: true,
        ventas: true,
        barberAccesses: {
          orderBy: [{ createdAt: 'desc' }],
          select: { userId: true, status: true },
        },
        barberInvitations: {
          orderBy: [{ createdAt: 'desc' }],
          select: {
            id: true,
            email: true,
            status: true,
            expiresAt: true,
            lastSentAt: true,
            createdAt: true,
          },
        },
      },
    });
    if (!barbero) return reply.notFound('Barbero no encontrado');

    const { barberAccesses, barberInvitations, ...rest } = barbero;
    const accessSummary = serializeBarberAccessSummary({
      legacyUserId: rest.usuarioId,
      barberAccesses,
      latestAccess: barberAccesses[0] ?? null,
      latestInvitation: barberInvitations[0] ?? null,
    });

    return {
      ...rest,
      ...accessSummary,
    };
  });

  app.put('/barberos/:id', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = barberoSchema.parse(request.body);
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }
    const existing = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: activeSucursalId },
      select: { id: true },
    });

    if (!existing) {
      return reply.notFound('Barbero no encontrado');
    }

    await prisma.barbero.update({
      where: { id: existing.id },
      data: {
        nombre: input.nombre,
        apellido: input.apellido,
        telefono: input.telefono,
        email: input.email || null,
        colorCalendario: input.colorCalendario,
        porcentajeComision: input.porcentajeComision,
        publicRole: input.publicRole || null,
        bioShort: input.bioShort || null,
        observaciones: input.observaciones || null,
      },
    });

    return { ok: true };
  });

  app.put('/barberos/:id/services', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id?: string };
    const input = professionalServiceAssignmentSchema.parse({
      ...(request.body as object ?? {}),
      professionalId: params.id,
    });
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    const professional = await prisma.barbero.findFirst({
      where: {
        id: input.professionalId,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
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

  app.put('/barberos/:id/availability', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id?: string };
    const input = professionalAvailabilityAssignmentSchema.parse({
      ...(request.body as object ?? {}),
      professionalId: params.id,
    });
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }

    const professional = await prisma.barbero.findFirst({
      where: {
        id: input.professionalId,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: activeSucursalId,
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

  app.post('/barberos/:id/foto', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }
    const barbero = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: activeSucursalId, activo: true },
    });

    if (!barbero) {
      return reply.notFound('Barbero no encontrado');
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

    const buffer = await file.toBuffer();
    const fileName = `${params.id}-${Date.now()}-${randomUUID()}.${extension}`;
    const absolutePath = path.join(barberUploadsRoot, fileName);
    const uploadPath = publicUploadPath('barberos', fileName);

    await writeFile(absolutePath, buffer);
    await removeUpload(barbero.fotoUrl);

    const updated = await prisma.barbero.update({
      where: { id: barbero.id },
      data: {
        fotoUrl: uploadPath,
        fotoMimeType: file.mimetype,
        fotoUpdatedAt: new Date(),
      },
    });

    return reply.code(201).send(updated);
  });

  app.delete('/barberos/:id/foto', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }
    const barbero = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: activeSucursalId },
    });

    if (!barbero) {
      return reply.notFound('Barbero no encontrado');
    }

    await removeUpload(barbero.fotoUrl);

    const updated = await prisma.barbero.update({
      where: { id: barbero.id },
      data: {
        fotoUrl: null,
        fotoMimeType: null,
        fotoUpdatedAt: new Date(),
      },
    });

    return updated;
  });

  app.delete('/barberos/:id', { preHandler: barberAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const activeSucursalId = requireConcreteSucursal(reply, request.tenant!.sucursalId);

    if (!activeSucursalId) {
      return;
    }
    const existing = await prisma.barbero.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: activeSucursalId },
      select: { fotoUrl: true },
    });
    const result = await prisma.barbero.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId, sucursalId: activeSucursalId },
      data: { activo: false },
    });
    if (!result.count) return reply.notFound('Barbero no encontrado');
    await removeUpload(existing?.fotoUrl);
    return { ok: true };
  });
}
