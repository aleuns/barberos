import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';
import { ensurePlanCatalogSeeded } from '../services/plan-catalog.service';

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

async function createFixture(total = 12000): Promise<Fixture> {
  const suffix = `ventas-manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await ensurePlanCatalogSeeded(prisma);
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

  const fecha = '2025-02-18';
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

  return {
    authorization: `Bearer ${token}`,
  };
}

function buildManualSalePayload(fixture: Fixture, overrides?: Record<string, unknown>) {
  return {
    clienteId: fixture.clienteId,
    barberoId: fixture.barberoId,
    fecha: fixture.fecha,
    estado: 'BORRADOR',
    subtotal: fixture.total,
    descuentoTotal: 0,
    total: fixture.total,
    saldoPendiente: fixture.total,
    observacion: 'Venta manual de prueba',
    items: [
      {
        tipoItem: 'SERVICIO',
        servicioId: fixture.servicioId,
        productoId: null,
        barberoId: fixture.barberoId,
        descripcion: 'Corte de prueba',
        cantidad: 1,
        precioUnitario: fixture.total,
        descuento: 0,
        subtotal: fixture.total,
      },
    ],
    ...overrides,
  };
}

async function createLegacyManualSaleWithoutClient(fixture: Fixture) {
  return prisma.venta.create({
    data: {
      barberiaId: fixture.barberiaId,
      sucursalId: fixture.sucursalId,
      clienteId: null,
      turnoId: null,
      barberoId: fixture.barberoId,
      fecha: new Date(`${fixture.fecha}T12:00:00.000Z`),
      estado: 'BORRADOR',
      subtotal: fixture.total,
      descuentoTotal: 0,
      total: fixture.total,
      saldoPendiente: fixture.total,
      observacion: 'Venta legacy sin cliente',
      items: {
        create: [
          {
            tipoItem: 'SERVICIO',
            servicioId: fixture.servicioId,
            productoId: null,
            barberoId: fixture.barberoId,
            descripcion: 'Corte legacy sin cliente',
            cantidad: 1,
            precioUnitario: fixture.total,
            descuento: 0,
            subtotal: fixture.total,
          },
        ],
      },
    },
    include: { items: true },
  });
}

test('POST /api/ventas crea una venta manual con cliente real', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: buildManualSalePayload(fixture),
    });

    assert.equal(response.statusCode, 201);
    const sale = response.json() as { id: string; clienteId: string | null; estado: string; total: number; items: Array<unknown> };
    assert.equal(sale.clienteId, fixture.clienteId);
    assert.equal(sale.estado, 'BORRADOR');
    assert.equal(sale.total, fixture.total);
    assert.equal(sale.items.length, 1);

    const persisted = await prisma.venta.findUniqueOrThrow({ where: { id: sale.id } });
    assert.equal(persisted.clienteId, fixture.clienteId);
    assert.equal(persisted.estado, 'BORRADOR');
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});

test('POST /api/ventas falla si falta clienteId', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const beforeCount = await prisma.venta.count({ where: { barberiaId: fixture.barberiaId } });
    const payload = buildManualSalePayload(fixture) as { clienteId?: string } & Record<string, unknown>;
    delete payload.clienteId;

    const response = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload,
    });

    assert.equal(response.statusCode, 422);
    const afterCount = await prisma.venta.count({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(afterCount, beforeCount);
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});

test('POST /api/ventas falla si clienteId es null', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const beforeCount = await prisma.venta.count({ where: { barberiaId: fixture.barberiaId } });
    const response = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: buildManualSalePayload(fixture, { clienteId: null }),
    });

    assert.equal(response.statusCode, 422);
    const afterCount = await prisma.venta.count({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(afterCount, beforeCount);
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});

test('POST /api/ventas falla si clienteId no existe en la barbería', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const beforeCount = await prisma.venta.count({ where: { barberiaId: fixture.barberiaId } });
    const response = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: buildManualSalePayload(fixture, { clienteId: 'cklq1x8u10000qzrmn831i7xx' }),
    });

    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), { error: 'REQUEST_ERROR', message: 'Cliente inválido' });
    const afterCount = await prisma.venta.count({ where: { barberiaId: fixture.barberiaId } });
    assert.equal(afterCount, beforeCount);
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});

test('POST /api/ventas/desde-turno/:turnoId sigue resolviendo cliente desde el turno', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const response = await app.inject({
      method: 'POST',
      url: `/api/ventas/desde-turno/${fixture.turnoId}`,
      headers: authHeader(app, fixture),
    });

    assert.equal(response.statusCode, 201);
    const sale = response.json() as { clienteId: string | null; turnoId: string | null; estado: string; total: number };
    assert.equal(sale.clienteId, fixture.clienteId);
    assert.equal(sale.turnoId, fixture.turnoId);
    assert.equal(sale.estado, 'BORRADOR');
    assert.equal(sale.total, fixture.total);
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});

test('PATCH /api/ventas rechaza editar un borrador manual legacy sin cliente', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const legacySale = await createLegacyManualSaleWithoutClient(fixture);

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/ventas/${legacySale.id}`,
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        observacion: 'Intento de edición sin cliente',
      },
    });

    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), { error: 'REQUEST_ERROR', message: 'Seleccioná un cliente para continuar con la venta.' });

    const saleAfter = await prisma.venta.findUniqueOrThrow({
      where: { id: legacySale.id },
      include: { cobros: true },
    });

    assert.equal(saleAfter.estado, 'BORRADOR');
    assert.equal(saleAfter.clienteId, null);
    assert.equal(saleAfter.cobros.length, 0);

    const cashMovements = await prisma.movimientoCaja.count({ where: { barberiaId: fixture.barberiaId, ventaId: legacySale.id } });
    assert.equal(cashMovements, 0);
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});

