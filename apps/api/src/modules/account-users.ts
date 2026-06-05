import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { FastifyInstance, FastifyRequest } from 'fastify';
import { Prisma, UserRole } from '@prisma/client';
import { userRoleSchema } from '@barberos/shared';
import { z } from 'zod';
import { resolveAccountEntitlements, resolveTenantAccount, sendPlanLimitReached } from '../lib/account';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireTenant } from '../middlewares/tenant';
import {
  createBarberAccess,
  getActiveBarberAccessForBarber,
  getActiveBarberAccessForUserInBarbershop,
  revokeBarberAccess,
} from '../services/barber-access';

const createAccountUserSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio.').optional(),
  nombre: z.string().trim().min(1, 'El nombre es obligatorio.').optional(),
  apellido: z.string().trim().optional(),
  email: z.string().trim().email('Ingresá un email válido.'),
  role: userRoleSchema.optional(),
  rol: userRoleSchema.optional(),
}).strict().superRefine((value, context) => {
  if (!value.name && !value.nombre) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['name'], message: 'El nombre es obligatorio.' });
  }

  if (!value.role && !value.rol) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['role'], message: 'El rol seleccionado no es válido.' });
  }
}).transform((value) => ({
  name: (value.name ?? value.nombre ?? '').trim(),
  apellido: value.apellido?.trim() ?? '',
  email: value.email,
  role: value.role ?? value.rol ?? 'ADMIN',
}));

const updateAccountUserSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio.').optional(),
  nombre: z.string().trim().min(1, 'El nombre es obligatorio.').optional(),
  apellido: z.string().trim().optional(),
  email: z.string().trim().email('Ingresá un email válido.').optional(),
}).strict().refine((value) => value.name !== undefined || value.nombre !== undefined || value.apellido !== undefined || value.email !== undefined, {
  message: 'Debes enviar al menos un campo para actualizar.',
}).transform((value) => ({
  name: (value.name ?? value.nombre ?? '').trim(),
  apellido: value.apellido,
  email: value.email?.trim().toLowerCase(),
}));

const updateAccountUserRoleSchema = z.object({
  role: userRoleSchema.optional(),
  rol: userRoleSchema.optional(),
}).strict().superRefine((value, context) => {
  if (!value.role && !value.rol) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['role'], message: 'El rol seleccionado no es válido.' });
  }
}).transform((value) => ({
  role: value.role ?? value.rol ?? 'ADMIN',
}));

const updateAccountUserStatusSchema = z.object({
  active: z.boolean().optional(),
  activo: z.boolean().optional(),
}).strict().superRefine((value, context) => {
  if (value.active === undefined && value.activo === undefined) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['active'], message: 'Debes indicar el estado activo.' });
  }
}).transform((value) => ({
  active: value.active ?? value.activo ?? true,
}));

const linkAccountUserBarberSchema = z.object({
  barberId: z.string().cuid('Seleccioná un barbero válido.'),
}).strict();

type AccountUserMembershipRecord = Prisma.UsuarioBarberiaGetPayload<{
  include: {
    usuario: {
      select: {
        id: true;
        nombre: true;
        apellido: true;
        email: true;
        activo: true;
        platformRole: true;
        emailVerifiedAt: true;
        emailVerificationSentAt: true;
        createdAt: true;
        updatedAt: true;
        trustedDevices: {
          select: {
            lastUsedAt: true;
            createdAt: true;
          };
        };
      };
    };
  };
}>;

function requireOwnerOrAdmin(request: FastifyRequest) {
  if (!request.tenant || (request.tenant.role !== 'OWNER' && request.tenant.role !== 'ADMIN')) {
    throw new Error('FORBIDDEN_ACCOUNT_USER_MANAGEMENT');
  }
}

function splitFullName(name: string) {
  const normalized = name.trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return { nombre: '', apellido: '' };
  }

  const parts = normalized.split(' ');
  if (parts.length === 1) {
    return { nombre: parts[0], apellido: '' };
  }

  return {
    nombre: parts.slice(0, -1).join(' '),
    apellido: parts.at(-1) ?? '',
  };
}

