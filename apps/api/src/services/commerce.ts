import { MedioPago, MovimientoCategoria, MovimientoCuentaClienteTipo, MovimientoCuentaProveedorTipo, MovimientoInventarioOrigen, MovimientoInventarioTipo, MovimientoTipo, Prisma } from '@prisma/client';
import { medioPagoImpactsCash } from '@barberos/shared';

type Tx = Prisma.TransactionClient;

function assertNonNegativeStock(stockNuevo: number, nombre: string) {
  if (stockNuevo < 0) {
    throw new Error(`Stock insuficiente para ${nombre}`);
  }
}

export async function changeProductStock(tx: Tx, params: {
  barberiaId: string;
  productoId: string;
  delta: number;
  tipoMovimiento: MovimientoInventarioTipo;
  origen: MovimientoInventarioOrigen;
  observacion?: string | null;
  referenciaTipo?: string | null;
  referenciaId?: string | null;
  costoUnitario?: number | null;
  precioUnitario?: number | null;
  usuarioId?: string | null;
  actualizarPrecioCompra?: boolean;
}) {
  const producto = await tx.producto.findFirst({
    where: { id: params.productoId, barberiaId: params.barberiaId, activo: true },
  });

  if (!producto) {
    throw new Error('Producto no encontrado');
  }

  if (!producto.controlaStock) {
    return { producto, movimiento: null };
  }

  const stockNuevo = producto.stockActual + params.delta;
  assertNonNegativeStock(stockNuevo, producto.nombre);

  const updatedProducto = await tx.producto.update({
    where: { id: producto.id },
    data: {
      stockActual: stockNuevo,
      precioCompra: params.actualizarPrecioCompra && params.costoUnitario !== undefined && params.costoUnitario !== null
        ? params.costoUnitario
        : undefined,
    },
  });

  const movimiento = await tx.movimientoInventario.create({
    data: {
      barberiaId: params.barberiaId,
      productoId: producto.id,
      tipoMovimiento: params.tipoMovimiento,
      origen: params.origen,
      cantidad: Math.abs(params.delta),
      stockAnterior: producto.stockActual,
      stockNuevo,
      costoUnitario: params.costoUnitario ?? null,
      precioUnitario: params.precioUnitario ?? null,
      referenciaTipo: params.referenciaTipo ?? null,
      referenciaId: params.referenciaId ?? null,
      observacion: params.observacion ?? null,
      usuarioId: params.usuarioId ?? null,
    },
  });

  return { producto: updatedProducto, movimiento };
}

async function getLastClienteSaldo(tx: Tx, barberiaId: string, clienteId: string) {
  const lastMovement = await tx.movimientoCuentaCliente.findFirst({
    where: { barberiaId, clienteId },
    orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
  });

  return lastMovement?.saldo ?? 0;
}

async function getLastProveedorSaldo(tx: Tx, barberiaId: string, proveedorId: string) {
  const lastMovement = await tx.movimientoCuentaProveedor.findFirst({
    where: { barberiaId, proveedorId },
    orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
  });

  return lastMovement?.saldo ?? 0;
}

export async function createClienteCuentaMovimiento(tx: Tx, params: {
  barberiaId: string;
  clienteId: string;
  tipo: MovimientoCuentaClienteTipo;
  fecha: Date;
  debe: number;
  haber: number;
  referenciaTipo?: string | null;
  referenciaId?: string | null;
  observacion?: string | null;
  ventaId?: string | null;
  cobroId?: string | null;
}) {
  const saldoAnterior = await getLastClienteSaldo(tx, params.barberiaId, params.clienteId);
  const saldo = saldoAnterior + params.debe - params.haber;

  const movimiento = await tx.movimientoCuentaCliente.create({
    data: {
      barberiaId: params.barberiaId,
      clienteId: params.clienteId,
      tipo: params.tipo,
      fecha: params.fecha,
      debe: params.debe,
      haber: params.haber,
      saldo,
      referenciaTipo: params.referenciaTipo ?? null,
      referenciaId: params.referenciaId ?? null,
      observacion: params.observacion ?? null,
      ventaId: params.ventaId ?? null,
      cobroId: params.cobroId ?? null,
    },
  });

  await tx.cliente.update({
    where: { id: params.clienteId },
    data: { saldoCuentaCorriente: saldo },
  });

  return movimiento;
}

export async function createProveedorCuentaMovimiento(tx: Tx, params: {
  barberiaId: string;
  proveedorId: string;
  tipo: MovimientoCuentaProveedorTipo;
  fecha: Date;
  debe: number;
  haber: number;
  referenciaTipo?: string | null;
  referenciaId?: string | null;
  observacion?: string | null;
  compraId?: string | null;
  pagoId?: string | null;
}) {
  const saldoAnterior = await getLastProveedorSaldo(tx, params.barberiaId, params.proveedorId);
  const saldo = saldoAnterior + params.debe - params.haber;

  const movimiento = await tx.movimientoCuentaProveedor.create({
    data: {
      barberiaId: params.barberiaId,
      proveedorId: params.proveedorId,
      tipo: params.tipo,
      fecha: params.fecha,
      debe: params.debe,
      haber: params.haber,
      saldo,
      referenciaTipo: params.referenciaTipo ?? null,
      referenciaId: params.referenciaId ?? null,
      observacion: params.observacion ?? null,
      compraId: params.compraId ?? null,
      pagoId: params.pagoId ?? null,
    },
  });

  await tx.proveedor.update({
    where: { id: params.proveedorId },
    data: { saldoCuentaCorriente: saldo },
  });

  return movimiento;
}

export async function createCashMovement(tx: Tx, params: {
  barberiaId: string;
  sucursalId: string;
  fecha: Date;
  tipo: MovimientoTipo;
  categoria: MovimientoCategoria;
  descripcion: string;
  medioPago: MedioPago;
  importe: number;
  clienteId?: string | null;
  barberoId?: string | null;
  servicioId?: string | null;
  productoId?: string | null;
  turnoId?: string | null;
  ventaId?: string | null;
  observaciones?: string | null;
}) {
  if (!medioPagoImpactsCash(params.medioPago)) {
    return null;
  }

  return tx.movimientoCaja.create({
    data: {
      barberiaId: params.barberiaId,
      sucursalId: params.sucursalId,
      fecha: params.fecha,
      tipo: params.tipo,
      categoria: params.categoria,
      descripcion: params.descripcion,
      medioPago: params.medioPago,
      importe: params.importe,
      clienteId: params.clienteId ?? null,
      barberoId: params.barberoId ?? null,
      servicioId: params.servicioId ?? null,
      productoId: params.productoId ?? null,
      turnoId: params.turnoId ?? null,
      ventaId: params.ventaId ?? null,
      observaciones: params.observaciones ?? null,
      estado: 'CONFIRMADO',
    },
  });
}

export function calculateTotals(items: Array<{ subtotal: number }>, descuentoTotal = 0, impuestosTotal = 0) {
  const subtotal = items.reduce((acc, item) => acc + item.subtotal, 0);
  const total = subtotal - descuentoTotal + impuestosTotal;

  return {
    subtotal,
    total,
  };
}
