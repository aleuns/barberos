import { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';

export async function registerDashboardRoutes(app: FastifyInstance) {
  app.get('/dashboard', { preHandler: [requireAuth, requireTenant, requirePermission('dashboard')] }, async (request) => {
    const { barberiaId, role, barberoId } = request.tenant!;
    if (role === 'BARBERO' && !barberoId) {
      throw app.httpErrors.forbidden('No pudimos vincular tu usuario con un barbero activo en esta barbería.');
    }

    const barberoScope = role === 'BARBERO' ? (barberoId ?? undefined) : undefined;
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [movimientosHoy, movimientosMes, turnosHoy, turnosPendientes, topServicios, stockBajo, barberoTop] =
      await Promise.all([
        prisma.movimientoCaja.findMany({
          where: { barberiaId, estado: 'CONFIRMADO', fecha: { gte: startOfDay }, barberoId: barberoScope },
        }),
        prisma.movimientoCaja.findMany({
          where: { barberiaId, estado: 'CONFIRMADO', fecha: { gte: startOfMonth }, barberoId: barberoScope },
        }),
        prisma.turno.count({ where: { barberiaId, fecha: { gte: startOfDay }, barberoId: barberoScope } }),
        prisma.turno.count({ where: { barberiaId, estado: 'PENDIENTE', barberoId: barberoScope } }),
        prisma.turno.groupBy({
          by: ['servicioId'],
          where: { barberiaId, estado: 'ATENDIDO', barberoId: barberoScope },
          _count: { servicioId: true },
          orderBy: { _count: { servicioId: 'desc' } },
          take: 5,
        }),
        role === 'BARBERO'
          ? Promise.resolve([])
          : prisma.producto.findMany({
              where: { barberiaId, activo: true, stockActual: { lte: 5 } },
              orderBy: { stockActual: 'asc' },
              take: 5,
            }),
        prisma.movimientoCaja.groupBy({
          by: ['barberoId'],
          where: {
            barberiaId,
            estado: 'CONFIRMADO',
            tipo: 'INGRESO',
            barberoId: barberoScope ? barberoScope : { not: null },
            fecha: { gte: startOfMonth },
          },
          _sum: { importe: true },
          orderBy: { _sum: { importe: 'desc' } },
          take: 1,
        }),
      ]);

    const ingresosDia = movimientosHoy.filter((item: any) => item.tipo === 'INGRESO').reduce((acc: number, item: any) => acc + item.importe, 0);
    const egresosDia = movimientosHoy.filter((item: any) => item.tipo === 'EGRESO').reduce((acc: number, item: any) => acc + item.importe, 0);
    const ingresosMes = movimientosMes.filter((item: any) => item.tipo === 'INGRESO').reduce((acc: number, item: any) => acc + item.importe, 0);
    const egresosMes = movimientosMes.filter((item: any) => item.tipo === 'EGRESO').reduce((acc: number, item: any) => acc + item.importe, 0);

    const servicioIds = topServicios.map((item: any) => item.servicioId);
    const servicios = servicioIds.length
      ? await prisma.servicio.findMany({ where: { id: { in: servicioIds } } })
      : [];

    const topBarbero = barberoTop[0]
      ? await prisma.barbero.findUnique({ where: { id: barberoTop[0].barberoId! } })
      : null;

    return {
      cajaDelDia: ingresosDia - egresosDia,
      ingresosMes,
      egresosMes,
      saldoMensual: ingresosMes - egresosMes,
      turnosHoy,
      turnosPendientes,
      serviciosMasVendidos: topServicios.map((item: any) => ({
        servicioId: item.servicioId,
        nombre: servicios.find((servicio: any) => servicio.id === item.servicioId)?.nombre ?? 'Servicio',
        cantidad: item._count.servicioId,
      })),
      productosStockBajo: stockBajo,
      barberoMayorFacturacion: topBarbero
        ? {
            id: topBarbero.id,
            nombre: `${topBarbero.nombre} ${topBarbero.apellido}`,
            total: barberoTop[0]._sum.importe ?? 0,
          }
        : null,
    };
  });
}