function resolveUserNames(input: { name: string; apellido?: string | null }) {
  const explicitLastName = input.apellido?.trim() ?? '';
  if (explicitLastName) {
    return {
      nombre: input.name.trim(),
      apellido: explicitLastName,
    };
  }

  return splitFullName(input.name);
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function serializeBarberProfile(barber: { id: string; nombre: string; apellido: string } | null) {
  if (!barber) {
    return null;
  }

  return {
    id: barber.id,
    name: `${barber.nombre} ${barber.apellido}`.trim(),
  };
}

function serializeInvitation(input: {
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

function resolveProfessionalAccessStatus(input: {
  hasLinkedProfile: boolean;
  latestAccessStatus?: string | null;
  latestInvitationStatus?: string | null;
  latestInvitationExpiresAt?: Date | null;
}) {
  if (input.hasLinkedProfile) {
    return 'LINKED';
  }

  if (
    input.latestInvitationStatus === 'PENDING'
    && input.latestInvitationExpiresAt
    && input.latestInvitationExpiresAt.getTime() > Date.now()
  ) {
    return 'PENDING_INVITATION';
  }

  if (
    input.latestInvitationStatus === 'EXPIRED'
    || (
      input.latestInvitationStatus === 'PENDING'
      && input.latestInvitationExpiresAt
      && input.latestInvitationExpiresAt.getTime() <= Date.now()
    )
  ) {
    return 'EXPIRED_INVITATION';
  }

  if (input.latestInvitationStatus === 'REVOKED') {
    return 'REVOKED_INVITATION';
  }

  if (input.latestAccessStatus === 'REVOKED') {
    return 'REVOKED_ACCESS';
  }

  return 'NO_ACCESS';
}

type AccountUserProfessionalSummary = {
  barberProfile: { id: string; nombre: string; apellido: string } | null;
  accessStatus: 'NO_ACCESS' | 'PENDING_INVITATION' | 'EXPIRED_INVITATION' | 'REVOKED_INVITATION' | 'LINKED' | 'REVOKED_ACCESS';
  pendingInvitation: ReturnType<typeof serializeInvitation> | null;
  invitationEmail: string | null;
};

function getRequestIp(request: FastifyRequest) {
  const forwardedFor = request.headers['x-forwarded-for'];
  if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
    return forwardedFor.split(',')[0]?.trim() ?? request.ip;
  }

  return request.ip;
}

function serializeAccountUser(
  membership: AccountUserMembershipRecord,
  professionalSummary: AccountUserProfessionalSummary | null,
) {
  const lastDevice = membership.usuario.trustedDevices[0] ?? null;
  const lastLoginAt = lastDevice?.lastUsedAt ?? null;
  const name = `${membership.usuario.nombre} ${membership.usuario.apellido}`.trim();
  const barberProfile = professionalSummary?.barberProfile ?? null;

  return {
    id: membership.id,
    userId: membership.usuario.id,
    name,
    nombre: membership.usuario.nombre,
    apellido: membership.usuario.apellido,
    email: membership.usuario.email,
    role: membership.rol,
    rol: membership.rol,
    active: membership.activo,
    activo: membership.activo,
    usuarioActivo: membership.usuario.activo,
    platformRole: membership.usuario.platformRole,
    createdAt: membership.createdAt.toISOString(),
    updatedAt: membership.updatedAt.toISOString(),
    lastLoginAt: lastLoginAt ? lastLoginAt.toISOString() : null,
    barberProfile: serializeBarberProfile(barberProfile),
    emailVerified: Boolean(membership.usuario.emailVerifiedAt),
    emailVerifiedAt: membership.usuario.emailVerifiedAt?.toISOString() ?? null,
    emailVerificationSentAt: membership.usuario.emailVerificationSentAt?.toISOString() ?? null,
    userCreatedAt: membership.usuario.createdAt.toISOString(),
    userUpdatedAt: membership.usuario.updatedAt.toISOString(),
    lastAccessAt: lastLoginAt ? lastLoginAt.toISOString() : null,
    professionalAccess: professionalSummary
      ? {
          ...professionalSummary,
          barberProfile: serializeBarberProfile(professionalSummary.barberProfile),
        }
      : null,
  };
}

async function loadLinkedBarberByUserId(barberiaId: string, userId: string) {
  const activeAccess = await prisma.barberAccess.findFirst({
    where: {
      barberiaId,
      userId,
      status: 'ACTIVE',
      barber: { activo: true },
    },
    orderBy: [
      { activatedAt: 'asc' },
      { createdAt: 'asc' },
    ],
    select: {
      barber: {
        select: {
          id: true,
          nombre: true,
          apellido: true,
        },
      },
    },
  });

  if (activeAccess?.barber) {
    return activeAccess.barber;
  }

  return null;
}

async function loadProfessionalSummaryByUser(barberiaId: string, input: { userId: string; email: string }) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const activeAccess = await prisma.barberAccess.findFirst({
    where: {
      barberiaId,
      userId: input.userId,
      status: 'ACTIVE',
      barber: { activo: true },
    },
    orderBy: [
      { activatedAt: 'asc' },
      { createdAt: 'asc' },
    ],
    select: {
      status: true,
      barber: {
        select: { id: true, nombre: true, apellido: true },
      },
    },
  });

  if (activeAccess?.barber) {
    return {
      barberProfile: activeAccess.barber,
      accessStatus: 'LINKED',
      pendingInvitation: null,
      invitationEmail: normalizedEmail,
    } satisfies AccountUserProfessionalSummary;
  }

  const [latestAccess, latestInvitation] = await Promise.all([
    prisma.barberAccess.findFirst({
      where: {
        barberiaId,
        userId: input.userId,
        barber: { activo: true },
      },
      orderBy: [
        { activatedAt: 'desc' },
        { createdAt: 'desc' },
      ],
      select: {
        status: true,
        barber: {
          select: { id: true, nombre: true, apellido: true },
        },
      },
    }),
    prisma.barberInvitation.findFirst({
      where: {
        barberiaId,
        email: {
          equals: normalizedEmail,
          mode: 'insensitive',
        },
        barber: { activo: true },
      },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        email: true,
        status: true,
        expiresAt: true,
        lastSentAt: true,
        createdAt: true,
        barber: {
          select: { id: true, nombre: true, apellido: true },
        },
      },
    }),
  ]);

  if (!latestAccess && !latestInvitation) {
    return null;
  }

  const barberProfile = latestAccess?.barber ?? latestInvitation?.barber ?? null;
  if (!barberProfile) {
    return null;
  }

  const accessStatus = resolveProfessionalAccessStatus({
    hasLinkedProfile: false,
    latestAccessStatus: latestAccess?.status ?? null,
    latestInvitationStatus: latestInvitation?.status ?? null,
    latestInvitationExpiresAt: latestInvitation?.expiresAt ?? null,
  });

  const visibleBarberProfile = accessStatus === 'REVOKED_ACCESS'
    ? null
    : barberProfile;

  return {
    barberProfile: visibleBarberProfile,
    accessStatus,
    pendingInvitation: accessStatus === 'PENDING_INVITATION' && latestInvitation
      ? serializeInvitation(latestInvitation)
      : null,
    invitationEmail: latestInvitation?.email ?? normalizedEmail,
  } satisfies AccountUserProfessionalSummary;
}

