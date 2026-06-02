import type { ReactNode } from 'react';
import { DataGridEmptyState } from './DataGridEmptyState';
import { DataGridPagination } from './DataGridPagination';
import { DataGridToolbar } from './DataGridToolbar';
import type { DataGridColumn, DataGridProps, DataGridRowAction, DataGridSortState } from './types';

function resolveAlignClassName(align?: DataGridColumn<unknown>['align']) {
  if (align === 'center') {
    return 'text-center';
  }

  if (align === 'right') {
    return 'text-right';
  }

  return 'text-left';
}

function resolveActionClassName<T>(action: DataGridRowAction<T>) {
  if (action.variant === 'primary') {
    return 'bg-ink text-white border border-ink';
  }

  if (action.variant === 'danger') {
    return 'bg-red-50 text-red-700 border border-red-200';
  }

  if (action.variant === 'muted') {
    return 'bg-stone-100 text-stone-500 border border-stone-200';
  }

  return 'bg-white text-stone-700 border border-stone-300';
}

function resolveNextSort(sort: DataGridSortState, columnId: string): DataGridSortState {
  if (!sort || sort.columnId !== columnId) {
    return { columnId, direction: 'asc' };
  }

  if (sort.direction === 'asc') {
    return { columnId, direction: 'desc' };
  }

  return null;
}

function sortIndicator(sort: DataGridSortState, columnId: string): ReactNode {
  if (!sort || sort.columnId !== columnId) {
    return <span className="text-stone-300">↕</span>;
  }

  return <span className="text-copper">{sort.direction === 'asc' ? '↑' : '↓'}</span>;
}

