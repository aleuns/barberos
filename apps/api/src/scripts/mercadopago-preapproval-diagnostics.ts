import process from 'node:process';
import { getMercadoPagoDebugConfig, humanizeMercadoPagoApiError, summarizeMercadoPagoRecurringSubscriptionPayload, summarizeMercadoPagoUser } from '../lib/payments';
import { resolveMercadoPagoRuntimeConfig } from '../services/mercadopago-config.service';

type CliArgs = Record<string, string>;

type DiagnosticPayload = {
  reason: string;
  payer_email: string;
  back_url: string;
  auto_recurring: {
    frequency: number;
    frequency_type: 'months';
    transaction_amount: number;
    currency_id: 'ARS';
  };
  notification_url?: string;
  external_reference?: string;
  status?: 'pending';
  metadata?: {
    diagnostic: true;
    mode: 'preapproval_diagnostics';
    variant: string;
  };
};

function parseArgs(argv: string[]) {
  const args: CliArgs = {};

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) {
      continue;
    }

    const trimmedToken = token.slice(2);
    const equalsIndex = trimmedToken.indexOf('=');
    if (equalsIndex >= 0) {
      const key = trimmedToken.slice(0, equalsIndex);
      const value = trimmedToken.slice(equalsIndex + 1);
      args[key] = value;
      continue;
    }

    const nextToken = argv[index + 1];
    if (!nextToken || nextToken.startsWith('--')) {
      args[trimmedToken] = 'true';
      continue;
    }

    args[trimmedToken] = nextToken;
    index += 1;
  }

  return args;
}

function printUsage() {
  console.log([
    'Uso:',
    'npm run mercadopago:preapproval-diagnostics -w @barberos/api -- \\',
    '  --payer-email buyer@example.com \\',
    '  [--back-url https://app.barberos.fashion] \\',
    '  [--amount 15] \\',
    '  [--confirm-production-diagnostic]',
    '',
    'Prueba variaciones incrementales del payload de preapproval:',
    'A. mínimo',
    'B. mínimo + notification_url',
    'C. mínimo + notification_url + external_reference',
    'D1. payload actual completo sin status',
    'D2. payload actual completo con status=pending',
  ].join('\n'));
}

function parseAmount(rawValue: string | undefined) {
  if (!rawValue) {
    return 15;
  }

  const amount = Number(rawValue);
  if (!Number.isFinite(amount) || amount < 15) {
    throw new Error('--amount debe ser un número mayor o igual a 15 para preapproval ARS en Argentina');
  }

  return amount;
}

function maskEmail(email: string) {
  const [localPart = '', domain = ''] = email.split('@');
  if (!domain) {
    return null;
  }

  if (localPart.length <= 2) {
    return `${localPart}***@${domain}`;
  }

  return `${localPart.slice(0, 2)}***@${domain}`;
}

function sanitizePayload(payload: DiagnosticPayload) {
  return {
    ...payload,
    payer_email: maskEmail(payload.payer_email),
  };
}

function buildBasePayload(input: { payerEmail: string; backUrl: string; amount: number }) {
  return {
    reason: 'Diagnostico de preapproval - Barber Manager',
    payer_email: input.payerEmail,
    back_url: input.backUrl,
    auto_recurring: {
      frequency: 1,
      frequency_type: 'months' as const,
      transaction_amount: input.amount,
      currency_id: 'ARS' as const,
    },
  } satisfies DiagnosticPayload;
}

function buildDiagnosticCases(input: { payerEmail: string; backUrl: string; amount: number; notificationUrl: string | null }) {
  const base = buildBasePayload(input);
  const notificationPart = input.notificationUrl ? { notification_url: input.notificationUrl } : {};

  return [
    {
      id: 'A',
      label: 'mínimo',
      payload: base,
    },
    {
      id: 'B',
      label: 'mínimo + notification_url',
      payload: {
        ...base,
        ...notificationPart,
      },
    },
    {
      id: 'C',
      label: 'mínimo + notification_url + external_reference',
      payload: {
        ...base,
        ...notificationPart,
        external_reference: `diagnostic_${Date.now()}`,
      },
    },
    {
      id: 'D1',
      label: 'payload actual completo sin status',
      payload: {
        ...base,
        ...notificationPart,
        external_reference: `diagnostic_${Date.now()}_full`,
        metadata: {
          diagnostic: true,
          mode: 'preapproval_diagnostics',
          variant: 'without_status',
        },
      },
    },
    {
      id: 'D2',
      label: 'payload actual completo con status=pending',
      payload: {
        ...base,
        ...notificationPart,
        external_reference: `diagnostic_${Date.now()}_pending`,
        status: 'pending',
        metadata: {
          diagnostic: true,
          mode: 'preapproval_diagnostics',
          variant: 'with_status_pending',
        },
      },
    },
  ] as const;
}

