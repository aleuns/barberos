import { Suspense, lazy, useEffect } from 'react';
import { initMetaPixel, trackMetaPageView } from '@barberos/shared';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { useAuth } from './lib/auth';
import { accountHasFeature, getSubscriptionRedirectPath, type FrontendAccountFeature } from './lib/accountPlan';
import { useOnboarding } from './lib/onboarding';
import { canAccessPermission, getActiveBarberiaRole, type AppPermission } from './lib/permissions';
import { canAccessReportsCenter, resolveInsightsRole } from './lib/insights';
import { smokeLoginEnabled } from './lib/runtimeEnv';
import { LoginPage } from './pages/LoginPage';
import { PaymentCancelledPage } from './pages/PaymentCancelledPage';
import { PaymentFailurePage } from './pages/PaymentFailurePage';
import { PaymentMercadoPagoReturnPage } from './pages/PaymentMercadoPagoReturnPage';
import { PaymentPendingPage } from './pages/PaymentPendingPage';
import { PaymentSuspendedPage } from './pages/PaymentSuspendedPage';
import { PaymentSuccessPage } from './pages/PaymentSuccessPage';
import { RegisterPage } from './pages/RegisterPage';
import { SpecialtyStartPage } from './pages/SpecialtyStartPage';
import { DashboardPage } from './pages/DashboardPage';
import { ClientesPage } from './pages/ClientesPage';
import { BarberosPage } from './pages/BarberosPage';
import { ServiciosPage } from './pages/ServiciosPage';
import { InventarioPage } from './pages/InventarioPage';
import { ProductosPage } from './pages/ProductosPage';
import { ProveedoresPage } from './pages/ProveedoresPage';
import { ComprasPage } from './pages/ComprasPage';
import { TurnosPage } from './pages/TurnosPage';
import { VentasPage } from './pages/VentasPage';
import { CajaDiariaPage } from './pages/CajaDiariaPage';
import { CajaMensualPage } from './pages/CajaMensualPage';
import { ReportesPage } from './pages/ReportesPage';
import { ConfiguracionPage } from './pages/ConfiguracionPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { PublicBookingPage } from './pages/PublicBookingPage';
import { PublicBookingCustomerPortalPage } from './pages/PublicBookingCustomerPortalPage';
import { PublicLandingPage } from './pages/PublicLandingPage';
import { PublicBookingRequestsPage } from './pages/PublicBookingRequestsPage';
import { WhatsAppInboxPage } from './pages/WhatsAppInboxPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfessionalProfilePage } from './pages/ProfessionalProfilePage';
import { ReferralsPage } from './pages/ReferralsPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { SystemStatusPage } from './pages/SystemStatusPage';
import { SystemAccountsPage } from './pages/SystemAccountsPage';
import { SystemUsersPage } from './pages/SystemUsersPage';
import { SystemBenefitsPage } from './pages/SystemBenefitsPage';
import { SystemAccountsDashboardPage } from './pages/SystemAccountsDashboardPage';
import { SystemPlansPage } from './pages/SystemPlansPage';
import { SystemProviderSelectionPage } from './pages/SystemProviderSelectionPage';
import { SystemRevenuePage } from './pages/SystemRevenuePage';
import { SystemBarbershopPerformancePage } from './pages/SystemBarbershopPerformancePage';
import { SystemReferralsDashboardPage } from './pages/SystemReferralsDashboardPage';
import { SystemRisksPage } from './pages/SystemRisksPage';
import { SystemSubscriptionsPage } from './pages/SystemSubscriptionsPage';
import { SystemVersionsPage } from './pages/SystemVersionsPage';
import { SystemMercadoPagoPage } from './pages/SystemMercadoPagoPage';
import { SystemLandingAssistantPage } from './pages/SystemLandingAssistantPage';
import { SystemMessageEnginePage } from './pages/SystemMessageEnginePage';
import { SystemSecurityPage } from './pages/SystemSecurityPage';
import { SystemBackupsPage } from './pages/SystemBackupsPage';
import { SystemAlertsPage } from './pages/SystemAlertsPage';
import { SystemAuditPage } from './pages/SystemAuditPage';
import { SystemReferralsPage } from './pages/SystemReferralsPage';
import { SystemMarketingPage } from './pages/SystemMarketingPage';
import { SystemSpecialtiesPage } from './pages/SystemSpecialtiesPage';
import { SystemServicePresetsPage } from './pages/SystemServicePresetsPage';
import { SystemPlaceholderPage } from './pages/SystemPlaceholderPage';
import { AccountUsersPage } from './pages/AccountUsersPage';
import { resolveHostLandingSlug } from './lib/publicLandingRouting';