async function loadLinkedBarberProfilesByUserIds(barberiaId: string, userIds: string[]) {
  if (userIds.length === 0) {
    return new Map<string, { id: string; nombre: string; apellido: string }>();
  }

  const byUserId = new Map<string, { id: string; nombre: string; apellido: string }>();

  const activeAccesses = await prisma.barberAccess.findMany({
    where: {
      barberiaId,
      userId: { in: userIds },
      status: 'ACTIVE',
      barber: { activo: true },
    },
    orderBy: [
      { activatedAt: 'asc' },
      { createdAt: 'asc' },
    ],
    select: {
      userId: true,
      barber: {
        select: {
          id: true,
          nombre: true,
          apellido: true,
        },
      },
    },
  });

  for (const access of activeAccesses) {
    if (byUserId.has(access.userId)) {
      continue;
    }

    byUserId.set(access.userId, {
      id: access.barber.id,
      nombre: access.barber.nombre,
      apellido: access.barber.apellido,
    });
  }

  return byUserId;
}

async function loadProfessionalSummariesForMemberships(memberships: AccountUserMembershipRecord[]) {
  const summaries = await Promise.all(memberships.map(async (membership) => ([
    membership.usuarioId,
    await loadProfessionalSummaryByUser(membership.barberiaId, {
      userId: membership.usuarioId,
      email: membership.usuario.email,
    }),
  ] as const)));

  return new Map(summaries);
}

