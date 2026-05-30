import process from 'node:process';
import { cancelMercadoPagoRecurringSubscription, getMercadoPagoDebugConfig, humanizeMercadoPagoApiError, sanitizeMercadoPagoApiError, summarizeMercadoPagoRecurringSubscriptionPayload, summarizeMercadoPagoUser } from '../lib/payments';
import { getMercadoPagoRuntimeConfigDiagnostics, resolveMercadoPagoRuntimeConfig } from '../services/mercadopago-config.service';

type CliArgs = Record<string, string | string[]>;

type DiagnosticPayload = {
  reason: string;
  payer_email: string;
  back_url?: string;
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

type DiagnosticCase = {
  id: string;
  label: string;
  payload: DiagnosticPayload;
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
      const key = trimmedToken.slice(0, equalsIndex);
      const value = trimmedToken.slice(equalsIndex + 1);
      addArg(key, value);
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

function getArgValues(args: CliArgs, key: string) {
  const value = args[key];
  if (value === undefined) {
    return [] as string[];
  }

  return Array.isArray(value) ? value : [value];
}

function printUsage() {
  console.log([
    'Uso:',
    'npm run mercadopago:diagnose-preapproval -w @barberos/api -- \\',
    '  --payer-email buyer@example.com \\',
    '  [--reason "Barberos Fashion"] \\',
    '  [--amount 60] \\',
    '  [--extra-back-url https://www.google.com] \\',
    '  [--keep-created-preapprovals] \\',
    '  [--confirm-production-diagnostic]',
    '',
    'Prueba una matriz controlada del payload de /preapproval:',
    'A. payload actual exacto',
    'B. back_url raíz app',
    'C. back_url dominio raíz público',
    'D. back_url success_url histórica',
    'E. sin notification_url',
    'F. sin back_url',
    'G. sin back_url ni notification_url',
    'H. reason simple ASCII',
    'I. monto mínimo 15 ARS',
    'Xn. payload mínimo con cada --extra-back-url',
  ].join('\n'));
}

function parseAmount(rawValue: string | undefined) {
  if (!rawValue) {
    return 60;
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

function stringSummary(value: string | undefined) {
  return {
    value: value ?? null,
    json: JSON.stringify(value),
    length: typeof value === 'string' ? value.length : null,
    type: typeof value,
  };
}

function buildBasePayload(input: { payerEmail: string; backUrl?: string; amount: number; reason: string; notificationUrl?: string | null; variant: string }) {
  return {
    reason: input.reason,
    payer_email: input.payerEmail,
    ...(input.backUrl ? { back_url: input.backUrl } : {}),
    auto_recurring: {
      frequency: 1,
      frequency_type: 'months' as const,
      transaction_amount: input.amount,
      currency_id: 'ARS' as const,
    },
    ...(input.notificationUrl ? { notification_url: input.notificationUrl } : {}),
    external_reference: `diagnostic_${Date.now()}_${input.variant}`,
    status: 'pending' as const,
    metadata: {
      diagnostic: true,
      mode: 'preapproval_diagnostics' as const,
      variant: input.variant,
    },
  } satisfies DiagnosticPayload;
}

function buildMinimalPayload(input: { payerEmail: string; backUrl: string; amount: number; reason: string }) {
  return {
    reason: input.reason,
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

function buildDiagnosticCases(input: {
  payerEmail: string;
  backUrl: string | null;
  amount: number;
  reason: string;
  notificationUrl: string | null;
  extraBackUrls: string[];
}): DiagnosticCase[] {
  const cases: DiagnosticCase[] = [
    {
      id: 'A',
      label: 'payload actual exacto',
      payload: buildBasePayload({
        payerEmail: input.payerEmail,
        backUrl: input.backUrl ?? undefined,
        amount: input.amount,
        reason: input.reason,
        notificationUrl: input.notificationUrl,
        variant: 'A',
      }),
    },
    {
      id: 'B',
      label: 'back_url raíz app',
      payload: buildBasePayload({
        payerEmail: input.payerEmail,
        backUrl: 'https://app.barberos.fashion',
        amount: input.amount,
        reason: input.reason,
        notificationUrl: input.notificationUrl,
        variant: 'B',
      }),
    },
    {
      id: 'C',
      label: 'back_url dominio raíz público',
      payload: buildBasePayload({
        payerEmail: input.payerEmail,
        backUrl: 'https://barberos.fashion',
        amount: input.amount,
        reason: input.reason,
        notificationUrl: input.notificationUrl,
        variant: 'C',
      }),
    },
    {
      id: 'D',
      label: 'back_url success_url histórica',
      payload: buildBasePayload({
        payerEmail: input.payerEmail,
        backUrl: 'https://app.barberos.fashion/payment/success',
        amount: input.amount,
        reason: input.reason,
        notificationUrl: input.notificationUrl,
        variant: 'D',
      }),
    },
    {
      id: 'E',
      label: 'sin notification_url',
      payload: buildBasePayload({
        payerEmail: input.payerEmail,
        backUrl: input.backUrl ?? undefined,
        amount: input.amount,
        reason: input.reason,
        notificationUrl: null,
        variant: 'E',
      }),
    },
    {
      id: 'F',
      label: 'sin back_url',
      payload: buildBasePayload({
        payerEmail: input.payerEmail,
        amount: input.amount,
        reason: input.reason,
        notificationUrl: input.notificationUrl,
        variant: 'F',
      }),
    },
    {
      id: 'G',
      label: 'sin back_url ni notification_url',
      payload: buildBasePayload({
        payerEmail: input.payerEmail,
        amount: input.amount,
        reason: input.reason,
        notificationUrl: null,
        variant: 'G',
      }),
    },
    {
      id: 'H',
      label: 'reason simple ASCII',
      payload: buildBasePayload({
        payerEmail: input.payerEmail,
        backUrl: input.backUrl ?? undefined,
        amount: input.amount,
        reason: 'Barberos Fashion',
        notificationUrl: input.notificationUrl,
        variant: 'H',
      }),
    },
    {
      id: 'I',
      label: 'monto mínimo 15 ARS',
      payload: buildBasePayload({
        payerEmail: input.payerEmail,
        backUrl: input.backUrl ?? undefined,
        amount: 15,
        reason: input.reason,
        notificationUrl: input.notificationUrl,
        variant: 'I',
      }),
    },
  ];

  input.extraBackUrls.forEach((url, index) => {
    cases.push({
      id: `X${index + 1}`,
      label: `payload mínimo extra-back-url ${index + 1}`,
      payload: buildMinimalPayload({
        payerEmail: input.payerEmail,
        backUrl: url,
        amount: input.amount,
        reason: input.reason,
      }),
    });
  });

  return cases;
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

async function cleanupPreapproval(accessToken: string, payload: DiagnosticPayload, preapprovalId: string) {
  const countryCode = payload.auto_recurring.currency_id === 'ARS' ? 'AR' : 'AR';
  await cancelMercadoPagoRecurringSubscription({
    preapprovalId,
    plan: 'MULTI_BRANCH',
    billingCycle: 'monthly',
    countryCode,
    businessName: typeof payload.reason === 'string' ? payload.reason : 'Mercado Pago Diagnostic',
  });

  return {
    cleanupRequested: true,
    accessTokenKind: accessToken.startsWith('APP_USR-') ? 'APP_USR' : 'OTHER',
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
  if (getArgValue(args, 'help') === 'true' || getArgValue(args, 'h') === 'true') {
    printUsage();
    return;
  }

  const payerEmail = getArgValue(args, 'payer-email');
  if (!payerEmail) {
    printUsage();
    throw new Error('Falta --payer-email');
  }

  const runtimeConfig = await resolveMercadoPagoRuntimeConfig();
  const runtimeDiagnostics = await getMercadoPagoRuntimeConfigDiagnostics();
  if (!runtimeConfig.accessToken) {
    throw new Error('Mercado Pago no está configurado con access token en el runtime actual.');
  }

  if (runtimeConfig.environment === 'production' && getArgValue(args, 'confirm-production-diagnostic') !== 'true') {
    throw new Error('En producción debés confirmar con --confirm-production-diagnostic antes de ejecutar diagnósticos contra /preapproval.');
  }

  const backUrl = getArgValue(args, 'back-url') || runtimeConfig.backUrl || 'https://app.barberos.fashion/payment/mercadopago/return';
  const amount = parseAmount(getArgValue(args, 'amount'));
  const reason = getArgValue(args, 'reason') || 'Plan Multi Sucursal - Barber Manager';
  const keepCreatedPreapprovals = getArgValue(args, 'keep-created-preapprovals') === 'true';
  const extraBackUrls = getArgValues(args, 'extra-back-url');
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
    reason,
    notificationUrl: runtimeConfig.notificationUrl ?? null,
    extraBackUrls,
  });

  const results = [] as Array<Record<string, unknown>>;
  for (const diagnosticCase of diagnosticCases) {
    const response = await callPreapproval(runtimeConfig.accessToken, diagnosticCase.payload);
    const providerPayload = response.parsedBody;
    const providerError = sanitizeMercadoPagoApiError(response.rawBody);
    const preapprovalId = typeof providerPayload?.id === 'string' ? providerPayload.id : null;
    const cleanup = response.ok && preapprovalId && !keepCreatedPreapprovals
      ? await cleanupPreapproval(runtimeConfig.accessToken, diagnosticCase.payload, preapprovalId)
      : null;

    results.push({
      caseId: diagnosticCase.id,
      label: diagnosticCase.label,
      payload: sanitizePayload(diagnosticCase.payload),
      payloadSummary: summarizeMercadoPagoRecurringSubscriptionPayload(diagnosticCase.payload),
      fieldDiagnostics: {
        backUrl: stringSummary(diagnosticCase.payload.back_url),
        notificationUrl: stringSummary(diagnosticCase.payload.notification_url),
      },
      diagnosticView: {
        result: response.ok ? 'Success' : 'Error',
        preapproval: preapprovalId ?? 'Sin datos',
        rejectedField: providerError.rejectedField ?? null,
        mercadoPagoMessage: providerError.message,
        xRequestId: response.requestId,
        backUrlSent: diagnosticCase.payload.back_url ?? null,
      },
      httpStatus: response.status,
      xRequestId: response.requestId,
      rawBody: response.rawBody,
      applicationId: providerPayload?.application_id ?? null,
      preapprovalId,
      initPoint: typeof providerPayload?.init_point === 'string' ? providerPayload.init_point : null,
      sandboxInitPoint: typeof providerPayload?.sandbox_init_point === 'string' ? providerPayload.sandbox_init_point : null,
      code: typeof providerPayload?.code === 'string' ? providerPayload.code : null,
      message: typeof providerPayload?.message === 'string' ? providerPayload.message : null,
      error: typeof providerPayload?.error === 'string' ? providerPayload.error : null,
      rejectedField: providerError.rejectedField,
      blockedBy: typeof providerPayload?.blocked_by === 'string' ? providerPayload.blocked_by : null,
      cause: Array.isArray(providerPayload?.cause) ? providerPayload.cause : [],
      humanizedMessage: humanizeMercadoPagoApiError(response.rawBody),
      ok: response.ok,
      cleanup,
    });
  }

  console.log(JSON.stringify({
    mercadopago: debugConfig,
    runtime: {
      source: runtimeConfig.source,
      environment: runtimeConfig.environment,
      effectiveEnvironment: runtimeDiagnostics.effectiveEnvironment,
      databaseEnvironment: runtimeDiagnostics.databaseEnvironment,
      sources: runtimeDiagnostics.sources,
      selectedRecords: runtimeDiagnostics.selectedRecords,
      availableDatabaseRecords: runtimeDiagnostics.availableDatabaseRecords,
      configuredSellerUserId: runtimeConfig.sellerUserId,
      currentUser: currentUserSummary,
      sellerUserIdMatchesTokenOwner: runtimeConfig.sellerUserId ? currentUserSummary.userId === runtimeConfig.sellerUserId : null,
      payerEmailMasked: maskEmail(payerEmail),
      payerMatchesSellerEmail,
      notificationUrl: runtimeConfig.notificationUrl,
      backUrl,
      amount,
      reason,
      accessTokenKind: runtimeConfig.accessToken.startsWith('APP_USR-') ? 'APP_USR' : 'OTHER',
      extraBackUrls,
    },
    notes: {
      webhook: {
        requiredForSync: true,
        explanation: 'El webhook es necesario para sincronizar pagos y suscripciones, pero este error de creación de preapproval puede ocurrir incluso sin notification_url y no debe diagnosticarse automáticamente como error de webhook.',
        recommendedEvents: ['payment', 'subscription_preapproval', 'subscription_authorized_payment'],
        url: 'https://api.barberos.fashion/api/payments/mercado-pago/webhook',
      },
    },
    results,
  }, null, 2));
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'No pudimos ejecutar el diagnóstico de preapproval de Mercado Pago.');
  process.exit(1);
});