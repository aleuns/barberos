import { FastifyInstance } from 'fastify';
import { compraSchema, pagoProveedorSchema } from '@barberos/shared';
import { Prisma } from '@prisma/client';
import { requireAccountFeature } from '../lib/account';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';
import { changeProductStock, createCashMovement, createProveedorCuentaMovimiento } from '../services/commerce';

async function requirePurchasing(request: Parameters<typeof requireAccountFeature>[0], reply: Parameters<typeof requireAccountFeature>[1]) {
  const denied = await requireAccountFeature(request, reply, 'PURCHASING', 'Tu plan actual no incluye compras ni proveedores.');
  if (denied) {
    return;
  }
}

type Tx = Prisma.TransactionClient;

async function validateCompraReferences(tx: Tx, barberiaId: string, proveedorId: string, productoIds: string[]) {
  const proveedor = await tx.proveedor.findFirst({ where: { id: proveedorId, barberiaId, activo: true } });
  if (!proveedor) {
    throw new Error('Proveedor inválido');
  }

  const productos = await tx.producto.findMany({ where: { barberiaId, id: { in: productoIds }, activo: true } });
  if (productos.length !== productoIds.length) {
    throw new Error('Hay productos inválidos en la compra');
  }
}

async function ensureCompraCargo(tx: Tx, compraId: string) {
  const compra = await tx.compra.findUniqueOrThrow({
    where: { id: compraId },
    include: { movimientosCuenta: true },
  });

  const existing = compra.movimientosCuenta.some((movement) => movement.tipo === 'COMPRA_A_CREDITO');
  if (!existing) {
    await createProveedorCuentaMovimiento(tx, {
      barberiaId: compra.barberiaId,
      proveedorId: compra.proveedorId,
      tipo: 'COMPRA_A_CREDITO',
      fecha: compra.fecha,
      debe: compra.total,
      haber: 0,
      referenciaTipo: 'COMPRA',
      referenciaId: compra.id,
      observacion: `Compra ${compra.id}`,
      compraId: compra.id,
    });
  }

  return compra;
}

async function confirmCompra(tx: Tx, compraId: string, userId?: string) {
  const compra = await tx.compra.findUniqueOrThrow({
    where: { id: compraId },
    include: { detalles: true, movimientosCuenta: true },
  });

  if (compra.estado === 'ANULADA') {
    throw new Error('La compra está anulada');
  }

  if (compra.estado === 'BORRADOR') {
    for (const item of compra.detalles) {
      await changeProductStock(tx, {
        barberiaId: compra.barberiaId,
        productoId: item.productoId,
        delta: item.cantidad,
        tipoMovimiento: 'ENTRADA',
        origen: 'COMPRA',
        observacion: `Compra ${compra.id}`,
        referenciaTipo: 'COMPRA',
        referenciaId: compra.id,
        costoUnitario: item.costoUnitario,
        usuarioId: userId ?? null,
        actualizarPrecioCompra: true,
      });
    }

    await tx.compra.update({
      where: { id: compra.id },
      data: { estado: 'CONFIRMADA', saldoPendiente: compra.total },
    });
  }

  await ensureCompraCargo(tx, compra.id);

  return tx.compra.findUniqueOrThrow({
    where: { id: compra.id },
    include: { detalles: true, proveedor: true, pagos: true },
  });
}

