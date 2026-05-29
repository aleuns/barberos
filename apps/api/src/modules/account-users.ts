import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { FastifyInstance, FastifyRequest } from 'fastify';
import { Prisma, UserRole } from '@prisma/client';
import { userRoleSchema } from '@barberos/shared';
import { z } from 'zod';
import { resolveAccountPlanLimit, resolveTenantAccount } from '../lib/account';
import { linkExistingBarberoToUserByEmail } from '../lib/barbero-user-link';
import { prisma } from '../lib/prisma';
import { issueUserAccessSetupEmail } from '../lib/user-access-setup';
import { requireAuth } from '../middlewares/auth';
import { requireTenant } from '../middlewares/tenant';

const createAccountUserSchema = z.object({
  nombre: z.string().trim().min(1, 'El nombre es obligatorio.'),
  apellido: z.string().trim().default(''),
  email: z.string().trim().email('Ingresá un email válido.'),
  rol: userRoleSchema,
  password: z.string().trim().min(8, 'La contraseña inicial debe tener al menos 8 caracteres.').optional().nullable(),
  sendActivationEmail: z.boolean().optional().default(false),
}).strict();

const updateAccountUserSchema = z.object({
  nombre: z.string().trim().min(1, 'El nombre es obligatorio.').optional(),
  apellido: z.string().trim().optional(),
}).strict().refine((value) => value.nombre !== undefined || value.apellido !== undefined, {
  message: 'Debes enviar al menos un campo para actualizar.',
});

const updateAccountUserRoleSchema = z.object({
  rol: userRoleSchema,
}).strict();

const updateAccountUserStatusSchema = z.object({
  activo: z.boolean(),
}).strict();

