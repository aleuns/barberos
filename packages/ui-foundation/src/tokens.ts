export const spacing = {
  none: 0,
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

export const typography = {
  caption: 12,
  bodySmall: 14,
  body: 16,
  titleSmall: 20,
  title: 28,
  display: 36,
} as const;

export const touchTargets = {
  minimum: 48,
  comfortable: 52,
} as const;

export const motion = {
  fast: 120,
  standard: 200,
  deliberate: 320,
} as const;

export const layers = {
  content: 1,
  sticky: 50,
  navigation: 60,
  backdrop: 80,
  overlay: 90,
  modal: 100,
} as const;

export type SpacingToken = keyof typeof spacing;
export type RadiusToken = keyof typeof radii;
