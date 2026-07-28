import { canAccessPermission, type UserRole } from '@barberos/shared';

export type SummarySectionVisibility = {
  activity: boolean;
  cash: boolean;
  sales: boolean;
  stock: boolean;
};

export function resolveSummarySectionVisibility(role: UserRole | null): SummarySectionVisibility {
  return {
    activity: canAccessPermission(role, 'appointments'),
    sales: canAccessPermission(role, 'sales'),
    cash: canAccessPermission(role, 'cash'),
    stock: canAccessPermission(role, 'inventory'),
  };
}