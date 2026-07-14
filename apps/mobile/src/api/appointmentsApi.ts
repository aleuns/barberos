import type { AppointmentRecord, AppointmentStateUpdateInput } from '@barberos/api-client';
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