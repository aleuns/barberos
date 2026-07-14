import { useEffect, useMemo, useState } from 'react';
import { formatLocalDateInputValue, getMedioPagoLabel } from '@barberos/shared';
import { api } from '../lib/api';
import { StatCard } from '../components/StatCard';
import { useAuth } from '../lib/auth';
import { resolveInsightsRole } from '../lib/insights';
import { DataGrid, type DataGridColumn, type DataGridSortState } from '../shared/components/DataGrid';

function formatCurrency(value: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(value);
}

type CashSearchTarget = 'all' | 'descripcion' | 'tipo' | 'categoria' | 'medioPago';

function resolveMovementSearchValue(item: any, target: CashSearchTarget) {
  if (target === 'descripcion') {
    return item.descripcion || '';
  }

  if (target === 'tipo') {
    return item.tipo || '';
  }

  if (target === 'categoria') {
    return item.categoria || '';
  }

  if (target === 'medioPago') {
    return getMedioPagoLabel(item.medioPago) || '';
  }

  return [item.descripcion, item.tipo, item.categoria, getMedioPagoLabel(item.medioPago)].filter(Boolean).join(' ');
}

const cashSearchPlaceholderByTarget: Record<CashSearchTarget, string> = {
  all: 'Buscar en descripcion, tipo, categoria o medio',
  descripcion: 'Buscar por descripcion',
  tipo: 'Buscar por tipo',
  categoria: 'Buscar por categoria',
  medioPago: 'Buscar por medio de pago',
};

