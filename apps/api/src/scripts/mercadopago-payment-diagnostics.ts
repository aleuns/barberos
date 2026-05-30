import process from 'node:process';
import { prisma } from '../lib/prisma';
import {
  fetchMercadoPagoAuthorizedPayment,
  fetchMercadoPagoPayment,
  fetchMercadoPagoPreapproval,
  humanizeMercadoPagoApiError,
  sanitizeMercadoPagoAuthorizedPayment,
  sanitizeMercadoPagoPayment,
  sanitizeMercadoPagoPreapproval,
} from '../lib/payments';
import { resolveMercadoPagoRuntimeConfig } from '../services/mercadopago-config.service';

type CliArgs = Record<string, string | string[]>;

type MercadoPagoHttpResult = {
  ok: boolean;
  url: string;
  httpStatus: number;
  statusText: string;
  body: unknown;
};

function parseArgs(argv: string[]) {
  const args: CliArgs = {};

  function addArg(key: string, value: string) {
    const current = args[key];
    if (current === undefined) {
      args[key] = value;
      return;
    }

    if (Array.isArray(current)) {
      current.push(value);
      return;
    }

    args[key] = [current, value];
  }

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) {
      continue;
    }

    const trimmedToken = token.slice(2);
    const equalsIndex = trimmedToken.indexOf('=');
    if (equalsIndex >= 0) {
      addArg(trimmedToken.slice(0, equalsIndex), trimmedToken.slice(equalsIndex + 1));
      continue;
    }

    const nextToken = argv[index + 1];
    if (!nextToken || nextToken.startsWith('--')) {
      addArg(trimmedToken, 'true');
      continue;
    }

    addArg(trimmedToken, nextToken);
    index += 1;
  }

  return args;
}

function getArgValue(args: CliArgs, key: string) {
  const value = args[key];
  return Array.isArray(value) ? value[value.length - 1] : value;
}

function printUsage() {
  console.log([
    'Uso:',
    'npm run mercadopago:payment-diagnostics -w @barberos/api -- \\',
    '  [--subscription-id cmpsjji9b000ktc252bpujszh] \\',
    '  [--authorized-payment-id 7028540914] \\',
    '  [--preapproval-id b419397376744b71bacbba19ddc4fea8]',
    '',
    'Resuelve credenciales activas como el backend y consulta:',
    '1. /authorized_payments/{id}',
    '2. /preapproval/{id}',
    '3. /v1/payments/{paymentId} cuando el authorized_payment expose un pago relacionado.',
  ].join('\n'));
}

function maskEmail(value?: string | null) {
  if (!value) {
    return null;
  }

  const [localPart = '', domain = ''] = value.split('@');
  if (!domain) {
    return `${value.slice(0, 2)}***`;
  }

  return `${localPart.slice(0, 2)}***@${domain}`;
}

function maskIdentification(value?: string | null) {
  if (!value) {
    return null;
  }

  if (value.length <= 4) {
    return `${value.slice(0, 1)}***`;
  }

  return `${value.slice(0, 2)}***${value.slice(-2)}`;
}

function maskSecretLikeValue(value?: string | null) {
  if (!value) {
    return null;
  }

  if (value.length <= 8) {
    return `${value.slice(0, 2)}***`;
  }

  return `${value.slice(0, 4)}***${value.slice(-2)}`;
}

function sanitizeRawMercadoPagoBody(value: unknown, parentKey?: string): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeRawMercadoPagoBody(entry, parentKey));
  }

  if (!value || typeof value !== 'object') {
    if (typeof value === 'string') {
      const normalizedParentKey = (parentKey ?? '').toLowerCase();
      if (normalizedParentKey.includes('email')) {
        return maskEmail(value);
      }

      if (normalizedParentKey === 'number' || normalizedParentKey.includes('identification')) {
        return maskIdentification(value);
      }

      if (
        normalizedParentKey.includes('token')
        || normalizedParentKey.includes('secret')
        || normalizedParentKey === 'authorization'
        || normalizedParentKey.includes('public_key')
      ) {
        return maskSecretLikeValue(value);
      }
    }

    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => {
      const normalizedKey = key.toLowerCase();
      if (
        normalizedKey.includes('token')
        || normalizedKey.includes('secret')
        || normalizedKey === 'authorization'
        || normalizedKey.includes('public_key')
      ) {
        return [key, typeof entry === 'string' ? maskSecretLikeValue(entry) : '<redacted>'];
      }

      if (normalizedKey.includes('email')) {
        return [key, typeof entry === 'string' ? maskEmail(entry) : sanitizeRawMercadoPagoBody(entry, key)];
      }

      if (normalizedKey === 'number' || normalizedKey.includes('identification')) {
        return [key, typeof entry === 'string' ? maskIdentification(entry) : sanitizeRawMercadoPagoBody(entry, key)];
      }

      return [key, sanitizeRawMercadoPagoBody(entry, key)];
    }),
  );
}

