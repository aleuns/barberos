type FormStep = {
  id: string;
  label: string;
  shortLabel: string;
};

type FormStepsProps = {
  steps: FormStep[];
  currentStep: string;
  onSelectStep: (stepId: string) => void;
};

export function FormSteps({ steps, currentStep, onSelectStep }: FormStepsProps) {
  const activeIndex = steps.findIndex((step) => step.id === currentStep);

  return (
    <div className="rounded-[1.75rem] border border-stone-200 bg-white p-4 shadow-sm">
      <ol className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Pasos del formulario">
        {steps.map((step, index) => {
          const isActive = step.id === currentStep;
          const isCompleted = index < activeIndex;

          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => onSelectStep(step.id)}
                aria-current={isActive ? 'step' : undefined}
                className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-left transition ${isActive ? 'border-copper bg-copper/10 text-ink' : isCompleted ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-stone-200 bg-stone-50 text-stone-600'}`}
              >
                <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${isActive ? 'bg-copper text-white' : isCompleted ? 'bg-emerald-600 text-white' : 'bg-white text-stone-600'}`}>
                  {isCompleted ? '✓' : step.shortLabel}
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] uppercase tracking-[0.16em] text-current/70">Paso {index + 1}</span>
                  <span className="mt-1 block text-sm font-semibold text-current">{step.label}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}