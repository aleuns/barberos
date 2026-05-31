import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { FastifyInstance, FastifyRequest } from 'fastify';
import { Prisma, UserRole } from '@prisma/client';
import { userRoleSchema } from '@barberos/shared';
import { z } from 'zod';
import { resolveAccountPlanLimit, resolveTenantAccount } from '../lib/account';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireTenant } from '../middlewares/tenant';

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
  email: value.email,
  role: value.role ?? value.rol ?? 'ADMIN',
}));

const updateAccountUserSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio.').optional(),
  nombre: z.string().trim().min(1, 'El nombre es obligatorio.').optional(),
  apellido: z.string().trim().optional(),
}).strict().refine((value) => value.name !== undefined || value.nombre !== undefined || value.apellido !== undefined, {
  message: 'Debes enviar al menos un campo para actualizar.',
}).transform((value) => ({
  name: (value.name ?? value.nombre ?? '').trim(),
  apellido: value.apellido,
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

function getRequestIp(request: FastifyRequest) {
  const forwardedFor = request.headers['x-forwarded-for'];
  if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
    return forwardedFor.split(',')[0]?.trim() ?? request.ip;
  }

  return request.ip;
}

function serializeAccountUser(
  membership: AccountUserMembershipRecord,
  barberProfile: { id: string; nombre: string; apellido: string } | null,
) {
  const lastDevice = membership.usuario.trustedDevices[0] ?? null;
  const lastLoginAt = lastDevice?.lastUsedAt ?? null;
  const name = `${membership.usuario.nombre} ${membership.usuario.apellido}`.trim();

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
  };
}

async function loadLinkedBarberByUserId(barberiaId: string, userId: string) {
  return prisma.barbero.findFirst({
    where: {
      barberiaId,
      usuarioId: userId,
    },
    orderBy: [
      { activo: 'desc' },
      { createdAt: 'asc' },
    ],
    select: {
      id: true,
      nombre: true,
      apellido: true,
    },
  });
}

async function loadLinkedBarberProfilesByUserIds(barberiaId: string, userIds: string[]) {
  if (userIds.length === 0) {
    return new Map<string, { id: string; nombre: string; apellido: string }>();
  }

  const barberos = await prisma.barbero.findMany({
    where: {
      barberiaId,
      usuarioId: { in: userIds },
    },
    orderBy: [
      { activo: 'desc' },
      { createdAt: 'asc' },
    ],
    select: {
      id: true,
      usuarioId: true,
      nombre: true,
      apellido: true,
    },
  });

  const byUserId = new Map<string, { id: string; nombre: string; apellido: string }>();
  for (const barber of barberos) {
    if (!barber.usuarioId || byUserId.has(barber.usuarioId)) {
      continue;
    }

    byUserId.set(barber.usuarioId, {
      id: barber.id,
      nombre: barber.nombre,
      apellido: barber.apellido,
    });
  }

  return byUserId;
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
      usuarioId: true,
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

    const barberProfiles = await loadLinkedBarberProfilesByUserIds(
      request.tenant!.barberiaId,
      memberships.map((membership) => membership.usuarioId),
    );

    return {
      items: memberships.map((membership) => serializeAccountUser(membership, barberProfiles.get(membership.usuarioId) ?? null)),
    };
  });

  app.get('/account/users/:id', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: params.id,
    });

    const barberProfile = await loadLinkedBarberByUserId(request.tenant!.barberiaId, membership.usuarioId);

    return serializeAccountUser(membership, barberProfile);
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
        const userLimit = await resolveAccountPlanLimit(account.plan, 'users', account.id);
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

          if (memberships.length >= userLimit) {
            return reply.forbidden('Tu plan actual alcanzó el límite de usuarios habilitados.');
          }
        }
      }
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const parsedName = splitFullName(input.name);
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

      return reply.code(201).send({
        linkedExistingUser: result.linkedExistingUser,
        item: serializeAccountUser(result.membership, null),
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
    const parsedName = input.name ? splitFullName(input.name) : null;

    const updatedMembership = await prisma.usuarioBarberia.update({
      where: { id: membership.id },
      data: {
        usuario: {
          update: {
            nombre: parsedName?.nombre ?? undefined,
            apellido: input.apellido ?? parsedName?.apellido ?? undefined,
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
      },
    });

    const barberProfile = await loadLinkedBarberByUserId(request.tenant!.barberiaId, updatedMembership.usuarioId);

    return serializeAccountUser(updatedMembership, barberProfile);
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

    if (barber.usuarioId && barber.usuarioId !== membership.usuarioId) {
      throw app.httpErrors.conflict('El barbero ya tiene un usuario asociado.');
    }

    await prisma.barbero.update({
      where: { id: barber.id },
      data: { usuarioId: membership.usuarioId },
    });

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
      item: serializeAccountUser(refreshedMembership, {
        id: barber.id,
        nombre: barber.nombre,
        apellido: barber.apellido,
      }),
    };
  });

  app.delete('/account/users/:id/link-barber', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);

    await prisma.barbero.updateMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        usuarioId: membership.usuarioId,
      },
      data: {
        usuarioId: null,
      },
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
      item: serializeAccountUser(refreshedMembership, null),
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

    const barberProfile = await loadLinkedBarberByUserId(request.tenant!.barberiaId, updatedMembership.usuarioId);

    return serializeAccountUser(updatedMembership, barberProfile);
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

    const barberProfile = await loadLinkedBarberByUserId(request.tenant!.barberiaId, updatedMembership.usuarioId);

    return serializeAccountUser(updatedMembership, barberProfile);
  });
}