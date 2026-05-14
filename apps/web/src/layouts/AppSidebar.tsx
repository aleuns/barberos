import {
  BarChart3,
  CalendarClock,
  ChevronDown,
  LayoutDashboard,
  Package2,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Scissors,
  Settings,
  ShoppingBag,
  Store,
  Truck,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';

type SidebarLeaf = {
  key: string;
  label: string;
  path: string;
  icon: ReactNode;
  activePaths?: string[];
};

type SidebarGroup = {
  key: string;
  label: string;
  path: string;
  icon: ReactNode;
  items: SidebarLeaf[];
  activePaths?: string[];
};

type AppSidebarProps = {
  collapsed: boolean;
  mobileOpen: boolean;
  userName: string;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
};

const topLevelItems: SidebarLeaf[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    path: '/app/dashboard',
    icon: <LayoutDashboard size={18} />,
  },
  {
    key: 'turnos',
    label: 'Turnos',
    path: '/app/turnos',
    icon: <CalendarClock size={18} />,
  },
  {
    key: 'barberos',
    label: 'Barberos',
    path: '/app/barberos',
    icon: <Scissors size={18} />,
  },
];

const groupedItems: SidebarGroup[] = [
  {
    key: 'ventas',
    label: 'Ventas',
    path: '/app/ventas',
    icon: <ReceiptText size={18} />,
    activePaths: ['/app/ventas', '/app/servicios', '/app/productos', '/app/caja-diaria', '/app/caja-mensual', '/app/clientes'],
    items: [
      {
        key: 'facturador',
        label: 'Facturador',
        path: '/app/ventas',
        icon: <ReceiptText size={16} />,
      },
      {
        key: 'servicios',
        label: 'Servicios',
        path: '/app/servicios',
        icon: <Scissors size={16} />,
      },
      {
        key: 'inventario',
        label: 'Inventario',
        path: '/app/productos',
        icon: <Package2 size={16} />,
      },
      {
        key: 'caja',
        label: 'Caja diaria / mensual',
        path: '/app/caja-diaria',
        activePaths: ['/app/caja-diaria', '/app/caja-mensual'],
        icon: <WalletCards size={16} />,
      },
      {
        key: 'clientes',
        label: 'Cuenta corriente clientes',
        path: '/app/clientes',
        icon: <Users size={16} />,
      },
    ],
  },
  {
    key: 'compras',
    label: 'Compras',
    path: '/app/compras',
    icon: <ShoppingBag size={18} />,
    activePaths: ['/app/compras', '/app/proveedores'],
    items: [
      {
        key: 'registrar-compra',
        label: 'Registrar compra',
        path: '/app/compras',
        icon: <ShoppingBag size={16} />,
      },
      {
        key: 'proveedores',
        label: 'Proveedores',
        path: '/app/proveedores',
        icon: <Truck size={16} />,
      },
      {
        key: 'cuenta-proveedores',
        label: 'Cuenta corriente proveedores',
        path: '/app/proveedores#cuenta-corriente',
        icon: <Store size={16} />,
      },
    ],
  },
];

const bottomItems: SidebarLeaf[] = [
  {
    key: 'reportes',
    label: 'Reportes',
    path: '/app/reportes',
    icon: <BarChart3 size={18} />,
  },
  {
    key: 'configuracion',
    label: 'Configuración',
    path: '/app/configuracion',
    icon: <Settings size={18} />,
  },
];

function normalizePath(path: string) {
  return path.split('#')[0];
}

function isActivePath(currentPath: string, item: Pick<SidebarLeaf, 'path' | 'activePaths'>) {
  const candidates = item.activePaths ?? [item.path];
  return candidates.some((candidate) => normalizePath(candidate) === currentPath);
}

function SidebarLeafLink({ item, collapsed, onNavigate }: { item: SidebarLeaf; collapsed: boolean; onNavigate: () => void }) {
  const location = useLocation();
  const active = isActivePath(location.pathname, item);

  return (
    <Link
      to={item.path}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className={active ? 'sidebar-link sidebar-link-active' : 'sidebar-link'}
    >
      <span className="sidebar-icon">{item.icon}</span>
      {!collapsed ? <span className="sidebar-label">{item.label}</span> : null}
    </Link>
  );
}

