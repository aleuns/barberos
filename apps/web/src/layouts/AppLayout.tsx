import { Menu } from 'lucide-react';
import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { AppSidebar } from './AppSidebar';
import { useAuth } from '../lib/auth';

export function AppLayout() {
  const { user, barberias, activeBarberiaId, selectBarberia, logout } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#f4efe4,_#f8f5ee_42%,_#fdfcf9)] text-ink">
      <div className="mx-auto flex min-h-screen max-w-[1680px]">
        <AppSidebar
          collapsed={sidebarCollapsed}
          mobileOpen={sidebarMobileOpen}
          userName={user ? `${user.nombre} ${user.apellido}` : 'Invitado'}
          onToggleCollapse={() => setSidebarCollapsed((current) => !current)}
          onCloseMobile={() => setSidebarMobileOpen(false)}
        />

        <div className="min-w-0 flex-1 xl:pl-0">
          <header className="flex flex-col gap-4 border-b border-stone-200/70 bg-white/85 px-6 py-5 backdrop-blur md:flex-row md:items-center md:justify-between">
            <div>
              <button
                type="button"
                className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-stone-300 bg-white text-stone-700 shadow-sm xl:hidden"
                onClick={() => setSidebarMobileOpen(true)}
                aria-label="Abrir navegación"
              >
                <Menu size={18} />
              </button>
              <p className="text-sm uppercase tracking-[0.25em] text-copper">Panel administrativo</p>
              <h2 className="font-display text-3xl font-semibold">{user ? `${user.nombre} ${user.apellido}` : 'Invitado'}</h2>
              <p className="mt-1 text-sm text-stone-500">Operación diaria, ventas, compras y agenda desde un solo lugar.</p>
            </div>
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <select
                value={activeBarberiaId ?? ''}
                onChange={(event) => void selectBarberia(event.target.value)}
                className="rounded-2xl border border-stone-300 bg-white px-4 py-3 shadow-sm"
              >
                <option value="">Seleccionar barbería</option>
                {barberias.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.nombre}
                  </option>
                ))}
              </select>
              <button onClick={logout} className="rounded-2xl bg-stone-950 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-black">
                Cerrar sesión
              </button>
            </div>
          </header>
          <main className="p-6 md:p-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
