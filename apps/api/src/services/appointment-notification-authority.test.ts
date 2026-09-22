import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { prisma } from '../lib/prisma';
import { createAppointmentNotificationIntent, runAppointmentReminder24hSweep } from './appointment-notification-orchestrator.service';
import { cancelBookingAuthoritatively, rescheduleBookingAuthoritatively } from './booking-lifecycle.service';
import { ensurePlanCatalogSeeded } from './plan-catalog.service';

type Fixture = { ownerId: string; accountId: string; barberiaId: string; sucursalId: string; clientId: string; barberId: string; serviceId: string; turnoId: string };

async function fixture(): Promise<Fixture> {
  const suffix = crypto.randomUUID();
  const owner = await prisma.usuario.create({ data: { nombre: 'Owner', apellido: suffix, email: `authority-${suffix}@test.local`, passwordHash: 'test' } });
  const account = await prisma.cuenta.create({ data: { ownerId: owner.id, businessName: `Authority ${suffix}`, slug: `authority-${suffix}`, plan: 'MULTI_BRANCH' } });
  const barberia = await prisma.barberia.create({ data: { cuentaId: account.id, nombre: 'Sucursal', pais: 'AR', sucursales: { create: { nombre: 'Principal' } } }, include: { sucursales: true } });
  const sucursalId = barberia.sucursales[0]!.id;
  const client = await prisma.cliente.create({ data: { cuentaId: account.id, barberiaId: barberia.id, sucursalId, nombre: 'Ana', apellido: 'Cliente', telefono: '+5492915044843', acceptsTransactionalNotifications: true } });
  const barber = await prisma.barbero.create({ data: { barberiaId: barberia.id, sucursalId, nombre: 'Pablo', apellido: 'Barbero', telefono: '5492915044000' } });
  const service = await prisma.servicio.create({ data: { barberiaId: barberia.id, nombre: 'Corte', categoria: 'Cabello', duracionMinutos: 30, precio: 10000 } });
  await prisma.professionalAvailability.createMany({ data: Array.from({ length: 7 }, (_, dayOfWeek) => ({ barberiaId: barberia.id, professionalId: barber.id, dayOfWeek, startTime: '09:00', endTime: '20:00' })) });
  await prisma.whatsAppChannel.create({ data: { accountId: account.id, barberiaId: barberia.id, ownerType: 'ACCOUNT', useCase: 'TENANT_BOOKING', provider: 'WAHA', status: 'CONECTADO', wahaSessionId: `authority-${suffix}` } });
  const turno = await prisma.turno.create({ data: { barberiaId: barberia.id, sucursalId, clienteId: client.id, barberoId: barber.id, servicioId: service.id, fecha: new Date('2027-01-10T00:00:00.000Z'), horaInicio: '14:00', horaFin: '14:30', estado: 'CONFIRMADO' } });
  return { ownerId: owner.id, accountId: account.id, barberiaId: barberia.id, sucursalId, clientId: client.id, barberId: barber.id, serviceId: service.id, turnoId: turno.id };
}

async function cleanup(f: Fixture) {
  await prisma.appointmentNotificationIntent.deleteMany({ where: { barberiaId: f.barberiaId } });
  await prisma.bookingOperation.deleteMany({ where: { barberiaId: f.barberiaId } });
  await prisma.turno.deleteMany({ where: { barberiaId: f.barberiaId } });
  await prisma.whatsAppChannel.deleteMany({ where: { barberiaId: f.barberiaId } });
  await prisma.professionalAvailability.deleteMany({ where: { barberiaId: f.barberiaId } });
  await prisma.servicio.deleteMany({ where: { barberiaId: f.barberiaId } });
  await prisma.barbero.deleteMany({ where: { barberiaId: f.barberiaId } });
  await prisma.cliente.deleteMany({ where: { barberiaId: f.barberiaId } });
  await prisma.barberia.delete({ where: { id: f.barberiaId } });
  await prisma.cuenta.delete({ where: { id: f.accountId } });
  await prisma.usuario.delete({ where: { id: f.ownerId } });
}

