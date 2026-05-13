import { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { loginSchema, registerSchema } from '@barberia/shared';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';

export async function registerAuthRoutes(app: FastifyInstance) {
  app.post('/auth/register', async (request, reply) => {
    const input = registerSchema.parse(request.body);

    const existing = await prisma.usuario.findUnique({ where: { email: input.email } });
    if (existing) {
      return reply.conflict('Ya existe un usuario con ese email');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await prisma.usuario.create({
      data: {
        nombre: input.nombre,
        apellido: input.apellido,
        email: input.email,
        passwordHash,
      },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        email: true,
        activo: true,
      },
    });

    return reply.code(201).send({ user });
  });

  app.post('/auth/login', async (request, reply) => {
    const input = loginSchema.parse(request.body);
    const user = await prisma.usuario.findUnique({
      where: { email: input.email },
      include: {
        barberias: {
          include: {
            barberia: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!user || !user.activo) {
      return reply.unauthorized('Credenciales inválidas');
    }

    const isValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!isValid) {
      return reply.unauthorized('Credenciales inválidas');
    }

    const defaultBarberiaId = user.barberias[0]?.barberiaId;
    const token = app.jwt.sign({
      sub: user.id,
      email: user.email,
      barberiaId: defaultBarberiaId,
    });

    return {
      token,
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
      activeBarberiaId: defaultBarberiaId ?? null,
    };
  });

  app.get('/auth/me', { preHandler: [requireAuth] }, async (request) => {
    const user = await prisma.usuario.findUniqueOrThrow({
      where: { id: request.authUser!.id },
      include: {
        barberias: {
          include: { barberia: true },
        },
      },
    });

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
      activeBarberiaId: request.authUser?.barberiaId ?? null,
    };
  });
}
