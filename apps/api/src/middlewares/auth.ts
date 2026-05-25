import { FastifyReply, FastifyRequest } from 'fastify';
import { JwtPayload } from '@barberos/shared';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';

const superadminSecurityBootstrapAllowedPaths = new Set([
  '/api/auth/me',
  '/api/auth/security',
  '/api/auth/email-verification/send',
  '/api/auth/2fa/setup/totp/start',
  '/api/auth/2fa/setup/totp/confirm',
  '/api/auth/2fa/email/enable',
]);

function normalizeRequestPath(request: FastifyRequest) {
  return request.url.split('?')[0] ?? request.url;
}

export async function requireAuth(request: FastifyRequest, reply: FastifyReply) {
  try {
    const payload = await request.jwtVerify<JwtPayload>();
    let securitySetupRequired = payload.securitySetupRequired ?? false;

    if (!env.LOCAL_DISABLE_SUPERADMIN_2FA_RESTRICTION && payload.platformRole === 'SUPERADMIN' && !payload.impersonation?.active) {
      const user = await prisma.usuario.findUnique({
        where: { id: payload.sub },
        select: { twoFactorEnabled: true },
      });

      securitySetupRequired = !Boolean(user?.twoFactorEnabled);
      if (securitySetupRequired && !superadminSecurityBootstrapAllowedPaths.has(normalizeRequestPath(request))) {
        return reply.code(403).send({
          code: 'SUPERADMIN_2FA_SETUP_REQUIRED',
          message: 'Esta sesión Superadmin está restringida hasta activar 2FA. Completá la configuración en Seguridad.',
        });
      }
    }

    request.authUser = {
      id: payload.sub,
      email: payload.email,
      barberiaId: payload.barberiaId,
      sucursalId: payload.sucursalId,
      allSucursales: payload.allSucursales ?? false,
      securitySetupRequired,
      impersonation: payload.impersonation ?? null,
      platformRole: payload.platformRole ?? 'USER',
    };
  } catch {
    return reply.unauthorized('Sesión inválida');
  }
}
