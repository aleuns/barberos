import 'fastify';
import { UserRole, AccountPlan, PlatformRole } from '@prisma/client';
import type { AccountFeature } from '@barberos/shared';

declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: string;
    authUser?: {
      id: string;
      email: string;
      barberiaId?: string;
      sucursalId?: string | null;
      allSucursales?: boolean;
      securitySetupRequired?: boolean;
      impersonation?: {
        active: boolean;
        targetAccountId: string;
        targetBarberiaId: string;
        targetOwnerUserId: string;
        targetBusinessName?: string | null;
        sourceBarberiaId?: string | null;
        sourceSucursalId?: string | null;
      } | null;
      platformRole: PlatformRole;
    };
    tenant?: {
      userId: string;
      accountId: string | null;
      accountPlan: AccountPlan | null;
      effectiveAccountPlan: AccountPlan | null;
      effectiveAccountFeatures: AccountFeature[];
      effectiveAccountLimits: {
        branches: number | null;
        barbers: number | null;
        users: number | null;
        clients: number | null;
      };
      accountAccessReason: string | null;
      barberiaId: string;
      sucursalId: string | null;
      allSucursales: boolean;
      barberoId: string | null;
      role: UserRole;
    };
  }
}
