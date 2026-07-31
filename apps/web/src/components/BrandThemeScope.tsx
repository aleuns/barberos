import type { BrandTheme } from '@barberos/shared';
import type { CSSProperties, ReactNode } from 'react';

type BrandThemeScopeProps = {
  children: ReactNode;
  theme: BrandTheme;
  className?: string;
  style?: CSSProperties;
};

export function BrandThemeScope({ children, className, style, theme }: BrandThemeScopeProps) {
  const themeStyle = {
    '--brand-primary': theme.primary,
    '--brand-on-primary': theme.onPrimary,
    '--brand-primary-soft': theme.primarySoft,
    '--brand-accent': theme.accent,
    '--brand-secondary-accent': theme.secondaryAccent ?? theme.accent,
    '--brand-background': theme.background,
    '--brand-surface': theme.surface,
    '--brand-text': theme.text,
    '--brand-muted': theme.muted,
    '--brand-border': theme.border,
    ...style,
  } as CSSProperties;

  return <div className={['brand-theme', className].filter(Boolean).join(' ')} style={themeStyle}>{children}</div>;
}