export function CajaDiariaPage() {
  const { barberias, activeBarberiaId, sucursales, activeSucursalId, user, allSucursales, isPlatformSuperadmin } = useAuth();
  const [data, setData] = useState<any>(null);
  const [fecha, setFecha] = useState(formatLocalDateInputValue(new Date()));
  const [scope, setScope] = useState<'active' | 'account'>('active');
  const [search, setSearch] = useState('');
  const [searchTarget, setSearchTarget] = useState<CashSearchTarget>('all');
  const [sort, setSort] = useState<DataGridSortState>({ columnId: 'importe', direction: 'desc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const role = useMemo(() => resolveInsightsRole({ platformRole: isPlatformSuperadmin ? user?.platformRole : 'USER', barberias, activeBarberiaId }), [activeBarberiaId, barberias, isPlatformSuperadmin, user?.platformRole]);
  const canUseAccountScope = role === 'OWNER' || role === 'SUPERADMIN';
  const activeBranch = useMemo(
    () => allSucursales ? { id: '__all__', nombre: 'Todas las sucursales', activa: true } : sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null,
    [activeSucursalId, allSucursales, sucursales],
  );
  const filteredMovimientos = useMemo(() => {
    if (!data?.movimientos) {
      return [] as any[];
    }

    const normalizedSearch = search.trim().toLowerCase();
    const filtered = data.movimientos.filter((item: any) => {
      if (!normalizedSearch) {
        return true;
      }

      return resolveMovementSearchValue(item, searchTarget).toLowerCase().includes(normalizedSearch);
    });

    const sorted = [...filtered];
    sorted.sort((left: any, right: any) => {
      if (!sort) {
        return 0;
      }

      const factor = sort.direction === 'asc' ? 1 : -1;

      if (sort.columnId === 'descripcion') {
        return String(left.descripcion || '').localeCompare(String(right.descripcion || '')) * factor;
      }

      if (sort.columnId === 'tipo') {
        return String(left.tipo || '').localeCompare(String(right.tipo || '')) * factor;
      }

      if (sort.columnId === 'importe') {
        return (Number(left.importe || 0) - Number(right.importe || 0)) * factor;
      }

      return 0;
    });

    return sorted;
  }, [data?.movimientos, search, searchTarget, sort]);
  const paginatedMovimientos = useMemo(() => {
    const startIndex = (page - 1) * pageSize;
    return filteredMovimientos.slice(startIndex, startIndex + pageSize);
  }, [filteredMovimientos, page, pageSize]);
  const movementColumns = useMemo<DataGridColumn<any>[]>(() => [
    {
      id: 'descripcion',
      header: 'Descripción',
      sortable: true,
      searchable: true,
      render: (item) => item.descripcion,
    },
    {
      id: 'tipo',
      header: 'Tipo',
      sortable: true,
      searchable: true,
      render: (item) => item.tipo,
      width: '140px',
    },
    {
      id: 'categoria',
      header: 'Categoría',
      searchable: true,
      render: (item) => item.categoria || 'Sin categoría',
      hiddenOnMobile: true,
    },
    {
      id: 'medioPago',
      header: 'Medio',
      searchable: true,
      render: (item) => getMedioPagoLabel(item.medioPago),
      hiddenOnMobile: true,
      width: '160px',
    },
    {
      id: 'importe',
      header: 'Importe',
      sortable: true,
      align: 'right',
      render: (item) => formatCurrency(item.importe || 0),
      width: '160px',
    },
  ], []);

  useEffect(() => {
    if (!canUseAccountScope && scope !== 'active') {
      setScope('active');
    }
  }, [canUseAccountScope, scope]);

  useEffect(() => {
    setPage(1);
  }, [fecha, pageSize, scope, search, searchTarget]);

  useEffect(() => {
    void api.get('/caja/diaria', { params: { fecha, scope } }).then((response) => setData(response.data));
  }, [activeSucursalId, fecha, scope]);

  if (!data) return <div className="text-stone-500">Cargando caja diaria...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-copper">Caja</p>
          <h1 className="font-display text-4xl">Caja diaria</h1>
          <p className="mt-2 text-sm text-stone-600">
            {scope === 'account'
              ? 'Vista consolidada de toda la cuenta.'
              : activeBranch
                ? `Vista operativa de ${activeBranch.nombre}.`
                : 'Vista operativa de la sucursal activa.'}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          {canUseAccountScope ? (
            <select className="rounded-2xl border border-stone-300 bg-white px-4 py-3" value={scope} onChange={(e) => setScope(e.target.value as 'active' | 'account')}>
              <option value="active">Sucursal activa</option>
              <option value="account">Toda la cuenta</option>
            </select>
          ) : null}
          <input className="rounded-2xl border border-stone-300 bg-white px-4 py-3" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Ingresos" value={`$ ${data.totalIngresos}`} tone="accent" />
        <StatCard label="Egresos" value={`$ ${data.totalEgresos}`} />
        <StatCard label="Saldo" value={`$ ${data.saldo}`} />
      </div>
      <div>
        <p className="text-sm uppercase tracking-[0.18em] text-copper">Historial</p>
        <h2 className="font-display text-3xl text-ink">Movimientos</h2>
      </div>
      <DataGrid
        rows={paginatedMovimientos}
        columns={movementColumns}
        getRowId={(item) => item.id}
        emptyTitle="Todavía no hay movimientos registrados."
        emptyDescription="Cuando existan ingresos o egresos para esta fecha, van a aparecer acá."
        noResultsTitle="No encontramos movimientos con ese filtro."
        noResultsDescription="Probá ajustando la búsqueda o cambiando la fecha consultada."
        searchValue={search}
        searchPlaceholder={cashSearchPlaceholderByTarget[searchTarget]}
        onSearchChange={setSearch}
        searchTargetColumnId={searchTarget === 'all' ? null : searchTarget}
        onSearchTargetChange={(columnId) => setSearchTarget((columnId as CashSearchTarget | null) ?? 'all')}
        sort={sort}
        onSortChange={setSort}
        pagination={{
          page,
          pageSize,
          total: filteredMovimientos.length,
          pageSizeOptions: [10, 25, 50],
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
        hasActiveFilters={Boolean(search.trim())}
        mobileCardTitle={(item) => item.descripcion}
        mobileCardDescription={(item) => `${item.tipo} · ${formatCurrency(item.importe || 0)}`}
      />
    </div>
  );
}
