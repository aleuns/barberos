import type { BarberSummary, CustomerCreateInput, CustomerSummary, ServiceSummary } from '@barberos/api-client';
import { mobileApi } from './mobileApi';

export async function searchCustomers(search: string) {
  return mobileApi.customersClient.search({ search });
}

export async function createQuickCustomer(input: CustomerCreateInput) {
  return mobileApi.customersClient.create(input);
}

export async function listBarbers() {
  return mobileApi.barbersClient.list();
}

export async function listServices() {
  return mobileApi.servicesClient.list();
}

export function resolveCustomerDisplayName(customer: CustomerSummary) {
  return `${customer.nombre} ${customer.apellido}`.trim();
}

export function resolveBarberDisplayName(barber: BarberSummary) {
  return `${barber.nombre} ${barber.apellido}`.trim();
}

export function resolveServicePriceLabel(service: ServiceSummary) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(service.precio);
}