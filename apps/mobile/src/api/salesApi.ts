import type { PaymentMethod, SaleCreateInput, SalePaymentInput, SaleRecord } from '@barberos/api-client';
import { DEFAULT_BUSINESS_TIME_ZONE, getLocalDateString, medioPagoUiOrder } from '@barberos/shared';
import { mobileApi } from './mobileApi';

export type ManualPaymentOption = {
  id: 'cash' | 'transfer' | 'mp-qr' | 'mp-manual' | 'cuenta-dni' | 'debit' | 'credit' | 'pos' | 'current-account' | 'other';
  label: string;
  medioPago: PaymentMethod;
  referencePlaceholder?: string;
};

const manualPaymentOptionsByMethod: Record<PaymentMethod, ManualPaymentOption> = {
  EFECTIVO: { id: 'cash', label: 'Efectivo', medioPago: 'EFECTIVO' },
  TRANSFERENCIA: { id: 'transfer', label: 'Transferencia', medioPago: 'TRANSFERENCIA', referencePlaceholder: 'Nro. operación, alias o referencia' },
  MERCADO_PAGO: { id: 'mp-manual', label: 'Mercado Pago', medioPago: 'MERCADO_PAGO', referencePlaceholder: 'Referencia Mercado Pago' },
  QR_MERCADO_PAGO: { id: 'mp-qr', label: 'QR Mercado Pago', medioPago: 'QR_MERCADO_PAGO', referencePlaceholder: 'Referencia del pago o QR mostrador' },
  CUENTA_DNI: { id: 'cuenta-dni', label: 'Cuenta DNI', medioPago: 'CUENTA_DNI', referencePlaceholder: 'Referencia Cuenta DNI' },
  TARJETA_DEBITO: { id: 'debit', label: 'Tarjeta de débito', medioPago: 'TARJETA_DEBITO' },
  TARJETA_CREDITO: { id: 'credit', label: 'Tarjeta de crédito', medioPago: 'TARJETA_CREDITO' },
  POS_EXTERNO: { id: 'pos', label: 'POS externo', medioPago: 'POS_EXTERNO', referencePlaceholder: 'Ticket, lote o últimos 4 dígitos' },
  CUENTA_CORRIENTE: { id: 'current-account', label: 'Cuenta corriente', medioPago: 'CUENTA_CORRIENTE' },
  OTRO: { id: 'other', label: 'Otro', medioPago: 'OTRO', referencePlaceholder: 'Detalle del medio de pago' },
};

export const manualPaymentOptions: ManualPaymentOption[] = medioPagoUiOrder.map((medioPago) => manualPaymentOptionsByMethod[medioPago]);

export function getTodaySalesDate() {
  return getLocalDateString(new Date(), DEFAULT_BUSINESS_TIME_ZONE);
}

export async function createOrGetSaleFromAppointment(appointmentId: string) {
  return mobileApi.salesClient.createOrGetFromAppointment(appointmentId);
}

export async function createQuickSale(input: SaleCreateInput) {
  return mobileApi.salesClient.create(input);
}

export async function fetchSaleDetail(saleId: string) {
  return mobileApi.salesClient.getById(saleId);
}

export async function collectSale(saleId: string, input: SalePaymentInput) {
  return mobileApi.salesClient.collect(saleId, input);
}

export function resolveSaleDisplayCustomer(sale: SaleRecord) {
  if (sale.turno?.cliente) {
    return `${sale.turno.cliente.nombre} ${sale.turno.cliente.apellido}`.trim();
  }

  if (sale.cliente) {
    return `${sale.cliente.nombre} ${sale.cliente.apellido}`.trim();
  }

  return 'Cliente sin asignar';
}

export function resolveSaleDisplayProfessional(sale: SaleRecord) {
  if (sale.turno?.barbero) {
    return `${sale.turno.barbero.nombre} ${sale.turno.barbero.apellido}`.trim();
  }

  if (sale.barbero) {
    return `${sale.barbero.nombre} ${sale.barbero.apellido}`.trim();
  }

  return 'Profesional no asignado';
}

export function resolveSaleDisplayService(sale: SaleRecord) {
  if (sale.turno?.servicio?.nombre) {
    return sale.turno.servicio.nombre;
  }

  return sale.items[0]?.descripcion ?? 'Servicio';
}

export function buildSaleObservation(option: ManualPaymentOption, reference: string) {
  const trimmedReference = reference.trim();
  return trimmedReference ? `Referencia: ${trimmedReference}` : null;
}