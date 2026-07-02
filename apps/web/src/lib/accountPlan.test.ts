import { describe, expect, it } from 'vitest';
import { canManageOwnerWhatsAppSettings } from './accountPlan';

describe('canManageOwnerWhatsAppSettings', () => {
  it('habilita WhatsApp del salón para Professional con acceso efectivo activo', () => {
    expect(canManageOwnerWhatsAppSettings(
      { plan: 'PROFESSIONAL', effectivePlan: 'PROFESSIONAL' },
      { canAccessDashboard: true },
    )).toBe(true);
  });

  it('bloquea WhatsApp del salón si no hay acceso operativo aunque el plan efectivo sea Professional', () => {
    expect(canManageOwnerWhatsAppSettings(
      { plan: 'PROFESSIONAL', effectivePlan: 'PROFESSIONAL' },
      { canAccessDashboard: false },
    )).toBe(false);
  });

  it('bloquea WhatsApp del salón para Initial', () => {
    expect(canManageOwnerWhatsAppSettings(
      { plan: 'INITIAL', effectivePlan: 'INITIAL' },
      { canAccessDashboard: true },
    )).toBe(false);
  });
});