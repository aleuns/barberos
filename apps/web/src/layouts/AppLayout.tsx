import { Menu } from 'lucide-react';
import { useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { AppSidebar } from './AppSidebar';
import { useAuth } from '../lib/auth';
import { useI18n } from '../shared/i18n/i18n';

export function AppLayout() {
  const { user, barberias, activeBarberiaId, sucursales, activeSucursalId, allSucursales, impersonation, canAccessSystem, canUseAllSucursales, selectBarberia, selectSucursal, stopOwnerImpersonation, logout, showOperationalContextSelectors, localSuperadminTwoFactorBypassEnabled } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const navigate = useNavigate();
  const { t } = useI18n();
  const userName = user ? `${user.nombre} ${user.apellido}` : t('common.guest');
  const isAdministrator = canAccessSystem;
  const showSuperadminGlobalChrome = canAccessSystem && !showOperationalContextSelectors;
  const compactOperationalChrome = isAdministrator || Boolean(impersonation?.active);
  const activeAccount = barberias.find((item) => item.id === activeBarberiaId) ?? barberias[0] ?? null;
  const canSwitchBarberia = barberias.length > 1;
  const activeBranch = allSucursales
    ? { id: '__all__', nombre: 'Todas las sucursales', activa: true }
    : sucursales.find((item) => item.id === activeSucursalId) ?? sucursales[0] ?? null;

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

        <div className="min-w-0 flex-1 xl:pl-0">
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
            <header className={`flex flex-col gap-3 border-b border-stone-200/70 bg-white/85 px-6 backdrop-blur md:flex-row md:items-center md:justify-between ${compactOperationalChrome ? 'py-3' : 'py-5'}`}>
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
                        <span className="block text-[11px] font-semibold uppercase tracking-[0.22em] text-stone-500">Barbería activa</span>
                        <select
                          value={activeBarberiaId ?? ''}
                          onChange={(event) => void selectBarberia(event.target.value)}
                          className="mt-2 w-full bg-transparent text-sm font-semibold text-ink outline-none"
                        >
                          <option value="">Seleccionar barbería</option>
                          {barberias.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.nombre}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <div className={`rounded-2xl border border-stone-200 bg-stone-50 px-4 shadow-sm ${compactOperationalChrome ? 'min-w-[220px] py-2.5' : 'min-w-[260px] py-3'}`}>
                        <span className="block text-[11px] font-semibold uppercase tracking-[0.22em] text-stone-500">Barbería activa</span>
                        <span className="mt-2 block text-sm font-semibold text-ink">{activeAccount?.nombre ?? 'Barbería no disponible'}</span>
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
          )}
          <main className="p-6 md:p-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