async function loadLinkedUserIdForBarber(input: {
  barberId: string;
}) {
  const activeAccess = await getActiveBarberAccessForBarber(prisma, {
    barberId: input.barberId,
  });

  if (activeAccess?.userId) {
    return activeAccess.userId;
  }

  return null;
}

async function getScopedBarberOrThrow(app: FastifyInstance, params: { barberiaId: string; barberId: string }) {
  const barber = await prisma.barbero.findFirst({
    where: {
      id: params.barberId,
      barberiaId: params.barberiaId,
      activo: true,
    },
    select: {
      id: true,
      cuentaId: true,
      sucursalId: true,
      email: true,
      nombre: true,
      apellido: true,
    },
  });

  if (!barber) {
    throw app.httpErrors.notFound('Barbero no encontrado en la barbería activa.');
  }

  return barber;
}

async function recordAccountUserAudit(request: FastifyRequest, input: {
  action: string;
  entityId?: string | null;
  metadataJson?: Prisma.InputJsonValue | null;
}) {
  if (!request.authUser?.id) {
    return;
  }

  await prisma.technicalAuditLog.create({
    data: {
      actorUserId: request.authUser.id,
      action: input.action,
      entityType: 'ACCOUNT_USER_MEMBERSHIP',
      entityId: input.entityId ?? null,
      ip: getRequestIp(request),
      userAgent: request.headers['user-agent'] ?? null,
      metadataJson: input.metadataJson ?? Prisma.JsonNull,
    },
  });
}

async function getScopedMembershipOrThrow(app: FastifyInstance, params: { barberiaId: string; membershipId: string }) {
  const membership = await prisma.usuarioBarberia.findFirst({
    where: {
      id: params.membershipId,
      barberiaId: params.barberiaId,
    },
    include: {
      usuario: {
        select: {
          id: true,
          nombre: true,
          apellido: true,
          email: true,
          activo: true,
          platformRole: true,
          emailVerifiedAt: true,
          emailVerificationSentAt: true,
          createdAt: true,
          updatedAt: true,
          trustedDevices: {
            where: { revokedAt: null },
            orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
            take: 1,
            select: {
              lastUsedAt: true,
              createdAt: true,
            },
          },
        },
      },
    },
  });

  if (!membership) {
    throw app.httpErrors.forbidden('No podés administrar usuarios de otra cuenta.');
  }

  return membership;
}

async function ensureOwnerInvariant(app: FastifyInstance, params: {
  barberiaId: string;
  currentRole: UserRole;
  currentActive: boolean;
  nextRole?: UserRole;
  nextActive?: boolean;
}) {
  const effectiveNextRole = params.nextRole ?? params.currentRole;
  const effectiveNextActive = params.nextActive ?? params.currentActive;

  const demotingOrDisablingOwner = params.currentRole === 'OWNER'
    && params.currentActive
    && (effectiveNextRole !== 'OWNER' || !effectiveNextActive);

  if (!demotingOrDisablingOwner) {
    return;
  }

  const activeOwners = await prisma.usuarioBarberia.count({
    where: {
      barberiaId: params.barberiaId,
      rol: 'OWNER',
      activo: true,
    },
  });

  if (activeOwners <= 1) {
    if (effectiveNextRole !== 'OWNER') {
      throw app.httpErrors.conflict('No se puede dejar la cuenta sin Owner activo.');
    }

    throw app.httpErrors.conflict('No se puede desactivar el último Owner activo de la cuenta.');
  }
}

