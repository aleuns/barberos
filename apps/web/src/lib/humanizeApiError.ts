import axios from 'axios';

type ErrorOptions = {
  fallback?: string;
  authAction?: 'login';
  planErrorContext?: {
    isSuperadmin?: boolean;
    accountId?: string | null;
  };
};

type ApiValidationPayload = {
  code?: string;
  error?: string;
  message?: unknown;
  loginUrl?: string;
  loginEmail?: string;
  fields?: Record<string, string>;
  feature?: string;
  limitKey?: string;
  currentUsage?: number;
  limit?: number;
  realPlan?: string;
  effectivePlan?: string;
  requiredPlan?: string;
  upgradeCta?: {
    label?: string;
    target?: string;
  };
};

export type ApiErrorAction = {
  type: 'link';
  to: string;
  labelKey: string;
  label?: string;
};

export type ApiErrorDescriptor = {
  message: string;
  action?: ApiErrorAction;
};

type ValidationIssue = {
  path?: Array<string | number>;
  message?: string;
  code?: string;
  validation?: string;
  minimum?: number;
  maximum?: number;
  exact?: boolean;
};

const fieldLabels: Record<string, string> = {
  nombre: 'el nombre',
  apellido: 'el apellido',
  email: 'el email',
  password: 'la contraseña',
  telefono: 'el teléfono',
  direccion: 'la dirección',
  ciudad: 'la ciudad',
  pais: 'el país',
  categoria: 'la categoría',
  precio: 'el precio',
  precioVenta: 'el precio de venta',
  precioCompra: 'el precio de compra',
  duracionMinutos: 'la duración',
  barberoId: 'el barbero',
  clienteId: 'el cliente',
  servicioId: 'el servicio',
  proveedorId: 'el proveedor',
  productoId: 'el producto',
  fecha: 'la fecha',
  horaInicio: 'la hora de inicio',
  horaFin: 'la hora de fin',
  monto: 'el monto',
  descripcion: 'la descripción',
};

