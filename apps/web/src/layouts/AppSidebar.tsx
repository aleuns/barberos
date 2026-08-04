import {
  BarChart3,
  Bell,
  CalendarClock,
  ChevronDown,
  Gift,
  LayoutDashboard,
  Lock,
  Megaphone,
  MessageCircleMore,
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
  UserCircle2,
  WalletCards,
  X,
  LogOut,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { resolveBrandForProductProfile } from '@barberos/shared';
import { BrandLogo } from '../components/BrandLogo';
import { useAuth } from '../lib/auth';
import { useNotifications } from '../lib/notifications';
import { accountHasFeature, type FrontendAccountFeature } from '../lib/accountPlan';
import { canAccessReportsCenter, resolveInsightsRole } from '../lib/insights';
import { canAccessPermission, getActiveBarberiaRole, type AppPermission } from '../lib/permissions';
import { resolveProductTerminology } from '../lib/productTerminology';
import { systemConfigurationLinks, systemDashboardLinks } from '../pages/SystemShared';
import { useI18n } from '../shared/i18n/i18n';

type SidebarLeaf = {
  key: string;
  label: string;
  path: string;
  icon: ReactNode;
  badgeCount?: number;
  appointmentBadge?: { pending: number; confirmed: number };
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
  const disabled = item.requiredFeature ? !accountHasFeature(account, item.requiredFeature) : false;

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
      aria-label={item.label}
      className={disabled ? 'sidebar-link sidebar-link-disabled' : active ? 'sidebar-link sidebar-link-active' : 'sidebar-link'}
    >
      <span className="sidebar-icon">{disabled ? <Lock size={16} /> : item.icon}</span>
      {!collapsed ? <span className="sidebar-label">{item.label}</span> : null}
      {item.appointmentBadge && (item.appointmentBadge.pending > 0 || item.appointmentBadge.confirmed > 0) ? (
        <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-semibold tabular-nums">
          {item.appointmentBadge.pending > 0 ? <span className="text-red-500" aria-label={`${item.appointmentBadge.pending} ${item.appointmentBadge.pending === 1 ? 'turno pendiente' : 'turnos pendientes'}`}>{item.appointmentBadge.pending > 99 ? '99+' : item.appointmentBadge.pending}</span> : null}
          {item.appointmentBadge.pending > 0 && item.appointmentBadge.confirmed > 0 ? <span className="text-stone-400" aria-hidden="true">/</span> : null}
          {item.appointmentBadge.confirmed > 0 ? <span className="text-emerald-500" aria-label={`${item.appointmentBadge.confirmed} ${item.appointmentBadge.confirmed === 1 ? 'turno confirmado nuevo' : 'turnos confirmados nuevos'}`}>{item.appointmentBadge.confirmed > 99 ? '99+' : item.appointmentBadge.confirmed}</span> : null}
        </span>
      ) : null}
      {item.badgeCount && item.badgeCount > 0 ? <span className="ml-auto inline-flex min-w-6 items-center justify-center rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">{item.badgeCount > 99 ? '99+' : item.badgeCount}</span> : null}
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
  const disabled = group.requiredFeature ? !accountHasFeature(account, group.requiredFeature) : false;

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

export function AppSidebar({ collapsed, mobileOpen, onToggleCollapse, onCloseMobile }: AppSidebarProps) {
  const location = useLocation();
  const { account, barberias, activeBarberiaId, user, effectiveRole, canAccessSystem, logout } = useAuth();
  const { unreadCount, unreadAppointmentTurnos } = useNotifications();
  const { t } = useI18n();
  const activeRole = useMemo(() => effectiveRole, [effectiveRole]);
  const operationalBrand = resolveBrandForProductProfile(account?.productProfile);
  const terminology = resolveProductTerminology(account?.productProfile);
  const isProfessionalPortal = activeRole === 'BARBERO' && !canAccessSystem;
  const insightsRole = useMemo(() => resolveInsightsRole({ platformRole: canAccessSystem ? user?.platformRole : 'USER', barberias, activeBarberiaId }), [activeBarberiaId, barberias, canAccessSystem, user?.platformRole]);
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
      appointmentBadge: unreadAppointmentTurnos,
      requiredPermission: 'appointments',
    },
    {
      key: 'whatsapp',
      label: 'Conversaciones',
      path: '/app/whatsapp',
      icon: <MessageCircleMore size={18} />,
      requiredPermission: 'appointments',
    },
    {
      key: 'barberos',
      label: terminology.professionalPlural,
      path: '/app/barberos',
      icon: <Scissors size={18} />,
      requiredPermission: 'barbers',
    },
  ], [t, terminology.professionalPlural, unreadAppointmentTurnos]);
  const groupedItems = useMemo<SidebarGroup[]>(() => [
    {
      key: 'ventas',
      label: t('sidebar.sales'),
      path: '/app/ventas',
      icon: <ReceiptText size={18} />,
      requiredPermission: 'sales',
      activePaths: ['/app/ventas', '/app/servicios', '/app/inventario', '/app/productos', '/app/caja-diaria', '/app/caja-mensual', '/app/clientes'],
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
          key: 'productos',
          label: t('sidebar.products'),
          path: '/app/productos',
          activePaths: ['/app/productos', '/app/inventario'],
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
      key: 'notificaciones',
      label: 'Notificaciones',
      path: '/app/notificaciones',
      icon: <Bell size={18} />,
      badgeCount: unreadCount,
    },
    {
      key: 'reportes',
      label: t('sidebar.reports'),
      path: '/app/reportes',
      icon: <BarChart3 size={18} />,
      requiredPermission: 'reports',
    },
    {
      key: 'referidos',
      label: 'Mis referidos',
      path: '/app/referidos',
      icon: <Gift size={18} />,
    },
    {
      key: 'usuarios',
      label: 'Usuarios',
      path: '/app/usuarios',
      icon: <Users size={18} />,
      requiredPermission: 'settings',
    },
    {
      key: 'configuracion',
      label: t('sidebar.settings'),
      path: '/app/configuracion',
      icon: <Settings size={18} />,
      requiredPermission: 'settings',
    },
  ], [t, unreadCount]);
  const professionalTopLevelItems = useMemo<SidebarLeaf[]>(() => [
    {
      key: 'mi-dashboard',
      label: 'Mi dashboard',
      path: '/app/dashboard',
      icon: <LayoutDashboard size={18} />,
    },
    {
      key: 'mis-turnos',
      label: 'Mis turnos',
      path: '/app/turnos',
      icon: <CalendarClock size={18} />,
    },
    {
      key: 'mis-ventas',
      label: 'Mis ventas',
      path: '/app/ventas',
      icon: <ReceiptText size={18} />,
    },
  ], []);
  const professionalBottomItems = useMemo<SidebarLeaf[]>(() => [
    {
      key: 'mi-perfil',
      label: 'Mi perfil',
      path: '/app/mi-perfil',
      icon: <UserCircle2 size={18} />,
    },
  ], []);
  const visibleTopLevelItems = useMemo(
    () => isProfessionalPortal
      ? professionalTopLevelItems
      : topLevelItems.filter((item) => !item.requiredPermission || canAccessPermission(activeRole, item.requiredPermission)),
    [activeRole, isProfessionalPortal, professionalTopLevelItems, topLevelItems],
  );
  const visibleGroupedItems = useMemo(
    () => isProfessionalPortal
      ? []
      : groupedItems
          .map((group) => ({
            ...group,
            items: group.items.filter((item) => !item.requiredPermission || canAccessPermission(activeRole, item.requiredPermission)),
          }))
          .filter((group) => (!group.requiredPermission || canAccessPermission(activeRole, group.requiredPermission)) && group.items.length > 0),
    [activeRole, groupedItems, isProfessionalPortal],
  );
  const visibleBottomItems = useMemo(
    () => {
      if (isProfessionalPortal) {
        return professionalBottomItems;
      }

      return bottomItems.filter((item) => {
        if (item.key === 'reportes') {
          return canAccessReportsCenter(insightsRole);
        }

        if (item.key === 'referidos') {
          return activeRole === 'OWNER';
        }

        return !item.requiredPermission || canAccessPermission(activeRole, item.requiredPermission);
      });
    },
    [activeRole, bottomItems, insightsRole, isProfessionalPortal, professionalBottomItems],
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

  const superadminDashboardGroup: SidebarGroup = {
    key: 'superadmin-dashboard',
    label: 'Dashboard',
    path: '/app/sistema/dashboard/resumen-ejecutivo',
    icon: <LayoutDashboard size={18} />,
    activePaths: systemDashboardLinks.map((item) => item.to),
    items: systemDashboardLinks.map((item) => ({
      key: item.to,
      label: item.label,
      path: item.to,
      icon: <LayoutDashboard size={16} />,
    })),
  };

  const superadminConfigurationGroup: SidebarGroup = {
    key: 'superadmin-config',
    label: 'Configuraciones',
    path: '/app/sistema/configuraciones/planes',
    icon: <Settings size={18} />,
    activePaths: [...systemConfigurationLinks.map((item) => item.to), '/app/configuracion/seguridad'],
    items: systemConfigurationLinks.map((item) => ({
      key: item.to,
      label: item.sidebarLabel ?? item.label,
      path: item.to,
      icon: <Settings size={16} />,
      activePaths: item.to === '/app/sistema/configuraciones/seguridad' ? ['/app/sistema/configuraciones/seguridad', '/app/configuracion/seguridad'] : undefined,
    })),
  };
  const superadminDashboardExpanded = expandedGroups[superadminDashboardGroup.key] ?? isActivePath(location.pathname, { path: superadminDashboardGroup.path, activePaths: superadminDashboardGroup.activePaths });
  const superadminConfigurationExpanded = expandedGroups[superadminConfigurationGroup.key] ?? isActivePath(location.pathname, { path: superadminConfigurationGroup.path, activePaths: superadminConfigurationGroup.activePaths });
  const superadminName = user ? `${user.nombre} ${user.apellido}`.trim() : 'Administrador Sistema';
  const activeSuperadminAccount = barberias.find((item) => item.id === activeBarberiaId) ?? null;

  function renderSidebarFrame(content: ReactNode, mode: 'desktop' | 'mobile') {
    return (
      <aside className={`app-sidebar ${mode === 'desktop' ? 'app-sidebar-desktop' : 'app-sidebar-mobile'} ${collapsed ? 'app-sidebar-collapsed' : ''} ${mode === 'mobile' && mobileOpen ? 'app-sidebar-open' : ''}`}>
        {content}
      </aside>
    );
  }

  function renderSuperadminSidebarContent() {
    return (
      <>
        <div className="sidebar-header-row">
          <BrandLogo collapsed={collapsed} />
          <button type="button" onClick={onToggleCollapse} className="sidebar-collapse-button hidden xl:inline-flex" aria-label={collapsed ? t('common.aria.expandSidebar') : t('common.aria.collapseSidebar')}>
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <button type="button" onClick={onCloseMobile} className="sidebar-icon-button xl:hidden" aria-label={t('common.aria.closeNavigation')}>
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-scroll mt-8 flex-1 space-y-3 overflow-y-auto pr-2">
          <div className="space-y-3">
            <SidebarGroupBlock
              group={superadminDashboardGroup}
              collapsed={collapsed}
              expanded={Boolean(superadminDashboardExpanded)}
              onToggle={() => toggleGroup(superadminDashboardGroup.key)}
              onNavigate={() => {
                if (collapsed) {
                  onToggleCollapse();
                  return;
                }
                handleNavigate();
              }}
            />
          </div>

          <div className="sidebar-divider" />

          <div className="space-y-2">
            <SidebarLeafLink key="superadmin-cuentas" item={{ key: 'superadmin-cuentas', label: 'Cuentas', path: '/app/sistema/cuentas', icon: <Users size={18} />, activePaths: ['/app/sistema/cuentas'] }} collapsed={collapsed} onNavigate={handleNavigate} />
            <SidebarLeafLink key="superadmin-usuarios" item={{ key: 'superadmin-usuarios', label: 'Usuarios', path: '/app/sistema/usuarios', icon: <Users size={18} />, activePaths: ['/app/sistema/usuarios'] }} collapsed={collapsed} onNavigate={handleNavigate} />
            <SidebarLeafLink key="superadmin-beneficios" item={{ key: 'superadmin-beneficios', label: 'Beneficios', path: '/app/sistema/beneficios', icon: <Gift size={18} />, activePaths: ['/app/sistema/beneficios'] }} collapsed={collapsed} onNavigate={handleNavigate} />
            <SidebarLeafLink key="superadmin-marketing" item={{ key: 'superadmin-marketing', label: 'Marketing', path: '/app/sistema/marketing', icon: <Megaphone size={18} />, activePaths: ['/app/sistema/marketing', '/app/sistema/marketing/importador-geografico'] }} collapsed={collapsed} onNavigate={handleNavigate} />
            <SidebarLeafLink key="superadmin-referidos" item={{ key: 'superadmin-referidos', label: 'Referentes', path: '/app/sistema/referidos', icon: <Gift size={18} />, activePaths: ['/app/sistema/referidos'] }} collapsed={collapsed} onNavigate={handleNavigate} />
            <SidebarLeafLink key="superadmin-notificaciones" item={{ key: 'superadmin-notificaciones', label: 'Notificaciones', path: '/app/sistema/notificaciones', icon: <Bell size={18} />, activePaths: ['/app/sistema/notificaciones'] }} collapsed={collapsed} onNavigate={handleNavigate} />
          </div>

          <div className="sidebar-divider" />

          <div className="space-y-3">
            <SidebarGroupBlock
              group={superadminConfigurationGroup}
              collapsed={collapsed}
              expanded={Boolean(superadminConfigurationExpanded)}
              onToggle={() => toggleGroup(superadminConfigurationGroup.key)}
              onNavigate={() => {
                if (collapsed) {
                  onToggleCollapse();
                  return;
                }
                handleNavigate();
              }}
            />
          </div>
        </nav>

        <div className="border-t border-white/10 pt-4">
          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              <Link
                to="/app/configuracion/seguridad"
                title="Cuenta"
                className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-stone-100 transition hover:bg-white/10"
                onClick={handleNavigate}
              >
                <UserCircle2 size={16} />
              </Link>
              <button
                type="button"
                title="Salir"
                onClick={logout}
                className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-stone-100 transition hover:bg-white/10"
              >
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <div className="rounded-3xl border border-white/10 bg-white/5 px-4 py-3 text-stone-100">
              <p className="text-sm font-semibold leading-5">Superadmin · {superadminName}</p>
              <p className="mt-1 text-xs text-stone-400">{activeSuperadminAccount?.nombre ?? 'Sin cuenta activa'}</p>
              <div className="mt-3 flex gap-2">
                <Link
                  to="/app/configuracion/seguridad"
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-stone-100 transition hover:bg-white/10"
                  onClick={handleNavigate}
                >
                  <UserCircle2 size={14} />
                  Cuenta
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-stone-100 transition hover:bg-white/10"
                >
                  <LogOut size={14} />
                  Salir
                </button>
              </div>
            </div>
          )}
        </div>
      </>
    );
  }

  function renderOperationalSidebarContent() {
    return (
      <>
        <div className="sidebar-header-row">
          <BrandLogo collapsed={collapsed} compact={operationalBrand.brandKey === 'turnoconsulta'} productProfile={operationalBrand.brandKey === 'turnogestor' ? null : account?.productProfile} />
          <button type="button" onClick={onToggleCollapse} className="sidebar-collapse-button hidden xl:inline-flex" aria-label={collapsed ? t('common.aria.expandSidebar') : t('common.aria.collapseSidebar')}>
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <button type="button" onClick={onCloseMobile} className="sidebar-icon-button xl:hidden" aria-label={t('common.aria.closeNavigation')}>
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-scroll mt-8 flex-1 space-y-3 overflow-y-auto pr-2">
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
          </div>
        </nav>
      </>
    );
  }

  const sidebarContent = canAccessSystem ? renderSuperadminSidebarContent() : renderOperationalSidebarContent();
  const mobileSidebarLayer = mobileOpen ? createPortal(
    <>
      <div className={`sidebar-backdrop ${mobileOpen ? 'sidebar-backdrop-open' : ''}`} onClick={onCloseMobile} aria-hidden={!mobileOpen} />
      {renderSidebarFrame(sidebarContent, 'mobile')}
    </>,
    document.body,
  ) : null;

  return (
    <>
      {renderSidebarFrame(sidebarContent, 'desktop')}
      {mobileSidebarLayer}
    </>
  );
}
