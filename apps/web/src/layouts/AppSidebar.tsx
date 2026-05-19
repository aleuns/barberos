import {
  BarChart3,
  CalendarClock,
  ChevronDown,
  LayoutDashboard,
  Lock,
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
import { useAuth } from '../lib/auth';
import { accountHasFeature, type FrontendAccountFeature } from '../lib/accountPlan';
import { canAccessReportsCenter, resolveInsightsRole } from '../lib/insights';
import { canAccessPermission, getActiveBarberiaRole, type AppPermission } from '../lib/permissions';
import { useI18n } from '../shared/i18n/i18n';

type SidebarLeaf = {
  key: string;
  label: string;
  path: string;
  icon: ReactNode;
  activePaths?: string[];
  requiredFeature?: FrontendAccountFeature;
  requiredPermission?: AppPermission;
};

type SidebarGroup = {
  key: string;
  label: string;
  path: string;
  icon: ReactNode;
  items: SidebarLeaf[];
  activePaths?: string[];
  requiredFeature?: FrontendAccountFeature;
  requiredPermission?: AppPermission;
};

type AppSidebarProps = {
  collapsed: boolean;
  mobileOpen: boolean;
  userName: string;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
};

function normalizePath(path: string) {
  return path.split('#')[0];
}

function isActivePath(currentPath: string, item: Pick<SidebarLeaf, 'path' | 'activePaths'>) {
  const candidates = item.activePaths ?? [item.path];
  return candidates.some((candidate) => normalizePath(candidate) === currentPath);
}

function SidebarLeafLink({ item, collapsed, onNavigate }: { item: SidebarLeaf; collapsed: boolean; onNavigate: () => void }) {
  const location = useLocation();
  const { account } = useAuth();
  const active = isActivePath(location.pathname, item);
  const disabled = item.requiredFeature ? !accountHasFeature(account?.plan, item.requiredFeature) : false;

  return (
    <Link
      to={disabled ? '#' : item.path}
      onClick={(event) => {
        if (disabled) {
          event.preventDefault();
          return;
        }

        onNavigate();
      }}
      title={collapsed ? item.label : undefined}
      className={disabled ? 'sidebar-link sidebar-link-disabled' : active ? 'sidebar-link sidebar-link-active' : 'sidebar-link'}
    >
      <span className="sidebar-icon">{disabled ? <Lock size={16} /> : item.icon}</span>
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
  const { account } = useAuth();
  const groupActive = isActivePath(location.pathname, { path: group.path, activePaths: group.activePaths });
  const disabled = group.requiredFeature ? !accountHasFeature(account?.plan, group.requiredFeature) : false;

  return (
    <div className="sidebar-group-shell">
      <button
        type="button"
        onClick={disabled ? undefined : collapsed ? onNavigate : onToggle}
        title={collapsed ? group.label : undefined}
        className={disabled ? 'sidebar-group-button sidebar-group-button-disabled' : groupActive ? 'sidebar-group-button sidebar-group-button-active' : 'sidebar-group-button'}
      >
        <span className="sidebar-group-start">
          <span className="sidebar-icon">{disabled ? <Lock size={16} /> : group.icon}</span>
          {!collapsed ? <span className="sidebar-label">{group.label}</span> : null}
        </span>
        {!collapsed ? <ChevronDown size={16} className={`transition ${expanded ? 'rotate-180' : ''}`} /> : null}
      </button>

      {!collapsed && expanded && !disabled ? (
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
  const { account, barberias, activeBarberiaId, user } = useAuth();
  const { t } = useI18n();
  const activeRole = useMemo(() => getActiveBarberiaRole(barberias, activeBarberiaId), [activeBarberiaId, barberias]);
  const insightsRole = useMemo(() => resolveInsightsRole({ platformRole: user?.platformRole, barberias, activeBarberiaId }), [activeBarberiaId, barberias, user?.platformRole]);
  const topLevelItems = useMemo<SidebarLeaf[]>(() => [
    {
      key: 'dashboard',
      label: t('sidebar.dashboard'),
      path: '/app/dashboard',
      icon: <LayoutDashboard size={18} />,
      requiredPermission: 'dashboard',
    },
    {
      key: 'turnos',
      label: t('sidebar.appointments'),
      path: '/app/turnos',
      icon: <CalendarClock size={18} />,
      requiredPermission: 'appointments',
    },
    {
      key: 'barberos',
      label: t('sidebar.barbers'),
      path: '/app/barberos',
      icon: <Scissors size={18} />,
      requiredPermission: 'barbers',
    },
  ], [t]);
  const groupedItems = useMemo<SidebarGroup[]>(() => [
    {
      key: 'ventas',
      label: t('sidebar.sales'),
      path: '/app/ventas',
      icon: <ReceiptText size={18} />,
      requiredPermission: 'sales',
      activePaths: ['/app/ventas', '/app/servicios', '/app/productos', '/app/caja-diaria', '/app/caja-mensual', '/app/clientes'],
      items: [
        {
          key: 'facturador',
          label: t('sidebar.invoicer'),
          path: '/app/ventas',
          icon: <ReceiptText size={16} />,
          requiredPermission: 'sales',
        },
        {
          key: 'servicios',
          label: t('sidebar.services'),
          path: '/app/servicios',
          icon: <Scissors size={16} />,
          requiredPermission: 'services',
        },
        {
          key: 'inventario',
          label: t('sidebar.inventory'),
          path: '/app/productos',
          icon: <Package2 size={16} />,
          requiredFeature: 'ADVANCED_INVENTORY',
          requiredPermission: 'inventory',
        },
        {
          key: 'caja',
          label: t('sidebar.cashDailyMonthly'),
          path: '/app/caja-diaria',
          activePaths: ['/app/caja-diaria', '/app/caja-mensual'],
          icon: <WalletCards size={16} />,
          requiredPermission: 'cash',
        },
        {
          key: 'clientes',
          label: t('sidebar.customerCurrentAccount'),
          path: '/app/clientes',
          icon: <Users size={16} />,
          requiredPermission: 'customers',
        },
      ],
    },
    {
      key: 'compras',
      label: t('sidebar.purchases'),
      path: '/app/compras',
      icon: <ShoppingBag size={18} />,
      requiredFeature: 'PURCHASING',
      requiredPermission: 'purchases',
      activePaths: ['/app/compras', '/app/proveedores'],
      items: [
        {
          key: 'registrar-compra',
          label: t('sidebar.registerPurchase'),
          path: '/app/compras',
          icon: <ShoppingBag size={16} />,
          requiredPermission: 'purchases',
        },
        {
          key: 'proveedores',
          label: t('sidebar.suppliers'),
          path: '/app/proveedores',
          icon: <Truck size={16} />,
          requiredPermission: 'suppliers',
        },
        {
          key: 'cuenta-proveedores',
          label: t('sidebar.supplierCurrentAccount'),
          path: '/app/proveedores#cuenta-corriente',
          icon: <Store size={16} />,
          requiredPermission: 'suppliers',
        },
      ],
    },
  ], [t]);
  const bottomItems = useMemo<SidebarLeaf[]>(() => [
    {
      key: 'reportes',
      label: t('sidebar.reports'),
      path: '/app/reportes',
      icon: <BarChart3 size={18} />,
      requiredPermission: 'reports',
    },
    {
      key: 'configuracion',
      label: t('sidebar.settings'),
      path: '/app/configuracion',
      icon: <Settings size={18} />,
      requiredPermission: 'settings',
    },
  ], [t]);
  const systemItems = useMemo<SidebarLeaf[]>(() => user?.platformRole === 'SUPERADMIN'
    ? [{
        key: 'sistema',
        label: 'Sistema',
        path: '/app/sistema/estado',
        activePaths: ['/app/sistema/estado', '/app/sistema/backups', '/app/sistema/alertas', '/app/sistema/auditoria'],
        icon: <Settings size={18} />,
      }]
    : [], [user?.platformRole]);
  const visibleTopLevelItems = useMemo(
    () => topLevelItems.filter((item) => !item.requiredPermission || canAccessPermission(activeRole, item.requiredPermission)),
    [activeRole, topLevelItems],
  );
  const visibleGroupedItems = useMemo(
    () => groupedItems
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => !item.requiredPermission || canAccessPermission(activeRole, item.requiredPermission)),
      }))
      .filter((group) => (!group.requiredPermission || canAccessPermission(activeRole, group.requiredPermission)) && group.items.length > 0),
    [activeRole, groupedItems],
  );
  const visibleBottomItems = useMemo(
    () => bottomItems.filter((item) => {
      if (item.key === 'reportes') {
        return canAccessReportsCenter(insightsRole);
      }

      return !item.requiredPermission || canAccessPermission(activeRole, item.requiredPermission);
    }),
    [activeRole, bottomItems, insightsRole],
  );
  const autoExpanded = useMemo(() => {
    return visibleGroupedItems.reduce<Record<string, boolean>>((accumulator, group) => {
      accumulator[group.key] = isActivePath(location.pathname, { path: group.path, activePaths: group.activePaths });
      return accumulator;
    }, {});
  }, [location.pathname, visibleGroupedItems]);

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
            <button type="button" onClick={onToggleCollapse} className="sidebar-icon-button hidden xl:inline-flex" aria-label={collapsed ? t('common.aria.expandSidebar') : t('common.aria.collapseSidebar')}>
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <button type="button" onClick={onCloseMobile} className="sidebar-icon-button xl:hidden" aria-label={t('common.aria.closeNavigation')}>
              <X size={18} />
            </button>
          </div>
        </div>

        {!collapsed && account ? <p className="mt-4 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/62">{t(`auth.register.plans.${account.plan}`)}</p> : null}

        <nav className="mt-8 flex-1 space-y-3 overflow-y-auto pr-1">
          <div className="space-y-2">
            {visibleTopLevelItems.map((item) => (
              <SidebarLeafLink key={item.key} item={item} collapsed={collapsed} onNavigate={handleNavigate} />
            ))}
          </div>

          <div className="sidebar-divider" />

          <div className="space-y-3">
            {visibleGroupedItems.map((group) => (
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
            {visibleBottomItems.map((item) => (
              <SidebarLeafLink key={item.key} item={item} collapsed={collapsed} onNavigate={handleNavigate} />
            ))}
            {systemItems.map((item) => (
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
                <p className="mt-1 text-xs uppercase tracking-[0.22em] text-white/38">{t('app.internalPanel')}</p>
              </div>
            ) : null}
          </div>
        </div>
      </aside>
    </>
  );
}
