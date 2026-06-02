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
};

function secondaryButtonClass(tone: StepAction['tone'] = 'default') {
  if (tone === 'accent') {
    return 'border-copper/30 bg-copper/10 text-copper';
  }

  return 'border-stone-300 bg-white text-stone-700';
}

export function StepActionBar({ leftAction, secondaryAction, primaryAction, className = '' }: StepActionBarProps) {
  return (
    <div className={`flex flex-col gap-3 border-t border-stone-200 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between ${className}`.trim()}>
      <div className="flex flex-wrap gap-2">
        {leftAction ? (
          <button
            type="button"
            disabled={leftAction.disabled}
            className={`rounded-2xl border px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${secondaryButtonClass(leftAction.tone)}`}
            onClick={leftAction.onClick}
          >
            {leftAction.label}
          </button>
        ) : null}
        {secondaryAction ? (
          <button
            type="button"
            disabled={secondaryAction.disabled}
            className={`rounded-2xl border px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${secondaryButtonClass(secondaryAction.tone)}`}
            onClick={secondaryAction.onClick}
          >
            {secondaryAction.label}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        disabled={primaryAction.disabled}
        className="w-full rounded-2xl bg-ink px-5 py-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-[180px]"
        onClick={primaryAction.onClick}
      >
        {primaryAction.label}
      </button>
    </div>
  );
}