import { FastifyInstance, FastifyRequest } from 'fastify';
import { formatLocalDateInputValue } from '@barberos/shared';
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

function dayKey(date: Date) {
  return formatLocalDateInputValue(date);
}

function sumImporte(items: Array<{ importe: number }>) {
  return items.reduce((total, item) => total + item.importe, 0);
}

async function resolveReportScope(app: FastifyInstance, request: FastifyRequest) {
  const { barberiaId, sucursalId, role, barberoId } = request.tenant!;
  if (role === 'BARBERO' && !barberoId) {
    throw app.httpErrors.forbidden('No pudimos vincular tu usuario con un barbero activo en esta barbería.');
  }

  return {
    barberiaId,
    sucursalId,
    role,
    barberoScope: role === 'BARBERO' ? (barberoId ?? undefined) : undefined,
  };
}

export async function registerReporteRoutes(app: FastifyInstance) {
  const reportAccess = [requireAuth, requireTenant, requirePermission('reports')];

  app.get('/reportes/ingresos-por-dia', { preHandler: reportAccess }, async (request) => {
    const { barberiaId, sucursalId, barberoScope } = await resolveReportScope(app, request);
    const movimientos = await prisma.movimientoCaja.findMany({
      where: { barberiaId, ...(sucursalId ? { sucursalId } : {}), estado: 'CONFIRMADO', tipo: 'INGRESO', ...(barberoScope ? { barberoId: barberoScope } : {}) },
      orderBy: { fecha: 'asc' },
    });

    return Object.values(
      movimientos.reduce((acc: Record<string, { fecha: string; total: number }>, item: any) => {
        const key = formatLocalDateInputValue(item.fecha);
        acc[key] ??= { fecha: key, total: 0 };
        acc[key].total += item.importe;
        return acc;
      }, {} as Record<string, { fecha: string; total: number }>),
    );
  });

  app.get('/reportes/ingresos-por-barbero', { preHandler: reportAccess }, async (request) => {
    const { barberiaId, sucursalId, barberoScope } = await resolveReportScope(app, request);
    const items = await prisma.movimientoCaja.groupBy({
      by: ['barberoId'],
      where: { barberiaId, ...(sucursalId ? { sucursalId } : {}), estado: 'CONFIRMADO', tipo: 'INGRESO', barberoId: barberoScope ?? { not: null } },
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
    const { barberiaId, sucursalId, barberoScope } = await resolveReportScope(app, request);
    const rows = await prisma.turno.groupBy({
      by: ['servicioId'],
      where: { barberiaId, ...(sucursalId ? { sucursalId } : {}), estadoAtencion: 'ATENDIDO', ...(barberoScope ? { barberoId: barberoScope } : {}) },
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
    const { barberiaId, sucursalId, barberoScope } = await resolveReportScope(app, request);
    const rows = await prisma.ventaItem.groupBy({
      by: ['productoId'],
      where: { venta: { barberiaId, ...(sucursalId ? { sucursalId } : {}), estado: { in: [...confirmedSaleStates] }, ...(barberoScope ? { barberoId: barberoScope } : {}) }, tipoItem: 'PRODUCTO', productoId: { not: null } },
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

  app.get('/reportes/stock-bajo', { preHandler: reportAccess }, async (request) => {
    const { barberiaId } = await resolveReportScope(app, request);
    return prisma.producto.findMany({
      where: {
        barberiaId,
        activo: true,
        controlaStock: true,
        stockActual: { lte: 5 },
      },
      orderBy: { stockActual: 'asc' },
    });
  });

  app.get('/reportes/resumen', { preHandler: reportAccess }, async (request) => {
    const { barberiaId, sucursalId, barberoScope } = await resolveReportScope(app, request);
    const now = new Date();
    const dayStart = startOfDay(now);
    const nextDay = addDays(dayStart, 1);
    const monthStart = startOfMonth(now);

    const movimientoWhere = { barberiaId, ...(sucursalId ? { sucursalId } : {}), estado: 'CONFIRMADO' as const, ...(barberoScope ? { barberoId: barberoScope } : {}) };
    const ventaWhere = { barberiaId, ...(sucursalId ? { sucursalId } : {}), estado: { in: [...confirmedSaleStates] }, ...(barberoScope ? { barberoId: barberoScope } : {}) };
    const turnoWhere = { barberiaId, ...(sucursalId ? { sucursalId } : {}), ...(barberoScope ? { barberoId: barberoScope } : {}) };

    const [
      ingresosPorDiaRows,
      ingresosPorBarberoRows,
      serviciosRows,
      productosRows,
      stockBajo,
      ventasMes,
      ventasPendientes,
      clientesConSaldo,
      movimientosHoy,
      movimientosMes,
      turnosAtendidosRows,
      clientesNuevosRows,
      clientesFrecuentesRows,
      movimientosInventario,
      comprasPendientes,
      proveedores,
      ventasPorSucursalRows,
      movimientosMesPorSucursal,
      turnosPorSucursalRows,
    ] = await Promise.all([
      prisma.movimientoCaja.findMany({
        where: { ...movimientoWhere, tipo: 'INGRESO' },
        orderBy: { fecha: 'asc' },
        select: { fecha: true, importe: true },
      }),
      prisma.movimientoCaja.groupBy({
        by: ['barberoId'],
        where: { barberiaId, estado: 'CONFIRMADO', tipo: 'INGRESO', barberoId: barberoScope ?? { not: null } },
        _sum: { importe: true },
      }),
      prisma.turno.groupBy({
        by: ['servicioId'],
        where: { ...turnoWhere, estadoAtencion: 'ATENDIDO' },
        _count: { servicioId: true },
        orderBy: { _count: { servicioId: 'desc' } },
        take: 10,
      }),
      prisma.ventaItem.groupBy({
        by: ['productoId'],
        where: { venta: ventaWhere, tipoItem: 'PRODUCTO', productoId: { not: null } },
        _sum: { cantidad: true, subtotal: true },
        orderBy: { _sum: { cantidad: 'desc' } },
        take: 10,
      }),
      prisma.producto.findMany({
        where: { barberiaId, activo: true, controlaStock: true, stockActual: { lte: 5 } },
        orderBy: { stockActual: 'asc' },
        take: 10,
        select: { id: true, nombre: true, stockActual: true, stockMinimo: true },
      }),
      prisma.venta.findMany({
        where: { ...ventaWhere, fecha: { gte: monthStart } },
        select: { total: true, saldoPendiente: true },
      }),
      prisma.venta.aggregate({
        where: { barberiaId, ...(sucursalId ? { sucursalId } : {}), estado: { in: ['CONFIRMADA', 'COBRADA_PARCIAL'] }, saldoPendiente: { gt: 0 }, ...(barberoScope ? { barberoId: barberoScope } : {}) },
        _count: { id: true },
        _sum: { saldoPendiente: true },
      }),
      prisma.cliente.aggregate({
        where: { barberiaId, ...(sucursalId ? { sucursalId } : {}), saldoCuentaCorriente: { gt: 0 } },
        _count: { id: true },
        _sum: { saldoCuentaCorriente: true },
      }),
      prisma.movimientoCaja.findMany({
        where: { ...movimientoWhere, fecha: { gte: dayStart, lt: nextDay } },
        select: { tipo: true, importe: true, categoria: true, medioPago: true, sucursalId: true, fecha: true },
      }),
      prisma.movimientoCaja.findMany({
        where: { ...movimientoWhere, fecha: { gte: monthStart } },
        select: { tipo: true, importe: true, categoria: true, medioPago: true, sucursalId: true, fecha: true },
      }),
      prisma.turno.groupBy({
        by: ['barberoId'],
        where: { barberiaId, fecha: { gte: monthStart }, estadoAtencion: 'ATENDIDO', ...(barberoScope ? { barberoId: barberoScope } : {}) },
        _count: { _all: true },
      }),
      prisma.cliente.findMany({
        where: { barberiaId, createdAt: { gte: monthStart } },
        orderBy: { createdAt: 'asc' },
        select: { id: true, nombre: true, apellido: true, createdAt: true },
      }),
      prisma.turno.groupBy({
        by: ['clienteId'],
        where: { ...turnoWhere, fecha: { gte: monthStart }, estadoAtencion: 'ATENDIDO' },
        _count: { clienteId: true },
        orderBy: { _count: { clienteId: 'desc' } },
        take: 10,
      }),
      prisma.movimientoInventario.findMany({
        where: { barberiaId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          createdAt: true,
          tipoMovimiento: true,
          cantidad: true,
          producto: { select: { nombre: true } },
          usuario: { select: { nombre: true, apellido: true } },
        },
      }),
      prisma.compra.findMany({
        where: { barberiaId, OR: [{ estado: 'BORRADOR' }, { estado: 'CONFIRMADA', saldoPendiente: { gt: 0 } }] },
        orderBy: { fecha: 'desc' },
        take: 10,
        select: { id: true, fecha: true, estado: true, total: true, saldoPendiente: true, proveedor: { select: { nombre: true } } },
      }),
      prisma.proveedor.findMany({
        where: { barberiaId, activo: true, saldoCuentaCorriente: { gt: 0 } },
        orderBy: { saldoCuentaCorriente: 'desc' },
        take: 10,
        select: { id: true, nombre: true, saldoCuentaCorriente: true },
      }),
      prisma.venta.groupBy({
        by: ['sucursalId'],
        where: { ...ventaWhere, fecha: { gte: monthStart } },
        _sum: { total: true },
        _count: { id: true },
      }),
      prisma.movimientoCaja.findMany({
        where: { barberiaId, estado: 'CONFIRMADO', fecha: { gte: monthStart }, ...(barberoScope ? { barberoId: barberoScope } : {}) },
        select: { sucursalId: true, tipo: true, importe: true, fecha: true },
      }),
      prisma.turno.groupBy({
        by: ['sucursalId'],
        where: { ...turnoWhere, fecha: { gte: monthStart } },
        _count: { id: true },
      }),
    ]);

    const servicioIds = serviciosRows.map((row) => row.servicioId);
    const productoIds = productosRows.map((row) => row.productoId).filter((value): value is string => Boolean(value));
    const barberoIds = ingresosPorBarberoRows.map((row) => row.barberoId).filter((value): value is string => Boolean(value));
    const clientesIds = clientesFrecuentesRows.map((row) => row.clienteId);
    const sucursalIds = Array.from(new Set([
      ...ventasPorSucursalRows.map((row) => row.sucursalId),
      ...movimientosMesPorSucursal.map((row) => row.sucursalId),
      ...turnosPorSucursalRows.map((row) => row.sucursalId),
    ]));

    const [servicios, productos, barberos, clientes, sucursales] = await Promise.all([
      servicioIds.length ? prisma.servicio.findMany({ where: { id: { in: servicioIds } }, select: { id: true, nombre: true } }) : Promise.resolve([]),
      productoIds.length ? prisma.producto.findMany({ where: { id: { in: productoIds } }, select: { id: true, nombre: true } }) : Promise.resolve([]),
      barberoIds.length ? prisma.barbero.findMany({ where: { id: { in: barberoIds } }, select: { id: true, nombre: true, apellido: true } }) : Promise.resolve([]),
      clientesIds.length ? prisma.cliente.findMany({ where: { id: { in: clientesIds } }, select: { id: true, nombre: true, apellido: true } }) : Promise.resolve([]),
      sucursalIds.length ? prisma.sucursal.findMany({ where: { id: { in: sucursalIds } }, select: { id: true, nombre: true } }) : Promise.resolve([]),
    ]);

    const ingresosDia = sumImporte(movimientosHoy.filter((item) => item.tipo === 'INGRESO'));
    const egresosDia = sumImporte(movimientosHoy.filter((item) => item.tipo === 'EGRESO'));
    const ingresosMes = sumImporte(movimientosMes.filter((item) => item.tipo === 'INGRESO'));
    const egresosMes = sumImporte(movimientosMes.filter((item) => item.tipo === 'EGRESO'));
    const ticketPromedio = ventasMes.length > 0
      ? Math.round(ventasMes.reduce((total, item) => total + item.total, 0) / ventasMes.length)
      : 0;
    const cierresOperativos = Object.values(
      movimientosMes.reduce((acc: Record<string, { fecha: string; ingresos: number; egresos: number; saldo: number }>, item) => {
        const key = dayKey(item.fecha);
        acc[key] ??= { fecha: key, ingresos: 0, egresos: 0, saldo: 0 };
        if (item.tipo === 'INGRESO') {
          acc[key].ingresos += item.importe;
        } else {
          acc[key].egresos += item.importe;
        }
        acc[key].saldo = acc[key].ingresos - acc[key].egresos;
        return acc;
      }, {}),
    ).sort((left, right) => left.fecha.localeCompare(right.fecha));
    const diferenciasOperativas = cierresOperativos
      .filter((item) => item.saldo < 0)
      .map((item) => ({ ...item, desvio: Math.abs(item.saldo) }));
    const sucursalesComparativo = sucursalIds.map((sucursalId) => {
      const sucursal = sucursales.find((entry) => entry.id === sucursalId);
      const ventas = ventasPorSucursalRows.find((row) => row.sucursalId === sucursalId);
      const turnos = turnosPorSucursalRows.find((row) => row.sucursalId === sucursalId);
      const movimientosSucursal = movimientosMesPorSucursal.filter((row) => row.sucursalId === sucursalId);
      const ingresos = sumImporte(movimientosSucursal.filter((row) => row.tipo === 'INGRESO'));
      const egresos = sumImporte(movimientosSucursal.filter((row) => row.tipo === 'EGRESO'));
      return {
        sucursalId,
        nombre: sucursal?.nombre ?? 'Sucursal',
        ventas: ventas?._sum.total ?? 0,
        caja: ingresos - egresos,
        ingresos,
        egresos,
        turnos: turnos?._count.id ?? 0,
        operaciones: ventas?._count.id ?? 0,
      };
    }).sort((left, right) => right.ventas - left.ventas);

    return {
      ingresosPorDia: Object.values(
        ingresosPorDiaRows.reduce((acc: Record<string, { fecha: string; total: number }>, item) => {
          const key = dayKey(item.fecha);
          acc[key] ??= { fecha: key, total: 0 };
          acc[key].total += item.importe;
          return acc;
        }, {}),
      ),
      ingresosPorBarbero: ingresosPorBarberoRows.map((item) => ({
        barberoId: item.barberoId,
        nombre: (() => {
          const barbero = barberos.find((entry) => entry.id === item.barberoId);
          return barbero ? `${barbero.nombre} ${barbero.apellido}` : 'Sin asignar';
        })(),
        total: item._sum.importe ?? 0,
      })),
      serviciosMasVendidos: serviciosRows.map((row) => ({
        servicioId: row.servicioId,
        nombre: servicios.find((servicio) => servicio.id === row.servicioId)?.nombre ?? 'Servicio',
        cantidad: row._count.servicioId,
      })),
      productosMasVendidos: productosRows.map((row) => ({
        productoId: row.productoId,
        nombre: productos.find((producto) => producto.id === row.productoId)?.nombre ?? 'Producto',
        cantidad: row._sum.cantidad ?? 0,
        total: row._sum.subtotal ?? 0,
      })),
      stockBajo,
      ticketPromedio: {
        promedio: ticketPromedio,
        cantidadVentas: ventasMes.length,
        totalVentas: ventasMes.reduce((total, item) => total + item.total, 0),
      },
      mediosPago: Object.values(
        movimientosMes
          .filter((item) => item.tipo === 'INGRESO')
          .reduce((acc: Record<string, { medioPago: string; total: number }>, item) => {
            acc[item.medioPago] ??= { medioPago: item.medioPago, total: 0 };
            acc[item.medioPago].total += item.importe;
            return acc;
          }, {}),
      ),
      cuentaCorriente: {
        ventasPendientes: ventasPendientes._count.id,
        montoPendiente: ventasPendientes._sum.saldoPendiente ?? 0,
        clientesConSaldo: clientesConSaldo._count.id,
        saldoClientes: clientesConSaldo._sum.saldoCuentaCorriente ?? 0,
      },
      caja: {
        ingresosDia,
        egresosDia,
        cajaDelDia: ingresosDia - egresosDia,
        ingresosMes,
        egresosMes,
        saldoMensual: ingresosMes - egresosMes,
      },
      egresosPorCategoria: Object.values(
        movimientosMes
          .filter((item) => item.tipo === 'EGRESO')
          .reduce((acc: Record<string, { categoria: string; total: number }>, item) => {
            acc[item.categoria] ??= { categoria: item.categoria, total: 0 };
            acc[item.categoria].total += item.importe;
            return acc;
          }, {}),
      ),
      turnosAtendidosPorBarbero: turnosAtendidosRows.map((row) => ({
        barberoId: row.barberoId,
        nombre: (() => {
          const barbero = barberos.find((entry) => entry.id === row.barberoId);
          return barbero ? `${barbero.nombre} ${barbero.apellido}` : 'Sin asignar';
        })(),
        cantidad: row._count._all,
      })),
      clientesNuevosPorDia: Object.values(
        clientesNuevosRows.reduce((acc: Record<string, { fecha: string; total: number }>, item) => {
          const key = dayKey(item.createdAt);
          acc[key] ??= { fecha: key, total: 0 };
          acc[key].total += 1;
          return acc;
        }, {}),
      ),
      clientesFrecuentes: clientesFrecuentesRows.map((row) => ({
        clienteId: row.clienteId,
        nombre: (() => {
          const cliente = clientes.find((entry) => entry.id === row.clienteId);
          return cliente ? `${cliente.nombre} ${cliente.apellido}`.trim() : 'Cliente';
        })(),
        visitas: row._count.clienteId,
      })),
      movimientosInventario: movimientosInventario.map((row) => ({
        id: row.id,
        createdAt: row.createdAt,
        tipoMovimiento: row.tipoMovimiento,
        cantidad: row.cantidad,
        productoNombre: row.producto.nombre,
        usuarioNombre: row.usuario ? `${row.usuario.nombre} ${row.usuario.apellido}`.trim() : null,
      })),
      comprasPendientes: comprasPendientes.map((row) => ({
        id: row.id,
        fecha: row.fecha,
        estado: row.estado,
        total: row.total,
        saldoPendiente: row.saldoPendiente,
        proveedorNombre: row.proveedor.nombre,
      })),
      proveedores,
      cierresOperativos,
      diferenciasOperativas,
      sucursalesComparativo,
    };
  });
}
