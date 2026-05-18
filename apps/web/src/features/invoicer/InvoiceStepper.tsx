import type { InvoiceStep } from './types';
import { invoiceSteps } from './utils';

type InvoiceStepperProps = {
  activeStep: InvoiceStep;
  maxUnlockedStepIndex: number;
  onSelectStep: (step: InvoiceStep) => void;
};

export function InvoiceStepper({ activeStep, maxUnlockedStepIndex, onSelectStep }: InvoiceStepperProps) {
  const activeIndex = invoiceSteps.findIndex((step) => step.id === activeStep);

  return (
    <div className="rounded-[2rem] border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap gap-3">
        {invoiceSteps.map((step, index) => {
          const isActive = step.id === activeStep;
          const isCompleted = index < activeIndex;
          const isUnlocked = index <= maxUnlockedStepIndex;

          return (
            <button
              key={step.id}
              type="button"
              onClick={() => isUnlocked ? onSelectStep(step.id) : null}
              className={`flex min-w-[120px] flex-1 items-center gap-3 rounded-2xl border px-4 py-3 text-left transition ${isActive ? 'border-copper bg-copper/10' : isCompleted ? 'border-emerald-200 bg-emerald-50' : 'border-stone-200 bg-stone-50'} ${isUnlocked ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}
            >
              <span className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold ${isActive ? 'bg-copper text-white' : isCompleted ? 'bg-emerald-600 text-white' : 'bg-white text-stone-600'}`}>
                {isCompleted ? '✓' : step.shortLabel}
              </span>
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Paso {index + 1}</p>
                <p className="font-semibold text-ink">{step.label}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}