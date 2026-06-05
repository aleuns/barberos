import { FastifyInstance } from 'fastify';
import { proveedorSchema } from '@barberos/shared';
import { requireAccountFeature } from '../lib/account';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';

async function requirePurchasing(request: Parameters<typeof requireAccountFeature>[0], reply: Parameters<typeof requireAccountFeature>[1]) {
  const denied = await requireAccountFeature(request, reply, 'PURCHASING', 'Tu plan actual no incluye proveedores ni compras.');
  if (denied) {
    return;
  }
}

export async function registerProveedorRoutes(app: FastifyInstance) {
  const supplierAccess = [requireAuth, requireTenant, requirePermission('suppliers'), requirePurchasing];

  app.get('/proveedores', { preHandler: supplierAccess }, async (request) => {
    const query = request.query as { search?: string; activo?: string };

    return prisma.proveedor.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        activo: query.activo === 'false' ? false : true,
        OR: query.search
          ? [
              { nombre: { contains: query.search, mode: 'insensitive' } },
              { cuit: { contains: query.search, mode: 'insensitive' } },
              { telefono: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ]
          : undefined,
      },
      include: {
        _count: { select: { compras: true, pagos: true, productosPrincipales: true } },
      },
      orderBy: [{ nombre: 'asc' }],
    });
  });

  app.post('/proveedores', { preHandler: supplierAccess }, async (request, reply) => {
    const input = proveedorSchema.parse(request.body);
    const proveedor = await prisma.proveedor.create({
      data: {
        barberiaId: request.tenant!.barberiaId,
        nombre: input.nombre,
        cuit: input.cuit || null,
        condicionIva: input.condicionIva || null,
        telefono: input.telefono || null,
        email: input.email || null,
        direccion: input.direccion || null,
        contacto: input.contacto || null,
        observaciones: input.observaciones || null,
        activo: input.activo,
      },
    });

    return reply.code(201).send(proveedor);
  });

  app.get('/proveedores/:id/cuenta-corriente', { preHandler: supplierAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const query = request.query as { desde?: string; hasta?: string };
    const proveedor = await prisma.proveedor.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
    });

    if (!proveedor) {
      return reply.notFound('Proveedor no encontrado');
    }

    const movimientos = await prisma.movimientoCuentaProveedor.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        proveedorId: proveedor.id,
        fecha: query.desde || query.hasta
          ? {
              gte: query.desde ? new Date(`${query.desde}T00:00:00`) : undefined,
              lte: query.hasta ? new Date(`${query.hasta}T23:59:59.999`) : undefined,
            }
          : undefined,
      },
      include: {
        compra: true,
        pago: true,
      },
      orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }],
    });

    return {
      proveedor,
      saldoActual: proveedor.saldoCuentaCorriente,
      movimientos,
    };
  });

  app.get('/proveedores/:id', { preHandler: supplierAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const proveedor = await prisma.proveedor.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      include: {
        productosPrincipales: true,
        compras: {
          include: { detalles: true },
          orderBy: [{ fecha: 'desc' }],
        },
        pagos: { orderBy: [{ fecha: 'desc' }] },
      },
    });

    if (!proveedor) {
      return reply.notFound('Proveedor no encontrado');
    }

    return proveedor;
  });

  app.patch('/proveedores/:id', { preHandler: supplierAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = proveedorSchema.partial().parse(request.body);
    const proveedor = await prisma.proveedor.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: {
        nombre: input.nombre,
        cuit: input.cuit === undefined ? undefined : input.cuit || null,
        condicionIva: input.condicionIva === undefined ? undefined : input.condicionIva || null,
        telefono: input.telefono === undefined ? undefined : input.telefono || null,
        email: input.email === undefined ? undefined : input.email || null,
        direccion: input.direccion === undefined ? undefined : input.direccion || null,
        contacto: input.contacto === undefined ? undefined : input.contacto || null,
        observaciones: input.observaciones === undefined ? undefined : input.observaciones || null,
        activo: input.activo,
      },
    });

    if (!proveedor.count) {
      return reply.notFound('Proveedor no encontrado');
    }

    return { ok: true };
  });

  app.delete('/proveedores/:id', { preHandler: supplierAccess }, async (request, reply) => {
    const params = request.params as { id: string };
    const result = await prisma.proveedor.updateMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      data: { activo: false },
    });

    if (!result.count) {
      return reply.notFound('Proveedor no encontrado');
    }

    return { ok: true };
  });
}
