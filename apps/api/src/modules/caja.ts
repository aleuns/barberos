import { FastifyInstance } from 'fastify';
import { formatLocalDateInputValue } from '@barberos/shared';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permissions';
import { requireTenant } from '../middlewares/tenant';

async function resolveCashScope(input: {
  barberiaId: string;
  activeSucursalId: string | null;
  role: string;
  platformRole?: string | null;
  requestedScope?: string;
}) {
  const canUseAccountScope = input.role === 'OWNER' || input.platformRole === 'SUPERADMIN';
  const scope = input.requestedScope === 'account' && canUseAccountScope
    ? 'account'
    : input.activeSucursalId
      ? 'active'
      : 'account';

  if (scope === 'active') {
    return { scope, sucursalIds: input.activeSucursalId ? [input.activeSucursalId] : [] };
  }

  const sucursales = await prisma.sucursal.findMany({
    where: { barberiaId: input.barberiaId, activa: true, deleted: false },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });

  return {
    scope,
    sucursalIds: sucursales.map((item) => item.id),
  };
}

function summarizeMovimientos(items: { tipo: 'INGRESO' | 'EGRESO'; importe: number; categoria: string; medioPago: string }[]) {
  const totalIngresos = items.filter((item) => item.tipo === 'INGRESO').reduce((acc, item) => acc + item.importe, 0);
  const totalEgresos = items.filter((item) => item.tipo === 'EGRESO').reduce((acc, item) => acc + item.importe, 0);
  const porCategoria = Object.values(
    items.reduce<Record<string, { categoria: string; total: number }>>((acc, item) => {
      acc[item.categoria] ??= { categoria: item.categoria, total: 0 };
      acc[item.categoria].total += item.importe;
      return acc;
    }, {}),
  );
  const porMedioPago = Object.values(
    items.reduce<Record<string, { medioPago: string; total: number }>>((acc, item) => {
      acc[item.medioPago] ??= { medioPago: item.medioPago, total: 0 };
      acc[item.medioPago].total += item.importe;
      return acc;
    }, {}),
  );

  return {
    totalIngresos,
    totalEgresos,
    saldo: totalIngresos - totalEgresos,
    porCategoria,
    porMedioPago,
  };
}

export async function registerCajaRoutes(app: FastifyInstance) {
  const cashAccess = [requireAuth, requireTenant, requirePermission('cash')];

  app.get('/caja/diaria', { preHandler: cashAccess }, async (request) => {
    const query = request.query as { fecha?: string; scope?: string };
    const base = query.fecha ? new Date(query.fecha) : new Date();
    const from = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    const to = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1);
    const scope = await resolveCashScope({
      barberiaId: request.tenant!.barberiaId,
      activeSucursalId: request.tenant!.sucursalId,
      role: request.tenant!.role,
      platformRole: request.authUser?.platformRole,
      requestedScope: query.scope,
    });
    const movimientos = await prisma.movimientoCaja.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        sucursalId: { in: scope.sucursalIds },
        estado: 'CONFIRMADO',
        fecha: { gte: from, lt: to },
      },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
    });

    return {
      scope: scope.scope,
      fecha: from.toISOString(),
      ...summarizeMovimientos(movimientos as any),
      movimientos,
    };
  });

  app.get('/caja/mensual', { preHandler: cashAccess }, async (request) => {
    const query = request.query as { year?: string; month?: string; scope?: string };
    const now = new Date();
    const year = Number(query.year || now.getFullYear());
    const month = Number(query.month || now.getMonth() + 1);
    const from = new Date(year, month - 1, 1);
    const to = new Date(year, month, 1);
    const scope = await resolveCashScope({
      barberiaId: request.tenant!.barberiaId,
      activeSucursalId: request.tenant!.sucursalId,
      role: request.tenant!.role,
      platformRole: request.authUser?.platformRole,
      requestedScope: query.scope,
    });
    const movimientos = await prisma.movimientoCaja.findMany({
      where: {
        barberiaId: request.tenant!.barberiaId,
        sucursalId: { in: scope.sucursalIds },
        estado: 'CONFIRMADO',
        fecha: { gte: from, lt: to },
      },
      orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }],
    });

    const porDia = Object.values(
      movimientos.reduce((acc: Record<string, { fecha: string; ingresos: number; egresos: number }>, item: any) => {
        const key = formatLocalDateInputValue(item.fecha);
        acc[key] ??= { fecha: key, ingresos: 0, egresos: 0 };
        if (item.tipo === 'INGRESO') acc[key].ingresos += item.importe;
        if (item.tipo === 'EGRESO') acc[key].egresos += item.importe;
        return acc;
      }, {} as Record<string, { fecha: string; ingresos: number; egresos: number }>),
    );

    return {
      scope: scope.scope,
      year,
      month,
      ...summarizeMovimientos(movimientos as any),
      porDia,
      movimientos,
    };
  });
}
