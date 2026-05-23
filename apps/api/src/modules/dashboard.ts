import { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';

const confirmedSaleStates = ['CONFIRMADA', 'COBRADA', 'COBRADA_PARCIAL'] as const;

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addDays(date: Date, amount: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function sumImporte(items: Array<{ importe: number }>) {
  return items.reduce((total, item) => total + item.importe, 0);
}

function sumNumber(items: Array<{ total: number }>) {
  return items.reduce((total, item) => total + item.total, 0);
}

export async function registerDashboardRoutes(app: FastifyInstance) {
  app.get('/dashboard', { preHandler: [requireAuth, requireTenant, requirePermission('dashboard')] }, async (request) => {
    const { barberiaId, sucursalId, role, barberoId } = request.tenant!;
    if (role === 'BARBERO' && !barberoId) {
      throw app.httpErrors.forbidden('No pudimos vincular tu usuario con un barbero activo en esta barbería.');
    }

    const barberoScope = role === 'BARBERO' ? (barberoId ?? undefined) : undefined;
    const now = new Date();
    const dayStart = startOfDay(now);
    const nextDay = addDays(dayStart, 1);
    const monthStart = startOfMonth(now);

    const movimientoWhere = { barberiaId, ...(sucursalId ? { sucursalId } : {}), estado: 'CONFIRMADO' as const, ...(barberoScope ? { barberoId: barberoScope } : {}) };
    const ventaWhere = {
      barberiaId,
      ...(sucursalId ? { sucursalId } : {}),
      estado: { in: [...confirmedSaleStates] },
      ...(barberoScope ? { barberoId: barberoScope } : {}),
    };
    const turnoWhere = { barberiaId, ...(sucursalId ? { sucursalId } : {}), ...(barberoScope ? { barberoId: barberoScope } : {}) };

    const [
      movimientosHoy,
      movimientosMes,
      turnosHoyRows,
      turnosPendientes,
      turnosAtendidosMes,
      ventasHoyRows,
      ventasMesRows,
      ventasPendientesCobro,
      clientesNuevosMes,
      barberosActivos,
      topServicios,
      topProductos,
      stockBajo,
      productosSinStock,
      rankingBarberosRows,
      movimientosInventarioRecientes,
      comprasPendientesRows,
      mediosPagoRows,
      clientesFrecuentesRows,
      proximoTurno,
      barberoProfile,
      proveedoresConSaldo,
    ] = await Promise.all([
      prisma.movimientoCaja.findMany({
        where: { ...movimientoWhere, fecha: { gte: dayStart, lt: nextDay } },
        select: { tipo: true, importe: true, medioPago: true },
      }),
      prisma.movimientoCaja.findMany({
        where: { ...movimientoWhere, fecha: { gte: monthStart } },
        select: { tipo: true, importe: true, medioPago: true },
      }),
      prisma.turno.findMany({
        where: { ...turnoWhere, fecha: { gte: dayStart, lt: nextDay } },
        orderBy: [{ fecha: 'asc' }, { horaInicio: 'asc' }],
        select: {
          id: true,
          estado: true,
          estadoAtencion: true,
          estadoCobro: true,
          horaInicio: true,
          fecha: true,
          cliente: { select: { nombre: true, apellido: true } },
          servicio: { select: { nombre: true } },
          venta: { select: { estado: true } },
        },
      }),
      prisma.turno.count({ where: { ...turnoWhere, estado: 'PENDIENTE' } }),
      prisma.turno.count({ where: { ...turnoWhere, fecha: { gte: monthStart }, estadoAtencion: 'ATENDIDO' } }),
      prisma.venta.findMany({
        where: { ...ventaWhere, fecha: { gte: dayStart, lt: nextDay } },
        select: { total: true },
      }),
      prisma.venta.findMany({
        where: { ...ventaWhere, fecha: { gte: monthStart } },
        select: { total: true },
      }),
      prisma.venta.count({
        where: {
          barberiaId,
          ...(sucursalId ? { sucursalId } : {}),
          estado: { in: ['CONFIRMADA', 'COBRADA_PARCIAL'] },
          saldoPendiente: { gt: 0 },
          ...(barberoScope ? { barberoId: barberoScope } : {}),
        },
      }),
      prisma.cliente.count({ where: { barberiaId, ...(sucursalId ? { sucursalId } : {}), createdAt: { gte: monthStart } } }),
      role === 'BARBERO' ? Promise.resolve(1) : prisma.barbero.count({ where: { barberiaId, ...(sucursalId ? { sucursalId } : {}), activo: true } }),
      prisma.turno.groupBy({
        by: ['servicioId'],
        where: { ...turnoWhere, fecha: { gte: monthStart }, estadoAtencion: 'ATENDIDO' },
        _count: { servicioId: true },
        orderBy: { _count: { servicioId: 'desc' } },
        take: 5,
      }),
      prisma.ventaItem.groupBy({
        by: ['productoId'],
        where: {
          tipoItem: 'PRODUCTO',
          productoId: { not: null },
          venta: { ...ventaWhere, fecha: { gte: monthStart } },
        },
        _sum: { cantidad: true, subtotal: true },
        orderBy: { _sum: { cantidad: 'desc' } },
        take: 5,
      }),
      role === 'BARBERO'
        ? Promise.resolve([])
        : prisma.producto.findMany({
            where: { barberiaId, activo: true, controlaStock: true, stockActual: { lte: 5 } },
            orderBy: [{ stockActual: 'asc' }, { nombre: 'asc' }],
            take: 6,
            select: { id: true, nombre: true, stockActual: true, stockMinimo: true },
          }),
      role === 'BARBERO'
        ? Promise.resolve(0)
        : prisma.producto.count({
            where: { barberiaId, activo: true, controlaStock: true, stockActual: { lte: 0 } },
          }),
      role === 'BARBERO'
        ? Promise.resolve([])
        : prisma.movimientoCaja.groupBy({
            by: ['barberoId'],
            where: {
              barberiaId,
              ...(sucursalId ? { sucursalId } : {}),
              estado: 'CONFIRMADO',
              tipo: 'INGRESO',
              barberoId: { not: null },
              fecha: { gte: monthStart },
            },
            _sum: { importe: true },
            orderBy: { _sum: { importe: 'desc' } },
            take: 5,
          }),
      role === 'BARBERO'
        ? Promise.resolve([])
        : prisma.movimientoInventario.findMany({
            where: { barberiaId },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: {
              id: true,
              tipoMovimiento: true,
              cantidad: true,
              createdAt: true,
              producto: { select: { nombre: true } },
              usuario: { select: { nombre: true, apellido: true } },
            },
          }),
      role === 'BARBERO'
        ? Promise.resolve([])
        : prisma.compra.findMany({
            where: {
              barberiaId,
              OR: [{ estado: 'BORRADOR' }, { estado: 'CONFIRMADA', saldoPendiente: { gt: 0 } }],
            },
            orderBy: { fecha: 'desc' },
            take: 5,
            select: {
              id: true,
              fecha: true,
              estado: true,
              total: true,
              saldoPendiente: true,
              proveedor: { select: { nombre: true } },
            },
          }),
      prisma.movimientoCaja.groupBy({
        by: ['medioPago'],
        where: { ...movimientoWhere, tipo: 'INGRESO', fecha: { gte: monthStart } },
        _sum: { importe: true },
        orderBy: { _sum: { importe: 'desc' } },
      }),
      prisma.turno.groupBy({
        by: ['clienteId'],
        where: { ...turnoWhere, fecha: { gte: monthStart }, estadoAtencion: 'ATENDIDO' },
        _count: { clienteId: true },
        orderBy: { _count: { clienteId: 'desc' } },
        take: 5,
      }),
      barberoScope
        ? prisma.turno.findFirst({
            where: {
              barberiaId,
              ...(sucursalId ? { sucursalId } : {}),
              barberoId: barberoScope,
              fecha: { gte: dayStart },
              estado: { in: ['PENDIENTE', 'CONFIRMADO', 'EN_ATENCION'] },
            },
            orderBy: [{ fecha: 'asc' }, { horaInicio: 'asc' }],
            select: {
              fecha: true,
              horaInicio: true,
              cliente: { select: { nombre: true, apellido: true } },
              servicio: { select: { nombre: true } },
            },
          })
        : Promise.resolve(null),
      barberoScope
        ? prisma.barbero.findUnique({ where: { id: barberoScope }, select: { porcentajeComision: true } })
        : Promise.resolve(null),
      role === 'BARBERO'
        ? Promise.resolve([])
        : prisma.proveedor.findMany({
            where: { barberiaId, activo: true, saldoCuentaCorriente: { gt: 0 } },
            orderBy: { saldoCuentaCorriente: 'desc' },
            take: 5,
            select: { id: true, nombre: true, saldoCuentaCorriente: true },
          }),
    ]);

    const ingresosDia = sumImporte(movimientosHoy.filter((item) => item.tipo === 'INGRESO'));
    const egresosDia = sumImporte(movimientosHoy.filter((item) => item.tipo === 'EGRESO'));
    const ingresosMes = sumImporte(movimientosMes.filter((item) => item.tipo === 'INGRESO'));
    const egresosMes = sumImporte(movimientosMes.filter((item) => item.tipo === 'EGRESO'));
    const ventasHoy = sumNumber(ventasHoyRows);
    const ventasMes = sumNumber(ventasMesRows);
    const turnosHoy = turnosHoyRows.length;
    const turnosAtendidosHoy = turnosHoyRows.filter((item) => item.estadoAtencion === 'ATENDIDO').length;
    const turnosSinFacturarHoy = turnosHoyRows.filter((item) => item.estadoAtencion === 'ATENDIDO' && (!item.venta || item.venta.estado === 'BORRADOR')).length;
    const ticketPromedio = ventasMesRows.length > 0 ? Math.round(ventasMes / ventasMesRows.length) : 0;

    const servicioIds = topServicios.map((item) => item.servicioId);
    const productoIds = topProductos.map((item) => item.productoId).filter((item): item is string => Boolean(item));
    const clienteIds = clientesFrecuentesRows.map((item) => item.clienteId);
    const rankingBarberoIds = rankingBarberosRows.map((item) => item.barberoId).filter((item): item is string => Boolean(item));

    const [servicios, productos, clientes, rankingBarberos] = await Promise.all([
      servicioIds.length ? prisma.servicio.findMany({ where: { id: { in: servicioIds } }, select: { id: true, nombre: true } }) : Promise.resolve([]),
      productoIds.length ? prisma.producto.findMany({ where: { id: { in: productoIds } }, select: { id: true, nombre: true } }) : Promise.resolve([]),
      clienteIds.length ? prisma.cliente.findMany({ where: { id: { in: clienteIds } }, select: { id: true, nombre: true, apellido: true } }) : Promise.resolve([]),
      rankingBarberoIds.length ? prisma.barbero.findMany({ where: { id: { in: rankingBarberoIds } }, select: { id: true, nombre: true, apellido: true } }) : Promise.resolve([]),
    ]);

    return {
      ingresosDia,
      egresosDia,
      ventasHoy,
      cajaDelDia: ingresosDia - egresosDia,
      ventasMes,
      ingresosMes,
      egresosMes,
      saldoMensual: ingresosMes - egresosMes,
      turnosHoy,
      turnosPendientes,
      turnosAtendidosHoy,
      turnosAtendidosMes,
      turnosSinFacturarHoy,
      ventasPendientesCobro,
      ticketPromedio,
      clientesNuevosMes,
      barberosActivos,
      serviciosMasVendidos: topServicios.map((item: any) => ({
        servicioId: item.servicioId,
        nombre: servicios.find((servicio: any) => servicio.id === item.servicioId)?.nombre ?? 'Servicio',
        cantidad: item._count.servicioId,
      })),
      productosMasVendidos: topProductos.map((item: any) => ({
        productoId: item.productoId,
        nombre: productos.find((producto: any) => producto.id === item.productoId)?.nombre ?? 'Producto',
        cantidad: item._sum.cantidad ?? 0,
        total: item._sum.subtotal ?? 0,
      })),
      productosStockBajo: stockBajo,
      productosSinStock,
      rankingBarberos: rankingBarberosRows.map((item: any) => {
        const barbero = rankingBarberos.find((entry: any) => entry.id === item.barberoId);
        return {
          id: item.barberoId,
          nombre: barbero ? `${barbero.nombre} ${barbero.apellido}` : 'Sin asignar',
          total: item._sum.importe ?? 0,
        };
      }),
      barberoMayorFacturacion: rankingBarberosRows[0]
        ? {
            id: rankingBarberosRows[0].barberoId,
            nombre: (() => {
              const barbero = rankingBarberos.find((entry: any) => entry.id === rankingBarberosRows[0].barberoId);
              return barbero ? `${barbero.nombre} ${barbero.apellido}` : 'Sin asignar';
            })(),
            total: rankingBarberosRows[0]._sum.importe ?? 0,
          }
        : null,
      movimientosInventarioRecientes: movimientosInventarioRecientes.map((item: any) => ({
        id: item.id,
        tipoMovimiento: item.tipoMovimiento,
        cantidad: item.cantidad,
        createdAt: item.createdAt,
        productoNombre: item.producto.nombre,
        usuarioNombre: item.usuario ? `${item.usuario.nombre} ${item.usuario.apellido}`.trim() : null,
      })),
      comprasPendientes: comprasPendientesRows.map((item: any) => ({
        id: item.id,
        fecha: item.fecha,
        estado: item.estado,
        total: item.total,
        saldoPendiente: item.saldoPendiente,
        proveedorNombre: item.proveedor.nombre,
      })),
      mediosPago: mediosPagoRows.map((item: any) => ({
        medioPago: item.medioPago,
        total: item._sum.importe ?? 0,
      })),
      clientesFrecuentes: clientesFrecuentesRows.map((item: any) => {
        const cliente = clientes.find((entry: any) => entry.id === item.clienteId);
        return {
          id: item.clienteId,
          nombre: cliente ? `${cliente.nombre} ${cliente.apellido}`.trim() : 'Cliente',
          visitas: item._count.clienteId,
        };
      }),
      proximoTurno: proximoTurno
        ? {
            fecha: proximoTurno.fecha,
            horaInicio: proximoTurno.horaInicio,
            clienteNombre: `${proximoTurno.cliente.nombre} ${proximoTurno.cliente.apellido}`.trim(),
            servicioNombre: proximoTurno.servicio.nombre,
          }
        : null,
      comisionEstimada: barberoProfile ? Math.round((ventasMes * barberoProfile.porcentajeComision) / 100) : null,
      proveedoresConSaldo,
    };
  });
}