async function fetchMercadoPagoJson(accessToken: string, url: string): Promise<MercadoPagoHttpResult> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const rawText = await response.text();
  let body: unknown = null;

  if (rawText.length > 0) {
    try {
      body = JSON.parse(rawText) as unknown;
    } catch {
      body = { rawText };
    }
  }

  return {
    ok: response.ok,
    url,
    httpStatus: response.status,
    statusText: response.statusText,
    body,
  };
}

function pickStringId(value: unknown) {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return null;
}

function extractRelatedPaymentId(authorizedPaymentBody: unknown) {
  if (!authorizedPaymentBody || typeof authorizedPaymentBody !== 'object') {
    return null;
  }

  const record = authorizedPaymentBody as Record<string, unknown>;
  return pickStringId(record.payment_id)
    ?? pickStringId((record.payment as Record<string, unknown> | undefined)?.id)
    ?? pickStringId(Array.isArray(record.payments) ? (record.payments[0] as Record<string, unknown> | undefined)?.id : null)
    ?? pickStringId(record.id_payment)
    ?? null;
}

async function resolveLocalSubscription(subscriptionId?: string | null) {
  if (!subscriptionId) {
    return null;
  }

  return prisma.accountSubscription.findUnique({
    where: { id: subscriptionId },
    select: {
      id: true,
      accountId: true,
      plan: true,
      countryCode: true,
      status: true,
      provider: true,
      providerReferenceType: true,
      providerReferenceId: true,
      providerPaymentId: true,
      lastProviderStatus: true,
      lastPaymentStatus: true,
      lastPaymentAt: true,
      activatedAt: true,
      checkoutUrl: true,
    },
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const subscriptionId = getArgValue(args, 'subscription-id')?.trim() ?? null;
  let authorizedPaymentId: string | null = getArgValue(args, 'authorized-payment-id')?.trim() ?? null;
  let preapprovalId: string | null = getArgValue(args, 'preapproval-id')?.trim() ?? null;

  if (!subscriptionId && !authorizedPaymentId && !preapprovalId) {
    printUsage();
    process.exit(1);
  }

  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  if (!runtimeConfig.accessToken) {
    throw new Error('Falta MERCADOPAGO_ACCESS_TOKEN en la configuración activa del backend.');
  }

  const localSubscription = await resolveLocalSubscription(subscriptionId);
  if (subscriptionId && !localSubscription) {
    throw new Error(`No existe AccountSubscription con id ${subscriptionId}.`);
  }

  if (!authorizedPaymentId) {
    authorizedPaymentId = localSubscription?.providerPaymentId ?? null;
  }

  if (!preapprovalId) {
    preapprovalId = localSubscription?.providerReferenceType === 'PREAPPROVAL'
      ? localSubscription.providerReferenceId
      : null;
  }

  const authorizedPaymentResponse = authorizedPaymentId
    ? await fetchMercadoPagoJson(runtimeConfig.accessToken, `https://api.mercadopago.com/authorized_payments/${authorizedPaymentId}`)
    : null;

  const effectivePreapprovalId = preapprovalId
    ?? pickStringId((authorizedPaymentResponse?.body as Record<string, unknown> | null)?.preapproval_id ?? null);

  const preapprovalResponse = effectivePreapprovalId
    ? await fetchMercadoPagoJson(runtimeConfig.accessToken, `https://api.mercadopago.com/preapproval/${effectivePreapprovalId}`)
    : null;

  const paymentId = extractRelatedPaymentId(authorizedPaymentResponse?.body ?? null);
  const paymentResponse = paymentId
    ? await fetchMercadoPagoJson(runtimeConfig.accessToken, `https://api.mercadopago.com/v1/payments/${paymentId}`)
    : null;

  const authorizedPaymentSanitized = authorizedPaymentResponse?.ok
    ? sanitizeMercadoPagoAuthorizedPayment(authorizedPaymentResponse.body as Awaited<ReturnType<typeof fetchMercadoPagoAuthorizedPayment>>)
    : null;

  const preapprovalSanitized = preapprovalResponse?.ok
    ? sanitizeMercadoPagoPreapproval(preapprovalResponse.body as Awaited<ReturnType<typeof fetchMercadoPagoPreapproval>>)
    : null;

  const paymentSanitized = paymentResponse?.ok
    ? sanitizeMercadoPagoPayment(paymentResponse.body as Awaited<ReturnType<typeof fetchMercadoPagoPayment>>)
    : null;

  const result = {
    subscriptionId: subscriptionId ?? localSubscription?.id ?? null,
    localSubscription: localSubscription
      ? {
          accountId: localSubscription.accountId,
          plan: localSubscription.plan,
          countryCode: localSubscription.countryCode,
          status: localSubscription.status,
          provider: localSubscription.provider,
          providerReferenceType: localSubscription.providerReferenceType,
          providerReferenceId: localSubscription.providerReferenceId,
          providerPaymentId: localSubscription.providerPaymentId,
          lastProviderStatus: localSubscription.lastProviderStatus,
          lastPaymentStatus: localSubscription.lastPaymentStatus,
          lastPaymentAt: localSubscription.lastPaymentAt,
          activatedAt: localSubscription.activatedAt,
          checkoutUrl: localSubscription.checkoutUrl,
        }
      : null,
    preapprovalId: effectivePreapprovalId,
    authorizedPaymentId,
    authorized_payment: authorizedPaymentResponse
      ? {
          httpStatus: authorizedPaymentResponse.httpStatus,
          httpStatusText: authorizedPaymentResponse.statusText,
          ok: authorizedPaymentResponse.ok,
          status: authorizedPaymentSanitized?.status ?? null,
          status_detail: authorizedPaymentSanitized?.status_detail ?? null,
          rawStatus: pickStringId((authorizedPaymentResponse.body as Record<string, unknown> | null)?.status ?? null),
          rawMessage: typeof (authorizedPaymentResponse.body as Record<string, unknown> | null)?.message === 'string'
            ? (authorizedPaymentResponse.body as Record<string, unknown>).message
            : null,
          date_created: authorizedPaymentSanitized?.date_created ?? null,
          date_last_updated: authorizedPaymentSanitized?.date_last_updated ?? null,
          transaction_amount: authorizedPaymentSanitized?.transaction_amount ?? null,
          currency_id: authorizedPaymentSanitized?.currency_id ?? null,
          relatedPaymentId: paymentId,
          raw: sanitizeRawMercadoPagoBody(authorizedPaymentResponse.body),
          humanizedError: authorizedPaymentResponse.ok
            ? null
            : humanizeMercadoPagoApiError(JSON.stringify(authorizedPaymentResponse.body ?? {})),
        }
      : null,
    payment: paymentResponse
      ? {
          httpStatus: paymentResponse.httpStatus,
          httpStatusText: paymentResponse.statusText,
          ok: paymentResponse.ok,
          id: paymentSanitized?.id ?? paymentId,
          status: paymentSanitized?.status ?? null,
          status_detail: paymentSanitized?.status_detail ?? null,
          payment_method_id: paymentSanitized?.payment_method_id ?? null,
          payment_type_id: paymentSanitized?.payment_type_id ?? null,
          issuer_id: paymentSanitized?.issuer_id ?? null,
          transaction_amount: paymentSanitized?.transaction_amount ?? null,
          currency_id: paymentSanitized?.currency_id ?? null,
          payer: paymentSanitized?.payer
            ? {
                id: paymentSanitized.payer.id ?? null,
                emailMasked: paymentSanitized.payer.emailMasked ?? null,
              }
            : null,
          date_created: paymentSanitized?.date_created ?? null,
          date_last_updated: paymentSanitized?.date_last_updated ?? null,
          raw: sanitizeRawMercadoPagoBody(paymentResponse.body),
          humanizedError: paymentResponse.ok
            ? null
            : humanizeMercadoPagoApiError(JSON.stringify(paymentResponse.body ?? {})),
        }
      : null,
    preapproval: preapprovalResponse
      ? {
          httpStatus: preapprovalResponse.httpStatus,
          httpStatusText: preapprovalResponse.statusText,
          ok: preapprovalResponse.ok,
          id: preapprovalSanitized?.id ?? effectivePreapprovalId,
          status: preapprovalSanitized?.status ?? null,
          reason: preapprovalSanitized?.reason ?? null,
          payer_email_masked: preapprovalSanitized?.payer_email_masked ?? null,
          date_created: preapprovalSanitized?.date_created ?? null,
          last_modified: preapprovalSanitized?.last_modified ?? null,
          raw: sanitizeRawMercadoPagoBody(preapprovalResponse.body),
          humanizedError: preapprovalResponse.ok
            ? null
            : humanizeMercadoPagoApiError(JSON.stringify(preapprovalResponse.body ?? {})),
        }
      : null,
  };

  console.log(JSON.stringify(result, null, 2));
}

void main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'No pudimos ejecutar el diagnóstico de authorized_payment de Mercado Pago.');
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });