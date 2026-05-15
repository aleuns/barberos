import { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { loginSchema, registerSchema } from '@barberia/shared';
import { buildAccessDecision } from '../lib/account-access';
import { createInitialSubscription, serializeSubscription } from '../lib/payments';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';

function normalizeSlug(value: string) {
  return (
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'cuenta'
  );
}

async function buildUniqueAccountSlug(tx: any, businessName: string) {
  const base = normalizeSlug(businessName);

  for (let suffix = 0; suffix < 100; suffix += 1) {
    const candidate = suffix === 0 ? base : `${base}-${suffix + 1}`;
    const existing = await tx.cuenta.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing) {
      return candidate;
    }
  }

  return `${base}-${Date.now()}`;
}

function serializeAccount(account: any) {
  if (!account) {
    return null;
  }

  return {
    id: account.id,
    plan: account.plan,
    businessName: account.businessName,
    phone: account.phone,
    countryCode: account.countryCode,
    slug: account.slug,
    subscription: serializeSubscription(account.subscription),
    branding: account.branding
      ? {
          businessName: account.branding.businessName,
          logoUrl: account.branding.logoUrl,
          primaryColor: account.branding.primaryColor,
          loginBackgroundUrl: account.branding.loginBackgroundUrl,
          welcomeText: account.branding.welcomeText,
          publicBookingSlug: account.branding.publicBookingSlug,
          instagramUrl: account.branding.instagramUrl,
          whatsappNumber: account.branding.whatsappNumber,
        }
      : null,
  };
}

function resolveAccessibleAccount(user: any, activeBarberiaId?: string | null) {
  if (user.ownedAccount) {
    return user.ownedAccount;
  }

  const membership = (activeBarberiaId
    ? user.barberias.find((item: any) => item.barberiaId === activeBarberiaId)
    : null) ?? user.barberias[0];

  return membership?.barberia?.cuenta ?? null;
}

function serializeSession(app: FastifyInstance, user: any, activeBarberiaId?: string | null) {
  const resolvedBarberiaId = activeBarberiaId ?? user.barberias[0]?.barberiaId ?? null;
  const accessibleAccount = resolveAccessibleAccount(user, resolvedBarberiaId);
  const accessDecision = buildAccessDecision(accessibleAccount);

  return {
    token: app.jwt.sign({
      sub: user.id,
      email: user.email,
      barberiaId: resolvedBarberiaId ?? undefined,
    }),
    user: {
      id: user.id,
      nombre: user.nombre,
      apellido: user.apellido,
      email: user.email,
    },
    barberias: user.barberias.map((item: any) => ({
      id: item.barberia.id,
      nombre: item.barberia.nombre,
      rol: item.rol,
      activa: item.barberia.activa,
    })),
    activeBarberiaId: resolvedBarberiaId,
    account: serializeAccount(accessibleAccount),
    accessDecision,
  };
}

function serializeCurrentUser(user: any, activeBarberiaId?: string | null) {
  const accessibleAccount = resolveAccessibleAccount(user, activeBarberiaId ?? null);
  const accessDecision = buildAccessDecision(accessibleAccount);

  return {
    user: {
      id: user.id,
      nombre: user.nombre,
      apellido: user.apellido,
      email: user.email,
    },
    barberias: user.barberias.map((item: any) => ({
      id: item.barberia.id,
      nombre: item.barberia.nombre,
      rol: item.rol,
      activa: item.barberia.activa,
    })),
    activeBarberiaId: activeBarberiaId ?? null,
    account: serializeAccount(accessibleAccount),
    accessDecision,
  };
}

export async function registerAuthRoutes(app: FastifyInstance) {
  app.post('/auth/register', async (request, reply) => {
    const parsedInput = registerSchema.safeParse(request.body);
    if (!parsedInput.success) {
      return reply.badRequest(parsedInput.error.issues[0]?.message ?? 'No pudimos crear la cuenta. Revisá los datos e intentá nuevamente.');
    }

    const input = parsedInput.data;

    const existing = await prisma.usuario.findUnique({ where: { email: input.email } });
    if (existing) {
      return reply.conflict('Ya existe un usuario con ese email');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const payload = await prisma.$transaction(async (tx: any) => {
      const user = await tx.usuario.create({
        data: {
          nombre: input.nombre,
          apellido: input.apellido,
          email: input.email,
          passwordHash,
        },
      });

      const slug = await buildUniqueAccountSlug(tx, input.businessName);

      await tx.cuenta.create({
        data: {
          ownerId: user.id,
          plan: input.plan,
          businessName: input.businessName,
          phone: input.telefono,
          countryCode: input.countryCode,
          slug,
          branding: {
            create: {
              businessName: input.businessName,
              welcomeText: `Bienvenido a ${input.businessName}`,
              whatsappNumber: input.telefono,
              publicBookingSlug: input.plan === 'INITIAL' ? null : slug,
            },
          },
        },
      });

      const account = await tx.cuenta.findUniqueOrThrow({
        where: { ownerId: user.id },
        select: { id: true, plan: true, countryCode: true },
      });

      await createInitialSubscription(tx, account);

      const hydratedUser = await tx.usuario.findUniqueOrThrow({
        where: { id: user.id },
        include: {
          barberias: {
            include: { barberia: { include: { cuenta: { include: { branding: true, subscription: true } } } } },
            orderBy: { createdAt: 'asc' },
          },
          ownedAccount: { include: { branding: true, subscription: true } },
        },
      });

      return serializeSession(app, hydratedUser, null);
    });

    return reply.code(201).send(payload);
  });

  app.post('/auth/login', async (request, reply) => {
    const input = loginSchema.parse(request.body);
    const user = await prisma.usuario.findUnique({
      where: { email: input.email },
      include: {
        barberias: {
          include: {
            barberia: { include: { cuenta: { include: { branding: true, subscription: true } } } },
          },
          orderBy: { createdAt: 'asc' },
        },
        ownedAccount: { include: { branding: true, subscription: true } },
      },
    });

    if (!user || !user.activo) {
      return reply.unauthorized('Credenciales inválidas');
    }

    const isValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!isValid) {
      return reply.unauthorized('Credenciales inválidas');
    }

    return serializeSession(app, user);
  });

  app.get('/auth/me', { preHandler: [requireAuth] }, async (request) => {
    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: request.authUser!.id },
      include: {
        barberias: {
          include: { barberia: { include: { cuenta: { include: { branding: true, subscription: true } } } } },
        },
        ownedAccount: { include: { branding: true, subscription: true } },
      },
    });

    return serializeCurrentUser(user, request.authUser?.barberiaId ?? null);
  });
}
