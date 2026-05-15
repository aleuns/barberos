import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'node:path';

function parseWebOrigins(value?: string) {
  if (!value) {
    return [];
  }

  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

const cwd = process.cwd();
const envCandidates = [
  path.resolve(cwd, '.env'),
  path.resolve(cwd, 'apps/api/.env'),
  path.resolve(cwd, '../../.env'),
  path.resolve(__dirname, '../../.env'),
  path.resolve(__dirname, '../../../../.env'),
];

for (const envPath of envCandidates) {
  dotenv.config({ path: envPath, override: false });
}

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(8),
  PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().url(),
  WEB_ORIGINS: z.string().optional(),
  API_PUBLIC_URL: z.string().url().optional(),
  MERCADO_PAGO_ACCESS_TOKEN: z.string().min(1).optional(),
  MERCADO_PAGO_PROFESSIONAL_PRICE: z.string().optional(),
  MERCADO_PAGO_MULTI_BRANCH_PRICE: z.string().optional(),
});

const parsedEnv = envSchema.parse(process.env);

const webOrigins = parsedEnv.WEB_ORIGINS
  ? z.array(z.string().url()).parse(parseWebOrigins(parsedEnv.WEB_ORIGINS))
  : [parsedEnv.WEB_ORIGIN];

export const env = {
  ...parsedEnv,
  WEB_ORIGINS_LIST: webOrigins,
};
