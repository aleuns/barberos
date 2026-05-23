import { FastifyReply, FastifyRequest } from 'fastify';
import { JwtPayload } from '@barberos/shared';

export async function requireAuth(request: FastifyRequest, reply: FastifyReply) {
  try {
    const payload = await request.jwtVerify<JwtPayload>();
    request.authUser = {
      id: payload.sub,
      email: payload.email,
      barberiaId: payload.barberiaId,
      sucursalId: payload.sucursalId,
      allSucursales: payload.allSucursales ?? false,
      impersonation: payload.impersonation ?? null,
      platformRole: payload.platformRole ?? 'USER',
    };
  } catch {
    return reply.unauthorized('Sesión inválida');
  }
}
