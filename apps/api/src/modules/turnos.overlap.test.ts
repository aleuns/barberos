import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { buildServer } from '../server';
import { prisma } from '../lib/prisma';

type OverlapFixture = {
  accountId: string;
  barberiaId: string;
  sucursalId: string;
  ownerId: string;
  ownerEmail: string;
  clienteId: string;
  barberoId: string;
  servicioId: string;
  baseTurnoId: string;
};

async function createOverlapFixture(): Promise<OverlapFixture> {
  const suffix = `turnos-overlap-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
          externalReference: `subscription-${suffix}`,
        },
      },
    },
  });

  const barberia = await prisma.barberia.create({
    data: {
      cuentaId: account.id,
      nombre: `Barberia ${suffix}`,
      pais: 'Argentina',
      ciudad: 'Buenos Aires',
      activa: true,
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
        telefono: '5491166666666',
      },
    }),
    prisma.barbero.create({
      data: {
        barberiaId: barberia.id,
        sucursalId: sucursal.id,
        nombre: 'Barbero',
        apellido: suffix,
        telefono: '5491177777777',
        email: `barbero-${suffix}@example.com`,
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

  const baseTurno = await prisma.turno.create({
    data: {
      barberiaId: barberia.id,
      sucursalId: sucursal.id,
      clienteId: cliente.id,
      barberoId: barbero.id,
      servicioId: servicio.id,
      fecha: new Date('2026-06-10T10:00:00.000Z'),
      horaInicio: '10:00',
      horaFin: '10:30',
      precioEstimado: 15000,
      estado: 'PENDIENTE',
    },
  });

  await prisma.barberiaSettings.upsert({
    where: { barberiaId: barberia.id },
    update: {},
    create: {
      barberiaId: barberia.id,
      appointmentOverlapPolicy: 'BLOCK',
    },
  });

  return {
    accountId: account.id,
    barberiaId: barberia.id,
    sucursalId: sucursal.id,
    ownerId: owner.id,
    ownerEmail: owner.email,
    clienteId: cliente.id,
    barberoId: barbero.id,
    servicioId: servicio.id,
    baseTurnoId: baseTurno.id,
  };
}

async function cleanupOverlapFixture(fixture: OverlapFixture) {
  await prisma.usuarioBarberia.deleteMany({ where: { barberiaId: fixture.barberiaId } });
  await prisma.barberia.delete({ where: { id: fixture.barberiaId } });
  await prisma.accountSubscription.deleteMany({ where: { accountId: fixture.accountId } });
  await prisma.cuenta.delete({ where: { id: fixture.accountId } });
  await prisma.usuario.deleteMany({ where: { id: fixture.ownerId } });
}

function authHeader(app: Awaited<ReturnType<typeof buildServer>>, fixture: OverlapFixture) {
  const token = app.jwt.sign({
    sub: fixture.ownerId,
    email: fixture.ownerEmail,
    barberiaId: fixture.barberiaId,
    role: 'OWNER',
  });

  return {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  };
}

async function setOverlapPolicy(barberiaId: string, policy: 'BLOCK' | 'WARN' | 'ALLOW') {
  await prisma.barberiaSettings.update({
    where: { barberiaId },
    data: { appointmentOverlapPolicy: policy },
  });
}

function createTurnoPayload(fixture: OverlapFixture) {
  return {
    clienteId: fixture.clienteId,
    barberoId: fixture.barberoId,
    servicioId: fixture.servicioId,
    fecha: '2026-06-10',
    horaInicio: '10:15',
    horaFin: '10:45',
    estado: 'PENDIENTE',
    precioEstimado: 15000,
  };
}

test('POST /api/turnos bloquea solapamientos cuando la policy es BLOCK', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await setOverlapPolicy(fixture.barberiaId, 'BLOCK');

    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: createTurnoPayload(fixture),
    });

    assert.equal(response.statusCode, 409);
    const body = response.json() as {
      code: string;
      overlap: boolean;
      canForce: boolean;
      conflictingAppointments: Array<{ horaInicio: string; horaFin: string; servicio: string }>;
    };
    assert.equal(body.code, 'APPOINTMENT_OVERLAP_BLOCKED');
    assert.equal(body.overlap, true);
    assert.equal(body.canForce, false);
    assert.equal(body.conflictingAppointments.length, 1);
    assert.equal(body.conflictingAppointments[0]?.horaInicio, '10:00');
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos advierte y permite forzar cuando la policy es WARN', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await setOverlapPolicy(fixture.barberiaId, 'WARN');

    const warningResponse = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: createTurnoPayload(fixture),
    });

    assert.equal(warningResponse.statusCode, 409);
    const warningBody = warningResponse.json() as { code: string; canForce: boolean };
    assert.equal(warningBody.code, 'APPOINTMENT_OVERLAP_WARNING');
    assert.equal(warningBody.canForce, true);

    const forcedResponse = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: {
        ...createTurnoPayload(fixture),
        forceOverlap: true,
      },
    });

    assert.equal(forcedResponse.statusCode, 201);
    const forcedBody = forcedResponse.json() as { horaInicio: string; horaFin: string };
    assert.equal(forcedBody.horaInicio, '10:15');
    assert.equal(forcedBody.horaFin, '10:45');
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('PATCH /api/turnos advierte y permite forzar edición cuando la policy es WARN', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await setOverlapPolicy(fixture.barberiaId, 'WARN');

    const turno = await prisma.turno.create({
      data: {
        barberiaId: fixture.barberiaId,
        sucursalId: fixture.sucursalId,
        clienteId: fixture.clienteId,
        barberoId: fixture.barberoId,
        servicioId: fixture.servicioId,
        fecha: new Date('2026-06-10T11:00:00.000Z'),
        horaInicio: '11:00',
        horaFin: '11:30',
        precioEstimado: 15000,
        estado: 'PENDIENTE',
      },
    });

    const warningResponse = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}`,
      headers: authHeader(app, fixture),
      payload: {
        horaInicio: '10:15',
        horaFin: '10:45',
      },
    });

    assert.equal(warningResponse.statusCode, 409);
    const warningBody = warningResponse.json() as { code: string; canForce: boolean };
    assert.equal(warningBody.code, 'APPOINTMENT_OVERLAP_WARNING');
    assert.equal(warningBody.canForce, true);

    const forcedResponse = await app.inject({
      method: 'PATCH',
      url: `/api/turnos/${turno.id}`,
      headers: authHeader(app, fixture),
      payload: {
        horaInicio: '10:15',
        horaFin: '10:45',
        forceOverlap: true,
      },
    });

    assert.equal(forcedResponse.statusCode, 200);
    const forcedBody = forcedResponse.json() as { horaInicio: string; horaFin: string };
    assert.equal(forcedBody.horaInicio, '10:15');
    assert.equal(forcedBody.horaFin, '10:45');
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos guarda sin advertencia cuando la policy es ALLOW', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await setOverlapPolicy(fixture.barberiaId, 'ALLOW');

    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: createTurnoPayload(fixture),
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as { horaInicio: string; horaFin: string };
    assert.equal(body.horaInicio, '10:15');
    assert.equal(body.horaFin, '10:45');
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos no considera solapado cuando un turno empieza al terminar el otro', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await setOverlapPolicy(fixture.barberiaId, 'BLOCK');

    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: {
        ...createTurnoPayload(fixture),
        horaInicio: '10:30',
        horaFin: '11:00',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json() as { horaInicio: string; horaFin: string };
    assert.equal(body.horaInicio, '10:30');
    assert.equal(body.horaFin, '11:00');
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos rechaza un servicio no habilitado para el barbero', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    const manicura = await prisma.servicio.create({
      data: {
        barberiaId: fixture.barberiaId,
        nombre: 'Manicura test',
        categoria: 'Manicuria',
        duracionMinutos: 45,
        precio: 20000,
      },
    });

    await prisma.barbero.update({
      where: { id: fixture.barberoId },
      data: {
        professionalServices: {
          create: [{ barberiaId: fixture.barberiaId, serviceId: fixture.servicioId }],
        },
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: {
        ...createTurnoPayload(fixture),
        servicioId: manicura.id,
        horaInicio: '11:00',
        horaFin: '11:45',
        precioEstimado: 20000,
      },
    });

    assert.equal(response.statusCode, 400);
    assert.match(response.body, /servicio elegido no está habilitado/i);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos falla si no se informa barberoId', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    const payload = createTurnoPayload(fixture) as Record<string, unknown>;
    delete payload.barberoId;

    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload,
    });

    assert.equal(response.statusCode, 400);
    assert.match(response.body, /debes seleccionar un barbero/i);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos falla si el barbero pertenece a otra barbería', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();
  const foreignFixture = await createOverlapFixture();

  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: {
        ...createTurnoPayload(fixture),
        barberoId: foreignFixture.barberoId,
        horaInicio: '11:00',
        horaFin: '11:30',
      },
    });

    assert.equal(response.statusCode, 400);
    assert.match(response.body, /barbero válido de esta barbería/i);
  } finally {
    await cleanupOverlapFixture(foreignFixture);
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});

test('POST /api/turnos rechaza horarios fuera de la agenda habilitada del barbero', async () => {
  const app = await buildServer();
  const fixture = await createOverlapFixture();

  try {
    await prisma.professionalAvailability.create({
      data: {
        barberiaId: fixture.barberiaId,
        professionalId: fixture.barberoId,
        dayOfWeek: 3,
        startTime: '14:00',
        endTime: '18:00',
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/turnos',
      headers: authHeader(app, fixture),
      payload: {
        ...createTurnoPayload(fixture),
        fecha: '2026-06-10',
        horaInicio: '11:00',
        horaFin: '11:30',
      },
    });

    assert.equal(response.statusCode, 400);
    assert.match(response.body, /fuera de la agenda habilitada/i);
  } finally {
    await cleanupOverlapFixture(fixture);
    await app.close();
  }
});