async function callPreapproval(accessToken: string, payload: DiagnosticPayload) {
  const response = await fetch('https://api.mercadopago.com/preapproval', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const rawBody = await response.text();
  let parsedBody: Record<string, unknown> | null = null;
  try {
    parsedBody = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    parsedBody = null;
  }

  return {
    status: response.status,
    ok: response.ok,
    requestId: response.headers.get('x-request-id'),
    rawBody,
    parsedBody,
  };
}

async function fetchCurrentUser(accessToken: string) {
  const response = await fetch('https://api.mercadopago.com/users/me', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const rawBody = await response.text();
  if (!response.ok) {
    throw new Error(humanizeMercadoPagoApiError(rawBody));
  }

  return JSON.parse(rawBody) as { id: number | string; nickname?: string | null; email?: string | null; country_id?: string | null; site_id?: string | null };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help === 'true' || args.h === 'true') {
    printUsage();
    return;
  }

  const payerEmail = args['payer-email'];
  if (!payerEmail) {
    printUsage();
    throw new Error('Falta --payer-email');
  }

  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  if (!runtimeConfig.accessToken) {
    throw new Error('Mercado Pago no está configurado con access token en el runtime actual.');
  }

  if (runtimeConfig.environment === 'production' && args['confirm-production-diagnostic'] !== 'true') {
    throw new Error('En producción debés confirmar con --confirm-production-diagnostic antes de ejecutar diagnósticos contra /preapproval.');
  }

  const backUrl = args['back-url'] || runtimeConfig.backUrl || 'https://app.barberos.fashion';
  const amount = parseAmount(args.amount);
  const currentUser = await fetchCurrentUser(runtimeConfig.accessToken);
  const currentUserSummary = summarizeMercadoPagoUser(currentUser);
  const debugConfig = await getMercadoPagoDebugConfig();
  const payerMatchesSellerEmail = typeof currentUser.email === 'string'
    ? currentUser.email.trim().toLowerCase() === payerEmail.trim().toLowerCase()
    : null;

  const diagnosticCases = buildDiagnosticCases({
    payerEmail,
    backUrl,
    amount,
    notificationUrl: runtimeConfig.notificationUrl ?? null,
  });

  const results = [] as Array<Record<string, unknown>>;
  for (const diagnosticCase of diagnosticCases) {
    const response = await callPreapproval(runtimeConfig.accessToken, diagnosticCase.payload);
    const providerPayload = response.parsedBody;
    results.push({
      caseId: diagnosticCase.id,
      label: diagnosticCase.label,
      payload: sanitizePayload(diagnosticCase.payload),
      payloadSummary: summarizeMercadoPagoRecurringSubscriptionPayload(diagnosticCase.payload),
      httpStatus: response.status,
      xRequestId: response.requestId,
      rawBody: response.rawBody,
      applicationId: providerPayload?.application_id ?? null,
      code: typeof providerPayload?.code === 'string' ? providerPayload.code : null,
      message: typeof providerPayload?.message === 'string' ? providerPayload.message : null,
      blockedBy: typeof providerPayload?.blocked_by === 'string' ? providerPayload.blocked_by : null,
      cause: Array.isArray(providerPayload?.cause) ? providerPayload.cause : [],
      humanizedMessage: humanizeMercadoPagoApiError(response.rawBody),
      ok: response.ok,
    });
  }

  console.log(JSON.stringify({
    mercadopago: debugConfig,
    runtime: {
      source: runtimeConfig.source,
      environment: runtimeConfig.environment,
      configuredSellerUserId: runtimeConfig.sellerUserId,
      currentUser: currentUserSummary,
      sellerUserIdMatchesTokenOwner: runtimeConfig.sellerUserId ? currentUserSummary.userId === runtimeConfig.sellerUserId : null,
      payerEmailMasked: maskEmail(payerEmail),
      payerMatchesSellerEmail,
      notificationUrl: runtimeConfig.notificationUrl,
      backUrl,
      amount,
    },
    results,
  }, null, 2));
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'No pudimos ejecutar el diagnóstico de preapproval de Mercado Pago.');
  process.exit(1);
});