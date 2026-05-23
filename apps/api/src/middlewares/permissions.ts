import { FastifyReply, FastifyRequest } from 'fastify';
import { canAccessPermission, type AppPermission } from '@barberos/shared';

export function requirePermission(permission: AppPermission) {
  return async function permissionPreHandler(request: FastifyRequest, reply: FastifyReply) {
    if (!request.tenant) {
      return reply.unauthorized('Debes seleccionar una barbería activa');
    }

    if (!canAccessPermission(request.tenant.role, permission)) {
      return reply.forbidden('No tienes permisos para acceder a este recurso.');
    }
  };
}

export function requireAnyPermission(permissions: AppPermission[]) {
  return async function anyPermissionPreHandler(request: FastifyRequest, reply: FastifyReply) {
    if (!request.tenant) {
      return reply.unauthorized('Debes seleccionar una barbería activa');
    }

    const allowed = permissions.some((permission) => canAccessPermission(request.tenant?.role, permission));
    if (!allowed) {
      return reply.forbidden('No tienes permisos para acceder a este recurso.');
    }
  };
}