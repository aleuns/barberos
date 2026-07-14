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
  const suffix = `payments-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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

  const sucursal = await prisma.sucursal.findFirstOrThrow({
    where: { barberiaId: barberia.id },
  });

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

  const fecha = '2025-02-15';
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
  await prisma.movimientoCuentaCliente.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.cobroCliente.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.ventaItem.deleteMany({ where: { venta: { is: { barberiaId: fixture.barberiaId } } } });
  await prisma.venta.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.turno.deleteMany({ where: { barberiaId: fixture.barberiaId } });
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
  const firstResponse = await app.inject({
    method: 'POST',
    url: `/api/ventas/desde-turno/${fixture.turnoId}`,
    headers: authHeader(app, fixture),
  });

  assert.equal(firstResponse.statusCode, 201);
  const firstSale = firstResponse.json() as { id: string; total: number; saldoPendiente: number; turnoId: string | null };
  assert.equal(firstSale.turnoId, fixture.turnoId);
  assert.equal(firstSale.total, fixture.total);
  assert.equal(firstSale.saldoPendiente, fixture.total);

  const secondResponse = await app.inject({
    method: 'POST',
    url: `/api/ventas/desde-turno/${fixture.turnoId}`,
    headers: authHeader(app, fixture),
  });

  assert.equal(secondResponse.statusCode, 201);
  const secondSale = secondResponse.json() as { id: string };
  assert.equal(secondSale.id, firstSale.id);

  return firstSale.id;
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
  return response.json() as {
    id: string;
    estado: string;
    saldoPendiente: number;
    cobros: Array<{ medioPago: string; monto: number; movimientoCajaId?: string | null }>;
    turno?: { estadoCobro: string } | null;
  };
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

async function assertImmediateCashFlowFor(app: Awaited<ReturnType<typeof buildServer>>, medioPago: MedioPago, forbiddenLabels: string[] = []) {
  const fixture = await createFixture();

  try {
    const saleId = await createOrGetDraft(app, fixture);
    const updatedSale = await collectSale(app, fixture, saleId, medioPago, fixture.total);

    assert.equal(updatedSale.estado, 'COBRADA');
    assert.equal(updatedSale.saldoPendiente, 0);
    assert.equal(updatedSale.turno?.estadoCobro, 'COBRADO');
    assert.equal(updatedSale.cobros.length, 1);
    assert.equal(updatedSale.cobros[0]?.medioPago, medioPago);
    assert.equal(updatedSale.cobros[0]?.monto, fixture.total);

    const cashSummary = await fetchDailyCash(app, fixture);
    assert.equal(cashSummary.movimientos.length, 1);
    assert.equal(cashSummary.movimientos[0]?.medioPago, medioPago);
    assert.equal(cashSummary.movimientos[0]?.importe, fixture.total);

    const grouped = new Map(cashSummary.porMedioPago.map((item) => [item.medioPago, item.total]));
    assert.equal(grouped.get(medioPago), fixture.total);
    for (const forbidden of forbiddenLabels) {
      assert.equal(grouped.has(forbidden), false);
    }

    const persistedSale = await prisma.venta.findUniqueOrThrow({
      where: { id: saleId },
      include: { cobros: true, turno: true },
    });
    assert.equal(persistedSale.estado, 'COBRADA');
    assert.equal(persistedSale.saldoPendiente, 0);
    assert.equal(persistedSale.turno?.estadoCobro, 'COBRADO');
    assert.equal(persistedSale.cobros.length, 1);
    assert.equal(persistedSale.cobros[0]?.medioPago, medioPago);

    const movement = await prisma.movimientoCaja.findFirstOrThrow({ where: { ventaId: saleId } });
    assert.equal(movement.medioPago, medioPago);
  } finally {
    await cleanupFixture(fixture);
  }
}

test('QR_MERCADO_PAGO cobra turno, crea caja y no se sustituye por MERCADO_PAGO', async () => {
  const app = await buildServer();

  try {
    await assertImmediateCashFlowFor(app, 'QR_MERCADO_PAGO', ['MERCADO_PAGO', 'POSTNET']);
  } finally {
    await app.close();
  }
});

test('CUENTA_DNI cobra turno, crea caja y no se sustituye por TRANSFERENCIA u OTRO', async () => {
  const app = await buildServer();

  try {
    await assertImmediateCashFlowFor(app, 'CUENTA_DNI', ['TRANSFERENCIA', 'OTRO']);
  } finally {
    await app.close();
  }
});

test('POS_EXTERNO cobra turno, crea caja y no deja rastros de POSTNET', async () => {
  const app = await buildServer();

  try {
    await assertImmediateCashFlowFor(app, 'POS_EXTERNO', ['POSTNET']);
  } finally {
    await app.close();
  }
});

test('CUENTA_CORRIENTE no genera movimiento inmediato de caja y respeta el estado comercial actual', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const saleId = await createOrGetDraft(app, fixture);
    const updatedSale = await collectSale(app, fixture, saleId, 'CUENTA_CORRIENTE', fixture.total);

    assert.equal(updatedSale.estado, 'COBRADA');
    assert.equal(updatedSale.saldoPendiente, 0);
    assert.equal(updatedSale.turno?.estadoCobro, 'COBRADO');
    assert.equal(updatedSale.cobros.length, 1);
    assert.equal(updatedSale.cobros[0]?.medioPago, 'CUENTA_CORRIENTE');
    assert.equal(updatedSale.cobros[0]?.movimientoCajaId ?? null, null);

    assert.equal(await prisma.movimientoCaja.count({ where: { ventaId: saleId } }), 0);

    const persistedSale = await prisma.venta.findUniqueOrThrow({
      where: { id: saleId },
      include: { cobros: true, turno: true },
    });
    assert.equal(persistedSale.estado, 'COBRADA');
    assert.equal(persistedSale.turno?.estadoCobro, 'COBRADO');
    assert.equal(persistedSale.cobros[0]?.medioPago, 'CUENTA_CORRIENTE');

    const cashSummary = await fetchDailyCash(app, fixture);
    assert.equal(cashSummary.movimientos.length, 0);
    assert.equal(cashSummary.porMedioPago.length, 0);
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});

test('cobro parcial con QR_MERCADO_PAGO deja la venta COBRADA_PARCIAL y caja registra solo el monto cobrado', async () => {
  const app = await buildServer();
  const fixture = await createFixture();

  try {
    const saleId = await createOrGetDraft(app, fixture);
    const partialAmount = 4000;
    const updatedSale = await collectSale(app, fixture, saleId, 'QR_MERCADO_PAGO', partialAmount);

    assert.equal(updatedSale.estado, 'COBRADA_PARCIAL');
    assert.equal(updatedSale.saldoPendiente, fixture.total - partialAmount);
    assert.equal(updatedSale.turno?.estadoCobro, 'PENDIENTE');
    assert.equal(updatedSale.cobros.length, 1);
    assert.equal(updatedSale.cobros[0]?.medioPago, 'QR_MERCADO_PAGO');
    assert.equal(updatedSale.cobros[0]?.monto, partialAmount);

    const cashSummary = await fetchDailyCash(app, fixture);
    assert.equal(cashSummary.movimientos.length, 1);
    assert.equal(cashSummary.movimientos[0]?.medioPago, 'QR_MERCADO_PAGO');
    assert.equal(cashSummary.movimientos[0]?.importe, partialAmount);

    const persistedSale = await prisma.venta.findUniqueOrThrow({
      where: { id: saleId },
      include: { turno: true },
    });
    assert.equal(persistedSale.estado, 'COBRADA_PARCIAL');
    assert.equal(persistedSale.saldoPendiente, fixture.total - partialAmount);
    assert.equal(persistedSale.turno?.estadoCobro, 'PENDIENTE');
  } finally {
    await cleanupFixture(fixture);
    await app.close();
  }
});
