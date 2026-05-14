import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';

const appModules = [
  { key: 'dashboard', label: 'Dashboard', path: '/app/dashboard' },
  { key: 'turnos', label: 'Turnos', path: '/app/turnos' },
  { key: 'clientes', label: 'Clientes', path: '/app/clientes' },
  { key: 'barberos', label: 'Barberos', path: '/app/barberos' },
  { key: 'servicios', label: 'Servicios', path: '/app/servicios' },
  { key: 'productos', label: 'Inventario', path: '/app/productos' },
  { key: 'proveedores', label: 'Proveedores', path: '/app/proveedores' },
  { key: 'compras', label: 'Compras', path: '/app/compras' },
  { key: 'ventas', label: 'Ventas', path: '/app/ventas' },
  { key: 'caja-diaria', label: 'Caja diaria', path: '/app/caja-diaria' },
  { key: 'caja-mensual', label: 'Caja mensual', path: '/app/caja-mensual' },
  { key: 'reportes', label: 'Reportes', path: '/app/reportes' },
  { key: 'configuracion', label: 'Configuración', path: '/app/configuracion' },
] as const;

export function AppLayout() {
  const { user, barberias, activeBarberiaId, selectBarberia, logout } = useAuth();

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#f5efe4,_#f7f7f5_48%,_#ffffff)] text-ink">
      <div className="mx-auto grid min-h-screen max-w-[1600px] grid-cols-1 xl:grid-cols-[280px,1fr]">
        <aside className="border-r border-stone-200 bg-ink px-6 py-8 text-white">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-white/60">SaaS</p>
            <h1 className="mt-3 font-display text-4xl leading-none">BARBERIA Manager</h1>
          </div>
          <nav className="mt-10 space-y-2">
            {appModules.map((item) => (
              <NavLink
                key={item.key}
                to={item.path}
                className={({ isActive }) =>
                  `block rounded-2xl px-4 py-3 transition ${isActive ? 'bg-white text-ink' : 'text-white/72 hover:bg-white/10 hover:text-white'}`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </aside>

        <div>
          <header className="flex flex-col gap-4 border-b border-stone-200 bg-white/80 px-6 py-5 backdrop-blur md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.25em] text-copper">Panel administrativo</p>
              <h2 className="font-display text-3xl">{user ? `${user.nombre} ${user.apellido}` : 'Invitado'}</h2>
            </div>
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <select
                value={activeBarberiaId ?? ''}
                onChange={(event) => void selectBarberia(event.target.value)}
                className="rounded-2xl border border-stone-300 bg-white px-4 py-3"
              >
                <option value="">Seleccionar barbería</option>
                {barberias.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.nombre}
                  </option>
                ))}
              </select>
              <button onClick={logout} className="rounded-2xl bg-copper px-4 py-3 text-sm font-semibold text-white">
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
