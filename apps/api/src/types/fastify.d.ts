import 'fastify';
import { UserRole } from '@prisma/client';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: {
      id: string;
      email: string;
      barberiaId?: string;
    };
    tenant?: {
      userId: string;
      barberiaId: string;
      sucursalId: string;
      role: UserRole;
    };
  }
}
