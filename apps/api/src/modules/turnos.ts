import { FastifyInstance } from 'fastify';
import { turnoPatchSchema, turnoSchema } from '@barberia/shared';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requireTenant } from '../middlewares/tenant';

export async function registerTurnoRoutes(app: FastifyInstance) {
  app.get('/turnos', { preHandler: [requireAuth, requireTenant] }, async (request) => {
    const query = request.query as { fecha?: string; estado?: string; barberoId?: string };
    return prisma.turno.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        fecha: query.fecha ? { gte: new Date(query.fecha), lt: new Date(`${query.fecha}T23:59:59.999Z`) } : undefined,
        estado: query.estado as any,
        barberoId: query.barberoId,
      },
      include: { cliente: true, barbero: true, servicio: true, movimientoCaja: true },
      orderBy: [{ fecha: 'asc' }, { horaInicio: 'asc' }],
    });
  });

  app.post('/turnos', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const input = turnoSchema.parse(request.body);
    const { barberiaId, sucursalId } = request.tenant!;

    const [cliente, barbero, servicio] = await Promise.all([
      prisma.cliente.findFirst({ where: { id: input.clienteId, barberiaId, activo: true } }),
      prisma.barbero.findFirst({ where: { id: input.barberoId, barberiaId, activo: true } }),
      prisma.servicio.findFirst({ where: { id: input.servicioId, barberiaId, activo: true } }),
    ]);

    if (!cliente || !barbero || !servicio) {
      return reply.badRequest('Cliente, barbero o servicio inválidos');
    }

    const turno = await prisma.turno.create({
      data: {
        barberiaId,
        sucursalId,
        clienteId: input.clienteId,
        barberoId: input.barberoId,
        servicioId: input.servicioId,
        fecha: new Date(input.fecha),
        horaInicio: input.horaInicio,
        horaFin: input.horaFin,
        estado: input.estado,
        precioEstimado: input.precioEstimado || servicio.precio,
        precioFinal: input.precioFinal || null,
        observaciones: input.observaciones || null,
      },
      include: { cliente: true, barbero: true, servicio: true },
    });

    return reply.code(201).send(turno);
  });

  app.get('/turnos/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const turno = await prisma.turno.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
      include: { cliente: true, barbero: true, servicio: true, movimientoCaja: true },
    });
    if (!turno) return reply.notFound('Turno no encontrado');
    return turno;
  });

  app.put('/turnos/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const input = turnoPatchSchema.parse(request.body);
    const current = await prisma.turno.findFirst({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
    });
    if (!current) return reply.notFound('Turno no encontrado');

    if (input.estado === 'ATENDIDO' && (!current.clienteId || !current.barberoId || !current.servicioId)) {
      return reply.badRequest('Un turno atendido debe tener cliente, servicio y barbero');
    }

    await prisma.turno.update({
      where: { id: current.id },
      data: {
        fecha: input.fecha ? new Date(input.fecha) : undefined,
        horaInicio: input.horaInicio,
        horaFin: input.horaFin,
        estado: input.estado,
        precioEstimado: input.precioEstimado,
        precioFinal: input.precioFinal,
        observaciones: input.observaciones,
        clienteId: input.clienteId,
        barberoId: input.barberoId,
        servicioId: input.servicioId,
      },
    });

    return { ok: true };
  });

  app.delete('/turnos/:id', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const result = await prisma.turno.deleteMany({
      where: { id: params.id, barberiaId: request.tenant!.barberiaId },
    });
    if (!result.count) return reply.notFound('Turno no encontrado');
    return { ok: true };
  });

  app.post('/turnos/:id/generar-movimiento', { preHandler: [requireAuth, requireTenant] }, async (request, reply) => {
    const params = request.params as { id: string };
    const { barberiaId, sucursalId } = request.tenant!;

    const turno = await prisma.turno.findFirst({
      where: { id: params.id, barberiaId },
      include: { cliente: true, barbero: true, servicio: true, movimientoCaja: true },
    });

    if (!turno) return reply.notFound('Turno no encontrado');
    if (turno.estado !== 'ATENDIDO') return reply.badRequest('Solo se puede generar movimiento para turnos atendidos');
    if (turno.movimientoCajaId || turno.movimientoCaja) return reply.conflict('El turno ya tiene un movimiento generado');

    const movimiento = await prisma.movimientoCaja.create({
      data: {
        barberiaId,
        sucursalId,
        fecha: turno.fecha,
        tipo: 'INGRESO',
        categoria: 'SERVICIO',
        descripcion: `Turno ${turno.servicio.nombre}`,
        clienteId: turno.clienteId,
        barberoId: turno.barberoId,
        servicioId: turno.servicioId,
        importe: turno.precioFinal ?? turno.precioEstimado,
        medioPago: 'EFECTIVO',
        estado: 'CONFIRMADO',
      },
    });

    await prisma.turno.update({
      where: { id: turno.id },
      data: { movimientoCajaId: movimiento.id },
    });

    return { ok: true, movimientoId: movimiento.id };
  });
}
