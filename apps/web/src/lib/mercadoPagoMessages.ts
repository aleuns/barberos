function normalizeParam(value: string | null) {
  return value?.trim().toLowerCase() ?? '';
}

export type MercadoPagoReturnParams = Record<string, string>;

export type MercadoPagoPaymentDiagnostic = {
  id: number | string;
  status: string;
  status_detail?: string | null;
  operation_type?: string | null;
  payment_method_id?: string | null;
  payment_type_id?: string | null;
  issuer_id?: string | number | null;
  installments?: number | null;
  transaction_amount?: number | null;
  currency_id?: string | null;
  description?: string | null;
  external_reference?: string | null;
  date_created?: string | null;
  date_approved?: string | null;
  date_last_updated?: string | null;
  live_mode?: boolean | null;
  metadata?: Record<string, unknown> | null;
  order?: Record<string, unknown> | null;
  merchant_account_id?: string | null;
  collector_id?: string | number | null;
  payer?: {
    id?: string | number | null;
    emailMasked?: string | null;
    type?: string | null;
    identification?: {
      type?: string | null;
      numberMasked?: string | null;
    } | null;
  } | null;
};

export type MercadoPagoPreferenceDiagnostic = {
  id: string;
  collector_id?: string | number | null;
  client_id?: string | number | null;
  external_reference?: string | null;
  init_point?: string | null;
  sandbox_init_point?: string | null;
  back_urls?: Record<string, string> | null;
  auto_return?: string | null;
  notification_url?: string | null;
  date_created?: string | null;
  last_updated?: string | null;
  expires?: boolean | null;
  expiration_date_from?: string | null;
  expiration_date_to?: string | null;
  purpose?: string | null;
  binary_mode?: boolean | null;
  marketplace?: string | null;
  marketplace_fee?: number | null;
  statement_descriptor?: string | null;
  items?: Array<{
    id?: string | null;
    title?: string | null;
    quantity?: number | null;
    unit_price?: number | null;
    currency_id?: string | null;
  }> | null;
  payment_methods?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  payer?: {
    emailMasked?: string | null;
    name?: string | null;
    surname?: string | null;
  } | null;
};

export function extractMercadoPagoReturnParams(searchParams: URLSearchParams): MercadoPagoReturnParams {
  const result: MercadoPagoReturnParams = {};
  searchParams.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}

export function resolveMercadoPagoPaymentId(searchParams: URLSearchParams) {
  return searchParams.get('payment_id') ?? searchParams.get('collection_id');
}

export function humanizeMercadoPagoStatusDetail(statusDetail?: string | null) {
  const normalized = normalizeParam(statusDetail ?? null);

  switch (normalized) {
    case 'accredited':
      return 'Pago acreditado correctamente.';
    case 'pending_contingency':
      return 'El pago está siendo procesado.';
    case 'pending_review_manual':
      return 'El pago quedó en revisión manual.';
    case 'cc_rejected_bad_filled_card_number':
      return 'Revisá el número de tarjeta.';
    case 'cc_rejected_bad_filled_date':
      return 'Revisá la fecha de vencimiento.';
    case 'cc_rejected_bad_filled_security_code':
      return 'Revisá el código de seguridad.';
    case 'cc_rejected_bad_filled_other':
      return 'Revisá los datos ingresados.';
    case 'cc_rejected_call_for_authorize':
      return 'El pago requiere autorización del emisor.';
    case 'cc_rejected_card_disabled':
      return 'La tarjeta está deshabilitada.';
    case 'cc_rejected_duplicated_payment':
      return 'Mercado Pago detectó un posible pago duplicado.';
    case 'cc_rejected_high_risk':
      return 'Pago rechazado por validación de riesgo.';
    case 'cc_rejected_insufficient_amount':
      return 'Fondos insuficientes.';
    case 'cc_rejected_invalid_installments':
      return 'Cuotas inválidas.';
    case 'cc_rejected_max_attempts':
      return 'Se alcanzó el máximo de intentos.';
    case 'cc_rejected_other_reason':
      return 'Pago rechazado por otro motivo.';
    default:
      return null;
  }
}

export function humanizeMercadoPagoReturn(searchParams: URLSearchParams, fallback: string) {
  const status = normalizeParam(searchParams.get('collection_status') ?? searchParams.get('status'));
  const statusDetail = normalizeParam(searchParams.get('status_detail'));

  if (status === 'approved') {
    return 'Mercado Pago informó que el pago fue aprobado. Estamos terminando de validar y activar tu plan.';
  }

  if (status === 'pending' || status === 'in_process') {
    return 'Mercado Pago dejó el pago en estado pendiente. Tu plan seguirá sin activarse hasta que el backend confirme el cobro.';
  }

  if (status === 'rejected' || status === 'cancelled') {
    const detailMessage = humanizeMercadoPagoStatusDetail(statusDetail);
    if (detailMessage) {
      return detailMessage;
    }

    return 'Mercado Pago rechazó o canceló el pago. Tu plan sigue pendiente hasta que completes un cobro aprobado.';
  }

  return fallback;
}