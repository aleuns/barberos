import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import type { MedioPago } from '@barberos/shared';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  accountId: string;
  ownerId: string;
  ownerEmail: string;
  barberiaId: string;
  sucursalId: string;
  clienteId: string;
  barberoId: string;
  servicioId: string;
  turnoId: string;
  fecha: string;
  total: number;
};

async function createFixture(total = 10000): Promise<Fixture> {
  const suffix = `cancel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('secret123', 10);
  const owner = await prisma.usuario.create({
    data: {
      nombre: 'Owner',
      apellido: suffix,
      email: `owner-${suffix}@example.com`,
      passwordHash,
    },
  });

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'PROFESSIONAL',
      businessName: `Cuenta ${suffix}`,
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
      subscription: {
        create: {
          plan: 'PROFESSIONAL',
          countryCode: 'AR',
          status: 'ACTIVE',
          provider: 'MANUAL',
          externalReference: `ext-${suffix}`,
        },
      },
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      sucursales: {
        create: {
          nombre: 'Sucursal Principal',
          activa: true,
        },
      },
    },
  });

  await prisma.usuarioBarberia.create({
    data: {
      usuarioId: owner.id,
      barberiaId: barberia.id,
      rol: 'OWNER',
    },
  });

  const sucursal = await prisma.sucursal.findFirstOrThrow({ where: { barberiaId: barberia.id } });

  const [cliente, barbero, servicio] = await Promise.all([
    prisma.cliente.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        nombre: 'Cliente',
        apellido: suffix,
        telefono: '333333333',
        email: `cliente-${suffix}@example.com`,
      },
    }),
    prisma.barbero.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        nombre: 'Barbero',
        apellido: suffix,
        telefono: '111111111',
        email: `barbero-${suffix}@example.com`,
      },
    }),
    prisma.servicio.create({
      data: {
        barberiaId: barberia.id,
        nombre: `Corte ${suffix}`,
        categoria: 'Cortes',
        duracionMinutos: 30,
        precio: total,
      },
    }),
  ]);

  const fecha = '2025-02-16';
  const turno = await prisma.turno.create({
    data: {
      barberiaId: barberia.id,
      sucursalId: sucursal.id,
      clienteId: cliente.id,
      barberoId: barbero.id,
      servicioId: servicio.id,
      fecha: new Date(`${fecha}T10:00:00.000Z`),
      horaInicio: '10:00',
      horaFin: '10:30',
      precioEstimado: total,
    },
  });

  return {
    accountId: account.id,
    ownerId: owner.id,
    ownerEmail: owner.email,
    barberiaId: barberia.id,
    sucursalId: sucursal.id,
    clienteId: cliente.id,
    barberoId: barbero.id,
    servicioId: servicio.id,
    turnoId: turno.id,
    fecha,
    total,
  };
}

async function cleanupFixture(fixture: Fixture) {
  await prisma.movimientoCaja.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.movimientoInventario.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.movimientoCuentaCliente.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.cobroCliente.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.ventaItem.deleteMany({ where: { venta: { is: { barberiaId: fixture.barberiaId } } } });
  await prisma.venta.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.turno.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.producto.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.cliente.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barbero.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.servicio.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.sucursal.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.deleteMany({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.deleteMany({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, fixture: Fixture) {
  const token = app.jwt.sign({
    sub: fixture.ownerId,
    email: fixture.ownerEmail,
    barberiaId: fixture.barberiaId,
    sucursalId: fixture.sucursalId,
  });

  return { authorization: `Bearer ${token}` };
}

async function createOrGetDraft(app: Awaited<ReturnType<typeof buildServer>>, fixture: Fixture) {
  const response = await app.inject({
    method: 'POST',
    url: `/api/ventas/desde-turno/${fixture.turnoId}`,
    headers: authHeader(app, fixture),
  });

  assert.equal(response.statusCode, 201);
  const sale = response.json() as { id: string; estado: string; total: number; saldoPendiente: number; turnoId: string | null };
  assert.equal(sale.estado, 'BORRADOR');
  assert.equal(sale.total, fixture.total);
  assert.equal(sale.saldoPendiente, fixture.total);
  assert.equal(sale.turnoId, fixture.turnoId);
  return sale.id;
}

async function confirmSale(app: Awaited<ReturnType<typeof buildServer>>, fixture: Fixture, saleId: string) {
  const response = await app.inject({
    method: 'POST',
    url: `/api/ventas/${saleId}/confirmar`,
    headers: authHeader(app, fixture),
  });

  assert.equal(response.statusCode, 200);
  return response.json() as { id: string; estado: string; saldoPendiente: number };
}

async function collectSale(app: Awaited<ReturnType<typeof buildServer>>, fixture: Fixture, saleId: string, medioPago: MedioPago, monto: number) {
  const response = await app.inject({
    method: 'POST',
    url: `/api/ventas/${saleId}/cobros`,
    headers: {
      ...authHeader(app, fixture),
      'content-type': 'application/json',
    },
    payload: {
      fecha: fixture.fecha,
      medioPago,
      monto,
      observacion: `Cobro ${medioPago}`,
    },
  });

  assert.equal(response.statusCode, 201);
  return response.json() as { id: string; estado: string; saldoPendiente: number; turno?: { estadoCobro: string } | null };
}

async function cancelSale(app: Awaited<ReturnType<typeof buildServer>>, fixture: Fixture, saleId: string) {
  return app.inject({
    method: 'POST',
    url: `/api/ventas/${saleId}/anular`,
    headers: authHeader(app, fixture),
  });
}

async function fetchDailyCash(app: Awaited<ReturnType<typeof buildServer>>, fixture: Fixture) {
  const response = await app.inject({
    method: 'GET',
    url: `/api/caja/diaria?fecha=${fixture.fecha}`,
    headers: authHeader(app, fixture),
  });

  assert.equal(response.statusCode, 200);
  return response.json() as {
    movimientos: Array<{ medioPago: string; importe: number; ventaId?: string | null }>;
    porMedioPago: Array<{ medioPago: string; total: number }>;
  };
}

test('anula una venta borrador desde turno sin cobros y deja el turno en PENDIENTE', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const saleId = await createOrGetDraft(app, fixture);
    const response = await cancelSale(app, fixture, saleId);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { ok: true });

    const sale = await prisma.venta.findUniqueOrThrow({ where: { id: saleId } });
    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: fixture.turnoId } });

    assert.equal(sale.estado, 'ANULADA');
    assert.equal(sale.saldoPendiente, 0);
    assert.equal(turno.estadoCobro, 'PENDIENTE');
    assert.equal(await prisma.cobroCliente.count({ where: { ventaId: saleId } }), 0);
    assert.equal(await prisma.movimientoCaja.count({ where: { ventaId: saleId } }), 0);
    assert.equal(await prisma.movimientoCuentaCliente.count({ where: { ventaId: saleId } }), 0);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('anula una venta confirmada sin cobros y registra la anulación contable sin generar caja', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const saleId = await createOrGetDraft(app, fixture);
    const confirmedSale = await confirmSale(app, fixture, saleId);
    assert.equal(confirmedSale.estado, 'CONFIRMADA');
    assert.equal(confirmedSale.saldoPendiente, fixture.total);

    const beforeMoves = await prisma.movimientoCuentaCliente.findMany({
      where: { ventaId: saleId },
      orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }],
    });
    assert.deepEqual(beforeMoves.map((item) => item.tipo), ['VENTA_A_CREDITO']);

    const response = await cancelSale(app, fixture, saleId);
    assert.equal(response.statusCode, 200);

    const sale = await prisma.venta.findUniqueOrThrow({ where: { id: saleId } });
    const turno = await prisma.turno.findUniqueOrThrow({ where: { id: fixture.turnoId } });
    const accountMoves = await prisma.movimientoCuentaCliente.findMany({
      where: { ventaId: saleId },
      orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }],
    });

    assert.equal(sale.estado, 'ANULADA');
    assert.equal(sale.saldoPendiente, 0);
    assert.equal(turno.estadoCobro, 'PENDIENTE');
    assert.equal(await prisma.cobroCliente.count({ where: { ventaId: saleId } }), 0);
    assert.equal(await prisma.movimientoCaja.count({ where: { ventaId: saleId } }), 0);
    assert.deepEqual(accountMoves.map((item) => item.tipo), ['VENTA_A_CREDITO', 'ANULACION']);

    const collectAfterCancel = await app.inject({
      method: 'POST',
      url: `/api/ventas/${saleId}/cobros`,
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        fecha: fixture.fecha,
        medioPago: 'QR_MERCADO_PAGO',
        monto: fixture.total,
      },
    });

    assert.equal(collectAfterCancel.statusCode, 400);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('rechaza anular una venta cobrada y preserva cobro, caja y turno', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const saleId = await createOrGetDraft(app, fixture);
    await collectSale(app, fixture, saleId, 'QR_MERCADO_PAGO', fixture.total);

    const response = await cancelSale(app, fixture, saleId);
    assert.equal(response.statusCode, 400);

    const sale = await prisma.venta.findUniqueOrThrow({ where: { id: saleId }, include: { turno: true, cobros: true } });
    assert.equal(sale.estado, 'COBRADA');
    assert.equal(sale.turno?.estadoCobro, 'COBRADO');
    assert.equal(sale.cobros.length, 1);
    assert.equal(sale.cobros[0]?.medioPago, 'QR_MERCADO_PAGO');

    const cashSummary = await fetchDailyCash(app, fixture);
    assert.equal(cashSummary.movimientos.length, 1);
    assert.equal(cashSummary.movimientos[0]?.ventaId, saleId);
    assert.equal(cashSummary.movimientos[0]?.medioPago, 'QR_MERCADO_PAGO');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('rechaza anular una venta con cobro parcial y preserva saldo, caja y turno', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const saleId = await createOrGetDraft(app, fixture);
    await collectSale(app, fixture, saleId, 'POS_EXTERNO', 4000);

    const response = await cancelSale(app, fixture, saleId);
    assert.equal(response.statusCode, 400);

    const sale = await prisma.venta.findUniqueOrThrow({ where: { id: saleId }, include: { turno: true, cobros: true } });
    assert.equal(sale.estado, 'COBRADA_PARCIAL');
    assert.equal(sale.saldoPendiente, fixture.total - 4000);
    assert.equal(sale.turno?.estadoCobro, 'PENDIENTE');
    assert.equal(sale.cobros.length, 1);
    assert.equal(sale.cobros[0]?.medioPago, 'POS_EXTERNO');

    const cashSummary = await fetchDailyCash(app, fixture);
    assert.equal(cashSummary.movimientos.length, 1);
    assert.equal(cashSummary.movimientos[0]?.ventaId, saleId);
    assert.equal(cashSummary.movimientos[0]?.importe, 4000);
    assert.equal(cashSummary.movimientos[0]?.medioPago, 'POS_EXTERNO');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('anular una venta con item producto sin cobros no modifica stock cuando stockDescontado sigue en false', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const producto = await prisma.producto.create({
      data: {
        barberiaId: fixture.barberiaId,
        nombre: 'Pomada de prueba',
        categoria: 'Retail',
        precioCompra: 5000,
        precioVenta: 10000,
        stockActual: 12,
        stockMinimo: 1,
        permiteVenta: true,
        controlaStock: true,
      },
    });

    const venta = await prisma.venta.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: fixture.clienteId,
        barberoId: fixture.barberoId,
        fecha: new Date(`${fixture.fecha}T12:00:00.000Z`),
        estado: 'BORRADOR',
        subtotal: 10000,
        total: 10000,
        saldoPendiente: 10000,
        items: {
          create: {
            tipoItem: 'PRODUCTO',
            productoId: producto.id,
            descripcion: 'Pomada de prueba',
            cantidad: 1,
            precioUnitario: 10000,
            subtotal: 10000,
          },
        },
      },
    });

    const response = await cancelSale(app, fixture, venta.id);
    assert.equal(response.statusCode, 200);

    const updatedProduct = await prisma.producto.findUniqueOrThrow({ where: { id: producto.id } });
    assert.equal(updatedProduct.stockActual, 12);
    assert.equal(await prisma.movimientoInventario.count({ where: { referenciaId: venta.id } }), 0);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('rechaza anular una venta cobrada por cuenta corriente y mantiene consistente la cuenta corriente del cliente', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const saleId = await createOrGetDraft(app, fixture);
    await collectSale(app, fixture, saleId, 'CUENTA_CORRIENTE', fixture.total);

    const response = await cancelSale(app, fixture, saleId);
    assert.equal(response.statusCode, 400);

    const sale = await prisma.venta.findUniqueOrThrow({ where: { id: saleId }, include: { turno: true, cobros: true, movimientosCuenta: true } });
    assert.equal(sale.estado, 'COBRADA');
    assert.equal(sale.turno?.estadoCobro, 'COBRADO');
    assert.equal(sale.cobros.length, 1);
    assert.equal(sale.cobros[0]?.medioPago, 'CUENTA_CORRIENTE');
    assert.equal(await prisma.movimientoCaja.count({ where: { ventaId: saleId } }), 0);

    const accountMoves = await prisma.movimientoCuentaCliente.findMany({
      where: { ventaId: saleId },
      orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }],
    });
    assert.deepEqual(
      [...accountMoves.map((item) => item.tipo)].sort(),
      ['COBRO', 'VENTA_A_CREDITO'],
    );
    assert.equal(accountMoves.some((item) => item.tipo === 'ANULACION'), false);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});