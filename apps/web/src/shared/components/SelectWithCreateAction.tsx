import type { ReactNode } from 'react';
import { FieldMessage } from './FieldMessage';

type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type FieldMessageTone = 'muted' | 'info' | 'success' | 'warning' | 'error' | 'helper' | 'empty';

type SelectWithCreateActionProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  onCreate?: () => void;
  createLabel?: string;
  createAriaLabel?: string;
  createDisabled?: boolean;
  disabled?: boolean;
  loading?: boolean;
  required?: boolean;
  selectId?: string;
  className?: string;
  selectClassName?: string;
  buttonClassName?: string;
  helperText?: ReactNode;
  emptyText?: ReactNode;
  errorText?: ReactNode;
};

export function SelectWithCreateAction({
  label,
  value,
  onChange,
  options,
  placeholder = 'Seleccioná una opción',
  onCreate,
  createLabel = '+ Nuevo',
  createAriaLabel,
  createDisabled = false,
  disabled = false,
  loading = false,
  required = false,
  selectId,
  className = '',
  selectClassName = '',
  buttonClassName = '',
  helperText,
  emptyText,
  errorText,
}: SelectWithCreateActionProps) {
  const message = errorText ?? emptyText ?? helperText;
  const messageTone: FieldMessageTone = errorText ? 'error' : emptyText ? 'empty' : 'muted';
  const helperId = selectId ? `${selectId}-message` : undefined;

  return (
    <div className={`space-y-2 ${className}`.trim()}>
      <label htmlFor={selectId} className="block text-sm text-stone-700">
        <span className="mb-2 block">{label}{required ? ' *' : ''}</span>
        <div className="flex min-w-0 items-stretch gap-2">
          <select
            id={selectId}
            aria-label={label}
            aria-describedby={helperId}
            className={`min-w-0 flex-1 rounded-2xl border border-stone-300 px-4 py-3 text-sm text-ink disabled:cursor-not-allowed disabled:bg-stone-100 ${selectClassName}`.trim()}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled || loading}
          >
            <option value="">{placeholder}</option>
            {options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </select>
          {onCreate && createAriaLabel ? (
            <button
              type="button"
              aria-label={createAriaLabel}
              className={`shrink-0 whitespace-nowrap rounded-2xl border border-copper/30 bg-copper/10 px-3 py-3 text-sm font-semibold text-copper transition hover:bg-copper/15 disabled:cursor-not-allowed disabled:opacity-50 ${buttonClassName}`.trim()}
              onClick={onCreate}
              disabled={createDisabled || loading}
            >
              {createLabel}
            </button>
          ) : null}
        </div>
      </label>
      {message ? <FieldMessage id={helperId} tone={messageTone}>{message}</FieldMessage> : null}
    </div>
  );
}