test.before(async () => { await ensurePlanCatalogSeeded(prisma); });

test('semantic appointment intent is stable across recipient and channel changes', async () => {
  const f = await fixture();
  try {
    const first = await createAppointmentNotificationIntent({ turnoId: f.turnoId, barberiaId: f.barberiaId, cuentaId: f.accountId, event: 'BOOKING_CONFIRMED' });
    await prisma.cliente.update({ where: { id: f.clientId }, data: { telefono: '+5492915044844' } });
    await prisma.whatsAppChannel.updateMany({ where: { barberiaId: f.barberiaId }, data: { status: 'DESCONECTADO' } });
    const replay = await createAppointmentNotificationIntent({ turnoId: f.turnoId, barberiaId: f.barberiaId, cuentaId: f.accountId, event: 'BOOKING_CONFIRMED' });
    assert.equal(replay!.id, first!.id);
    assert.equal(await prisma.appointmentNotificationIntent.count({ where: { turnoId: f.turnoId, eventType: 'BOOKING_CONFIRMED' } }), 1);
  } finally { await cleanup(f); }
});

test('reschedule and cancellation invalidate pending reminders and persist one event each', async () => {
  const f = await fixture();
  try {
    const reminder = await createAppointmentNotificationIntent({ turnoId: f.turnoId, barberiaId: f.barberiaId, cuentaId: f.accountId, event: 'BOOKING_REMINDER' });
    const rescheduled = await rescheduleBookingAuthoritatively({ cuentaId: f.accountId, barberiaId: f.barberiaId, turnoId: f.turnoId, operationKey: 'authority-reschedule', origin: 'TEST', sucursalId: f.sucursalId, serviceId: f.serviceId, barberoId: f.barberId, fecha: '2027-01-11', horaInicio: '15:00', horaFin: '15:30', estado: 'CONFIRMADO', reason: 'test' });
    assert.equal(rescheduled.result, 'RESCHEDULED_CONFIRMED');
    assert.equal((await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: reminder!.id } })).status, 'BLOCKED');
    assert.equal((await prisma.appointmentNotificationIntent.findUniqueOrThrow({ where: { id: reminder!.id } })).lastError, 'APPOINTMENT_RESCHEDULED');
    assert.equal(await prisma.appointmentNotificationIntent.count({ where: { turnoId: f.turnoId, eventType: 'BOOKING_RESCHEDULED_CONFIRMED' } }), 1);
    const cancelled = await cancelBookingAuthoritatively({ cuentaId: f.accountId, barberiaId: f.barberiaId, turnoId: f.turnoId, operationKey: 'authority-cancel', origin: 'TEST', reason: 'test' });
    assert.equal(cancelled.result, 'CANCELLED');
    assert.equal(await prisma.appointmentNotificationIntent.count({ where: { turnoId: f.turnoId, eventType: 'BOOKING_CANCELLED' } }), 1);
  } finally { await cleanup(f); }
});

test('concurrent reminder sweeps produce one durable reminder and no direct legacy caller remains', async () => {
  const f = await fixture();
  try {
    const now = new Date('2027-01-09T14:00:00.000Z');
    await Promise.all([runAppointmentReminder24hSweep({ now }), runAppointmentReminder24hSweep({ now })]);
    assert.equal(await prisma.appointmentNotificationIntent.count({ where: { turnoId: f.turnoId, eventType: 'BOOKING_REMINDER' } }), 1);
    for (const file of ['modules/turnos.ts', 'services/turno-management.service.ts', 'modules/system.ts', 'scripts/run-appointment-reminder-24h.ts']) {
      const source = await readFile(`${process.cwd()}/src/${file}`, 'utf8');
      assert.doesNotMatch(source, /appointment-whatsapp-notifications/);
      assert.doesNotMatch(source, /sendAppointment(?:Confirmed|Cancelled|Rescheduled)/);
    }
  } finally { await cleanup(f); }
});
