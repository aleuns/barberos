import { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';

export async function registerReporteRoutes(app: FastifyInstance) {
  const reportAccess = [requireAuth, requireTenant, requirePermission('reports')];

  app.get('/reportes/ingresos-por-dia', { preHandler: reportAccess }, async (request) => {
    const movimientos = await prisma.movimientoCaja.findMany({
      where: { barberiaId: request.tenant!.barberiaId, estado: 'CONFIRMADO', tipo: 'INGRESO' },
      orderBy: { fecha: 'asc' },
    });

    return Object.values(
      movimientos.reduce((acc: Record<string, { fecha: string; total: number }>, item: any) => {
        const key = item.fecha.toISOString().slice(0, 10);
        acc[key] ??= { fecha: key, total: 0 };
        acc[key].total += item.importe;
        return acc;
      }, {} as Record<string, { fecha: string; total: number }>),
    );
  });

  app.get('/reportes/ingresos-por-barbero', { preHandler: reportAccess }, async (request) => {
    const items = await prisma.movimientoCaja.groupBy({
      by: ['barberoId'],
      where: { barberiaId: request.tenant!.barberiaId, estado: 'CONFIRMADO', tipo: 'INGRESO', barberoId: { not: null } },
      _sum: { importe: true },
    });

    const ids = items.map((item: any) => item.barberoId!).filter(Boolean);
    const barberos = ids.length ? await prisma.barbero.findMany({ where: { id: { in: ids } } }) : [];
    return items.map((item: any) => ({
      barberoId: item.barberoId,
      nombre: barberos.find((barbero: any) => barbero.id === item.barberoId)
        ? `${barberos.find((barbero: any) => barbero.id === item.barberoId)!.nombre} ${barberos.find((barbero: any) => barbero.id === item.barberoId)!.apellido}`
        : 'Sin asignar',
      total: item._sum.importe ?? 0,
    }));
  });

  app.get('/reportes/servicios-mas-vendidos', { preHandler: reportAccess }, async (request) => {
    const rows = await prisma.turno.groupBy({
      by: ['servicioId'],
      where: { barberiaId: request.tenant!.barberiaId, estado: 'ATENDIDO' },
      _count: { servicioId: true },
      orderBy: { _count: { servicioId: 'desc' } },
      take: 10,
    });
    const servicios = rows.length ? await prisma.servicio.findMany({ where: { id: { in: rows.map((row: any) => row.servicioId) } } }) : [];
    return rows.map((row: any) => ({
      servicioId: row.servicioId,
      nombre: servicios.find((servicio: any) => servicio.id === row.servicioId)?.nombre ?? 'Servicio',
      cantidad: row._count.servicioId,
    }));
  });

  app.get('/reportes/productos-mas-vendidos', { preHandler: reportAccess }, async (request) => {
    const rows = await prisma.ventaItem.groupBy({
      by: ['productoId'],
      where: { venta: { barberiaId: request.tenant!.barberiaId }, tipoItem: 'PRODUCTO', productoId: { not: null } },
      _sum: { cantidad: true, subtotal: true },
      orderBy: { _sum: { cantidad: 'desc' } },
      take: 10,
    });
    const productos = rows.length ? await prisma.producto.findMany({ where: { id: { in: rows.map((row: any) => row.productoId!) } } }) : [];
    return rows.map((row: any) => ({
      productoId: row.productoId,
      nombre: productos.find((producto: any) => producto.id === row.productoId)?.nombre ?? 'Producto',
      cantidad: row._sum.cantidad ?? 0,
      total: row._sum.subtotal ?? 0,
    }));
  });

  app.get('/reportes/stock-bajo', { preHandler: reportAccess }, async (request) =>
    prisma.producto.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        activo: true,
        stockActual: { lte: 5 },
      },
      orderBy: { stockActual: 'asc' },
    }),
  );
}
