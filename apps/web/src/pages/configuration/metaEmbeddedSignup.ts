type FacebookLoginResponse = {
  authResponse?: {
    code?: string;
  } | null;
};

type FacebookSdk = {
  init: (input: {
    appId: string;
    autoLogAppEvents: boolean;
    xfbml: boolean;
    version: string;
  }) => void;
  login: (
    callback: (response: FacebookLoginResponse) => void,
    options: {
      config_id: string;
      response_type: 'code';
      override_default_response_type: true;
      redirect_uri: string;
      extras: {
        setup: Record<string, never>;
      };
    },
  ) => void;
};

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

type MetaEmbeddedSignupInput = {
  appId: string | null;
  configId: string | null;
  graphApiVersion?: string | null;
  redirectUri?: string | null;
  onAuditEvent?: (input: {
    action: 'OWNER_WHATSAPP_FB_SDK_READY' | 'OWNER_WHATSAPP_EMBEDDED_SIGNUP_RESULT';
    metadata: Record<string, unknown>;
  }) => Promise<void> | void;
};

type EmbeddedSignupSessionInfo = {
  wabaId?: string | null;
  phoneNumberId?: string | null;
  businessId?: string | null;
  displayPhoneNumber?: string | null;
  verifiedName?: string | null;
};

type EmbeddedSignupMessageSnapshot = {
  eventType: string | null;
  rawResultKeys: string[];
  sessionInfo: EmbeddedSignupSessionInfo | null;
};

type MetaEmbeddedSignupResult =
  | {
    kind: 'completed';
    code: string;
    redirectUri: string | null;
    sessionInfo: {
      wabaId?: string | null;
      phoneNumberId?: string | null;
      businessId?: string | null;
    } | null;
  }
  | {
    kind: 'cancelled';
  }
  | {
    kind: 'missing_config' | 'sdk_error';
    message: string;
  };

let facebookSdkPromise: Promise<FacebookSdk> | null = null;

type PopupOAuthDetails = {
  popupUrl: string | null;
  popupRedirectUri: string | null;
  popupFallbackRedirectUri: string | null;
};

function extractPopupOAuthDetails(popupUrl: string | null): PopupOAuthDetails {
  if (!popupUrl) {
    return {
      popupUrl: null,
      popupRedirectUri: null,
      popupFallbackRedirectUri: null,
    };
  }

  try {
    const parsed = new URL(popupUrl);
    return {
      popupUrl,
      popupRedirectUri: parsed.searchParams.get('redirect_uri')?.trim() || null,
      popupFallbackRedirectUri: parsed.searchParams.get('fallback_redirect_uri')?.trim() || null,
    };
  } catch {
    return {
      popupUrl,
      popupRedirectUri: null,
      popupFallbackRedirectUri: null,
    };
  }
}

function captureNextPopupOAuthUrl() {
  const originalOpen = window.open.bind(window);
  let lastPopupUrl: string | null = null;

  window.open = ((...args: Parameters<typeof window.open>) => {
    const [url] = args;
    lastPopupUrl = typeof url === 'string' ? url : null;
    return originalOpen(...args);
  }) as typeof window.open;

  return {
    restore() {
      window.open = originalOpen;
    },
    readDetails() {
      return extractPopupOAuthDetails(lastPopupUrl);
    },
  };
}

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function toRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function collectStringValues(value: unknown, keys: string[], results = new Map<string, string>()) {
  if (!value || typeof value !== 'object') {
    return results;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectStringValues(item, keys, results);
    }
    return results;
  }

  const record = value as Record<string, unknown>;
  for (const [key, candidate] of Object.entries(record)) {
    if (keys.includes(key)) {
      const normalized = normalizeOptionalString(candidate);
      if (normalized) {
        results.set(key, normalized);
      }
    }

    collectStringValues(candidate, keys, results);
  }

  return results;
}

function normalizeMetaMessagePayload(payload: unknown) {
  if (typeof payload === 'string') {
    try {
      return JSON.parse(payload) as unknown;
    } catch {
      return payload;
    }
  }

  return payload;
}

