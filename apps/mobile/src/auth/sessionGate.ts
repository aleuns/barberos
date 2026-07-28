import type { SessionPayload } from '@barberos/api-client';

export type SessionGate = 'home' | 'incomplete-setup' | 'access-blocked';

export function resolveSessionGate(session: SessionPayload): SessionGate {
  if (session.accessDecision && !session.accessDecision.canAccessDashboard) {
    return 'access-blocked';
  }

  const activeMembership = session.barberias.find((item) => item.id === session.activeBarberiaId);
  const hasOperationalContext = Boolean(
    session.account
    && session.barberias.length > 0
    && session.sucursales.length > 0
    && session.activeBarberiaId
    && (session.activeSucursalId || session.allSucursales)
    && activeMembership?.rol,
  );

  return hasOperationalContext ? 'home' : 'incomplete-setup';
}