function ensureRoleAssignmentAllowed(app: FastifyInstance, actorRole: UserRole, targetRole: UserRole) {
  if (targetRole === 'OWNER' && actorRole !== 'OWNER') {
    throw app.httpErrors.forbidden('Sólo un Owner puede asignar el rol Owner.');
  }
}

function ensureTargetCanBeManaged(app: FastifyInstance, actorRole: UserRole, targetPlatformRole: 'USER' | 'SUPERADMIN', targetCurrentRole: UserRole) {
  if (targetPlatformRole === 'SUPERADMIN') {
    throw app.httpErrors.forbidden('Los roles de plataforma sólo pueden ser gestionados por Superadmin.');
  }

  if (targetCurrentRole === 'OWNER' && actorRole !== 'OWNER') {
    throw app.httpErrors.forbidden('No tenés permisos para administrar usuarios.');
  }
}

export async function registerAccountUserRoutes(app: FastifyInstance) {
  const managementAccess = [requireAuth, requireTenant, async (request: FastifyRequest, reply: any) => {
    try {
      requireOwnerOrAdmin(request);
    } catch (error) {
      if (error instanceof Error && error.message === 'FORBIDDEN_ACCOUNT_USER_MANAGEMENT') {
        return reply.forbidden('No tenés permisos para administrar usuarios.');
      }
      throw error;
    }
  }];

  app.get('/account/users', { preHandler: managementAccess }, async (request) => {
    const memberships = await prisma.usuarioBarberia.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
      },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            email: true,
            activo: true,
            platformRole: true,
            emailVerifiedAt: true,
            emailVerificationSentAt: true,
            createdAt: true,
            updatedAt: true,
            trustedDevices: {
              where: { revokedAt: null },
              orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
              take: 1,
              select: {
                lastUsedAt: true,
                createdAt: true,
              },
            },
          },
        },
      },
      orderBy: [
        { activo: 'desc' },
        { createdAt: 'asc' },
      ],
    });

    const professionalSummaries = await loadProfessionalSummariesForMemberships(memberships);

    return {
      items: memberships.map((membership) => serializeAccountUser(membership, professionalSummaries.get(membership.usuarioId) ?? null)),
    };
  });

  app.get('/account/users/:id', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: params.id,
    });

    const professionalSummary = await loadProfessionalSummaryByUser(request.tenant!.barberiaId, {
      userId: membership.usuarioId,
      email: membership.usuario.email,
    });

    return serializeAccountUser(membership, professionalSummary);
  });

  app.post('/account/users', { preHandler: managementAccess }, async (request, reply) => {
    const input = createAccountUserSchema.parse(request.body);
    const actorRole = request.tenant!.role;
    ensureRoleAssignmentAllowed(app, actorRole, input.role);
    const account = await resolveTenantAccount(request);

    const normalizedEmail = normalizeEmail(input.email);
    const existingUser = await prisma.usuario.findFirst({
      where: {
        email: {
          equals: normalizedEmail,
          mode: 'insensitive',
        },
      },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        email: true,
        activo: true,
        platformRole: true,
      },
    });

    if (existingUser?.platformRole === 'SUPERADMIN') {
      return reply.forbidden('Los roles de plataforma sólo pueden ser gestionados por Superadmin.');
    }

    if (account?.plan && account.id) {
      const existingAccountMembership = existingUser
        ? await prisma.usuarioBarberia.findFirst({
            where: {
              usuarioId: existingUser.id,
              barberia: {
                cuentaId: account.id,
              },
            },
            select: { id: true },
          })
        : null;

      if (!existingAccountMembership) {
        const entitlements = await resolveAccountEntitlements(account.id);
        const userLimit = entitlements?.limits.users ?? null;
        if (userLimit !== null) {
          const memberships = await prisma.usuarioBarberia.findMany({
            where: {
              activo: true,
              barberia: {
                cuentaId: account.id,
              },
              usuario: {
                activo: true,
                platformRole: 'USER',
              },
            },
            distinct: ['usuarioId'],
            select: { usuarioId: true },
          });

          if (entitlements && memberships.length >= userLimit) {
            return sendPlanLimitReached(reply, {
              entitlements,
              limitKey: 'users',
              currentUsage: memberships.length,
              limit: userLimit,
              message: 'Tu plan actual alcanzó el límite de usuarios habilitados.',
            });
          }
        }
      }
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const parsedName = resolveUserNames({ name: input.name, apellido: input.apellido });
        const currentUser = existingUser ?? await tx.usuario.create({
          data: {
            nombre: parsedName.nombre,
            apellido: parsedName.apellido,
            email: normalizedEmail,
            passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10),
            platformRole: 'USER',
          },
          select: {
            id: true,
            nombre: true,
            apellido: true,
            email: true,
            activo: true,
            platformRole: true,
            emailVerifiedAt: true,
            emailVerificationSentAt: true,
          },
        });

        const existingMembership = await tx.usuarioBarberia.findUnique({
          where: {
            usuarioId_barberiaId: {
              usuarioId: currentUser.id,
              barberiaId: request.tenant!.barberiaId,
            },
          },
          select: { id: true },
        });

        if (existingMembership) {
          throw app.httpErrors.conflict('Ese usuario ya pertenece a esta cuenta.');
        }

        const membership = await tx.usuarioBarberia.create({
          data: {
            usuarioId: currentUser.id,
            barberiaId: request.tenant!.barberiaId,
            rol: input.role,
            activo: true,
          },
          include: {
            usuario: {
              select: {
                id: true,
                nombre: true,
                apellido: true,
                email: true,
                activo: true,
                platformRole: true,
                emailVerifiedAt: true,
                emailVerificationSentAt: true,
                createdAt: true,
                updatedAt: true,
                trustedDevices: {
                  where: { revokedAt: null },
                  orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
                  take: 1,
                  select: {
                    lastUsedAt: true,
                    createdAt: true,
                  },
                },
              },
            },
          },
        });

        return {
          membership,
          linkedExistingUser: Boolean(existingUser),
        };
      });

      await recordAccountUserAudit(request, {
        action: result.linkedExistingUser ? 'ACCOUNT_USER_LINKED' : 'ACCOUNT_USER_CREATED',
        entityId: result.membership.id,
        metadataJson: {
          barberiaId: request.tenant!.barberiaId,
          usuarioId: result.membership.usuarioId,
          rol: result.membership.rol,
          linkedExistingUser: result.linkedExistingUser,
        },
      });

      const professionalSummary = await loadProfessionalSummaryByUser(request.tenant!.barberiaId, {
        userId: result.membership.usuarioId,
        email: result.membership.usuario.email,
      });

      return reply.code(201).send({
        linkedExistingUser: result.linkedExistingUser,
        item: serializeAccountUser(result.membership, professionalSummary),
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return reply.conflict('Ese usuario ya pertenece a esta cuenta.');
      }

      throw error;
    }
  });

  app.patch('/account/users/:id', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const input = updateAccountUserSchema.parse(request.body);
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);
    const parsedName = input.name ? resolveUserNames({ name: input.name, apellido: input.apellido }) : null;

    if (input.email && input.email !== membership.usuario.email.toLowerCase()) {
      const duplicateUser = await prisma.usuario.findFirst({
        where: {
          email: {
            equals: input.email,
            mode: 'insensitive',
          },
          NOT: { id: membership.usuario.id },
        },
        select: { id: true },
      });

      if (duplicateUser) {
        throw app.httpErrors.conflict('Ya existe otro usuario con ese email.');
      }
    }

    const updatedMembership = await prisma.usuarioBarberia.update({
      where: { id: membership.id },
      data: {
        usuario: {
          update: {
            nombre: parsedName?.nombre ?? undefined,
            apellido: input.apellido ?? parsedName?.apellido ?? undefined,
            email: input.email ?? undefined,
          },
        },
      },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            email: true,
            activo: true,
            platformRole: true,
            emailVerifiedAt: true,
            emailVerificationSentAt: true,
            createdAt: true,
            updatedAt: true,
            trustedDevices: {
              where: { revokedAt: null },
              orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
              take: 1,
              select: {
                lastUsedAt: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });

    await recordAccountUserAudit(request, {
      action: 'ACCOUNT_USER_UPDATED',
      entityId: membership.id,
      metadataJson: {
        barberiaId: request.tenant!.barberiaId,
        usuarioId: membership.usuarioId,
        previousEmail: membership.usuario.email,
        nextEmail: input.email ?? membership.usuario.email,
      },
    });

    const professionalSummary = await loadProfessionalSummaryByUser(request.tenant!.barberiaId, {
      userId: updatedMembership.usuarioId,
      email: updatedMembership.usuario.email,
    });

    return serializeAccountUser(updatedMembership, professionalSummary);
  });

  app.post('/account/users/:id/link-barber', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const input = linkAccountUserBarberSchema.parse(request.body);
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);

    if (membership.rol !== 'BARBERO') {
      throw app.httpErrors.conflict('Sólo podés vincular usuarios con rol Barbero.');
    }

    const barber = await getScopedBarberOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      barberId: input.barberId,
    });

    const linkedBarber = await loadLinkedBarberByUserId(request.tenant!.barberiaId, membership.usuarioId);

    if (linkedBarber && linkedBarber.id !== barber.id) {
      throw app.httpErrors.conflict('El usuario ya está asociado a otro barbero.');
    }

    const linkedUserId = await loadLinkedUserIdForBarber({
      barberId: barber.id,
    });

    if (linkedUserId && linkedUserId !== membership.usuarioId) {
      throw app.httpErrors.conflict('El barbero ya tiene un usuario asociado.');
    }

    try {
      await createBarberAccess(prisma, {
        cuentaId: barber.cuentaId ?? null,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: barber.sucursalId ?? null,
        barberId: barber.id,
        userId: membership.usuarioId,
        source: 'MANUAL_LINK',
        linkedByUserId: request.authUser?.id ?? null,
        actorUserId: request.authUser?.id ?? null,
        invitedEmail: barber.email ?? null,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'BarberAccessConflictError') {
        throw app.httpErrors.conflict(error.message);
      }

      throw error;
    }

    await recordAccountUserAudit(request, {
      action: 'ACCOUNT_USER_BARBER_LINKED',
      entityId: membership.id,
      metadataJson: {
        barberiaId: request.tenant!.barberiaId,
        usuarioId: membership.usuarioId,
        barberoId: barber.id,
      },
    });

    const refreshedMembership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: membership.id,
    });

    return {
      item: serializeAccountUser(refreshedMembership, await loadProfessionalSummaryByUser(request.tenant!.barberiaId, {
        userId: refreshedMembership.usuarioId,
        email: refreshedMembership.usuario.email,
      })),
    };
  });

  app.delete('/account/users/:id/link-barber', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);

    await prisma.$transaction(async (tx) => {
      const activeAccess = await getActiveBarberAccessForUserInBarbershop(tx, {
        userId: membership.usuarioId,
        barberiaId: request.tenant!.barberiaId,
      });

      if (activeAccess) {
        await revokeBarberAccess(tx, {
          accessId: activeAccess.id,
          actorUserId: request.authUser?.id ?? null,
          revokeReason: 'ACCOUNT_USER_BARBER_UNLINKED',
        });
        return;
      }

      const legacyBarber = await tx.barbero.findFirst({
        where: {
          barberiaId: request.tenant!.barberiaId,
          usuarioId: membership.usuarioId,
        },
        select: {
          id: true,
          cuentaId: true,
          sucursalId: true,
          email: true,
        },
      });

      if (!legacyBarber) {
        return;
      }

      const createdAccess = await createBarberAccess(tx, {
        cuentaId: legacyBarber.cuentaId ?? null,
        barberiaId: request.tenant!.barberiaId,
        sucursalId: legacyBarber.sucursalId ?? null,
        barberId: legacyBarber.id,
        userId: membership.usuarioId,
        source: 'MANUAL_LINK',
        linkedByUserId: request.authUser?.id ?? null,
        actorUserId: request.authUser?.id ?? null,
        invitedEmail: legacyBarber.email ?? null,
      });

      await revokeBarberAccess(tx, {
        accessId: createdAccess.id,
        actorUserId: request.authUser?.id ?? null,
        revokeReason: 'ACCOUNT_USER_BARBER_UNLINKED',
      });
    });

    await recordAccountUserAudit(request, {
      action: 'ACCOUNT_USER_BARBER_UNLINKED',
      entityId: membership.id,
      metadataJson: {
        barberiaId: request.tenant!.barberiaId,
        usuarioId: membership.usuarioId,
      },
    });

    const refreshedMembership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: membership.id,
    });

    return {
      item: serializeAccountUser(refreshedMembership, await loadProfessionalSummaryByUser(request.tenant!.barberiaId, {
        userId: refreshedMembership.usuarioId,
        email: refreshedMembership.usuario.email,
      })),
    };
  });

  app.patch('/account/users/:id/role', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const input = updateAccountUserRoleSchema.parse(request.body);
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);
    ensureRoleAssignmentAllowed(app, request.tenant!.role, input.role);

    if (membership.rol === 'BARBERO' && input.role !== 'BARBERO') {
      const linkedBarber = await loadLinkedBarberByUserId(request.tenant!.barberiaId, membership.usuarioId);
      if (linkedBarber) {
        throw app.httpErrors.conflict('Desvinculá el perfil de barbero antes de cambiar el rol del usuario.');
      }
    }

    await ensureOwnerInvariant(app, {
      barberiaId: request.tenant!.barberiaId,
      currentRole: membership.rol,
      currentActive: membership.activo,
      nextRole: input.role,
    });

    const updatedMembership = await prisma.usuarioBarberia.update({
      where: { id: membership.id },
      data: { rol: input.role },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            email: true,
            activo: true,
            platformRole: true,
            emailVerifiedAt: true,
            emailVerificationSentAt: true,
            createdAt: true,
            updatedAt: true,
            trustedDevices: {
              where: { revokedAt: null },
              orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
              take: 1,
              select: {
                lastUsedAt: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });

    await recordAccountUserAudit(request, {
      action: 'ACCOUNT_USER_ROLE_UPDATED',
      entityId: membership.id,
      metadataJson: {
        barberiaId: request.tenant!.barberiaId,
        usuarioId: membership.usuarioId,
        previousRole: membership.rol,
        nextRole: input.role,
      },
    });

    const professionalSummary = await loadProfessionalSummaryByUser(request.tenant!.barberiaId, {
      userId: updatedMembership.usuarioId,
      email: updatedMembership.usuario.email,
    });

    return serializeAccountUser(updatedMembership, professionalSummary);
  });

  app.patch('/account/users/:id/status', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const input = updateAccountUserStatusSchema.parse(request.body);
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);
    await ensureOwnerInvariant(app, {
      barberiaId: request.tenant!.barberiaId,
      currentRole: membership.rol,
      currentActive: membership.activo,
      nextActive: input.active,
    });

    const updatedMembership = await prisma.usuarioBarberia.update({
      where: { id: membership.id },
      data: { activo: input.active },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            email: true,
            activo: true,
            platformRole: true,
            emailVerifiedAt: true,
            emailVerificationSentAt: true,
            createdAt: true,
            updatedAt: true,
            trustedDevices: {
              where: { revokedAt: null },
              orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
              take: 1,
              select: {
                lastUsedAt: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });

    await recordAccountUserAudit(request, {
      action: input.active ? 'ACCOUNT_USER_ACTIVATED' : 'ACCOUNT_USER_DEACTIVATED',
      entityId: membership.id,
      metadataJson: {
        barberiaId: request.tenant!.barberiaId,
        usuarioId: membership.usuarioId,
        activo: input.active,
      },
    });

    const professionalSummary = await loadProfessionalSummaryByUser(request.tenant!.barberiaId, {
      userId: updatedMembership.usuarioId,
      email: updatedMembership.usuario.email,
    });

    return serializeAccountUser(updatedMembership, professionalSummary);
  });
}