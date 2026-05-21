import type { DataGridPaginationState } from './types';

type DataGridPaginationProps = {
  pagination: DataGridPaginationState;
};

export function DataGridPagination({ pagination }: DataGridPaginationProps) {
  const pageCount = Math.max(1, Math.ceil(pagination.total / pagination.pageSize));
  const from = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const to = Math.min(pagination.total, pagination.page * pagination.pageSize);

  return (
    <div className="flex flex-col gap-3 border-t border-stone-200 px-4 py-4 text-sm text-stone-600 md:flex-row md:items-center md:justify-between">
      <div>
        Mostrando {from}-{to} de {pagination.total}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {pagination.onPageSizeChange ? (
          <label className="flex items-center gap-2">
            <span>Filas</span>
            <select
              className="rounded-2xl border border-stone-300 bg-white px-3 py-2 text-sm"
              value={pagination.pageSize}
              onChange={(event) => pagination.onPageSizeChange?.(Number(event.target.value))}
            >
              {(pagination.pageSizeOptions ?? [10, 25, 50, 100]).map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
        ) : null}

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="rounded-2xl border border-stone-300 px-3 py-2 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={pagination.page <= 1}
            onClick={() => pagination.onPageChange(pagination.page - 1)}
          >
            Anterior
          </button>
          <span>Página {pagination.page} de {pageCount}</span>
          <button
            type="button"
            className="rounded-2xl border border-stone-300 px-3 py-2 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={pagination.page >= pageCount}
            onClick={() => pagination.onPageChange(pagination.page + 1)}
          >
            Siguiente
          </button>
        </div>
      </div>
    </div>
  );
}