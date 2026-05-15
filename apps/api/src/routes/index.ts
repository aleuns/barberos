import { FastifyInstance } from 'fastify';
import { registerAuthRoutes } from '../modules/auth';
import { registerBarberiaRoutes } from '../modules/barberias';
import { registerDashboardRoutes } from '../modules/dashboard';
import { registerClienteRoutes } from '../modules/clientes';
import { registerBarberoRoutes } from '../modules/barberos';
import { registerServicioRoutes } from '../modules/servicios';
import { registerProductoRoutes } from '../modules/productos';
import { registerInventarioRoutes } from '../modules/inventario';
import { registerPaymentRoutes } from '../modules/payments';
import { registerProveedorRoutes } from '../modules/proveedores';
import { registerCompraRoutes } from '../modules/compras';
import { registerTurnoRoutes } from '../modules/turnos';
import { registerMovimientoRoutes } from '../modules/movimientos-caja';
import { registerVentaRoutes } from '../modules/ventas';
import { registerCajaRoutes } from '../modules/caja';
import { registerPublicRoutes } from '../modules/public';
import { registerReporteRoutes } from '../modules/reportes';

export async function registerRoutes(app: FastifyInstance) {
  await registerPublicRoutes(app);
  await registerAuthRoutes(app);
  await registerBarberiaRoutes(app);
  await registerDashboardRoutes(app);
  await registerClienteRoutes(app);
  await registerBarberoRoutes(app);
  await registerServicioRoutes(app);
  await registerProductoRoutes(app);
  await registerInventarioRoutes(app);
  await registerPaymentRoutes(app);
  await registerProveedorRoutes(app);
  await registerCompraRoutes(app);
  await registerTurnoRoutes(app);
  await registerMovimientoRoutes(app);
  await registerVentaRoutes(app);
  await registerCajaRoutes(app);
  await registerReporteRoutes(app);
}