test('PATCH /api/ventas permite corregir un borrador manual legacy agregando cliente', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const legacySale = await createLegacyManualSaleWithoutClient(fixture);

    const response = await app.inject({
      method: 'PATCH',
      url: `/api/ventas/${legacySale.id}`,
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        clienteId: fixture.clienteId,
        observacion: 'Cliente agregado para corregir legacy',
      },
    });

    assert.equal(response.statusCode, 200);
    const updatedSale = response.json() as { clienteId: string | null; estado: string; items: Array<unknown>; observacion: string | null };
    assert.equal(updatedSale.clienteId, fixture.clienteId);
    assert.equal(updatedSale.estado, 'BORRADOR');
    assert.equal(updatedSale.items.length, 1);
    assert.equal(updatedSale.observacion, 'Cliente agregado para corregir legacy');

    const persisted = await prisma.venta.findUniqueOrThrow({ where: { id: legacySale.id } });
    assert.equal(persisted.clienteId, fixture.clienteId);
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});

test('POST /api/ventas/:id/confirmar rechaza una venta manual legacy sin cliente', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const legacySale = await createLegacyManualSaleWithoutClient(fixture);

    const response = await app.inject({
      method: 'POST',
      url: `/api/ventas/${legacySale.id}/confirmar`,
      headers: authHeader(app, fixture),
    });

    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), { error: 'REQUEST_ERROR', message: 'Seleccioná un cliente para confirmar la venta.' });

    const saleAfter = await prisma.venta.findUniqueOrThrow({ where: { id: legacySale.id } });
    assert.equal(saleAfter.estado, 'BORRADOR');
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});

test('POST /api/ventas/:id/cobros rechaza una venta manual legacy sin cliente', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const legacySale = await createLegacyManualSaleWithoutClient(fixture);

    const response = await app.inject({
      method: 'POST',
      url: `/api/ventas/${legacySale.id}/cobros`,
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        fecha: fixture.fecha,
        medioPago: 'EFECTIVO',
        monto: fixture.total,
        observacion: 'Cobro inválido de legacy sin cliente',
      },
    });

    assert.equal(response.statusCode, 400);
    assert.deepEqual(response.json(), { error: 'REQUEST_ERROR', message: 'Seleccioná un cliente para cobrar la venta.' });

    const saleAfter = await prisma.venta.findUniqueOrThrow({
      where: { id: legacySale.id },
      include: { cobros: true },
    });

    assert.equal(saleAfter.estado, 'BORRADOR');
    assert.equal(saleAfter.cobros.length, 0);

    const cashMovements = await prisma.movimientoCaja.count({ where: { barberiaId: fixture.barberiaId, ventaId: legacySale.id } });
    assert.equal(cashMovements, 0);
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});

test('una venta manual con cliente sigue pudiéndose cobrar', async () => {
  const fixture = await createFixture();
  const app = await buildServer();

  try {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/ventas',
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: buildManualSalePayload(fixture),
    });

    assert.equal(createResponse.statusCode, 201);
    const createdSale = createResponse.json() as { id: string };

    const collectResponse = await app.inject({
      method: 'POST',
      url: `/api/ventas/${createdSale.id}/cobros`,
      headers: {
        ...authHeader(app, fixture),
        'content-type': 'application/json',
      },
      payload: {
        fecha: fixture.fecha,
        medioPago: 'EFECTIVO',
        monto: fixture.total,
        observacion: 'Cobro válido con cliente',
      },
    });

    assert.equal(collectResponse.statusCode, 201);
    const chargedSale = collectResponse.json() as { id: string; estado: string; saldoPendiente: number; cobros: Array<unknown> };
    assert.equal(chargedSale.id, createdSale.id);
    assert.equal(chargedSale.estado, 'COBRADA');
    assert.equal(chargedSale.saldoPendiente, 0);
    assert.equal(chargedSale.cobros.length, 1);

    const cashMovements = await prisma.movimientoCaja.count({ where: { barberiaId: fixture.barberiaId, ventaId: createdSale.id } });
    assert.equal(cashMovements, 1);
  } finally {
    await app.close();
    await cleanupFixture(fixture);
  }
});