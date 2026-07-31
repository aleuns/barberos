import { resolveBrandTheme, type BrandTheme } from '@barberos/shared';
import type { ReactNode } from 'react';
import { BrandThemeScope } from './BrandThemeScope';

type RegistrationFlowLayoutProps = {
  children: ReactNode;
  footer?: ReactNode;
  theme?: BrandTheme;
};

export function RegistrationFlowLayout({ children, footer, theme = resolveBrandTheme() }: RegistrationFlowLayoutProps) {
  return (
    <BrandThemeScope className="registration-flow-layout brand-theme-page min-h-screen px-4 py-6 sm:px-6 sm:py-10" theme={theme}>
      <main>
        <div className="mx-auto w-full max-w-3xl">
          {children}
        </div>
        {footer}
      </main>
    </BrandThemeScope>
  );
}
