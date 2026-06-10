type StepAction = {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'default' | 'accent';
};

type StepActionBarProps = {
  leftAction?: StepAction;
  secondaryAction?: StepAction;
  primaryAction: StepAction;
  className?: string;
  stickyMobile?: boolean;
};

function secondaryButtonClass(tone: StepAction['tone'] = 'default') {
  if (tone === 'accent') {
    return 'border-copper/30 bg-copper/10 text-copper';
  }

  return 'border-stone-300 bg-white text-stone-700';
}

export function StepActionBar({ leftAction, secondaryAction, primaryAction, className = '', stickyMobile = false }: StepActionBarProps) {
  return (
    <div className={`flex flex-col gap-3 border-t border-stone-200 pt-4 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between ${stickyMobile ? 'sticky bottom-0 z-[58] bg-white pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] pt-3 shadow-[0_-12px_24px_rgba(15,23,42,0.08)] sm:bg-transparent sm:pb-0 sm:pt-4 sm:shadow-none' : ''} ${className}`.trim()}>
      <div className="flex flex-wrap gap-2 sm:flex-nowrap">
        {leftAction ? (
          <button
            type="button"
            disabled={leftAction.disabled}
            className={`whitespace-nowrap rounded-2xl border px-3 py-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 sm:text-[13px] ${secondaryButtonClass(leftAction.tone)}`}
            onClick={leftAction.onClick}
          >
            {leftAction.label}
          </button>
        ) : null}
        {secondaryAction ? (
          <button
            type="button"
            disabled={secondaryAction.disabled}
            className={`whitespace-nowrap rounded-2xl border px-3 py-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 sm:text-[13px] ${secondaryButtonClass(secondaryAction.tone)}`}
            onClick={secondaryAction.onClick}
          >
            {secondaryAction.label}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        disabled={primaryAction.disabled}
        className="w-full whitespace-nowrap rounded-2xl bg-ink px-4 py-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-0 sm:text-[13px]"
        onClick={primaryAction.onClick}
      >
        {primaryAction.label}
      </button>
    </div>
  );
}