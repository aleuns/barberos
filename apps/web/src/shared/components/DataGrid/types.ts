import type { ReactNode } from 'react';

export type DataGridSortDirection = 'asc' | 'desc';

export type DataGridSortState = {
  columnId: string;
  direction: DataGridSortDirection;
} | null;

export type DataGridColumn<T> = {
  id: string;
  header: string;
  accessor?: (row: T) => ReactNode;
  render?: (row: T) => ReactNode;
  sortable?: boolean;
  searchable?: boolean;
  searchLabel?: string;
  filterable?: boolean;
  filterType?: 'text' | 'number' | 'date-range' | 'select' | 'multiselect' | 'amount-range' | 'boolean' | 'status';
  align?: 'left' | 'center' | 'right';
  width?: string;
  hiddenOnMobile?: boolean;
  className?: string;
  cellClassName?: string;
};

export type DataGridRowAction<T> = {
  id: string;
  label: string;
  onClick: (row: T) => void;
  hidden?: (row: T) => boolean;
  disabled?: (row: T) => boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'muted';
};

export type DataGridToolbarAction = {
  id: string;
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary';
};

export type DataGridFilterOption = {
  value: string;
  label: string;
};

export type DataGridFilterDefinition = {
  id: string;
  label: string;
  type: 'select' | 'boolean';
  value: string | boolean;
  onChange: (value: string | boolean) => void;
  placeholder?: string;
  options?: DataGridFilterOption[];
  className?: string;
};

export type DataGridPaginationState = {
  page: number;
  pageSize: number;
  total: number;
  pageSizeOptions?: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
};

export type DataGridProps<T> = {
  rows: T[];
  columns: DataGridColumn<T>[];
  getRowId: (row: T) => string;
  density?: 'default' | 'compact';
  rowActionsWrap?: boolean;
  loading?: boolean;
  error?: string | null;
  loadingLabel?: string;
  emptyTitle: string;
  emptyDescription: string;
  noResultsTitle?: string;
  noResultsDescription?: string;
  searchValue?: string;
  searchPlaceholder?: string;
  onSearchChange?: (value: string) => void;
  searchTargetColumnId?: string | null;
  onSearchTargetChange?: (columnId: string | null) => void;
  filters?: DataGridFilterDefinition[];
  filtersSlot?: ReactNode;
  toolbarActions?: DataGridToolbarAction[];
  rowActions?: DataGridRowAction<T>[];
  sort?: DataGridSortState;
  onSortChange?: (sort: DataGridSortState) => void;
  pagination?: DataGridPaginationState;
  hasActiveFilters?: boolean;
  mobileCardTitle?: (row: T) => ReactNode;
  mobileCardDescription?: (row: T) => ReactNode;
  onRowClick?: (row: T) => void;
};