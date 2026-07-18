import { getTheme, radii as foundationRadii, spacing as foundationSpacing } from '@barberos/ui-foundation';

const theme = getTheme('turnosalon');

export const colors = {
  background: theme.colors.background,
  surface: theme.colors.surface,
  surfaceStrong: theme.colors.surfaceStrong,
  ink: theme.colors.text,
  muted: theme.colors.textMuted,
  border: theme.colors.border,
  accent: theme.colors.primary,
  accentSoft: theme.colors.primarySoft,
  success: theme.colors.success,
  successSoft: theme.colors.successSoft,
  warning: theme.colors.warning,
  warningSoft: theme.colors.warningSoft,
  danger: theme.colors.danger,
  dangerSoft: theme.colors.dangerSoft,
  info: theme.colors.info,
  infoSoft: theme.colors.infoSoft,
  chipDark: theme.colors.text,
} as const;

export const spacing = foundationSpacing;

export const radii = foundationRadii;

export const shadows = {
  card: {
    shadowColor: '#35281e',
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 20,
    elevation: 3,
  },
} as const;
