export type SeedEnvironment = 'development' | 'staging' | 'production';

type SuperadminSeedFlags = {
  allowProduction: boolean;
};

type DemoSeedFlags = {
  allowStaging: boolean;
  allowProduction: boolean;
  backupConfirmed: boolean;
  demoPasswordDefined: boolean;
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

export function resolveFirstEnvValue(keys: string[], source: Record<string, string | undefined> = process.env) {
  for (const key of keys) {
    const value = source[key]?.trim();
    if (value) {
      return value;
    }
  }

  return '';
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
  assertStrongSeedPassword(password, 'La contraseña del superadmin');
}

export function assertStrongSeedPassword(password: string, label = 'La contraseña') {
  const result = validateSuperadminPassword(password);
  if (!result.ok) {
    throw new Error(`${label} no cumple la política mínima de seguridad. Debe tener al menos 12 caracteres, mayúscula, minúscula, número y símbolo.`);
  }
}

export function assertSuperadminSeedAllowed(environment: SeedEnvironment, flags: SuperadminSeedFlags) {
  if (environment === 'production' && !flags.allowProduction) {
    throw new Error('Abortado: seed:superadmin en producción requiere ALLOW_PRODUCTION_SUPERADMIN_SEED=true.');
  }
}

export function assertDemoSeedAllowed(environment: SeedEnvironment, flags: DemoSeedFlags) {
  if (environment === 'production') {
    if (!flags.allowProduction || !flags.backupConfirmed || !flags.demoPasswordDefined) {
      throw new Error('Abortado: seed:demo en producción requiere ALLOW_PRODUCTION_DEMO_SEED=true, BACKUP_CONFIRMED=true y DEMO_PASSWORD definida.');
    }
    return;
  }

  if (environment === 'staging' && !flags.allowStaging) {
    throw new Error('Abortado: seed:demo en staging requiere ALLOW_STAGING_DEMO_SEED=true.');
  }
}

export function assertDevSeedAllowed(environment: SeedEnvironment) {
  if (environment === 'production') {
    throw new Error('Abortado: seed:dev no puede ejecutarse en production.');
  }
}

export function resolveSuperadminEmail(source: Record<string, string | undefined> = process.env) {
  return resolveFirstEnvValue(['ADMIN_EMAIL', 'SUPERADMIN_EMAIL'], source) || 'admin@barberos.fashion';
}

export function resolveSuperadminPassword(source: Record<string, string | undefined> = process.env) {
  return resolveFirstEnvValue(['ADMIN_PASSWORD', 'SUPERADMIN_PASSWORD'], source);
}

export function resolveDemoPassword(source: Record<string, string | undefined> = process.env) {
  return resolveFirstEnvValue(['DEMO_PASSWORD', 'DEMO_SEED_PASSWORD'], source);
}

export function resolveDevPassword(source: Record<string, string | undefined> = process.env) {
  return resolveFirstEnvValue(['DEV_PASSWORD', 'DEV_SEED_PASSWORD', 'DEMO_PASSWORD', 'DEMO_SEED_PASSWORD'], source);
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