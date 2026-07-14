export const colors = {
  background: '#f3efe7',
  surface: '#fffaf3',
  surfaceStrong: '#ffffff',
  ink: '#16110c',
  muted: '#6b6256',
  border: '#e2d7c6',
  accent: '#c76f2b',
  accentSoft: '#f6d9bf',
  success: '#1f8f63',
  successSoft: '#d9f2e7',
  warning: '#a35d15',
  warningSoft: '#f9e4c8',
  danger: '#b23939',
  dangerSoft: '#f8d7d7',
  info: '#2762b6',
  infoSoft: '#d8e5fb',
  chipDark: '#2d241c',
} as const;

export const spacing = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
} as const;

export const radii = {
  sm: 12,
  md: 18,
  lg: 24,
  pill: 999,
} as const;

export const shadows = {
  card: {
    shadowColor: '#35281e',
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 20,
    elevation: 3,
  },
} as const;