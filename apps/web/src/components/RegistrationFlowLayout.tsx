import type { ReactNode } from 'react';

type RegistrationFlowLayoutProps = {
  children: ReactNode;
  footer?: ReactNode;
};

export function RegistrationFlowLayout({ children, footer }: RegistrationFlowLayoutProps) {
  return (
    <main className="registration-flow-layout min-h-screen bg-sand px-4 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-3xl">
        {children}
      </div>
      {footer}
    </main>
  );
}
