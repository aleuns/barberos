import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type Fixture = {
  accountId: string;
  barberiaId: string;
  sucursalId: string;
  ownerId: string;
  adminId: string;
  barberId: string;
  cashierId: string;
  stockId: string;
  barberProfileId: string;
  otherBarberProfileId: string;
  clienteId: string;
  servicioId: string;
  ownTurnoId: string;
  otherTurnoId: string;
  ownVentaId: string;
  otherVentaId: string;
};

async function createRoleFixture(): Promise<Fixture> {
  const suffix = `role-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const passwordHash = await bcrypt.hash('secret123', 10);

  const [owner, admin, barber, cashier, stock] = await Promise.all([
    prisma.usuario.create({ data: { nombre: 'Owner', apellido: suffix, email: `owner-${suffix}@example.com`, passwordHash } }),
    prisma.usuario.create({ data: { nombre: 'Admin', apellido: suffix, email: `admin-${suffix}@example.com`, passwordHash } }),
    prisma.usuario.create({ data: { nombre: 'Barber', apellido: suffix, email: `barber-${suffix}@example.com`, passwordHash } }),
    prisma.usuario.create({ data: { nombre: 'Cashier', apellido: suffix, email: `cashier-${suffix}@example.com`, passwordHash } }),
    prisma.usuario.create({ data: { nombre: 'Stock', apellido: suffix, email: `stock-${suffix}@example.com`, passwordHash } }),
  ]);

  const account = await prisma.cuenta.create({
    data: {
      ownerId: owner.id,
      plan: 'MULTI_BRANCH',
      businessName: `Cuenta ${suffix}`,
      phone: '5491111111111',
      countryCode: 'AR',
      slug: `cuenta-${suffix}`,
      subscription: {
        create: {
          plan: 'MULTI_BRANCH',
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

  await prisma.usuarioBarberia.createMany({
    data: [
      { usuarioId: owner.id, barberiaId: barberia.id, rol: 'OWNER' },
      { usuarioId: admin.id, barberiaId: barberia.id, rol: 'ADMIN' },
      { usuarioId: barber.id, barberiaId: barberia.id, rol: 'BARBERO' },
      { usuarioId: cashier.id, barberiaId: barberia.id, rol: 'CAJERO' },
      { usuarioId: stock.id, barberiaId: barberia.id, rol: 'STOCK' },
    ],
  });

  const sucursal = await prisma.sucursal.findFirstOrThrow({
    where: { barberiaId: barberia.id },
  });

  const [barberProfile, otherBarberProfile, cliente, servicio] = await Promise.all([
    prisma.barbero.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        nombre: 'Barber',
        apellido: suffix,
        telefono: '111111111',
        email: barber.email,
      },
    }),
    prisma.barbero.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        nombre: 'Other',
        apellido: `Barber ${suffix}`,
        telefono: '222222222',
        email: `other-barber-${suffix}@example.com`,
      },
    }),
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
    prisma.servicio.create({
      data: {
        barberiaId: barberia.id,
        nombre: `Corte ${suffix}`,
        categoria: 'Cortes',
        duracionMinutos: 30,
        precio: 15000,
      },
    }),
  ]);

  await prisma.barberAccess.create({
    data: {
      barberId: barberProfile.id,
      userId: barber.id,
      cuentaId: account.id,
      barberiaId: barberia.id,
      sucursalId: sucursal.id,
      status: 'ACTIVE',
      source: 'MANUAL_LINK',
      activatedAt: new Date(),
    },
  });

  const [ownTurno, otherTurno] = await Promise.all([
    prisma.turno.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        clienteId: cliente.id,
        barberoId: barberProfile.id,
        servicioId: servicio.id,
        fecha: new Date('2025-01-10T10:00:00.000Z'),
        horaInicio: '10:00',
        horaFin: '10:30',
        precioEstimado: 15000,
      },
    }),
    prisma.turno.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        clienteId: cliente.id,
        barberoId: otherBarberProfile.id,
        servicioId: servicio.id,
        fecha: new Date('2025-01-10T11:00:00.000Z'),
        horaInicio: '11:00',
        horaFin: '11:30',
        precioEstimado: 15000,
      },
    }),
  ]);

  const [ownVenta, otherVenta] = await Promise.all([
    prisma.venta.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        clienteId: cliente.id,
        turnoId: ownTurno.id,
        barberoId: barberProfile.id,
        fecha: new Date('2025-01-10T10:00:00.000Z'),
        subtotal: 15000,
        total: 15000,
        saldoPendiente: 15000,
        items: {
          create: {
            tipoItem: 'SERVICIO',
            servicioId: servicio.id,
            barberoId: barberProfile.id,
            descripcion: 'Corte de prueba',
            cantidad: 1,
            precioUnitario: 15000,
            subtotal: 15000,
          },
        },
      },
    }),
    prisma.venta.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        clienteId: cliente.id,
        turnoId: otherTurno.id,
        barberoId: otherBarberProfile.id,
        fecha: new Date('2025-01-10T11:00:00.000Z'),
        subtotal: 15000,
        total: 15000,
        saldoPendiente: 15000,
        items: {
          create: {
            tipoItem: 'SERVICIO',
            servicioId: servicio.id,
            barberoId: otherBarberProfile.id,
            descripcion: 'Corte de otro barbero',
            cantidad: 1,
            precioUnitario: 15000,
            subtotal: 15000,
          },
        },
      },
    }),
  ]);

  return {
    accountId: account.id,
    barberiaId: barberia.id,
    sucursalId: sucursal.id,
    ownerId: owner.id,
    adminId: admin.id,
    barberId: barber.id,
    cashierId: cashier.id,
    stockId: stock.id,
    barberProfileId: barberProfile.id,
    otherBarberProfileId: otherBarberProfile.id,
    clienteId: cliente.id,
    servicioId: servicio.id,
    ownTurnoId: ownTurno.id,
    otherTurnoId: otherTurno.id,
    ownVentaId: ownVenta.id,
    otherVentaId: otherVenta.id,
  };
}

async function cleanupRoleFixture(fixture: Fixture) {
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({
    where: {
      id: { in: [fixture.ownerId, fixture.adminId, fixture.barberId, fixture.cashierId, fixture.stockId] },
    },
  });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, userId: string, email: string, barberiaId: string) {
  const token = app.jwt.sign({ sub: userId, email, barberiaId });
  return { authorization: `Bearer ${token}` };
}

test('BARBERO only sees and operates on own lookup and operational records', async () => {
  const app = await buildServer();
  const fixture = await createRoleFixture();

  try {
    const barber = await prisma.usuario.findUniqueOrThrow({ where: { id: fixture.barberId } });
    const barberosResponse = await app.inject({
      method: 'GET',
      url: '/api/barberos',
      headers: authHeader(app, barber.id, barber.email, fixture.barberiaId),
    });
    const turnosResponse = await app.inject({
      method: 'GET',
      url: '/api/turnos',
      headers: authHeader(app, barber.id, barber.email, fixture.barberiaId),
    });
    const ventasResponse = await app.inject({
      method: 'GET',
      url: '/api/ventas',
      headers: authHeader(app, barber.id, barber.email, fixture.barberiaId),
    });
    const forbiddenTurnoResponse = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: {
        ...authHeader(app, barber.id, barber.email, fixture.barberiaId),
        'content-type': 'application/json',
      },
      payload: {
        clienteId: fixture.clienteId,
        barberoId: fixture.otherBarberProfileId,
        servicioId: fixture.servicioId,
        fecha: '2025-01-11',
        horaInicio: '12:00',
        horaFin: '12:30',
        estado: 'PENDIENTE',
      },
    });

    assert.equal(barberosResponse.statusCode, 200);
    assert.equal(turnosResponse.statusCode, 200);
    assert.equal(ventasResponse.statusCode, 200);
    assert.equal(forbiddenTurnoResponse.statusCode, 403);

    const barberos = barberosResponse.json() as Array<{ id: string }>;
    const turnos = turnosResponse.json() as Array<{ id: string }>;
    const ventas = ventasResponse.json() as Array<{ id: string }>;

    assert.deepEqual(barberos.map((item) => item.id), [fixture.barberProfileId]);
    assert.deepEqual(turnos.map((item) => item.id), [fixture.ownTurnoId]);
    assert.deepEqual(ventas.map((item) => item.id), [fixture.ownVentaId]);
  } finally {
    await cleanupRoleFixture(fixture);
    await app.close();
  }
});

test('BARBERO keeps own scope through explicit barbero link even if email changes', async () => {
  const app = await buildServer();
  const fixture = await createRoleFixture();

  try {
    const barber = await prisma.usuario.update({
      where: { id: fixture.barberId },
      data: {
        email: `updated-${Date.now()}@example.com`,
      },
    });

    const [barberosResponse, turnosResponse, ventasResponse] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/api/barberos',
        headers: authHeader(app, barber.id, barber.email, fixture.barberiaId),
      }),
      app.inject({
        method: 'GET',
        url: '/api/turnos',
        headers: authHeader(app, barber.id, barber.email, fixture.barberiaId),
      }),
      app.inject({
        method: 'GET',
        url: '/api/ventas',
        headers: authHeader(app, barber.id, barber.email, fixture.barberiaId),
      }),
    ]);

    assert.equal(barberosResponse.statusCode, 200);
    assert.equal(turnosResponse.statusCode, 200);
    assert.equal(ventasResponse.statusCode, 200);

    const barberos = barberosResponse.json() as Array<{ id: string }>;
    const turnos = turnosResponse.json() as Array<{ id: string }>;
    const ventas = ventasResponse.json() as Array<{ id: string }>;

    assert.deepEqual(barberos.map((item) => item.id), [fixture.barberProfileId]);
    assert.deepEqual(turnos.map((item) => item.id), [fixture.ownTurnoId]);
    assert.deepEqual(ventas.map((item) => item.id), [fixture.ownVentaId]);
  } finally {
    await cleanupRoleFixture(fixture);
    await app.close();
  }
});

test('CAJERO keeps operational lookups but cannot manage clientes', async () => {
  const app = await buildServer();
  const fixture = await createRoleFixture();

  try {
    const cashier = await prisma.usuario.findUniqueOrThrow({ where: { id: fixture.cashierId } });
    const cashResponse = await app.inject({
      method: 'GET',
      url: '/api/caja/diaria',
      headers: authHeader(app, cashier.id, cashier.email, fixture.barberiaId),
    });
    const servicesResponse = await app.inject({
      method: 'GET',
      url: '/api/servicios',
      headers: authHeader(app, cashier.id, cashier.email, fixture.barberiaId),
    });
    const customersResponse = await app.inject({
      method: 'GET',
      url: '/api/clientes',
      headers: authHeader(app, cashier.id, cashier.email, fixture.barberiaId),
    });
    const createCustomerResponse = await app.inject({
      method: 'POST',
      url: '/api/clientes',
      headers: {
        ...authHeader(app, cashier.id, cashier.email, fixture.barberiaId),
        'content-type': 'application/json',
      },
      payload: {
        nombre: 'Nuevo',
        apellido: 'Cliente',
        telefono: '444444444',
        email: 'nuevo-cliente@example.com',
      },
    });

    assert.equal(cashResponse.statusCode, 200);
    assert.equal(servicesResponse.statusCode, 200);
    assert.equal(customersResponse.statusCode, 200);
    assert.equal(createCustomerResponse.statusCode, 403);
  } finally {
    await cleanupRoleFixture(fixture);
    await app.close();
  }
});

test('STOCK can access reports and inventory but not sales', async () => {
  const app = await buildServer();
  const fixture = await createRoleFixture();

  try {
    const stock = await prisma.usuario.findUniqueOrThrow({ where: { id: fixture.stockId } });
    const reportsResponse = await app.inject({
      method: 'GET',
      url: '/api/reportes/ingresos-por-dia',
      headers: authHeader(app, stock.id, stock.email, fixture.barberiaId),
    });
    const inventoryResponse = await app.inject({
      method: 'GET',
      url: '/api/productos',
      headers: authHeader(app, stock.id, stock.email, fixture.barberiaId),
    });
    const salesResponse = await app.inject({
      method: 'GET',
      url: '/api/ventas',
      headers: authHeader(app, stock.id, stock.email, fixture.barberiaId),
    });

    assert.equal(reportsResponse.statusCode, 200);
    assert.equal(inventoryResponse.statusCode, 200);
    assert.equal(salesResponse.statusCode, 403);
  } finally {
    await cleanupRoleFixture(fixture);
    await app.close();
  }
});
