import { useEffect, useState } from 'react';

declare global {
  interface Window {
    MP_DEVICE_SESSION_ID?: string;
  }
}

const MERCADO_PAGO_DEVICE_SCRIPT_ID = 'mercadopago-security-script';
const MERCADO_PAGO_DEVICE_SCRIPT_SRC = 'https://www.mercadopago.com/v2/security.js';

function readDeviceSessionId() {
  if (typeof window === 'undefined') {
    return null;
  }

  const value = window.MP_DEVICE_SESSION_ID;
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

export function useMercadoPagoDeviceSessionId(enabled: boolean) {
  const [deviceSessionId, setDeviceSessionId] = useState<string | null>(() => readDeviceSessionId());

  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }

    let pollTimer: number | null = null;

    const syncDeviceSessionId = () => {
      const nextValue = readDeviceSessionId();
      if (nextValue) {
        setDeviceSessionId(nextValue);
      }
    };

    let script = document.getElementById(MERCADO_PAGO_DEVICE_SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = MERCADO_PAGO_DEVICE_SCRIPT_ID;
      script.src = MERCADO_PAGO_DEVICE_SCRIPT_SRC;
      script.async = true;
      script.setAttribute('view', 'checkout');
      script.addEventListener('load', syncDeviceSessionId);
      document.head.appendChild(script);
    } else {
      script.setAttribute('view', 'checkout');
      script.addEventListener('load', syncDeviceSessionId);
    }

    syncDeviceSessionId();
    pollTimer = window.setInterval(() => {
      const nextValue = readDeviceSessionId();
      if (nextValue) {
        setDeviceSessionId(nextValue);
        if (pollTimer !== null) {
          window.clearInterval(pollTimer);
          pollTimer = null;
        }
      }
    }, 500);

    return () => {
      script?.removeEventListener('load', syncDeviceSessionId);
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
    };
  }, [enabled]);

  return deviceSessionId;
}