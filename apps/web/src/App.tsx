import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { useAuth } from './lib/auth';
import { accountHasFeature, getSubscriptionRedirectPath, type FrontendAccountFeature } from './lib/accountPlan';
import { useOnboarding } from './lib/onboarding';
import { LoginPage } from './pages/LoginPage';
import { PaymentCancelledPage } from './pages/PaymentCancelledPage';
import { PaymentFailurePage } from './pages/PaymentFailurePage';
import { PaymentPendingPage } from './pages/PaymentPendingPage';
import { PaymentSuspendedPage } from './pages/PaymentSuspendedPage';
import { PaymentSuccessPage } from './pages/PaymentSuccessPage';
import { RegisterPage } from './pages/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';
import { ClientesPage } from './pages/ClientesPage';
import { BarberosPage } from './pages/BarberosPage';
import { ServiciosPage } from './pages/ServiciosPage';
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

function Protected() {
  const { token, loading, account, accessDecision } = useAuth();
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
  const paymentRedirect = accessDecision?.canAccessDashboard === false ? accessDecision.redirectTo : getSubscriptionRedirectPath(account?.subscription?.status);
  if (paymentRedirect && paymentRedirect !== '/app') {
    return <Navigate to={paymentRedirect} replace />;
  }
  return <AppLayout />;
}

function AppEntry() {
  const { activeBarberiaId } = useAuth();
  const { completed, skipped } = useOnboarding();

  if (!completed && !skipped) {
    return <Navigate to="/app/onboarding" replace />;
  }

  if (!activeBarberiaId) {
    return <Navigate to="/app/configuracion" replace />;
  }

  return <Navigate to="/app/dashboard" replace />;
}

function OperationalGate() {
  const { activeBarberiaId } = useAuth();
  const { completed, skipped } = useOnboarding();

  if (!completed && !skipped) {
    return <Navigate to="/app/onboarding" replace />;
  }

  if (!activeBarberiaId) {
    return <Navigate to="/app/configuracion" replace />;
  }

  return <Outlet />;
}

function ConfigurationGate() {
  const { completed, skipped } = useOnboarding();

  if (!completed && !skipped) {
    return <Navigate to="/app/onboarding" replace />;
  }

  return <ConfiguracionPage />;
}

function FeatureGate({ feature, children }: { feature: FrontendAccountFeature; children: JSX.Element }) {
  const { account } = useAuth();

  if (!accountHasFeature(account?.plan, feature)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/registro" element={<RegisterPage />} />
      <Route path="/payment/success" element={<PaymentSuccessPage />} />
      <Route path="/payment/pending" element={<PaymentPendingPage />} />
      <Route path="/payment/failure" element={<PaymentFailurePage />} />
      <Route path="/payment/suspended" element={<PaymentSuspendedPage />} />
      <Route path="/payment/cancelled" element={<PaymentCancelledPage />} />
      <Route path="/turnos/:accountSlug" element={<PublicBookingPage />} />
      <Route path="/app" element={<Protected />}>
        <Route index element={<AppEntry />} />
        <Route path="onboarding" element={<OnboardingPage />} />
        <Route path="configuracion" element={<ConfigurationGate />} />
        <Route element={<OperationalGate />}>
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="clientes" element={<ClientesPage />} />
          <Route path="barberos" element={<BarberosPage />} />
          <Route path="servicios" element={<ServiciosPage />} />
          <Route path="productos" element={<FeatureGate feature="ADVANCED_INVENTORY"><ProductosPage /></FeatureGate>} />
          <Route path="proveedores" element={<FeatureGate feature="PURCHASING"><ProveedoresPage /></FeatureGate>} />
          <Route path="compras" element={<FeatureGate feature="PURCHASING"><ComprasPage /></FeatureGate>} />
          <Route path="turnos" element={<TurnosPage />} />
          <Route path="ventas" element={<VentasPage />} />
          <Route path="caja-diaria" element={<CajaDiariaPage />} />
          <Route path="caja-mensual" element={<CajaMensualPage />} />
          <Route path="reportes" element={<ReportesPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  );
}
