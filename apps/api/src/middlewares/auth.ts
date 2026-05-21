import { FastifyReply, FastifyRequest } from 'fastify';
import { JwtPayload } from '@barberia/shared';

export async function requireAuth(request: FastifyRequest, reply: FastifyReply) {
  try {
    const payload = await request.jwtVerify<JwtPayload>();
    request.authUser = {
      id: payload.sub,
      email: payload.email,
      barberiaId: payload.barberiaId,
      sucursalId: payload.sucursalId,
      platformRole: payload.platformRole ?? 'USER',
    };
  } catch {
    return reply.unauthorized('Sesión inválida');
  }
}
