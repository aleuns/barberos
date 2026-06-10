import { Menu } from 'lucide-react';
import type { ReactNode } from 'react';

type MobileOperationalHeaderProps = {
  title: string;
  contextSummary: string;
  onOpenMenu: () => void;
  contextSwitcher: ReactNode;
};

export function MobileOperationalHeader({ title, contextSummary, onOpenMenu, contextSwitcher }: MobileOperationalHeaderProps) {
  return (
    <header
      className="border-b border-stone-200/80 bg-white/95 px-4 pb-3 shadow-[0_8px_24px_rgba(15,23,42,0.06)] backdrop-blur lg:hidden"
      style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)' }}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-stone-300 bg-white text-stone-700 shadow-sm"
          onClick={onOpenMenu}
          aria-label="Abrir navegación"
        >
          <Menu size={18} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-ink">{title}</p>
          <p className="truncate text-xs font-medium text-stone-500">{contextSummary}</p>
        </div>
      </div>
      <div className="mt-3">{contextSwitcher}</div>
    </header>
  );
}