function SidebarGroupBlock({
  group,
  collapsed,
  expanded,
  onToggle,
  onNavigate,
}: {
  group: SidebarGroup;
  collapsed: boolean;
  expanded: boolean;
  onToggle: () => void;
  onNavigate: () => void;
}) {
  const location = useLocation();
  const groupActive = isActivePath(location.pathname, { path: group.path, activePaths: group.activePaths });

  return (
    <div className="sidebar-group-shell">
      <button
        type="button"
        onClick={collapsed ? onNavigate : onToggle}
        title={collapsed ? group.label : undefined}
        className={groupActive ? 'sidebar-group-button sidebar-group-button-active' : 'sidebar-group-button'}
      >
        <span className="sidebar-group-start">
          <span className="sidebar-icon">{group.icon}</span>
          {!collapsed ? <span className="sidebar-label">{group.label}</span> : null}
        </span>
        {!collapsed ? <ChevronDown size={16} className={`transition ${expanded ? 'rotate-180' : ''}`} /> : null}
      </button>

      {!collapsed && expanded ? (
        <div className="sidebar-submenu">
          {group.items.map((item) => (
            <SidebarLeafLink key={item.key} item={item} collapsed={false} onNavigate={onNavigate} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function AppSidebar({ collapsed, mobileOpen, userName, onToggleCollapse, onCloseMobile }: AppSidebarProps) {
  const location = useLocation();
  const autoExpanded = useMemo(() => {
    return groupedItems.reduce<Record<string, boolean>>((accumulator, group) => {
      accumulator[group.key] = isActivePath(location.pathname, { path: group.path, activePaths: group.activePaths });
      return accumulator;
    }, {});
  }, [location.pathname]);

  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(autoExpanded);

  useEffect(() => {
    setExpandedGroups((current) => ({ ...autoExpanded, ...current }));
  }, [autoExpanded]);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen]);

  function toggleGroup(groupKey: string) {
    setExpandedGroups((current) => ({ ...current, [groupKey]: !current[groupKey] }));
  }

  function handleNavigate() {
    onCloseMobile();
  }

  return (
    <>
      <div className={`sidebar-backdrop ${mobileOpen ? 'sidebar-backdrop-open' : ''}`} onClick={onCloseMobile} aria-hidden={!mobileOpen} />
      <aside className={`app-sidebar ${collapsed ? 'app-sidebar-collapsed' : ''} ${mobileOpen ? 'app-sidebar-open' : ''}`}>
        <div className="sidebar-header-row">
          <BrandLogo collapsed={collapsed} />
          <div className="flex items-center gap-2">
            <button type="button" onClick={onToggleCollapse} className="sidebar-icon-button hidden xl:inline-flex" aria-label={collapsed ? 'Expandir sidebar' : 'Colapsar sidebar'}>
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <button type="button" onClick={onCloseMobile} className="sidebar-icon-button xl:hidden" aria-label="Cerrar navegación">
              <X size={18} />
            </button>
          </div>
        </div>

        <nav className="mt-8 flex-1 space-y-3 overflow-y-auto pr-1">
          <div className="space-y-2">
            {topLevelItems.map((item) => (
              <SidebarLeafLink key={item.key} item={item} collapsed={collapsed} onNavigate={handleNavigate} />
            ))}
          </div>

          <div className="sidebar-divider" />

          <div className="space-y-3">
            {groupedItems.map((group) => (
              <SidebarGroupBlock
                key={group.key}
                group={group}
                collapsed={collapsed}
                expanded={Boolean(expandedGroups[group.key])}
                onToggle={() => toggleGroup(group.key)}
                onNavigate={() => {
                  if (collapsed) {
                    onToggleCollapse();
                    return;
                  }
                  handleNavigate();
                }}
              />
            ))}
          </div>

          <div className="sidebar-divider" />

          <div className="space-y-2">
            {bottomItems.map((item) => (
              <SidebarLeafLink key={item.key} item={item} collapsed={collapsed} onNavigate={handleNavigate} />
            ))}
          </div>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-card">
            <div className="sidebar-user-avatar">BM</div>
            {!collapsed ? (
              <div>
                <p className="text-sm font-medium text-white">{userName}</p>
                <p className="mt-1 text-xs uppercase tracking-[0.22em] text-white/38">Panel interno</p>
              </div>
            ) : null}
          </div>
        </div>
      </aside>
    </>
  );
}