function resolveMessageEventType(payload: unknown) {
  const values = collectStringValues(payload, ['event', 'eventType', 'type']);
  return values.get('event') ?? values.get('eventType') ?? values.get('type') ?? null;
}

function buildEmbeddedSignupMessageSnapshot(payload: unknown): EmbeddedSignupMessageSnapshot | null {
  const normalizedPayload = normalizeMetaMessagePayload(payload);
  const record = toRecord(normalizedPayload);
  if (!record) {
    return null;
  }

  const values = collectStringValues(normalizedPayload, [
    'waba_id',
    'wabaId',
    'whatsapp_business_account_id',
    'phone_number_id',
    'phoneNumberId',
    'business_id',
    'businessId',
    'display_phone_number',
    'displayPhoneNumber',
    'verified_name',
    'verifiedName',
  ]);

  const sessionInfo: EmbeddedSignupSessionInfo | null = values.size > 0
    ? {
        wabaId: values.get('waba_id') ?? values.get('wabaId') ?? values.get('whatsapp_business_account_id') ?? null,
        phoneNumberId: values.get('phone_number_id') ?? values.get('phoneNumberId') ?? null,
        businessId: values.get('business_id') ?? values.get('businessId') ?? null,
        displayPhoneNumber: values.get('display_phone_number') ?? values.get('displayPhoneNumber') ?? null,
        verifiedName: values.get('verified_name') ?? values.get('verifiedName') ?? null,
      }
    : null;

  return {
    eventType: resolveMessageEventType(normalizedPayload),
    rawResultKeys: Object.keys(record),
    sessionInfo,
  };
}

function isTrustedMetaOrigin(origin: string) {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    return hostname.endsWith('facebook.com') || hostname.endsWith('meta.com') || hostname.endsWith('fbcdn.net');
  } catch {
    return false;
  }
}

async function emitAuditEvent(
  callback: MetaEmbeddedSignupInput['onAuditEvent'],
  action: 'OWNER_WHATSAPP_FB_SDK_READY' | 'OWNER_WHATSAPP_EMBEDDED_SIGNUP_RESULT',
  metadata: Record<string, unknown>,
) {
  if (!callback) {
    return;
  }

  try {
    await callback({ action, metadata });
  } catch {
    // Best-effort audit only; connection flow must continue.
  }
}

function initFacebookSdk(appId: string, graphApiVersion: string) {
  if (!window.FB) {
    throw new Error('No pudimos inicializar el SDK de Meta para Embedded Signup.');
  }

  window.FB.init({
    appId,
    autoLogAppEvents: true,
    xfbml: false,
    version: graphApiVersion,
  });

  return window.FB;
}

async function loadFacebookSdk(appId: string, graphApiVersion: string) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('El SDK de Meta sólo está disponible en el navegador.');
  }

  if (window.FB) {
    return initFacebookSdk(appId, graphApiVersion);
  }

  if (!facebookSdkPromise) {
    facebookSdkPromise = new Promise<FacebookSdk>((resolve, reject) => {
      const existingScript = document.querySelector<HTMLScriptElement>('script[data-meta-facebook-sdk="true"]');

      window.fbAsyncInit = () => {
        try {
          resolve(initFacebookSdk(appId, graphApiVersion));
        } catch (error) {
          reject(error);
        }
      };

      if (existingScript) {
        return;
      }

      const script = document.createElement('script');
      script.async = true;
      script.defer = true;
      script.crossOrigin = 'anonymous';
      script.src = 'https://connect.facebook.net/en_US/sdk.js';
      script.dataset.metaFacebookSdk = 'true';
      script.onerror = () => reject(new Error('No pudimos cargar el SDK de Meta. Revisá la configuración del navegador o bloqueadores.'));
      document.body.appendChild(script);
    });
  }

  await facebookSdkPromise;
  return initFacebookSdk(appId, graphApiVersion);
}

