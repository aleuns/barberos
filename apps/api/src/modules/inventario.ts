import { FastifyInstance } from 'fastify';
import { ajusteInventarioSchema } from '@barberos/shared';
import { requireAccountFeature } from '../lib/account';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { changeProductStock } from '../services/commerce';

async function requireAdvancedInventory(request: Parameters<typeof requireAccountFeature>[0], reply: Parameters<typeof requireAccountFeature>[1]) {
  const denied = await requireAccountFeature(request, reply, 'ADVANCED_INVENTORY', 'Tu plan actual no incluye inventario avanzado.');
  if (denied) {
    return;
  }
}

export async function registerInventarioRoutes(app: FastifyInstance) {
  const inventoryAccess = [requireAuth, requireTenant, requirePermission('inventory'), requireAdvancedInventory];

  app.post('/inventario/ajustes', { preHandler: inventoryAccess }, async (request, reply) => {
    const input = ajusteInventarioSchema.parse(request.body);
    const { barberiaId } = request.tenant!;

    try {
      const result = await prisma.$transaction((tx) =>
        changeProductStock(tx, {
          barberiaId,
          productoId: input.productoId,
          delta: input.tipoMovimiento === 'AJUSTE_POSITIVO' ? input.cantidad : -input.cantidad,
          tipoMovimiento: input.tipoMovimiento,
          origen: 'AJUSTE_MANUAL',
          observacion: input.observacion,
          referenciaTipo: 'AJUSTE_MANUAL',
          costoUnitario: input.costoUnitario,
          usuarioId: request.authUser?.id,
          actualizarPrecioCompra: false,
        }),
      );

      return reply.code(201).send(result);
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo ajustar el inventario');
    }
  });

  app.get('/inventario/movimientos', { preHandler: inventoryAccess }, async (request) => {
    const query = request.query as { productoId?: string; desde?: string; hasta?: string; search?: string };

    return prisma.movimientoInventario.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        productoId: query.productoId || undefined,
        createdAt: query.desde || query.hasta
          ? {
              gte: query.desde ? new Date(`${query.desde}T00:00:00`) : undefined,
              lte: query.hasta ? new Date(`${query.hasta}T23:59:59.999`) : undefined,
            }
          : undefined,
        producto: query.search
          ? {
              OR: [
                { nombre: { contains: query.search, mode: 'insensitive' } },
                { marca: { contains: query.search, mode: 'insensitive' } },
                { codigoInterno: { contains: query.search, mode: 'insensitive' } },
              ],
            }
          : undefined,
      },
      include: { producto: true, usuario: { select: { id: true, nombre: true, apellido: true } } },
      orderBy: [{ createdAt: 'desc' }],
    });
  });

  app.get('/inventario/stock-bajo', { preHandler: inventoryAccess }, async (request) => {
    const productos = await prisma.producto.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        activo: true,
        controlaStock: true,
      },
      include: { proveedorPrincipal: true },
      orderBy: [{ stockActual: 'asc' }, { nombre: 'asc' }],
    });

    return productos.filter((producto) => producto.stockActual <= producto.stockMinimo);
  });

  app.get('/inventario/reportes', { preHandler: inventoryAccess }, async (request) => {
    const barberiaId = request.tenant!.barberiaId;
    const [productos, bestSellersRows, slowRows, sinMovimiento] = await Promise.all([
      prisma.producto.findMany({
        where: { barberiaId, activo: true },
        include: { proveedorPrincipal: true },
        orderBy: [{ nombre: 'asc' }],
      }),
      prisma.ventaItem.groupBy({
        by: ['productoId'],
        where: {
          productoId: { not: null },
          tipoItem: 'PRODUCTO',
          venta: {
            barberiaId,
            estado: { in: ['CONFIRMADA', 'COBRADA', 'COBRADA_PARCIAL'] },
          },
        },
        _sum: { cantidad: true, subtotal: true },
        orderBy: { _sum: { cantidad: 'desc' } },
        take: 10,
      }),
      prisma.ventaItem.groupBy({
        by: ['productoId'],
        where: {
          productoId: { not: null },
          tipoItem: 'PRODUCTO',
          venta: {
            barberiaId,
            estado: { in: ['CONFIRMADA', 'COBRADA', 'COBRADA_PARCIAL'] },
          },
        },
        _sum: { cantidad: true },
        orderBy: { _sum: { cantidad: 'asc' } },
        take: 10,
      }),
      prisma.producto.findMany({
        where: {
          barberiaId,
          activo: true,
          movimientosInventario: { none: {} },
        },
        orderBy: [{ nombre: 'asc' }],
        take: 10,
      }),
    ]);

    const productMap = new Map(productos.map((producto) => [producto.id, producto]));
    const stockBajo = productos.filter((producto) => producto.controlaStock && producto.stockActual <= producto.stockMinimo);
    const stockCritico = productos.filter((producto) => producto.controlaStock && producto.stockActual <= Math.max(1, Math.floor(producto.stockMinimo / 2)));
    const valorInventarioCosto = productos.reduce((acc, producto) => acc + producto.stockActual * producto.precioCompra, 0);
    const valorInventarioVenta = productos.reduce((acc, producto) => acc + producto.stockActual * producto.precioVenta, 0);

    const mapVentaRow = (row: { productoId: string | null; _sum: { cantidad: number | null; subtotal?: number | null } }) => {
      const producto = row.productoId ? productMap.get(row.productoId) : null;
      return {
        productoId: row.productoId,
        nombre: producto?.nombre ?? 'Producto',
        cantidad: row._sum.cantidad ?? 0,
        total: row._sum.subtotal ?? 0,
        margen: producto ? producto.precioVenta - producto.precioCompra : 0,
      };
    };

    return {
      bestSellers: bestSellersRows.map(mapVentaRow),
      lowRotation: slowRows.map(mapVentaRow),
      stockBajo,
      stockCritico,
      sinMovimiento,
      valorInventarioCosto,
      valorInventarioVenta,
    };
  });
}
