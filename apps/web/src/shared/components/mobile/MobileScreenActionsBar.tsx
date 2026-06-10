import type { ReactNode } from 'react';

export function MobileScreenActionsBar({ children }: { children: ReactNode }) {
  return (
    <div className="border-b border-stone-200/80 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
      <div className="overflow-x-auto">
        <div className="flex min-w-max items-center gap-2">{children}</div>
      </div>
    </div>
  );
}