function getFieldLabel(path?: Array<string | number>) {
  const field = path?.[path.length - 1];
  return typeof field === 'string' ? (fieldLabels[field] ?? `el campo ${field}`) : 'este campo';
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function humanizeValidationIssue(issue: ValidationIssue) {
  const fieldLabel = getFieldLabel(issue.path);
  const rawMessage = issue.message?.trim() ?? '';

  if (rawMessage.includes('Required')) {
    return `Falta completar ${fieldLabel}.`;
  }

  if (rawMessage.includes('Invalid email')) {
    return 'Ingresá un email válido.';
  }

  if (rawMessage.includes('String must contain at least')) {
    const min = issue.minimum ?? rawMessage.match(/at least (\d+)/)?.[1];
    return `${capitalize(fieldLabel)} debe tener al menos ${min} caracteres.`;
  }

  if (rawMessage.includes('String must contain at most')) {
    const max = issue.maximum ?? rawMessage.match(/at most (\d+)/)?.[1];
    return `${capitalize(fieldLabel)} debe tener como máximo ${max} caracteres.`;
  }

  if (rawMessage.includes('Expected number')) {
    return `${capitalize(fieldLabel)} debe ser un número válido.`;
  }

  if (rawMessage.includes('Invalid enum value')) {
    return `El valor elegido para ${fieldLabel} no es válido.`;
  }

  if (rawMessage) {
    return rawMessage;
  }

  return 'Faltan completar algunos campos obligatorios.';
}

function humanizeValidationMessage(message: unknown) {
  if (Array.isArray(message)) {
    const issueMessages = message
      .map((issue) => humanizeValidationIssue(issue as ValidationIssue))
      .filter(Boolean);

    if (!issueMessages.length) {
      return 'Faltan completar algunos campos obligatorios.';
    }

    return Array.from(new Set(issueMessages)).join(' ');
  }

  if (typeof message !== 'string') {
    return null;
  }

  if (message.startsWith('[') && message.endsWith(']')) {
    try {
      return humanizeValidationMessage(JSON.parse(message));
    } catch {
      return 'Faltan completar algunos campos obligatorios.';
    }
  }

  const normalized = message.toLowerCase();

  if (normalized.includes('invalid credentials') || normalized.includes('credenciales inválidas')) {
    return 'Email o contraseña incorrectos.';
  }

  if (normalized.includes('email o contraseña incorrectos')) {
    return 'Email o contraseña incorrectos.';
  }

  if (normalized.includes('unauthorized') || normalized.includes('sesión inválida')) {
    return 'Tu sesión ya no es válida. Volvé a ingresar para continuar.';
  }

  if (normalized.includes('validation failed')) {
    return 'Faltan completar algunos campos obligatorios.';
  }

  if (normalized.includes('network error')) {
    return 'No se pudo conectar con el servidor. Verificá tu conexión o intentá más tarde.';
  }

  if (normalized.includes('internal server error') || normalized.includes('500')) {
    return null;
  }

  return message;
}

export function describeApiError(error: unknown, options: ErrorOptions = {}): ApiErrorDescriptor {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return { message: 'No se pudo conectar con el servidor. Verificá tu conexión o intentá más tarde.' };
    }

    const { status, data } = error.response;
    const payload = (data as ApiValidationPayload | undefined) ?? undefined;
    const firstFieldMessage = payload?.fields ? Object.values(payload.fields)[0] : null;
    const backendMessage = firstFieldMessage || humanizeValidationMessage(payload?.message);
    const rawBackendMessage = typeof payload?.message === 'string'
      ? payload.message
      : null;

    if (status === 403 && (payload?.code === 'PLAN_FEATURE_REQUIRED' || payload?.code === 'PLAN_LIMIT_REACHED')) {
      if (payload.realPlan && payload.effectivePlan && payload.realPlan !== payload.effectivePlan) {
        return {
          message: 'Detectamos una inconsistencia técnica entre el plan real y los beneficios activos de esta cuenta. Reintentá o revisalo desde Superadmin.',
        };
      }

      if (options.planErrorContext?.isSuperadmin && options.planErrorContext.accountId) {
        return {
          message: backendMessage || 'Esta cuenta no tiene acceso operativo suficiente para esta acción.',
          action: {
            type: 'link',
            to: `/app/sistema/beneficios?accountId=${options.planErrorContext.accountId}`,
            labelKey: 'common.actions.upgradePlan',
            label: 'Otorgar beneficio',
          },
        };
      }

      return {
        message: backendMessage || 'Esta cuenta no tiene acceso operativo suficiente para esta acción.',
        action: {
          type: 'link',
          to: payload.upgradeCta?.target || '/app/configuracion?tab=plan',
          labelKey: 'common.actions.upgradePlan',
          label: payload.upgradeCta?.label || 'Mejorar plan',
        },
      };
    }

    if (status === 403 && rawBackendMessage?.toLowerCase().includes('límite de barberos habilitados')) {
      return {
        message: backendMessage || 'Tu plan actual alcanzó el límite de barberos habilitados.',
        action: {
          type: 'link',
          to: '/app/configuracion/plan/estado',
          labelKey: 'common.actions.upgradePlan',
        },
      };
    }

    if (status === 401) {
      return {
        message: options.authAction === 'login'
          ? 'Email o contraseña incorrectos.'
          : 'Tu sesión ya no es válida. Volvé a ingresar para continuar.',
      };
    }

    if (status === 403) {
      return { message: backendMessage || 'No tenés permisos para realizar esta acción.' };
    }

    if (status === 404) {
      return { message: backendMessage || 'No encontramos la información que estás buscando.' };
    }

    if (status === 409) {
      if (payload?.code === 'EXISTING_PENDING_PAYMENT_ACCOUNT') {
        const loginParams = new URLSearchParams();
        if (payload.loginEmail) {
          loginParams.set('email', payload.loginEmail);
        }

        return {
          message: backendMessage || 'Ya tenés una cuenta creada con este email. Ingresá para continuar con el pago.',
          action: {
            type: 'link',
            to: `${payload.loginUrl ?? '/login'}${loginParams.toString() ? `?${loginParams.toString()}` : ''}`,
            labelKey: 'auth.login.submit',
          },
        };
      }

      return { message: backendMessage || 'Ese dato ya está en uso. Revisalo e intentá nuevamente.' };
    }

    if (status >= 400 && status < 500) {
      return { message: backendMessage || options.fallback || 'No pudimos guardar la información. Revisá los datos e intentá nuevamente.' };
    }

    if (status >= 500) {
      return { message: options.fallback || 'No pudimos guardar la información. Intentá nuevamente en unos minutos.' };
    }
  }

  if (error instanceof Error) {
    return { message: humanizeValidationMessage(error.message) || options.fallback || 'Ocurrió un problema inesperado. Intentá nuevamente.' };
  }

  if (typeof error === 'string') {
    return { message: humanizeValidationMessage(error) || options.fallback || 'Ocurrió un problema inesperado. Intentá nuevamente.' };
  }

  return { message: options.fallback || 'Ocurrió un problema inesperado. Intentá nuevamente.' };
}

export function humanizeApiError(error: unknown, options: ErrorOptions = {}) {
  return describeApiError(error, options).message;
}