export type SeedEnvironment = 'development' | 'staging' | 'production';

type SuperadminSeedFlags = {
  allowProduction: boolean;
  backupConfirmed: boolean;
};

type DemoSeedFlags = {
  allowStaging: boolean;
  allowProduction: boolean;
  backupConfirmed: boolean;
  acknowledgedRisk: boolean;
};

export function parseBooleanEnv(value: string | boolean | null | undefined) {
  if (typeof value === 'boolean') {
    return value;
  }

  if (!value) {
    return false;
  }

  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

export function resolveSeedEnvironment(source: Record<string, string | undefined> = process.env) {
  const raw = (source.APP_ENV ?? source.NODE_ENV ?? 'development').trim().toLowerCase();

  if (raw === 'production' || raw === 'prod') {
    return 'production';
  }

  if (raw === 'staging' || raw === 'stage' || raw === 'demo') {
    return 'staging';
  }

  return 'development';
}

export function describeSeedMode(environment: SeedEnvironment) {
  return environment === 'production' ? 'production-safe' : environment;
}

export function validateSuperadminPassword(password: string) {
  const errors: string[] = [];

  if (password.length < 12) {
    errors.push('length');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('uppercase');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('lowercase');
  }
  if (!/[0-9]/.test(password)) {
    errors.push('number');
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    errors.push('symbol');
  }

  return {
    ok: errors.length === 0,
    errors,
  };
}

export function assertStrongSuperadminPassword(password: string) {
  const result = validateSuperadminPassword(password);
  if (!result.ok) {
    throw new Error('La contraseña del superadmin no cumple la política mínima de seguridad. Debe tener al menos 12 caracteres, mayúscula, minúscula, número y símbolo.');
  }
}

export function assertSuperadminSeedAllowed(environment: SeedEnvironment, flags: SuperadminSeedFlags) {
  if (environment === 'production' && (!flags.allowProduction || !flags.backupConfirmed)) {
    throw new Error('Abortado: seed:superadmin en producción requiere ALLOW_PRODUCTION_SUPERADMIN_SEED=true y BACKUP_CONFIRMED=true.');
  }
}

export function assertDemoSeedAllowed(environment: SeedEnvironment, flags: DemoSeedFlags) {
  if (environment === 'production') {
    if (!flags.allowProduction || !flags.backupConfirmed || !flags.acknowledgedRisk) {
      throw new Error('Abortado: seed:demo en producción requiere ALLOW_PRODUCTION_DEMO_SEED=true, BACKUP_CONFIRMED=true e I_UNDERSTAND_THIS_CAN_CREATE_DEMO_DATA=true.');
    }
    return;
  }

  if (environment === 'staging' && !flags.allowStaging) {
    throw new Error('Abortado: seed:demo en staging requiere ALLOW_STAGING_DEMO_SEED=true.');
  }
}

export function assertDevSeedAllowed(environment: SeedEnvironment) {
  if (environment !== 'development') {
    throw new Error('Abortado: seed:dev solo puede ejecutarse en development.');
  }
}

export function splitDisplayName(value: string) {
  const normalized = value.trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return { nombre: 'Administrador', apellido: 'Sistema' };
  }

  const [nombre, ...apellidoParts] = normalized.split(' ');
  return {
    nombre,
    apellido: apellidoParts.join(' ') || 'Sistema',
  };
}