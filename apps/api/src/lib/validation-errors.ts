import { ZodError, type ZodIssue } from 'zod';

type ValidationErrorPayload = {
  error: 'VALIDATION_ERROR';
  message: 'Revisá los datos ingresados.';
  fields: Record<string, string>;
};

const defaultValidationMessage = 'Revisá los datos ingresados.' as const;

const fieldLabels: Record<string, string> = {
  nombre: 'el nombre',
  apellido: 'el apellido',
  email: 'el email',
  password: 'la contraseña',
  telefono: 'el teléfono',
  businessName: 'el nombre comercial',
  city: 'la ciudad',
  whatsapp: 'el WhatsApp',
  fullName: 'el nombre y apellido',
  barbershopName: 'el nombre de la barbería',
  barbersCount: 'la cantidad de barberos',
  locationsCount: 'la cantidad de sucursales',
  countryCode: 'el país',
};

function getFieldKey(issue: ZodIssue) {
  return issue.path
    .map((segment) => String(segment))
    .filter(Boolean)
    .join('.');
}

function getFieldLabel(fieldKey: string) {
  const lastSegment = fieldKey.split('.').pop() ?? fieldKey;
  return fieldLabels[lastSegment] ?? `el campo ${lastSegment}`;
}

function humanizeIssue(issue: ZodIssue, fieldKey: string) {
  const lowerMessage = issue.message.toLowerCase();

  if (fieldKey === 'email' && ((('validation' in issue) && issue.validation === 'email') || lowerMessage.includes('invalid email'))) {
    return 'Ingresá un email válido.';
  }

  if (fieldKey === 'password' && issue.code === 'invalid_type') {
    return 'Ingresá tu contraseña.';
  }

  if (fieldKey === 'password' && issue.code === 'too_small' && issue.minimum === 1) {
    return 'Ingresá tu contraseña.';
  }

  if (issue.message && !['invalid email', 'required'].includes(lowerMessage) && !lowerMessage.startsWith('string must contain')) {
    return issue.message;
  }

  if (issue.code === 'invalid_type' || lowerMessage.includes('required')) {
    return `Completá ${getFieldLabel(fieldKey)}.`;
  }

  if (issue.code === 'too_small') {
    if (issue.minimum === 1) {
      return `Completá ${getFieldLabel(fieldKey)}.`;
    }

    return `${getFieldLabel(fieldKey).charAt(0).toUpperCase()}${getFieldLabel(fieldKey).slice(1)} debe tener al menos ${issue.minimum} caracteres.`;
  }

  return 'Revisá este campo.';
}

export function buildValidationErrorPayload(error: ZodError): ValidationErrorPayload {
  const fields: Record<string, string> = {};

  for (const issue of error.issues) {
    const fieldKey = getFieldKey(issue);
    if (!fieldKey || fields[fieldKey]) {
      continue;
    }

    fields[fieldKey] = humanizeIssue(issue, fieldKey);
  }

  return {
    error: 'VALIDATION_ERROR',
    message: defaultValidationMessage,
    fields,
  };
}
