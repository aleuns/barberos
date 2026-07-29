import { Menu } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { AppSidebar } from './AppSidebar';
import { useAuth } from '../lib/auth';
import { MobileContextSwitcher } from '../shared/components/mobile/MobileContextSwitcher';
import { MobileFiltersSheet } from '../shared/components/mobile/MobileFiltersSheet';
import { MobileOperationalHeader } from '../shared/components/mobile/MobileOperationalHeader';
import { MobileScreenActionsBar } from '../shared/components/mobile/MobileScreenActionsBar';
import { useIsMobileLayout } from '../shared/hooks/useIsMobileLayout';
import { useI18n } from '../shared/i18n/i18n';
import { MobileOperationalChromeProvider, useMobileOperationalChromeState } from '../shared/mobile/MobileOperationalChromeContext';

function AppLayoutContent() {
  const { user, account, barberias, activeBarberiaId, sucursales, activeSucursalId, allSucursales, impersonation, canAccessSystem, canUseAllSucursales, selectBarberia, selectSucursal, stopOwnerImpersonation, logout, showOperationalContextSelectors, localSuperadminTwoFactorBypassEnabled } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [mobileContextOpen, setMobileContextOpen] = useState(false);
  const navigate = useNavigate();
  const isMobileLayout = useIsMobileLayout();
  const { config: mobileChrome } = useMobileOperationalChromeState();
  const { t } = useI18n();
  const userName = user ? `${user.nombre} ${user.apellido}` : t('common.guest');
  const isAdministrator = canAccessSystem;
  const showSuperadminGlobalChrome = canAccessSystem && !showOperationalContextSelectors;
  const compactOperationalChrome = isAdministrator || Boolean(impersonation?.active);
  const activeAccount = barberias.find((item) => item.id === activeBarberiaId) ?? barberias[0] ?? null;
  const specialtyName = account?.productProfile?.specialty?.name ?? null;
  const activeAccountLabel = activeAccount?.nombre ?? specialtyName ?? 'Negocio no disponible';
  const activeAccountHeading = activeAccount ? 'Negocio activo' : specialtyName ? 'Especialidad configurada' : 'Negocio activo';
  const canSwitchBarberia = barberias.length > 1;
  const activeBranch = allSucursales
    ? { id: '__all__', nombre: 'Todas las sucursales', activa: true }
    : sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null;
  const mobileTitle = mobileChrome?.title ?? 'Operaciones';
  const contextSummary = `${activeAccount?.nombre ?? 'Cuenta seleccionada'} / ${activeBranch?.nombre ?? 'Sucursal no disponible'}`;
  const mobileOperationalVars = useMemo(() => ({
    '--mobile-header-height': '7.5rem',
    '--mobile-actions-height': mobileChrome?.actions ? '4.5rem' : '0px',
    '--mobile-sticky-offset': mobileChrome?.actions ? 'calc(7.5rem + 4.5rem)' : '7.5rem',
  }) as CSSProperties, [mobileChrome?.actions]);

  async function handleStopOwnerImpersonation() {
    await stopOwnerImpersonation();
    navigate('/app/sistema/dashboard/resumen-ejecutivo', { replace: true });
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#f4efe4,_#f8f5ee_42%,_#fdfcf9)] text-ink">
      <div className="mx-auto flex min-h-screen max-w-[1680px]">
        <AppSidebar
          collapsed={sidebarCollapsed}
          mobileOpen={sidebarMobileOpen}
          onToggleCollapse={() => setSidebarCollapsed((current) => !current)}
          onCloseMobile={() => setSidebarMobileOpen(false)}
        />

        <div className="min-w-0 flex-1 xl:pl-0" style={mobileOperationalVars}>
          {localSuperadminTwoFactorBypassEnabled ? (
            <div className="border-b border-red-200 bg-red-50 px-6 py-2 text-xs font-medium text-red-900 md:text-sm">
              <p><span className="font-semibold uppercase tracking-[0.14em]">Bypass local de 2FA activo</span> <span aria-hidden="true">—</span> La restricción obligatoria de 2FA para Superadmin está deshabilitada por configuración local de desarrollo.</p>
            </div>
          ) : null}
          {impersonation?.active ? (
            <div className="flex flex-col gap-2 border-b border-amber-300 bg-amber-50 px-6 py-3 text-sm text-amber-950 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em]">Ver como Owner</p>
                <p className="mt-0.5 font-medium">{impersonation.targetBusinessName ?? activeAccount?.nombre ?? 'Cuenta seleccionada'}</p>
              </div>
              <button type="button" onClick={() => void handleStopOwnerImpersonation()} className="rounded-2xl border border-amber-700 px-4 py-2 font-semibold text-amber-900 transition hover:bg-amber-100">
                Volver a Superadmin
              </button>
            </div>
          ) : null}
          {showSuperadminGlobalChrome ? (
            <div className="px-6 pt-4 xl:hidden">
              <button
                type="button"
                className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-stone-300 bg-white text-stone-700 shadow-sm"
                onClick={() => setSidebarMobileOpen(true)}
                aria-label={t('common.aria.openNavigation')}
              >
                <Menu size={18} />
              </button>
            </div>
          ) : (
            <>
              {isMobileLayout && showOperationalContextSelectors ? (
                <div className="sticky top-0 z-[60] lg:hidden">
                  <MobileOperationalHeader
                    title={mobileTitle}
                    contextSummary={contextSummary}
                    onOpenMenu={() => setSidebarMobileOpen(true)}
                    contextSwitcher={(
                      <MobileContextSwitcher
                        open={mobileContextOpen}
                        onOpen={() => setMobileContextOpen(true)}
                        onClose={() => setMobileContextOpen(false)}
                        businessLabel={activeAccountLabel}
                        businessHeading={activeAccountHeading}
                        sucursalLabel={activeBranch?.nombre ?? 'Sucursal no disponible'}
                        barberias={barberias.map((item) => ({ id: item.id, nombre: item.nombre }))}
                        activeBarberiaId={activeBarberiaId}
                        sucursales={sucursales.map((item) => ({ id: item.id, nombre: item.nombre }))}
                        activeSucursalId={activeSucursalId}
                        canSwitchBarberia={canSwitchBarberia}
                        canUseAllSucursales={canUseAllSucursales}
                        allSucursales={allSucursales}
                        onSelectBarberia={(barberiaId) => void selectBarberia(barberiaId)}
                        onSelectSucursal={(sucursalId) => void selectSucursal(sucursalId)}
                      />
                    )}
                  />
                  {mobileChrome?.actions ? <MobileScreenActionsBar>{mobileChrome.actions}</MobileScreenActionsBar> : null}
                </div>
              ) : null}

              <header className={`hidden flex-col gap-3 border-b border-stone-200/70 bg-white/85 px-6 backdrop-blur md:flex-row md:items-center md:justify-between lg:flex ${compactOperationalChrome ? 'py-3' : 'py-5'}`}>
                <div>
                  <button
                    type="button"
                    className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-stone-300 bg-white text-stone-700 shadow-sm xl:hidden"
                    onClick={() => setSidebarMobileOpen(true)}
                    aria-label={t('common.aria.openNavigation')}
                  >
                    <Menu size={18} />
                  </button>
                  <p className="text-sm uppercase tracking-[0.25em] text-copper">{t('layout.adminPanel')}</p>
                  <h2 className={`font-display font-semibold ${compactOperationalChrome ? 'text-2xl' : 'text-3xl'}`}>{userName}</h2>
                  {!compactOperationalChrome ? <p className="mt-1 text-sm text-stone-500">{t('layout.operationsSummary')}</p> : null}
                </div>
                <div className={`flex flex-col md:flex-row md:items-center ${compactOperationalChrome ? 'gap-2' : 'gap-3'}`}>
                  {showOperationalContextSelectors ? (
                    <>
                      {canSwitchBarberia ? (
                        <label className={`rounded-2xl border border-stone-300 bg-white px-4 shadow-sm ${compactOperationalChrome ? 'min-w-[220px] py-2.5' : 'min-w-[260px] py-3'}`}>
                          <span className="block text-[11px] font-semibold uppercase tracking-[0.22em] text-stone-500">Negocio activo</span>
                          <select
                            value={activeBarberiaId ?? ''}
                            onChange={(event) => void selectBarberia(event.target.value)}
                            className="mt-2 w-full bg-transparent text-sm font-semibold text-ink outline-none"
                          >
                            <option value="">Seleccionar negocio</option>
                            {barberias.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.nombre}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <div className={`rounded-2xl border border-stone-200 bg-stone-50 px-4 shadow-sm ${compactOperationalChrome ? 'min-w-[220px] py-2.5' : 'min-w-[260px] py-3'}`}>
                          <span className="block text-[11px] font-semibold uppercase tracking-[0.22em] text-stone-500">{activeAccountHeading}</span>
                          <span className="mt-2 block text-sm font-semibold text-ink">{activeAccountLabel}</span>
                        </div>
                      )}
                      {sucursales.length > 1 || canUseAllSucursales ? (
                        <label className={`rounded-2xl border border-stone-300 bg-white px-4 shadow-sm ${compactOperationalChrome ? 'min-w-[220px] py-2.5' : 'min-w-[260px] py-3'}`}>
                          <span className="block text-[11px] font-semibold uppercase tracking-[0.22em] text-stone-500">Sucursal activa</span>
                          <select
                            value={allSucursales ? '__all__' : activeSucursalId ?? ''}
                            onChange={(event) => void selectSucursal(event.target.value === '__all__' ? null : event.target.value)}
                            className="mt-2 w-full bg-transparent text-sm font-semibold text-ink outline-none"
                          >
                            {canUseAllSucursales ? <option value="__all__">Todas las sucursales</option> : null}
                            {sucursales.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.nombre}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <div className={`rounded-2xl border border-stone-200 bg-stone-50 px-4 shadow-sm ${compactOperationalChrome ? 'min-w-[220px] py-2.5' : 'min-w-[260px] py-3'}`}>
                          <span className="block text-[11px] font-semibold uppercase tracking-[0.22em] text-stone-500">Sucursal activa</span>
                          <span className="mt-2 block text-sm font-semibold text-ink">{activeBranch?.nombre ?? 'Sucursal no disponible'}</span>
                        </div>
                      )}
                    </>
                  ) : null}
                  <button onClick={logout} className={`rounded-2xl bg-stone-950 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-black ${compactOperationalChrome ? 'py-2.5' : 'py-3'}`}>
                    {t('common.actions.logout')}
                  </button>
                </div>
              </header>
            </>
          )}
          <main className={isMobileLayout && showOperationalContextSelectors ? 'p-4 md:p-8' : 'p-6 md:p-8'}>
            <Outlet />
          </main>
          {mobileChrome?.filtersSheet ? (
            <MobileFiltersSheet
              open={mobileChrome.filtersSheet.open}
              title={mobileChrome.filtersSheet.title}
              description={mobileChrome.filtersSheet.description}
              activeCount={mobileChrome.filtersSheet.activeCount}
              onClose={mobileChrome.filtersSheet.onClose}
              onApply={mobileChrome.filtersSheet.onApply}
              onClear={mobileChrome.filtersSheet.onClear}
              applyLabel={mobileChrome.filtersSheet.applyLabel}
              clearLabel={mobileChrome.filtersSheet.clearLabel}
              cancelLabel={mobileChrome.filtersSheet.cancelLabel}
              clearDisabled={mobileChrome.filtersSheet.clearDisabled}
            >
              {mobileChrome.filtersSheet.content}
            </MobileFiltersSheet>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function AppLayout() {
  return (
    <MobileOperationalChromeProvider>
      <AppLayoutContent />
    </MobileOperationalChromeProvider>
  );
}