export async function registerCompraRoutes(app: FastifyInstance) {
  const purchaseAccess = [requireAuth, requireTenant, requirePermission('purchases'), requirePurchasing];

  function requireConcreteSucursal(reply: any, sucursalId: string | null) {
    if (sucursalId) {
      return sucursalId;
    }

    reply.badRequest('Debes seleccionar una sucursal concreta para registrar pagos de compras.');
    return null;
  }

  app.get('/compras', { preHandler: purchaseAccess }, async (request) =>
    prisma.compra.findMany({
      where: { barberiaId: request.tenant!.barberiaId },
      include: { detalles: true, proveedor: true, pagos: true },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
    }),
  );

  app.post('/compras', { preHandler: purchaseAccess }, async (request, reply) => {
    const input = compraSchema.parse(request.body);
    const { barberiaId } = request.tenant!;

    try {
      const compra = await prisma.$transaction(async (tx) => {
        await validateCompraReferences(tx, barberiaId, input.proveedorId, input.detalles.map((detail) => detail.productoId));

        const createdCompra = await tx.compra.create({
          data: {
            barberiaId,
            proveedorId: input.proveedorId,
            fecha: new Date(input.fecha),
            numeroComprobante: input.numeroComprobante || null,
            tipoComprobante: input.tipoComprobante || null,
            estado: input.estado,
            subtotal: input.subtotal,
            descuentoTotal: input.descuentoTotal,
            impuestosTotal: input.impuestosTotal,
            total: input.total,
            saldoPendiente: input.total,
            observacion: input.observacion || null,
            detalles: {
              create: input.detalles.map((detail) => ({
                productoId: detail.productoId,
                descripcion: detail.descripcion,
                cantidad: detail.cantidad,
                costoUnitario: detail.costoUnitario,
                descuento: detail.descuento,
                subtotal: detail.subtotal,
              })),
            },
          },
        });

        if (input.estado === 'CONFIRMADA') {
          await confirmCompra(tx, createdCompra.id, request.authUser?.id);
        }

        return tx.compra.findUniqueOrThrow({
          where: { id: createdCompra.id },
          include: { detalles: true, proveedor: true, pagos: true },
        });
      });

      return reply.code(201).send(compra);
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo crear la compra');
    }
  });

  app.get('/compras/:id', { preHandler: purchaseAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const compra = await prisma.compra.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      include: {
        proveedor: true,
        detalles: { include: { producto: true } },
        pagos: true,
        movimientosCuenta: true,
      },
    });

    if (!compra) {
      return reply.notFound('Compra no encontrada');
    }

    return compra;
  });

  app.patch('/compras/:id', { preHandler: purchaseAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = compraSchema.partial().parse(request.body);
    const current = await prisma.compra.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
    });

    if (!current) {
      return reply.notFound('Compra no encontrada');
    }

    if (current.estado !== 'BORRADOR') {
      return reply.badRequest('Solo se pueden editar compras en borrador');
    }

    const compra = await prisma.$transaction(async (tx) => {
      if (input.detalles) {
        await validateCompraReferences(tx, request.tenant!.barberiaId, input.proveedorId ?? current.proveedorId, input.detalles.map((detail) => detail.productoId));
        await tx.compraDetalle.deleteMany({ where: { compraId: current.id } });
      }

      await tx.compra.update({
        where: { id: current.id },
        data: {
          proveedorId: input.proveedorId ?? undefined,
          fecha: input.fecha ? new Date(input.fecha) : undefined,
          numeroComprobante: input.numeroComprobante === undefined ? undefined : input.numeroComprobante || null,
          tipoComprobante: input.tipoComprobante === undefined ? undefined : input.tipoComprobante || null,
          subtotal: input.subtotal ?? undefined,
          descuentoTotal: input.descuentoTotal ?? undefined,
          impuestosTotal: input.impuestosTotal ?? undefined,
          total: input.total ?? undefined,
          saldoPendiente: input.total ?? undefined,
          observacion: input.observacion === undefined ? undefined : input.observacion || null,
          detalles: input.detalles
            ? {
                create: input.detalles.map((detail) => ({
                  productoId: detail.productoId,
                  descripcion: detail.descripcion,
                  cantidad: detail.cantidad,
                  costoUnitario: detail.costoUnitario,
                  descuento: detail.descuento,
                  subtotal: detail.subtotal,
                })),
              }
            : undefined,
        },
      });

      return tx.compra.findUniqueOrThrow({
        where: { id: current.id },
        include: { detalles: true, proveedor: true, pagos: true },
      });
    });

    return compra;
  });

  app.post('/compras/:id/confirmar', { preHandler: purchaseAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const compra = await prisma.compra.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
    });

    if (!compra) {
      return reply.notFound('Compra no encontrada');
    }

    try {
      const result = await prisma.$transaction((tx) => confirmCompra(tx, compra.id, request.authUser?.id));
      return result;
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo confirmar la compra');
    }
  });

  app.post('/compras/:id/pagos', { preHandler: purchaseAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = pagoProveedorSchema.parse(request.body);
    const { barberiaId, sucursalId } = request.tenant!;
    const activeSucursalId = requireConcreteSucursal(reply, sucursalId);

    if (!activeSucursalId) {
      return;
    }

    try {
      const compra = await prisma.$transaction(async (tx) => {
        const current = await tx.compra.findFirst({
          where: { id: params.id, barberiaId },
          include: { proveedor: true },
        });

        if (!current) {
          throw new Error('Compra no encontrada');
        }

        if (current.estado === 'ANULADA') {
          throw new Error('La compra está anulada');
        }

        if (input.monto > current.saldoPendiente) {
          throw new Error('El pago supera el saldo pendiente');
        }

        if (current.estado === 'BORRADOR') {
          await confirmCompra(tx, current.id, request.authUser?.id);
        }

        const movimientoCaja = await createCashMovement(tx, {
          barberiaId,
          sucursalId: activeSucursalId,
          fecha: new Date(input.fecha),
          tipo: 'EGRESO',
          categoria: 'PAGO_PROVEEDOR',
          descripcion: `Pago compra ${current.id}`,
          medioPago: input.medioPago,
          importe: input.monto,
          observaciones: input.observacion || null,
        });

        const pago = await tx.pagoProveedor.create({
          data: {
            barberiaId,
            proveedorId: current.proveedorId,
            compraId: current.id,
            fecha: new Date(input.fecha),
            medioPago: input.medioPago,
            monto: input.monto,
            observacion: input.observacion || null,
            movimientoCajaId: movimientoCaja?.id ?? null,
          },
        });

        await createProveedorCuentaMovimiento(tx, {
          barberiaId,
          proveedorId: current.proveedorId,
          tipo: 'PAGO',
          fecha: new Date(input.fecha),
          debe: 0,
          haber: input.monto,
          referenciaTipo: 'PAGO_PROVEEDOR',
          referenciaId: pago.id,
          observacion: input.observacion || `Pago de compra ${current.id}`,
          compraId: current.id,
          pagoId: pago.id,
        });

        const saldoPendiente = current.saldoPendiente - input.monto;
        await tx.compra.update({
          where: { id: current.id },
          data: { saldoPendiente },
        });

        return tx.compra.findUniqueOrThrow({
          where: { id: current.id },
          include: { detalles: true, proveedor: true, pagos: true },
        });
      });

      return reply.code(201).send(compra);
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo registrar el pago');
    }
  });

  app.post('/compras/:id/anular', { preHandler: purchaseAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const { barberiaId } = request.tenant!;

    try {
      await prisma.$transaction(async (tx) => {
        const compra = await tx.compra.findFirst({
          where: { id: params.id, barberiaId },
          include: { detalles: true, pagos: true, movimientosCuenta: true },
        });

        if (!compra) {
          throw new Error('Compra no encontrada');
        }

        if (compra.pagos.length) {
          throw new Error('No se puede anular una compra con pagos registrados');
        }

        if (compra.estado === 'CONFIRMADA') {
          for (const item of compra.detalles) {
            await changeProductStock(tx, {
              barberiaId,
              productoId: item.productoId,
              delta: -item.cantidad,
              tipoMovimiento: 'DEVOLUCION_PROVEEDOR',
              origen: 'DEVOLUCION',
              observacion: `Anulación de compra ${compra.id}`,
              referenciaTipo: 'COMPRA',
              referenciaId: compra.id,
              costoUnitario: item.costoUnitario,
              usuarioId: request.authUser?.id,
            });
          }
        }

        if (compra.movimientosCuenta.some((movement) => movement.tipo === 'COMPRA_A_CREDITO')) {
          await createProveedorCuentaMovimiento(tx, {
            barberiaId,
            proveedorId: compra.proveedorId,
            tipo: 'ANULACION',
            fecha: new Date(),
            debe: 0,
            haber: compra.total,
            referenciaTipo: 'COMPRA',
            referenciaId: compra.id,
            observacion: `Anulación de compra ${compra.id}`,
            compraId: compra.id,
          });
        }

        await tx.compra.update({
          where: { id: compra.id },
          data: { estado: 'ANULADA', saldoPendiente: 0 },
        });
      });

      return { ok: true };
    } catch (error) {
      return reply.badRequest(error instanceof Error ? error.message : 'No se pudo anular la compra');
    }
  });
}
