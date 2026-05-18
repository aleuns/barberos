import { FastifyReply, FastifyRequest } from 'fastify';

export async function requireSuperadmin(request: FastifyRequest, reply: FastifyReply) {
  if (!request.authUser) {
    return reply.unauthorized('Sesión inválida');
  }

  if (request.authUser.platformRole !== 'SUPERADMIN') {
    return reply.forbidden('Solo un superadmin puede acceder a este recurso.');
  }
}