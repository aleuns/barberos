import type {
  AppointmentCreateInput,
  AppointmentRecord,
  AppointmentStateUpdateInput,
  AppointmentUpdateInput,
} from '@barberos/api-client';
import { DEFAULT_BUSINESS_TIME_ZONE, getLocalDateString } from '@barberos/shared';
import { mobileApi } from './mobileApi';

export function getTodayAppointmentsDate() {
  return getLocalDateString(new Date(), DEFAULT_BUSINESS_TIME_ZONE);
}

export async function fetchAppointmentsToday(date = getTodayAppointmentsDate()) {
  return mobileApi.appointmentsClient.list({ fecha: date });
}

export async function fetchAppointmentDetail(appointmentId: string) {
  return mobileApi.appointmentsClient.getById(appointmentId);
}

export async function fetchAppointmentsForDate(date: string, barberId?: string) {
  return mobileApi.appointmentsClient.list({ fecha: date, barberoId: barberId });
}

export async function createAppointment(input: AppointmentCreateInput) {
  return mobileApi.appointmentsClient.create(input);
}

export async function updateAppointment(appointmentId: string, input: AppointmentUpdateInput) {
  return mobileApi.appointmentsClient.update(appointmentId, input);
}

export async function updateAppointmentStatus(appointmentId: string, input: AppointmentStateUpdateInput) {
  return mobileApi.appointmentsClient.updateStatus(appointmentId, input);
}

export async function markAppointmentAsAttended(appointmentId: string) {
  return mobileApi.appointmentsClient.markAsAttended(appointmentId);
}

export function resolveAppointmentCustomerName(appointment: AppointmentRecord) {
  return appointment.customerDisplayName ?? `${appointment.cliente.nombre} ${appointment.cliente.apellido}`.trim();
}

export function resolveAppointmentPrice(appointment: AppointmentRecord) {
  return appointment.precioFinal ?? appointment.precioEstimado ?? null;
}
