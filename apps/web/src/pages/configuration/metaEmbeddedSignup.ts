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
};

type MetaEmbeddedSignupResult =
  | {
    kind: 'completed';
    code: string;
    redirectUri: string | null;
    sessionInfo: null;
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
        resolve({ kind: 'cancelled' });
        return;
      }

      resolve({
        kind: 'completed',
        code,
        redirectUri: popupDetails.popupRedirectUri,
        sessionInfo: null,
      });
    }, loginOptions);
  });
}