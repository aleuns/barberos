type ApiErrorLike = {
  response?: {
    status?: number;
    data?: unknown;
  };
  message?: string;
};

type HumanizeApiErrorOptions = {
  fallback: string;
};

function readMessage(data: unknown) {
  if (typeof data === 'string') {
    return data;
  }

  if (data && typeof data === 'object') {
    const value = (data as { message?: unknown }).message;
    if (typeof value === 'string') {
      return value;
    }
  }

  return null;
}

export function humanizeApiError(error: unknown, options: HumanizeApiErrorOptions) {
  const apiError = error as ApiErrorLike | undefined;
  const status = apiError?.response?.status;
  const responseMessage = readMessage(apiError?.response?.data);

  if (status === 401) {
    return 'Tu sesión venció. Volvé a iniciar sesión.';
  }

  if (status === 403) {
    return responseMessage ?? 'No tenés permiso para realizar esta acción en este contexto.';
  }

  if (status === 404) {
    return responseMessage ?? 'No encontramos el turno solicitado.';
  }

  if (status === 400 || status === 409) {
    return responseMessage ?? options.fallback;
  }

  if (responseMessage) {
    return responseMessage;
  }

  if (apiError?.message?.toLowerCase().includes('network')) {
    return 'No pudimos conectarnos con la API. Revisá tu red e intentá nuevamente.';
  }

  return options.fallback;
}