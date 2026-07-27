import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { buildServer } from '../server';

async function createUser(platformRole: 'USER' | 'SUPERADMIN') {
  const suffix = `service-presets-${platformRole.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return prisma.usuario.create({
    data: {
      nombre: platformRole === 'SUPERADMIN' ? 'Superadmin' : 'Usuario',
      apellido: suffix,
      email: `${suffix}@example.com`,
      passwordHash: await bcrypt.hash('Segura1234!Aa', 10),
      platformRole,
      twoFactorEnabled: platformRole === 'SUPERADMIN',
    },
  });
}

function authHeader(
  app: Awaited<ReturnType<typeof buildServer>>,
  user: { id: string; email: string; platformRole: 'USER' | 'SUPERADMIN' },
) {
  return {
    authorization: `Bearer ${app.jwt.sign({
      sub: user.id,
      email: user.email,
      platformRole: user.platformRole,
    })}`,
  };
}

test('superadmin observa presets vigentes sin crear ni modificar servicios de cuentas', async () => {
  const app = await buildServer();
  const superadmin = await createUser('SUPERADMIN');

  try {
    const servicesBefore = await prisma.servicio.count();
    const applicationsBefore = await prisma.servicePresetApplication.count();
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/service-presets',
      headers: authHeader(app, superadmin),
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      items: Array<{
        specialty: { slug: string; name: string };
        preset: {
          id: string;
          source: string;
          services: Array<{ key: string; name: string; category: string; durationMinutes: number; price: number }>;
        };
      }>;
    };
    const barberia = body.items.find((item) => item.specialty.slug === 'barberia');
    assert.ok(barberia);
    assert.equal(barberia.preset.id, 'barberia-v1');
    assert.equal(barberia.preset.source, 'SPECIALTY');
    assert.equal(barberia.preset.services.length, 6);
    assert.equal(barberia.preset.services.every((service) => service.category && service.durationMinutes > 0 && service.price === 0), true);
    assert.equal(await prisma.servicio.count(), servicesBefore);
    assert.equal(await prisma.servicePresetApplication.count(), applicationsBefore);
  } finally {
    await prisma.usuario.delete({ where: { id: superadmin.id } });
    await app.close();
  }
});

test('usuario no superadmin no accede al catálogo administrativo de presets', async () => {
  const app = await buildServer();
  const user = await createUser('USER');

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/system/service-presets',
      headers: authHeader(app, user),
    });

    assert.equal(response.statusCode, 403);
  } finally {
    await prisma.usuario.delete({ where: { id: user.id } });
    await app.close();
  }
});