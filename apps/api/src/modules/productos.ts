import { FastifyInstance } from 'fastify';
import { productoPatchSchema, productoSchema } from '@barberos/shared';
import { requireAccountFeature } from '../lib/account';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireAnyPermission, requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { changeProductStock } from '../services/commerce';

async function requireAdvancedInventory(request: Parameters<typeof requireAccountFeature>[0], reply: Parameters<typeof requireAccountFeature>[1]) {
  const denied = await requireAccountFeature(request, reply, 'ADVANCED_INVENTORY', 'Tu plan actual no incluye productos ni gestión de inventario.');
  if (denied) {
    return;
  }
}

async function ensureProveedor(barberiaId: string, proveedorId?: string | null) {
  if (!proveedorId) {
    return null;
  }

  const proveedor = await prisma.proveedor.findFirst({
    where: { id: proveedorId, barberiaId, activo: true },
  });

  if (!proveedor) {
    throw new Error('Proveedor principal inválido');
  }

  return proveedor;
}

export async function registerProductoRoutes(app: FastifyInstance) {
  const inventoryAccess = [requireAuth, requireTenant, requirePermission('inventory'), requireAdvancedInventory];
  const productLookupAccess = [requireAuth, requireTenant, requireAnyPermission(['inventory', 'sales']), requireAdvancedInventory];

  app.get('/productos', { preHandler: productLookupAccess }, async (request) => {
    const query = request.query as {
      search?: string;
      categoria?: string;
      tipoInventario?: string;
      proveedorId?: string;
      stockBajo?: string;
      activo?: string;
    };

    return prisma.producto.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        activo: query.activo === 'false' ? false : undefined,
        categoria: query.categoria || undefined,
        tipoInventario: query.tipoInventario as any,
        proveedorPrincipalId: query.proveedorId || undefined,
        OR: query.search
          ? [
              { nombre: { contains: query.search, mode: 'insensitive' } },
              { marca: { contains: query.search, mode: 'insensitive' } },
              { codigoInterno: { contains: query.search, mode: 'insensitive' } },
              { codigoBarras: { contains: query.search, mode: 'insensitive' } },
            ]
          : undefined,
        ...(query.stockBajo === 'true'
          ? {
              controlaStock: true,
              stockActual: { lte: prisma.producto.fields.stockMinimo },
            }
          : {}),
      },
      include: {
        proveedorPrincipal: true,
        _count: { select: { movimientosInventario: true } },
      },
      orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }],
    });
  });

  app.post('/productos', { preHandler: inventoryAccess }, async (request, reply) => {
    const input = productoSchema.parse(request.body);
    const { barberiaId } = request.tenant!;

    await ensureProveedor(barberiaId, input.proveedorPrincipalId);

    const producto = await prisma.$transaction(async (tx) => {
      const createdProducto = await tx.producto.create({
        data: {
          barberiaId,
          nombre: input.nombre,
          marca: input.marca || null,
          descripcion: input.descripcion || null,
          categoria: input.categoria,
          tipoInventario: input.tipoInventario,
          proveedorPrincipalId: input.proveedorPrincipalId || null,
          codigoInterno: input.codigoInterno || null,
          codigoBarras: input.codigoBarras || null,
          unidadMedida: input.unidadMedida,
          precioCompra: input.precioCompra,
          precioVenta: input.precioVenta,
          stockActual: 0,
          stockMinimo: input.stockMinimo,
          stockMaximo: input.stockMaximo ?? null,
          ubicacion: input.ubicacion || null,
          fechaVencimiento: input.fechaVencimiento ? new Date(input.fechaVencimiento) : null,
          activo: input.activo,
          permiteVenta: input.permiteVenta,
          controlaStock: input.controlaStock,
          esConsumoInterno: input.esConsumoInterno,
          observaciones: input.observaciones || null,
        },
      });

      if (input.stockInicial > 0 && input.controlaStock) {
        await changeProductStock(tx, {
          barberiaId,
          productoId: createdProducto.id,
          delta: input.stockInicial,
          tipoMovimiento: 'ENTRADA',
          origen: 'MIGRACION_INICIAL',
          observacion: 'Stock inicial de producto',
          referenciaTipo: 'PRODUCTO',
          referenciaId: createdProducto.id,
          costoUnitario: input.precioCompra,
          usuarioId: request.authUser?.id,
          actualizarPrecioCompra: true,
        });
      }

      return tx.producto.findUniqueOrThrow({
        where: { id: createdProducto.id },
        include: { proveedorPrincipal: true },
      });
    });

    return reply.code(201).send(producto);
  });

  app.get('/productos/:id', { preHandler: productLookupAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const producto = await prisma.producto.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      include: {
        proveedorPrincipal: true,
        _count: { select: { movimientosInventario: true, ventaItems: true, compraDetalles: true } },
      },
    });

    if (!producto) {
      return reply.notFound('Producto no encontrado');
    }

    return producto;
  });

  app.get('/productos/:id/movimientos', { preHandler: inventoryAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const producto = await prisma.producto.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      select: { id: true },
    });

    if (!producto) {
      return reply.notFound('Producto no encontrado');
    }

    return prisma.movimientoInventario.findMany({
      where: { barberiaId: request.tenant!.barberiaId, productoId: producto.id },
      orderBy: [{ createdAt: 'desc' }],
    });
  });

  app.patch('/productos/:id', { preHandler: inventoryAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = productoPatchSchema.parse(request.body);
    const { barberiaId } = request.tenant!;

    await ensureProveedor(barberiaId, input.proveedorPrincipalId);

    const current = await prisma.producto.findFirst({
      where: { id: params.id, barberiaId },
    });

    if (!current) {
      return reply.notFound('Producto no encontrado');
    }

    const producto = await prisma.producto.update({
      where: { id: current.id },
      data: {
        nombre: input.nombre ?? undefined,
        marca: input.marca === undefined ? undefined : input.marca || null,
        descripcion: input.descripcion === undefined ? undefined : input.descripcion || null,
        categoria: input.categoria ?? undefined,
        tipoInventario: input.tipoInventario ?? undefined,
        proveedorPrincipalId: input.proveedorPrincipalId === undefined ? undefined : input.proveedorPrincipalId || null,
        codigoInterno: input.codigoInterno === undefined ? undefined : input.codigoInterno || null,
        codigoBarras: input.codigoBarras === undefined ? undefined : input.codigoBarras || null,
        unidadMedida: input.unidadMedida ?? undefined,
        precioCompra: input.precioCompra ?? undefined,
        precioVenta: input.precioVenta ?? undefined,
        stockMinimo: input.stockMinimo ?? undefined,
        stockMaximo: input.stockMaximo === undefined ? undefined : input.stockMaximo,
        ubicacion: input.ubicacion === undefined ? undefined : input.ubicacion || null,
        fechaVencimiento: input.fechaVencimiento === undefined
          ? undefined
          : input.fechaVencimiento
            ? new Date(input.fechaVencimiento)
            : null,
        activo: input.activo ?? undefined,
        permiteVenta: input.permiteVenta ?? undefined,
        controlaStock: input.controlaStock ?? undefined,
        esConsumoInterno: input.esConsumoInterno ?? undefined,
        observaciones: input.observaciones === undefined ? undefined : input.observaciones || null,
      },
      include: { proveedorPrincipal: true },
    });

    return producto;
  });

  app.delete('/productos/:id', { preHandler: inventoryAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const result = await prisma.producto.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: { activo: false },
    });

    if (!result.count) {
      return reply.notFound('Producto no encontrado');
    }

    return { ok: true };
  });
}
