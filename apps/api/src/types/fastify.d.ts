import 'fastify';
import { UserRole, AccountPlan, PlatformRole } from '@prisma/client';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: {
      id: string;
      email: string;
      barberiaId?: string;
      sucursalId?: string;
      platformRole: PlatformRole;
    };
    tenant?: {
      userId: string;
      accountId: string | null;
      accountPlan: AccountPlan | null;
      barberiaId: string;
      sucursalId: string;
      barberoId: string | null;
      role: UserRole;
    };
  }
}