export function DataGrid<T>({
  rows,
  columns,
  getRowId,
  density = 'default',
  rowActionsWrap = true,
  loading = false,
  error = null,
  loadingLabel = 'Cargando tabla...',
  emptyTitle,
  emptyDescription,
  noResultsTitle = 'No encontramos resultados.',
  noResultsDescription = 'Probá ajustando los filtros o la búsqueda.',
  searchValue,
  searchPlaceholder,
  onSearchChange,
  searchTargetColumnId,
  onSearchTargetChange,
  filters,
  filtersSlot,
  toolbarActions,
  rowActions,
  sort,
  onSortChange,
  pagination,
  hasActiveFilters = false,
  mobileCardTitle,
  mobileCardDescription,
  onRowClick,
}: DataGridProps<T>) {
  const visibleColumns = columns;
  const searchTargetColumn = searchTargetColumnId ? visibleColumns.find((column) => column.id === searchTargetColumnId) ?? null : null;
  const tableCellPadding = density === 'compact' ? 'px-3 py-2.5' : 'px-4 py-4';
  const tableHeaderPadding = density === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3';
  const actionGroupClassName = rowActionsWrap ? 'flex flex-wrap justify-end gap-2' : 'flex flex-nowrap items-center justify-end gap-2';
  const actionButtonClassName = density === 'compact'
    ? 'rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50'
    : 'rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50';
  const mobileCardClassName = density === 'compact' ? 'rounded-[1.25rem] border border-stone-200 p-3' : 'rounded-[1.5rem] border border-stone-200 p-4';

  function handleHeaderClick(column: DataGridColumn<T>) {
    if (column.searchable && onSearchTargetChange) {
      onSearchTargetChange(searchTargetColumnId === column.id ? null : column.id);
    }

    if (column.sortable && onSortChange) {
      onSortChange(resolveNextSort(sort ?? null, column.id));
    }
  }

  return (
    <div className="overflow-hidden rounded-[2rem] border border-stone-200 bg-white shadow-sm">
      <DataGridToolbar
        searchValue={searchValue}
        searchPlaceholder={searchPlaceholder}
        onSearchChange={onSearchChange}
        searchTargetLabel={searchTargetColumn?.searchLabel ?? searchTargetColumn?.header ?? null}
        onClearSearchTarget={searchTargetColumn ? () => onSearchTargetChange?.(null) : undefined}
        filters={filters}
        filtersSlot={filtersSlot}
        toolbarActions={toolbarActions}
      />

      {loading ? <div className="px-4 py-8 text-sm text-stone-500">{loadingLabel}</div> : null}

      {!loading && (error || rows.length === 0) ? (
        <div className="px-4 py-4">
          <DataGridEmptyState
            error={error}
            title={hasActiveFilters ? noResultsTitle : emptyTitle}
            description={hasActiveFilters ? noResultsDescription : emptyDescription}
          />
        </div>
      ) : null}

      {!loading && !error && rows.length ? (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <table className="min-w-full divide-y divide-stone-200 text-sm">
              <thead className="bg-stone-50 text-xs uppercase tracking-[0.18em] text-stone-500">
                <tr>
                  {visibleColumns.map((column) => (
                    <th
                      key={column.id}
                      className={`${tableHeaderPadding} font-medium ${resolveAlignClassName(column.align)} ${column.className ?? ''}`}
                      style={column.width ? { width: column.width } : undefined}
                    >
                      {(column.sortable && onSortChange) || (column.searchable && onSearchTargetChange) ? (
                        <button
                          type="button"
                          className={`inline-flex items-center gap-2 ${resolveAlignClassName(column.align) === 'text-right' ? 'ml-auto' : ''} ${searchTargetColumnId === column.id ? 'text-copper' : ''}`}
                          onClick={() => handleHeaderClick(column)}
                        >
                          <span>{column.header}</span>
                          {column.sortable ? sortIndicator(sort ?? null, column.id) : null}
                        </button>
                      ) : column.header}
                    </th>
                  ))}
                  {rowActions?.length ? <th className={`${tableHeaderPadding} text-right font-medium`}>Acciones</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 bg-white">
                {rows.map((row) => (
                  <tr
                    key={getRowId(row)}
                    className={onRowClick ? 'cursor-pointer hover:bg-stone-50' : ''}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                  >
                    {visibleColumns.map((column) => (
                      <td key={column.id} className={`${tableCellPadding} align-top text-stone-700 ${resolveAlignClassName(column.align)} ${column.cellClassName ?? ''}`}>
                        {column.render ? column.render(row) : column.accessor?.(row) ?? null}
                      </td>
                    ))}
                    {rowActions?.length ? (
                      <td className={tableCellPadding}>
                        <div className={actionGroupClassName}>
                          {rowActions.map((action) => action.hidden?.(row) ? null : (
                            <button
                              key={action.id}
                              type="button"
                              disabled={action.disabled?.(row)}
                              className={`${actionButtonClassName} ${resolveActionClassName(action)}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                action.onClick(row);
                              }}
                            >
                              {action.label}
                            </button>
                          ))}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={`space-y-3 ${density === 'compact' ? 'px-3 py-3' : 'px-4 py-4'} lg:hidden`}>
            {rows.map((row) => (
              <article key={getRowId(row)} className={mobileCardClassName}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-ink">{mobileCardTitle ? mobileCardTitle(row) : columns[0]?.render ? columns[0].render(row) : columns[0]?.accessor?.(row)}</div>
                    {mobileCardDescription ? <div className="mt-1 text-sm text-stone-600">{mobileCardDescription(row)}</div> : null}
                  </div>
                </div>
                <div className="mt-4 grid gap-3">
                  {visibleColumns.filter((column) => !column.hiddenOnMobile).map((column) => (
                    <div key={column.id} className="flex items-start justify-between gap-3 text-sm">
                      <span className="text-stone-500">{column.header}</span>
                      <span className={`text-ink ${resolveAlignClassName(column.align)}`}>{column.render ? column.render(row) : column.accessor?.(row) ?? null}</span>
                    </div>
                  ))}
                </div>
                {rowActions?.length ? (
                  <div className={`mt-3 ${rowActionsWrap ? 'flex flex-wrap gap-2' : 'flex flex-nowrap gap-2 overflow-x-auto'}`}>
                    {rowActions.map((action) => action.hidden?.(row) ? null : (
                      <button
                        key={action.id}
                        type="button"
                        disabled={action.disabled?.(row)}
                        className={`${actionButtonClassName} ${resolveActionClassName(action)}`}
                        onClick={() => action.onClick(row)}
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </>
      ) : null}

      {pagination && !loading && !error && rows.length ? <DataGridPagination pagination={pagination} /> : null}
    </div>
  );
}