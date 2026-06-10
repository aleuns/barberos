import type { ReactNode } from 'react';

export function MobileScreenActionsBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky top-[var(--mobile-header-height,0px)] z-[55] border-b border-stone-200/80 bg-white px-4 py-3 lg:hidden">
      <div className="overflow-x-auto">
        <div className="flex min-w-max items-center gap-2">{children}</div>
      </div>
    </div>
  );
}