import type { ReactNode } from 'react';
import type { DataGridFilterDefinition, DataGridToolbarAction } from './types';

type DataGridToolbarProps = {
  searchValue?: string;
  searchPlaceholder?: string;
  onSearchChange?: (value: string) => void;
  searchTargetLabel?: string | null;
  onClearSearchTarget?: () => void;
  filters?: DataGridFilterDefinition[];
  filtersSlot?: ReactNode;
  toolbarActions?: DataGridToolbarAction[];
};

function resolveActionClassName(variant: DataGridToolbarAction['variant']) {
  if (variant === 'primary') {
    return 'bg-ink text-white border border-ink';
  }

  return 'bg-white text-stone-700 border border-stone-300';
}

function renderFilter(filter: DataGridFilterDefinition) {
  if (filter.type === 'boolean') {
    return (
      <label key={filter.id} className={`flex items-center gap-3 rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-700 ${filter.className ?? ''}`}>
        <input
          type="checkbox"
          checked={Boolean(filter.value)}
          onChange={(event) => filter.onChange(event.target.checked)}
        />
        <span>{filter.label}</span>
      </label>
    );
  }

  return (
    <label key={filter.id} className={`flex flex-col gap-2 text-sm text-stone-600 ${filter.className ?? ''}`}>
      <span className="px-1">{filter.label}</span>
      <select
        className="rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-700"
        value={String(filter.value ?? '')}
        onChange={(event) => filter.onChange(event.target.value)}
      >
        {(filter.options ?? []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

export function DataGridToolbar({ searchValue, searchPlaceholder, onSearchChange, searchTargetLabel, onClearSearchTarget, filters, filtersSlot, toolbarActions }: DataGridToolbarProps) {
  const hasFilters = Boolean(filters?.length || filtersSlot);
  const resolvedPlaceholder = searchTargetLabel ? `Buscar por ${searchTargetLabel.toLowerCase()}` : searchPlaceholder || 'Buscar...';

  return (
    <div className="flex flex-col gap-4 border-b border-stone-200 px-4 py-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-3 md:flex-row">
          {onSearchChange ? (
            <div className="w-full md:max-w-sm">
              <input
                className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-sm text-stone-700"
                placeholder={resolvedPlaceholder}
                value={searchValue ?? ''}
                onChange={(event) => onSearchChange(event.target.value)}
              />
              {searchTargetLabel && onClearSearchTarget ? (
                <button type="button" className="sr-only" onClick={onClearSearchTarget}>
                  Limpiar seeker
                </button>
              ) : null}
            </div>
          ) : null}
          {hasFilters ? (
            <div className="flex flex-1 flex-col gap-3 md:flex-row md:flex-wrap">
              {filters?.map((filter) => renderFilter(filter))}
              {filtersSlot}
            </div>
          ) : null}
        </div>

        {toolbarActions?.length ? (
          <div className="flex flex-wrap gap-3">
            {toolbarActions.map((action) => (
              <button
                key={action.id}
                type="button"
                className={`rounded-2xl px-4 py-3 text-sm font-semibold ${resolveActionClassName(action.variant)}`}
                onClick={action.onClick}
              >
                {action.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}