const updateAccountUserBarberoLinkSchema = z.object({
  barberoId: z.string().cuid().nullable(),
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

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function getRequestIp(request: FastifyRequest) {
  const forwardedFor = request.headers['x-forwarded-for'];
  if (typeof forwardedFor === 'string' && forwardedFor.trim()) {
    return forwardedFor.split(',')[0]?.trim() ?? request.ip;
  }

  return request.ip;
}

function serializeAccountUser(membership: AccountUserMembershipRecord) {
  const lastDevice = membership.usuario.trustedDevices[0] ?? null;
  const lastAccessAt = lastDevice?.lastUsedAt ?? null;

  return {
    id: membership.usuario.id,
    membershipId: membership.id,
    nombre: membership.usuario.nombre,
    apellido: membership.usuario.apellido,
    email: membership.usuario.email,
    rol: membership.rol,
    activo: membership.activo,
    usuarioActivo: membership.usuario.activo,
    platformRole: membership.usuario.platformRole,
    emailVerified: Boolean(membership.usuario.emailVerifiedAt),
    emailVerifiedAt: membership.usuario.emailVerifiedAt?.toISOString() ?? null,
    emailVerificationSentAt: membership.usuario.emailVerificationSentAt?.toISOString() ?? null,
    createdAt: membership.createdAt.toISOString(),
    updatedAt: membership.updatedAt.toISOString(),
    userCreatedAt: membership.usuario.createdAt.toISOString(),
    userUpdatedAt: membership.usuario.updatedAt.toISOString(),
    lastAccessAt: lastAccessAt ? lastAccessAt.toISOString() : null,
  };
}

async function loadLinkedBarbero(barberiaId: string, userId: string) {
  const linkedBarbero = await prisma.barbero.findFirst({
    where: {
      barberiaId,
      usuarioId: userId,
    },
    select: {
      id: true,
      nombre: true,
      apellido: true,
      email: true,
      activo: true,
    },
  });

  return linkedBarbero
    ? {
        id: linkedBarbero.id,
        nombre: linkedBarbero.nombre,
        apellido: linkedBarbero.apellido,
        email: linkedBarbero.email,
        activo: linkedBarbero.activo,
      }
    : null;
}

async function loadAvailableBarberos(barberiaId: string) {
  const barberos = await prisma.barbero.findMany({
    where: {
      barberiaId,
      activo: true,
    },
    orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
    select: {
      id: true,
      nombre: true,
      apellido: true,
      email: true,
      usuarioId: true,
    },
  });

  return barberos.map((barbero) => ({
    id: barbero.id,
    nombre: barbero.nombre,
    apellido: barbero.apellido,
    email: barbero.email,
    usuarioId: barbero.usuarioId,
  }));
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

async function getScopedMembershipOrThrow(app: FastifyInstance, params: { barberiaId: string; usuarioId: string }) {
  const membership = await prisma.usuarioBarberia.findFirst({
    where: {
      barberiaId: params.barberiaId,
      usuarioId: params.usuarioId,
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
    throw app.httpErrors.notFound('Usuario no encontrado en la barbería activa.');
  }

  return membership;
}

async function ensureOwnerInvariant(app: FastifyInstance, params: {
  barberiaId: string;
  membershipId: string;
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
    throw app.httpErrors.conflict('No puedes desactivar ni cambiar el rol del último OWNER activo de la barbería.');
  }
}

function ensureRoleAssignmentAllowed(app: FastifyInstance, actorRole: UserRole, targetRole: UserRole) {
  if (targetRole === 'OWNER' && actorRole !== 'OWNER') {
    throw app.httpErrors.forbidden('Sólo un OWNER puede asignar el rol OWNER.');
  }
}

function ensureTargetCanBeManaged(app: FastifyInstance, actorRole: UserRole, targetPlatformRole: 'USER' | 'SUPERADMIN', targetCurrentRole: UserRole) {
  if (targetPlatformRole === 'SUPERADMIN') {
    throw app.httpErrors.forbidden('Los roles de plataforma sólo pueden ser gestionados por Superadmin.');
  }

  if (targetCurrentRole === 'OWNER' && actorRole !== 'OWNER') {
    throw app.httpErrors.forbidden('Sólo un OWNER puede modificar otro OWNER.');
  }
}

export async function registerAccountUserRoutes(app: FastifyInstance) {
  const managementAccess = [requireAuth, requireTenant, async (request: FastifyRequest, reply: any) => {
    try {
      requireOwnerOrAdmin(request);
    } catch (error) {
      if (error instanceof Error && error.message === 'FORBIDDEN_ACCOUNT_USER_MANAGEMENT') {
        return reply.forbidden('No tienes permisos para gestionar usuarios de esta cuenta.');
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

    return memberships.map(serializeAccountUser);
  });

  app.get('/account/users/:id', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      usuarioId: params.id,
    });

    const [linkedBarbero, availableBarberos] = await Promise.all([
      loadLinkedBarbero(request.tenant!.barberiaId, membership.usuarioId),
      loadAvailableBarberos(request.tenant!.barberiaId),
    ]);

    return {
      ...serializeAccountUser(membership),
      linkedBarbero,
      availableBarberos,
    };
  });

  app.post('/account/users', { preHandler: managementAccess }, async (request, reply) => {
    const input = createAccountUserSchema.parse(request.body);
    const actorRole = request.tenant!.role;
    ensureRoleAssignmentAllowed(app, actorRole, input.rol);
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

    if (!existingUser && !input.password && !input.sendActivationEmail) {
      return reply.code(422).send({
        error: 'REQUEST_ERROR',
        message: 'Debes definir una contraseña inicial o enviar activacion por email para usuarios nuevos.',
      });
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
        const currentUser = existingUser ?? await tx.usuario.create({
          data: {
            nombre: input.nombre,
            apellido: input.apellido,
            email: normalizedEmail,
            passwordHash: await bcrypt.hash(input.password ?? crypto.randomBytes(24).toString('hex'), 10),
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
          throw app.httpErrors.conflict('El usuario ya pertenece a la barbería activa.');
        }

        const membership = await tx.usuarioBarberia.create({
          data: {
            usuarioId: currentUser.id,
            barberiaId: request.tenant!.barberiaId,
            rol: input.rol,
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

      if (input.rol === 'BARBERO') {
        await linkExistingBarberoToUserByEmail(prisma, {
          barberiaId: request.tenant!.barberiaId,
          userId: result.membership.usuario.id,
          email: result.membership.usuario.email,
        });
      }

      let activationEmailSent = false;
      if (input.sendActivationEmail) {
        await issueUserAccessSetupEmail({
          userId: result.membership.usuario.id,
          email: result.membership.usuario.email,
          nombre: result.membership.usuario.nombre,
          reason: 'activation',
        });
        activationEmailSent = true;
      }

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
        activationEmailSent,
        user: serializeAccountUser(result.membership),
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return reply.conflict('El usuario ya pertenece a la barbería activa.');
      }

      throw error;
    }
  });

  app.post('/account/users/:id/send-activation', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      usuarioId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);

    const emailInfo = await issueUserAccessSetupEmail({
      userId: membership.usuarioId,
      email: membership.usuario.email,
      nombre: membership.usuario.nombre,
      reason: 'activation',
    });

    await recordAccountUserAudit(request, {
      action: 'ACCOUNT_USER_ACTIVATION_SENT',
      entityId: membership.id,
      metadataJson: {
        barberiaId: request.tenant!.barberiaId,
        usuarioId: membership.usuarioId,
      },
    });

    return {
      sent: true,
      ...emailInfo,
    };
  });

  app.post('/account/users/:id/reset-password', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      usuarioId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);

    const emailInfo = await issueUserAccessSetupEmail({
      userId: membership.usuarioId,
      email: membership.usuario.email,
      nombre: membership.usuario.nombre,
      reason: 'reset',
      invalidatePassword: true,
    });

    await recordAccountUserAudit(request, {
      action: 'ACCOUNT_USER_PASSWORD_RESET_SENT',
      entityId: membership.id,
      metadataJson: {
        barberiaId: request.tenant!.barberiaId,
        usuarioId: membership.usuarioId,
      },
    });

    return {
      sent: true,
      ...emailInfo,
    };
  });

  app.patch('/account/users/:id/barbero-link', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const input = updateAccountUserBarberoLinkSchema.parse(request.body);
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      usuarioId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);

    const linkTarget = input.barberoId
      ? await prisma.barbero.findFirst({
          where: {
            id: input.barberoId,
            barberiaId: request.tenant!.barberiaId,
          },
          select: {
            id: true,
            usuarioId: true,
          },
        })
      : null;

    if (input.barberoId && !linkTarget) {
      throw app.httpErrors.notFound('Barbero no encontrado en la barbería activa.');
    }

    if (linkTarget?.usuarioId && linkTarget.usuarioId !== membership.usuarioId) {
      throw app.httpErrors.conflict('Ese barbero ya está vinculado a otro usuario.');
    }

    await prisma.$transaction(async (tx) => {
      await tx.barbero.updateMany({
        where: {
          barberiaId: request.tenant!.barberiaId,
          usuarioId: membership.usuarioId,
        },
        data: {
          usuarioId: null,
        },
      });

      if (linkTarget) {
        await tx.barbero.update({
          where: { id: linkTarget.id },
          data: {
            usuarioId: membership.usuarioId,
          },
        });
      }
    });

    await recordAccountUserAudit(request, {
      action: 'ACCOUNT_USER_BARBERO_LINK_UPDATED',
      entityId: membership.id,
      metadataJson: {
        barberiaId: request.tenant!.barberiaId,
        usuarioId: membership.usuarioId,
        barberoId: input.barberoId,
      },
    });

    const [linkedBarbero, availableBarberos] = await Promise.all([
      loadLinkedBarbero(request.tenant!.barberiaId, membership.usuarioId),
      loadAvailableBarberos(request.tenant!.barberiaId),
    ]);

    return {
      linkedBarbero,
      availableBarberos,
    };
  });

  app.patch('/account/users/:id', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const input = updateAccountUserSchema.parse(request.body);
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      usuarioId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);

    const updatedMembership = await prisma.usuarioBarberia.update({
      where: { id: membership.id },
      data: {
        usuario: {
          update: {
            nombre: input.nombre ?? undefined,
            apellido: input.apellido ?? undefined,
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

    return serializeAccountUser(updatedMembership);
  });

  app.patch('/account/users/:id/role', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const input = updateAccountUserRoleSchema.parse(request.body);
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      usuarioId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);
    ensureRoleAssignmentAllowed(app, request.tenant!.role, input.rol);
    await ensureOwnerInvariant(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: membership.id,
      currentRole: membership.rol,
      currentActive: membership.activo,
      nextRole: input.rol,
    });

    const updatedMembership = await prisma.usuarioBarberia.update({
      where: { id: membership.id },
      data: { rol: input.rol },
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
        nextRole: input.rol,
      },
    });

    if (input.rol === 'BARBERO') {
      await linkExistingBarberoToUserByEmail(prisma, {
        barberiaId: request.tenant!.barberiaId,
        userId: membership.usuarioId,
        email: membership.usuario.email,
      });
    }

    return serializeAccountUser(updatedMembership);
  });

  app.patch('/account/users/:id/status', { preHandler: managementAccess }, async (request) => {
    const params = request.params as { id: string };
    const input = updateAccountUserStatusSchema.parse(request.body);
    const membership = await getScopedMembershipOrThrow(app, {
      barberiaId: request.tenant!.barberiaId,
      usuarioId: params.id,
    });

    ensureTargetCanBeManaged(app, request.tenant!.role, membership.usuario.platformRole, membership.rol);
    await ensureOwnerInvariant(app, {
      barberiaId: request.tenant!.barberiaId,
      membershipId: membership.id,
      currentRole: membership.rol,
      currentActive: membership.activo,
      nextActive: input.activo,
    });

    const updatedMembership = await prisma.usuarioBarberia.update({
      where: { id: membership.id },
      data: { activo: input.activo },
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
      action: input.activo ? 'ACCOUNT_USER_ACTIVATED' : 'ACCOUNT_USER_DEACTIVATED',
      entityId: membership.id,
      metadataJson: {
        barberiaId: request.tenant!.barberiaId,
        usuarioId: membership.usuarioId,
        activo: input.activo,
      },
    });

    return serializeAccountUser(updatedMembership);
  });
}