const SmokeLoginPage = smokeLoginEnabled ? lazy(() => import('./pages/SmokeLoginPage').then((module) => ({ default: module.SmokeLoginPage }))) : null;

function Protected() {
  const { token, loading, account, accessDecision, bypassAccountStatusRedirect } = useAuth();
  const { loading: onboardingLoading } = useOnboarding();
  if (loading) {
    return <div className="grid min-h-screen place-items-center text-stone-500">Cargando...</div>;
  }
  if (onboardingLoading) {
    return <div className="grid min-h-screen place-items-center text-stone-500">Preparando onboarding...</div>;
  }
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  const paymentRedirect = bypassAccountStatusRedirect
    ? null
    : accessDecision
      ? accessDecision.canAccessDashboard
        ? accessDecision.redirectTo
        : accessDecision.redirectTo
      : getSubscriptionRedirectPath(account?.subscription?.status, account?.subscription?.activatedAt ?? null);
  if (paymentRedirect && paymentRedirect !== '/app') {
    return <Navigate to={paymentRedirect} replace />;
  }
  return <AppLayout />;
}

function AppEntry() {
  const { barberias, activeBarberiaId, sessionMode } = useAuth();
  const { completed, skipped } = useOnboarding();
  const hasOperationalSetup = barberias.length > 0;

  if (sessionMode === 'PLATFORM_SUPERADMIN') {
    return <Navigate to="/app/sistema/dashboard/resumen-ejecutivo" replace />;
  }

  if (!completed && !skipped && !hasOperationalSetup) {
    return <Navigate to="/app/onboarding" replace />;
  }

  if (!activeBarberiaId) {
    return <Navigate to="/app/configuracion" replace />;
  }

  return <Navigate to="/app/dashboard" replace />;
}

function OnboardingGate({ children }: { children: JSX.Element }) {
  const { sessionMode } = useAuth();

  if (sessionMode === 'PLATFORM_SUPERADMIN') {
    return <Navigate to="/app/sistema/dashboard/resumen-ejecutivo" replace />;
  }

  return children;
}

function OperationalGate() {
  const { barberias, activeBarberiaId, sessionMode } = useAuth();
  const { completed, skipped } = useOnboarding();
  const hasOperationalSetup = barberias.length > 0;

  if (sessionMode !== 'PLATFORM_SUPERADMIN' && !completed && !skipped && !hasOperationalSetup) {
    return <Navigate to="/app/onboarding" replace />;
  }

  if (!activeBarberiaId) {
    return <Navigate to="/app/configuracion" replace />;
  }

  return <Outlet />;
}

function ConfigurationGate() {
  const { effectiveRole, barberias, activeBarberiaId, configurationView, sessionMode } = useAuth();
  const { completed, skipped } = useOnboarding();
  const hasOperationalSetup = barberias.length > 0;

  if (sessionMode !== 'PLATFORM_SUPERADMIN' && !completed && !skipped && !hasOperationalSetup) {
    return <Navigate to="/app/onboarding" replace />;
  }

  if (!activeBarberiaId && hasOperationalSetup) {
    return <ConfiguracionPage />;
  }

  if (configurationView === 'SECURITY_ONLY') {
    return <ConfiguracionPage />;
  }

  if (!canAccessPermission(effectiveRole, 'settings')) {
    return <Navigate to="/app/dashboard" replace />;
  }

  return <ConfiguracionPage />;
}

function SecuritySetupGate() {
  const location = useLocation();
  const { securitySetupRequired } = useAuth();

  if (!securitySetupRequired) {
    return <Outlet />;
  }

  if (location.pathname === '/app/configuracion' || location.pathname === '/app/configuracion/seguridad') {
    return <Outlet />;
  }

  return <Navigate to="/app/configuracion/seguridad" replace />;
}

function SuperadminGate({ children }: { children: JSX.Element }) {
  const { canAccessSystem } = useAuth();

  if (!canAccessSystem) {
    return <Navigate to="/app/dashboard" replace />;
  }

  return children;
}

