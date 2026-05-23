export { canAccessPermission, type AppPermission } from '@barberos/shared';
import { type UserRole } from '@barberos/shared';

export type BarberiaMembership = {
  id: string;
  rol: string;
  activa: boolean;
};

export function isAppRole(role: string): role is UserRole {
  return role === 'OWNER' || role === 'ADMIN' || role === 'BARBERO' || role === 'CAJERO' || role === 'STOCK';
}

export function getActiveBarberiaRole(barberias: BarberiaMembership[], activeBarberiaId: string | null): UserRole | null {
  if (!activeBarberiaId) {
    return null;
  }

  const membership = barberias.find((item) => item.id === activeBarberiaId && item.activa);
  if (!membership || !isAppRole(membership.rol)) {
    return null;
  }

  return membership.rol;
}