export async function runMetaEmbeddedSignupFlow(input: MetaEmbeddedSignupInput): Promise<MetaEmbeddedSignupResult> {
  const appId = input.appId?.trim() ?? '';
  const configId = input.configId?.trim() ?? '';
  const graphApiVersion = input.graphApiVersion?.trim() || 'v25.0';
  const redirectUri = input.redirectUri?.trim() ?? '';

  if (!appId || !configId || !redirectUri) {
    return {
      kind: 'missing_config',
      message: 'La configuración de Meta para conectar el WhatsApp del salón no está completa en este entorno.',
    };
  }

  let sdk: FacebookSdk;
  try {
    sdk = await loadFacebookSdk(appId, graphApiVersion);
    await emitAuditEvent(input.onAuditEvent, 'OWNER_WHATSAPP_FB_SDK_READY', {
      sdkLoaded: true,
      appId,
      version: graphApiVersion,
      domain: typeof window !== 'undefined' ? window.location.hostname : null,
    });
  } catch (error) {
    return {
      kind: 'sdk_error',
      message: error instanceof Error
        ? error.message
        : 'No pudimos cargar el SDK de Meta para conectar el WhatsApp del salón.',
    };
  }

  const loginOptions = {
    config_id: configId,
    response_type: 'code' as const,
    override_default_response_type: true as const,
    redirect_uri: redirectUri,
    extras: {
      setup: {},
    },
  };

  console.info('[owner-whatsapp-embedded-signup] fb-login options', {
    graphApiVersion,
    requestedRedirectUri: redirectUri,
    options: {
      configId,
      responseType: loginOptions.response_type,
      overrideDefaultResponseType: loginOptions.override_default_response_type,
      redirectUri: loginOptions.redirect_uri,
      extrasKeys: Object.keys(loginOptions.extras),
    },
  });

  return new Promise<MetaEmbeddedSignupResult>((resolve) => {
    const popupCapture = captureNextPopupOAuthUrl();
    let latestMessageSnapshot: EmbeddedSignupMessageSnapshot | null = null;
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedMetaOrigin(event.origin)) {
        return;
      }

      const snapshot = buildEmbeddedSignupMessageSnapshot(event.data);
      if (!snapshot) {
        return;
      }

      latestMessageSnapshot = snapshot;
    };

    window.addEventListener('message', handleMessage);

    const finalize = async (result: MetaEmbeddedSignupResult) => {
      window.removeEventListener('message', handleMessage);

      const completedSnapshot = result.kind === 'completed'
        ? latestMessageSnapshot
        : null;

      await emitAuditEvent(input.onAuditEvent, 'OWNER_WHATSAPP_EMBEDDED_SIGNUP_RESULT', {
        eventType: completedSnapshot?.eventType ?? result.kind,
        returnedBusinessId: completedSnapshot?.sessionInfo?.businessId ?? null,
        returnedWabaId: completedSnapshot?.sessionInfo?.wabaId ?? null,
        returnedPhoneNumberId: completedSnapshot?.sessionInfo?.phoneNumberId ?? null,
        returnedCodePresent: result.kind === 'completed',
        returnedPhoneDisplayNumber: completedSnapshot?.sessionInfo?.displayPhoneNumber ?? null,
        rawResultKeys: completedSnapshot?.rawResultKeys ?? [],
      });

      resolve(result);
    };

    sdk.login((response) => {
      const popupDetails = popupCapture.readDetails();
      popupCapture.restore();

      console.info('[owner-whatsapp-embedded-signup] fb-login popup details', {
        requestedRedirectUri: redirectUri,
        popupRedirectUri: popupDetails.popupRedirectUri,
        popupFallbackRedirectUri: popupDetails.popupFallbackRedirectUri,
        popupUrl: popupDetails.popupUrl,
      });

      const code = response.authResponse?.code?.trim();
      if (!code) {
        void finalize({ kind: 'cancelled' });
        return;
      }

      void finalize({
        kind: 'completed',
        code,
        redirectUri: popupDetails.popupRedirectUri,
        sessionInfo: latestMessageSnapshot?.sessionInfo
          ? {
              wabaId: latestMessageSnapshot.sessionInfo.wabaId ?? null,
              phoneNumberId: latestMessageSnapshot.sessionInfo.phoneNumberId ?? null,
              businessId: latestMessageSnapshot.sessionInfo.businessId ?? null,
            }
          : null,
      });
    }, loginOptions);
  });
}