function FeatureGate({ feature, children }: { feature: FrontendAccountFeature; children: JSX.Element }) {
  const { account } = useAuth();

  if (!accountHasFeature(account, feature)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  return children;
}

function RoleGate({ permission, children }: { permission: AppPermission; children: JSX.Element }) {
  const { effectiveRole } = useAuth();

  if (!canAccessPermission(effectiveRole, permission)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  return children;
}

function OwnerGate({ children }: { children: JSX.Element }) {
  const { effectiveRole } = useAuth();

  if (effectiveRole !== 'OWNER') {
    return <Navigate to="/app/dashboard" replace />;
  }

  return children;
}

function BarberGate({ children }: { children: JSX.Element }) {
  const { effectiveRole } = useAuth();

  if (effectiveRole !== 'BARBERO') {
    return <Navigate to="/app/dashboard" replace />;
  }

  return children;
}

function ReportsGate({ children }: { children: JSX.Element }) {
  const { barberias, activeBarberiaId, user, isPlatformSuperadmin } = useAuth();
  const insightsRole = resolveInsightsRole({ platformRole: isPlatformSuperadmin ? user?.platformRole : 'USER', barberias, activeBarberiaId });

  if (!canAccessReportsCenter(insightsRole)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  return children;
}

function shouldTrackMetaPath(pathname: string, hostLandingSlug: string | null) {
  if (hostLandingSlug) {
    return true;
  }

  return pathname === '/login'
    || pathname.startsWith('/register')
    || pathname.startsWith('/registro')
    || pathname.startsWith('/payment/')
    || pathname.startsWith('/landing/')
    || pathname.startsWith('/turnos/')
    || pathname.startsWith('/booking/');
}

function MetaPixelTracker({ hostLandingSlug }: { hostLandingSlug: string | null }) {
  const location = useLocation();
  const metaPixelId = (import.meta.env.VITE_META_PIXEL_ID as string | undefined)?.trim() ?? '';

  useEffect(() => {
    if (!metaPixelId) {
      return;
    }

    initMetaPixel(metaPixelId, { debug: import.meta.env.DEV });
  }, [metaPixelId]);

  useEffect(() => {
    if (!metaPixelId || !shouldTrackMetaPath(location.pathname, hostLandingSlug)) {
      return;
    }

    trackMetaPageView({
      path: location.pathname,
      search: location.search,
      debug: import.meta.env.DEV,
    });
  }, [hostLandingSlug, location.pathname, location.search, metaPixelId]);

  return null;
}

export default function App() {
  const hostLandingSlug = typeof window !== 'undefined'
    ? resolveHostLandingSlug(window.location.hostname)
    : null;

  return (
    <>
      <MetaPixelTracker hostLandingSlug={hostLandingSlug} />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/smoke-login" element={smokeLoginEnabled && SmokeLoginPage ? <Suspense fallback={<div className="grid min-h-screen place-items-center text-stone-500">Cargando...</div>}><SmokeLoginPage /></Suspense> : <Navigate to="/login" replace />} />
        <Route path="/register/specialty" element={<SpecialtyStartPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/registro" element={<RegisterPage />} />
        <Route path="/payment/success" element={<PaymentSuccessPage />} />
        <Route path="/payment/pending" element={<PaymentPendingPage />} />
        <Route path="/payment/mercadopago/return" element={<PaymentMercadoPagoReturnPage />} />
        <Route path="/payment/failure" element={<PaymentFailurePage />} />
        <Route path="/payment/suspended" element={<PaymentSuspendedPage />} />
        <Route path="/payment/cancelled" element={<PaymentCancelledPage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        <Route path="/landing/:publicSlug" element={<PublicLandingPage />} />
        <Route path="/turnos/:accountSlug" element={<PublicBookingPage />} />
        <Route path="/booking/:token" element={<PublicBookingCustomerPortalPage />} />
        {hostLandingSlug ? <Route path="*" element={<PublicLandingPage publicSlug={hostLandingSlug} />} /> : null}
        <Route path="/app" element={<Protected />}>
        <Route element={<SecuritySetupGate />}>
          <Route index element={<AppEntry />} />
          <Route path="onboarding" element={<OnboardingGate><OnboardingPage /></OnboardingGate>} />
          <Route path="configuracion" element={<ConfigurationGate />} />
          <Route path="referidos" element={<OwnerGate><ReferralsPage /></OwnerGate>} />
          <Route path="mi-perfil" element={<BarberGate><ProfessionalProfilePage /></BarberGate>} />
          <Route path="configuracion/plan/estado" element={<ConfigurationGate />} />
          <Route path="configuracion/barberias" element={<ConfigurationGate />} />
          <Route path="configuracion/sucursales" element={<ConfigurationGate />} />
          <Route path="configuracion/landing" element={<ConfigurationGate />} />
          <Route path="configuracion/turnos" element={<ConfigurationGate />} />
          <Route path="configuracion/reservas-publicas" element={<ConfigurationGate />} />
          <Route path="configuracion/whatsapp" element={<ConfigurationGate />} />
          <Route path="configuracion/preferencias" element={<ConfigurationGate />} />
          <Route path="configuracion/seguridad" element={<ConfigurationGate />} />
          <Route path="configuracion/accesibilidad/idioma" element={<ConfigurationGate />} />
          <Route path="sistema" element={<Navigate to="/app/sistema/dashboard/resumen-ejecutivo" replace />} />
          <Route path="sistema/estado" element={<Navigate to="/app/sistema/dashboard/resumen-ejecutivo" replace />} />
          <Route path="sistema/cuentas" element={<SuperadminGate><SystemAccountsPage /></SuperadminGate>} />
          <Route path="sistema/usuarios" element={<SuperadminGate><SystemUsersPage /></SuperadminGate>} />
          <Route path="sistema/beneficios" element={<SuperadminGate><SystemBenefitsPage /></SuperadminGate>} />
          <Route path="sistema/marketing" element={<SuperadminGate><SystemMarketingPage /></SuperadminGate>} />
          <Route path="sistema/marketing/importador-geografico" element={<SuperadminGate><SystemMarketingPage /></SuperadminGate>} />
          <Route path="sistema/planes" element={<Navigate to="/app/sistema/configuraciones/planes" replace />} />
          <Route path="sistema/especialidades" element={<Navigate to="/app/sistema/configuraciones/especialidades" replace />} />
          <Route path="sistema/presets-servicios" element={<Navigate to="/app/sistema/configuraciones/presets-servicios" replace />} />
          <Route path="sistema/providers-saas" element={<Navigate to="/app/sistema/configuraciones/providers-saas" replace />} />
          <Route path="sistema/mensajeria" element={<Navigate to="/app/sistema/configuraciones/mensajeria" replace />} />
          <Route path="sistema/asistente-landing" element={<Navigate to="/app/sistema/configuraciones/asistente-landing" replace />} />
          <Route path="sistema/versiones" element={<Navigate to="/app/sistema/configuraciones/versiones" replace />} />
          <Route path="sistema/mercadopago" element={<Navigate to="/app/sistema/configuraciones/variables-entorno" replace />} />
          <Route path="sistema/variables-entorno" element={<Navigate to="/app/sistema/configuraciones/variables-entorno" replace />} />
          <Route path="sistema/backups" element={<Navigate to="/app/sistema/configuraciones/backups" replace />} />
          <Route path="sistema/alertas" element={<Navigate to="/app/sistema/configuraciones/alertas-tecnicas" replace />} />
          <Route path="sistema/auditoria" element={<Navigate to="/app/sistema/configuraciones/auditoria-tecnica" replace />} />
          <Route path="sistema/referidos" element={<SuperadminGate><SystemReferralsPage /></SuperadminGate>} />
          <Route path="sistema/dashboard/resumen-ejecutivo" element={<SuperadminGate><SystemStatusPage /></SuperadminGate>} />
          <Route path="sistema/dashboard/ventas-saas" element={<SuperadminGate><SystemRevenuePage /></SuperadminGate>} />
          <Route path="sistema/dashboard/suscripciones" element={<SuperadminGate><SystemSubscriptionsPage /></SuperadminGate>} />
          <Route path="sistema/dashboard/cuentas" element={<SuperadminGate><SystemAccountsDashboardPage /></SuperadminGate>} />
          <Route path="sistema/dashboard/performance-barberias" element={<SuperadminGate><SystemBarbershopPerformancePage /></SuperadminGate>} />
          <Route path="sistema/dashboard/referidos" element={<SuperadminGate><SystemReferralsDashboardPage /></SuperadminGate>} />
          <Route path="sistema/dashboard/riesgos" element={<SuperadminGate><SystemRisksPage /></SuperadminGate>} />
          <Route path="sistema/notificaciones" element={<SuperadminGate><SystemPlaceholderPage title="Notificaciones" description="Centro de notificaciones globales de Superadmin para eventos relevantes del negocio y de la operación." ctaLabel="Ver alertas técnicas" ctaTo="/app/sistema/configuraciones/alertas-tecnicas" /></SuperadminGate>} />
          <Route path="sistema/configuraciones/planes" element={<SuperadminGate><SystemPlansPage /></SuperadminGate>} />
          <Route path="sistema/configuraciones/especialidades" element={<SuperadminGate><SystemSpecialtiesPage /></SuperadminGate>} />
          <Route path="sistema/configuraciones/presets-servicios" element={<SuperadminGate><SystemServicePresetsPage /></SuperadminGate>} />
          <Route path="sistema/configuraciones/providers-saas" element={<SuperadminGate><SystemProviderSelectionPage /></SuperadminGate>} />
          <Route path="sistema/configuraciones/mensajeria" element={<SuperadminGate><SystemMessageEnginePage /></SuperadminGate>} />
          <Route path="sistema/configuraciones/asistente-landing" element={<SuperadminGate><SystemLandingAssistantPage /></SuperadminGate>} />
          <Route path="sistema/configuraciones/variables-entorno" element={<SuperadminGate><SystemMercadoPagoPage /></SuperadminGate>} />
          <Route path="sistema/configuraciones/backups" element={<SuperadminGate><SystemBackupsPage /></SuperadminGate>} />
          <Route path="sistema/configuraciones/auditoria-tecnica" element={<SuperadminGate><SystemAuditPage /></SuperadminGate>} />
          <Route path="sistema/configuraciones/versiones" element={<SuperadminGate><SystemVersionsPage /></SuperadminGate>} />
          <Route path="sistema/configuraciones/seguridad" element={<SuperadminGate><SystemSecurityPage /></SuperadminGate>} />
          <Route path="sistema/configuraciones/alertas-tecnicas" element={<SuperadminGate><SystemAlertsPage /></SuperadminGate>} />
          <Route element={<OperationalGate />}>
            <Route path="dashboard" element={<RoleGate permission="dashboard"><DashboardPage /></RoleGate>} />
            <Route path="clientes" element={<RoleGate permission="customers"><ClientesPage /></RoleGate>} />
            <Route path="barberos" element={<RoleGate permission="barbers"><BarberosPage /></RoleGate>} />
            <Route path="servicios" element={<RoleGate permission="services"><ServiciosPage /></RoleGate>} />
            <Route path="inventario" element={<RoleGate permission="inventory"><FeatureGate feature="ADVANCED_INVENTORY"><InventarioPage /></FeatureGate></RoleGate>} />
            <Route path="productos" element={<RoleGate permission="inventory"><FeatureGate feature="ADVANCED_INVENTORY"><ProductosPage /></FeatureGate></RoleGate>} />
            <Route path="proveedores" element={<RoleGate permission="suppliers"><FeatureGate feature="PURCHASING"><ProveedoresPage /></FeatureGate></RoleGate>} />
            <Route path="compras" element={<RoleGate permission="purchases"><FeatureGate feature="PURCHASING"><ComprasPage /></FeatureGate></RoleGate>} />
            <Route path="turnos" element={<RoleGate permission="appointments"><TurnosPage /></RoleGate>} />
            <Route path="solicitudes-publicas" element={<RoleGate permission="appointments"><FeatureGate feature="PUBLIC_BOOKING"><PublicBookingRequestsPage /></FeatureGate></RoleGate>} />
            <Route path="whatsapp" element={<RoleGate permission="appointments"><WhatsAppInboxPage /></RoleGate>} />
            <Route path="conversaciones" element={<RoleGate permission="appointments"><WhatsAppInboxPage /></RoleGate>} />
            <Route path="notificaciones" element={<NotificationsPage />} />
            <Route path="ventas" element={<RoleGate permission="sales"><VentasPage /></RoleGate>} />
            <Route path="caja-diaria" element={<RoleGate permission="cash"><CajaDiariaPage /></RoleGate>} />
            <Route path="caja-mensual" element={<RoleGate permission="cash"><CajaMensualPage /></RoleGate>} />
            <Route path="reportes" element={<ReportsGate><ReportesPage /></ReportsGate>} />
            <Route path="usuarios" element={<RoleGate permission="settings"><AccountUsersPage /></RoleGate>} />
          </Route>
        </Route>
        </Route>
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
    </>
  );
}
